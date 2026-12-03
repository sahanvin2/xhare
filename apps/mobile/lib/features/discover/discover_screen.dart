import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_audio_controller.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../feed/home_hub_screen.dart';
import '../communities/communities_screen.dart';
import '../games/games_arcade_screen.dart';
import '../live/live_streams_screen.dart';
import '../music/music_hub_screen.dart';
import '../posts/post_detail_screen.dart';
import '../profile/public_profile_screen.dart';
import '../videos/video_watch_screen.dart';

/// Super-Interactive Discover Super-Hub:
/// 6 Flaticon Hub Launchers (Games, Music, Communities, Videos, Posts, Live)
/// + Most Played Games + Trending Free Music + Popular Videos + Trending Posts + Communities + Creators.
class DiscoverScreen extends StatefulWidget {
  final ValueChanged<HomeSection>? onNavigateHomeSection;
  const DiscoverScreen({super.key, this.onNavigateHomeSection});

  @override
  State<DiscoverScreen> createState() => _DiscoverScreenState();
}

class _DiscoverScreenState extends State<DiscoverScreen> {
  final _repo = XhareRepository.instance;
  final _audio = XhareAudioController.instance;
  bool _loading = true;
  List<UnifiedFeedEntry> _trending = [];
  List<UnifiedFeedEntry> _popularVideos = [];
  List<XhareCommunity> _communities = [];
  List<XhareAuthor> _creators = [];
  List<Map<String, dynamic>> _games = [];
  List<XhareMusicTrack> _tracks = [];
  List<UnifiedFeedEntry> _interestVideos = [];
  List<UnifiedFeedEntry> _popularArticles = [];
  List<UnifiedFeedEntry> _recentlyPublished = [];
  List<UnifiedFeedEntry> _discoverNew = [];
  List<Map<String, dynamic>> _topics = [];
  List<Map<String, dynamic>> _hashtags = [];
  List<Map<String, dynamic>> _sounds = [];
  String _selectedTopic = 'all';
  String _videoSort = 'trending';

  bool _didInit = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_didInit) return;
    _didInit = true;
    final state = XhareStateScope.of(context);
    if (state.autoFetch) {
      _load();
    } else {
      _loading = false;
    }
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _repo.fetchExploreSections().catchError((_) => <String, dynamic>{}),
        _repo.fetchGamesCatalog().catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchMusicTracks(limit: 12).catchError((_) => <XhareMusicTrack>[]),
        _repo.searchAll('').catchError((_) => <String, dynamic>{}),
      ]);
      final raw = results[0] as Map<String, dynamic>;
      final suggestions = results[3] is Map ? Map<String, dynamic>.from(results[3] as Map) : <String, dynamic>{};
      final taxonomy = raw['taxonomy'] is Map ? Map<String, dynamic>.from(raw['taxonomy'] as Map) : <String, dynamic>{};
      final sections = raw['sections'] is Map
          ? Map<String, dynamic>.from(raw['sections'] as Map)
          : <String, dynamic>{};

      List<UnifiedFeedEntry> parseEntries(dynamic list) => (list is List ? list : const [])
          .whereType<Map>()
          .map((e) => UnifiedFeedEntry.fromJson(Map<String, dynamic>.from(e)))
          .toList();

      if (mounted) {
        setState(() {
          _trending = parseEntries(sections['trendingNow']);
          _popularVideos = parseEntries(sections['popularVideos']);
          _interestVideos = parseEntries(sections['exploreYourInterests']);
          _popularArticles = parseEntries(sections['popularArticles']);
          _recentlyPublished = parseEntries(sections['recentlyPublished']);
          _discoverNew = parseEntries(sections['discoverSomethingNew']);
          _topics = (taxonomy['quickFilters'] is List ? taxonomy['quickFilters'] as List : const [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          _hashtags = (suggestions['hashtags'] is List ? suggestions['hashtags'] as List : const [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          _sounds = (suggestions['sounds'] is List ? suggestions['sounds'] as List : const [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          _communities = (sections['recommendedCommunities'] is List
                  ? sections['recommendedCommunities'] as List
                  : const [])
              .whereType<Map>()
              .map((e) => XhareCommunity.fromJson(Map<String, dynamic>.from(e)))
              .toList();
          _creators = (sections['newCreators'] is List
                  ? sections['newCreators'] as List
                  : const [])
              .whereType<Map>()
              .map((e) => XhareAuthor.fromJson(Map<String, dynamic>.from(e)))
              .toList();
          _games = results[1] as List<Map<String, dynamic>>;
          _tracks = results[2] as List<XhareMusicTrack>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  bool _matchesTopic(UnifiedFeedEntry entry) {
    if (_selectedTopic == 'all') return true;
    final text = [
      entry.video?.title,
      entry.video?.caption,
      entry.video?.categoryName,
      ...?entry.video?.hashtags,
      entry.post?.title,
      entry.post?.category,
      entry.post?.body,
    ].whereType<String>().join(' ').toLowerCase();
    final needle = _selectedTopic.toLowerCase();
    if (text.contains(needle)) return true;
    String? first;
    for (final word in needle.split(RegExp(r'[^a-z0-9]+'))) {
      if (word.length > 2) {
        first = word;
        break;
      }
    }
    return first != null && text.contains(first);
  }

  int _videoTime(XhareVideo? video) =>
      DateTime.tryParse(video?.publishedAt ?? '')?.millisecondsSinceEpoch ?? 0;

  List<UnifiedFeedEntry> get _visiblePopularVideos {
    final filtered = _popularVideos.where(_matchesTopic).toList();
    final source = filtered.isEmpty ? _popularVideos : filtered;
    final list = [...source];
    switch (_videoSort) {
      case 'newest':
        list.sort((a, b) => _videoTime(b.video).compareTo(_videoTime(a.video)));
        break;
      case 'long':
        final longs = list.where((e) => (e.video?.durationMs ?? 0) >= 60000).toList()
          ..sort((a, b) => (b.video?.durationMs ?? 0).compareTo(a.video?.durationMs ?? 0));
        if (longs.isNotEmpty) return longs;
        break;
      case 'short':
        final shorts = list.where((e) => (e.video?.durationMs ?? 0) < 60000).toList()
          ..sort((a, b) => (b.video?.viewCount ?? 0).compareTo(a.video?.viewCount ?? 0));
        if (shorts.isNotEmpty) return shorts;
        break;
    }
    return list;
  }

  Widget _buildTopicFilters() {
    if (_topics.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: 44,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.only(bottom: 8),
        children: [
          for (final topic in _topics)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ChoiceChip(
                label: Text((topic['name'] ?? topic['slug'] ?? 'Topic').toString(), style: const TextStyle(fontSize: 12)),
                selected: _selectedTopic == (topic['name'] ?? topic['slug'] ?? 'Topic').toString(),
                onSelected: (_) => setState(() {
                  _selectedTopic = (topic['name'] ?? topic['slug'] ?? 'Topic').toString();
                }),
              ),
            ),
          if (_selectedTopic != 'all')
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ActionChip(
                avatar: const Icon(XhareIcons.cross, size: 12),
                label: const Text('Clear', style: TextStyle(fontSize: 12)),
                onPressed: () => setState(() => _selectedTopic = 'all'),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildSortFilters() {
    if (_popularVideos.isEmpty) return const SizedBox.shrink();
    const options = [('trending', 'Trending'), ('newest', 'Newest'), ('long', 'Long'), ('short', 'Short')];
    return SizedBox(
      height: 42,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.only(bottom: 6),
        children: [
          for (final option in options)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ChoiceChip(
                label: Text(option.$2, style: const TextStyle(fontSize: 12)),
                selected: _videoSort == option.$1,
                onSelected: (_) => setState(() => _videoSort = option.$1),
              ),
            ),
        ],
      ),
    );
  }

  Widget _videoStrip(String title, List<UnifiedFeedEntry> entries, {VoidCallback? onSeeAll}) {
    final videos = entries.where((e) => e.video != null).toList();
    if (videos.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
              const Spacer(),
              if (onSeeAll != null)
                TextButton(
                  onPressed: onSeeAll,
                  child: Text('See all →', style: TextStyle(color: context.palette.accentInk, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
            ],
          ),
          const SizedBox(height: 6),
          SizedBox(
            height: 182,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: videos.take(10).length,
              separatorBuilder: (_, _) => const SizedBox(width: 10),
              itemBuilder: (_, i) {
                final video = videos[i].video!;
                return SizedBox(
                  width: 130,
                  child: XhareVideoGridCard(
                    video: video,
                    showTitle: true,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => VideoWatchScreen(video: video)),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _articleSection(String title, List<UnifiedFeedEntry> entries) {
    final posts = entries.where((e) => e.post != null).take(4).map((e) => e.post!).toList();
    if (posts.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
          const SizedBox(height: 6),
          for (final post in posts)
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              decoration: BoxDecoration(
                color: context.palette.surface1,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: context.palette.border),
                boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
              ),
              child: ListTile(
                leading: post.coverUrl != null && post.coverUrl!.isNotEmpty
                    ? ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: XhareNetworkImage(imageUrl: post.coverUrl!, width: 54, height: 44),
                      )
                    : const Icon(XhareIcons.article, color: XhareColors.primary),
                title: Text(post.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                subtitle: Text('@${post.author.username} · ${post.category} · ${formatCompactCount(post.viewCount)} views',
                    style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                trailing: const Icon(XhareIcons.angleRight, size: 15),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => PostDetailScreen(post: post)),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _hashtagSection() {
    if (_hashtags.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Trending Hashtags', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final tag in _hashtags.take(8))
                ActionChip(
                  avatar: Icon(XhareIcons.atSign, size: 13, color: context.palette.accentInk),
                  label: Text(
                    '#${(tag['name'] ?? tag['slug'] ?? 'trending').toString()}',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                  ),
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const SearchOverlayScreen()),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _soundSection() {
    if (_sounds.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(XhareIcons.waveform, size: 16, color: context.palette.accentInk),
              SizedBox(width: 7),
              Text('Trending Sounds', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
            ],
          ),
          const SizedBox(height: 6),
          for (final sound in _sounds.take(5))
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: context.palette.surface2,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: context.palette.border),
                ),
                child: Icon(XhareIcons.music, size: 16, color: context.palette.accentInk),
              ),
              title: Text((sound['title'] ?? sound['name'] ?? 'XHARE Sound').toString(),
                  maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
              subtitle: Text((sound['artist'] ?? sound['creatorName'] ?? 'XHARE Creator').toString(),
                  maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              trailing: const Icon(XhareIcons.playCircle, size: 18, color: XhareColors.primary),
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const MusicHubScreen()),
              ),
            ),
        ],
      ),
    );
  }

  List<Widget> _buildExploreExtras() {
    return [
      _articleSection('Popular Articles', _popularArticles),
      _videoStrip('Explore Your Interests', _interestVideos),
      _videoStrip('Recently Published', _recentlyPublished),
      _videoStrip('Discover Something New', _discoverNew),
      _hashtagSection(),
      _soundSection(),
    ];
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }

    final hubs = [
      (
        'Games',
        'assets/logos/hub_games.webp',
        const [Color(0xFFFE2C55), Color(0xFF9333EA)],
        () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const GamesHubScreen())),
      ),
      (
        'Music',
        'assets/logos/hub_music.webp',
        const [Color(0xFF06B6D4), Color(0xFF2563EB)],
        () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const MusicHubScreen())),
      ),
      (
        'Communities',
        'assets/logos/hub_communities.webp',
        const [Color(0xFF10B981), Color(0xFF0D9488)],
        () {
          if (widget.onNavigateHomeSection != null) {
            widget.onNavigateHomeSection!(HomeSection.community);
          } else {
            Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const CommunitiesScreen()),
            );
          }
        },
      ),
      (
        'Videos',
        'assets/logos/hub_videos.webp',
        const [Color(0xFF38BDF8), Color(0xFF2563EB)],
        () => widget.onNavigateHomeSection?.call(HomeSection.videos),
      ),
      (
        'Posts',
        'assets/logos/hub_posts.webp',
        const [Color(0xFFE2E8F0), Color(0xFF64748B)],
        () => widget.onNavigateHomeSection?.call(HomeSection.posts),
      ),
      (
        'Live',
        'assets/logos/hub_live.webp',
        const [Color(0xFFFE2C55), Color(0xFF9333EA)],
        () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LiveStreamsScreen())),
      ),
    ];

    final discoverVideos = _visiblePopularVideos;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 96),
        children: [
          // Clean Discover Header (duplicate search pill removed — top navbar already has Search!)
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Discover XHARE', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w900)),
              SizedBox(height: 2),
              Text('Games, music, communities, videos & posts',
                  style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
            ],
          ),
          const SizedBox(height: 14),

          // Clean Borderless 6-Tile Discover Hub Grid (Big Custom Neon Logo + Name Only)
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 3,
              childAspectRatio: 0.90,
              crossAxisSpacing: 12,
              mainAxisSpacing: 14,
            ),
            itemCount: hubs.length,
            itemBuilder: (_, i) {
              final h = hubs[i];
              return InkWell(
                onTap: h.$4,
                borderRadius: BorderRadius.circular(20),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    SizedBox(
                      width: 76,
                      height: 76,
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(20),
                        child: Image.asset(h.$2, width: 76, height: 76, fit: BoxFit.fill),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      h.$1,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13.5),
                    ),
                  ],
                ),
              );
            },
          ),
          const SizedBox(height: 14),
          _buildTopicFilters(),
          _buildSortFilters(),
          const SizedBox(height: 12),

          // Most Played Games Strip (Borderless Big Logo + Name Only)
          if (_games.isNotEmpty) ...[
            Row(
              children: [
                const Text('Most Played Games', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                const Spacer(),
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const GamesHubScreen()),
                  ),
                  child: Text('All 9 Games →', style: TextStyle(color: context.palette.accentInk, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            SizedBox(
              height: 122,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _games.take(6).length,
                separatorBuilder: (_, _) => const SizedBox(width: 14),
                itemBuilder: (_, i) {
                  final g = _games[i];
                  final id = (g['id'] ?? '').toString();
                  return InkWell(
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => GameArenaScreen(game: g)),
                    ),
                    borderRadius: BorderRadius.circular(18),
                    child: SizedBox(
                      width: 102,
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(18),
                            child: Image.asset(xhareGameLogoAsset(id), width: 70, height: 70, fit: BoxFit.cover),
                          ),
                          const SizedBox(height: 7),
                          Text(
                            (g['name'] ?? g['title'] ?? id).toString(),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12, height: 1.15),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 20),
          ],

          // Trending Free Music Strip (1-tap plays in persistent Mini Player!)
          if (_tracks.isNotEmpty) ...[
            Row(
              children: [
                Icon(XhareIcons.headphones, size: 16, color: context.palette.accentInk),
                const SizedBox(width: 7),
                const Text('Trending Free Music', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                const Spacer(),
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const MusicHubScreen()),
                  ),
                  child: Text('Open Music →', style: TextStyle(color: context.palette.accentInk, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            SizedBox(
              height: 158,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _tracks.take(8).length,
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (_, i) {
                  final t = _tracks[i];
                  return InkWell(
                    onTap: () => _audio.playTrack(t, queue: _tracks),
                    borderRadius: BorderRadius.circular(16),
                    child: Container(
                      width: 126,
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: context.palette.surface1,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: context.palette.border),
                        boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Stack(
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(11),
                                child: XhareNetworkImage(imageUrl: t.coverUrl, width: 110, height: 92),
                              ),
                              Positioned(
                                right: 6,
                                bottom: 6,
                                child: Container(
                                  width: 28,
                                  height: 28,
                                  decoration: const BoxDecoration(color: XhareColors.primary, shape: BoxShape.circle),
                                  child: const Icon(XhareIcons.play, size: 12, color: Colors.white),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 7),
                          Text(t.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                          Text(t.artistName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 10.5, color: context.palette.textMuted)),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 20),
          ],

          if (discoverVideos.isNotEmpty) ...[
            Row(
              children: [
                const Text('Videos For You', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                const Spacer(),
                TextButton(
                  onPressed: () => widget.onNavigateHomeSection?.call(HomeSection.videos),
                  child: Text('Watch Reels →', style: TextStyle(color: context.palette.accentInk, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                childAspectRatio: 0.74,
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
              ),
              itemCount: discoverVideos.length.clamp(0, 6),
              itemBuilder: (_, i) {
                final v = discoverVideos[i].video;
                if (v == null) return const SizedBox.shrink();
                return XhareVideoGridCard(
                  video: v,
                  showTitle: true,
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => VideoWatchScreen(video: v)),
                  ),
                );
              },
            ),
            const SizedBox(height: 20),
          ],

          ..._buildExploreExtras(),

          if (_trending.isNotEmpty) ...[
            Row(
              children: [
                const Text('Trending Posts & Stories', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                const Spacer(),
                TextButton(
                  onPressed: () => widget.onNavigateHomeSection?.call(HomeSection.posts),
                  child: Text('All Posts →', style: TextStyle(color: context.palette.accentInk, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            ..._trending.where((e) => e.post != null).take(5).map((e) {
              final p = e.post!;
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                decoration: BoxDecoration(
                  color: context.palette.surface1,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: context.palette.border),
                  boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                ),
                child: ListTile(
                  leading: p.coverUrl != null && p.coverUrl!.isNotEmpty
                      ? ClipRRect(
                          borderRadius: BorderRadius.circular(10),
                          child: XhareNetworkImage(imageUrl: p.coverUrl!, width: 54, height: 44),
                        )
                      : const Icon(XhareIcons.article, color: XhareColors.primary),
                  title: Text(p.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                  subtitle: Text('@${p.author.username} · ${p.category} · ${formatCompactCount(p.viewCount)} views',
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                  trailing: const Icon(XhareIcons.angleRight, size: 15),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => PostDetailScreen(post: p)),
                  ),
                ),
              );
            }),
            const SizedBox(height: 16),
          ],

          if (_communities.isNotEmpty) ...[
            Row(
              children: [
                const Text('Recommended Communities', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                const Spacer(),
                TextButton(
                  onPressed: () => widget.onNavigateHomeSection?.call(HomeSection.community),
                  child: Text('Explore →', style: TextStyle(color: context.palette.accentInk, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            SizedBox(
              height: 114,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: _communities.length,
                itemBuilder: (_, i) {
                  final cm = _communities[i];
                  return GestureDetector(
                    onTap: () {
                      XhareCommunitySelection.instance.select(cm.id);
                      if (widget.onNavigateHomeSection != null) {
                        widget.onNavigateHomeSection!(HomeSection.community);
                      } else {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => CommunitiesScreen(
                              initialCommunityId: cm.id,
                            ),
                          ),
                        );
                      }
                    },
                    child: Container(
                      width: 205,
                      margin: const EdgeInsets.only(right: 12),
                      decoration: BoxDecoration(
                        color: context.palette.surface1,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: context.palette.border),
                        boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                      ),
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Row(
                            children: [
                              XhareAvatar(imageUrl: cm.displayAvatarUrl, name: cm.name, radius: 18),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  cm.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'r/${cm.slug} \u00b7 ${cm.memberCount} members',
                            style: TextStyle(color: context.palette.accentInk, fontSize: 11.5, fontWeight: FontWeight.w700),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 20),
          ],

          if (_creators.isNotEmpty) ...[
            const Text('Creators to Follow', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
            const SizedBox(height: 10),
            SizedBox(
              height: 118,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: _creators.length,
                itemBuilder: (_, i) {
                  final c = _creators[i];
                  return GestureDetector(
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => PublicProfileScreen(usernameOrId: c.username, initialAuthor: c),
                      ),
                    ),
                    child: Container(
                      width: 112,
                      margin: const EdgeInsets.only(right: 10),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: context.palette.surface1,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: context.palette.border),
                        boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          XhareAvatar(
                            imageUrl: c.avatarUrl,
                            name: c.displayName,
                            verified: c.verified,
                            radius: 22,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            c.displayName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
                          ),
                          Text(
                            '@${c.username}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 10.5, color: context.palette.textMuted),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// Full Web-parity Mobile Search Overlay:
/// - Circular `<` back button (crisp Flaticon `angleLeft`)
/// - Rounded search pill with subtle gray border at rest and pink focus ring ONLY when clicked/focused
/// - Circular `Go` pill + filter tabs (`All`, `People`, `Community`, `Videos`, `Posts`)
/// - Rounded bordered cards matching Web colors & curves
class SearchOverlayScreen extends StatefulWidget {
  const SearchOverlayScreen({super.key});

  @override
  State<SearchOverlayScreen> createState() => _SearchOverlayScreenState();
}

class _SearchOverlayScreenState extends State<SearchOverlayScreen> {
  final _repo = XhareRepository.instance;
  final _ctrl = TextEditingController();
  final _focusNode = FocusNode();
  bool _loading = true;
  bool _isFocused = false;
  String _filter = 'all';
  List<XhareAuthor> _users = [];
  List<XhareCommunity> _comms = [];
  List<XhareVideo> _videos = [];
  List<XharePost> _posts = [];
  List<Map<String, dynamic>> _hashtags = [];
  List<Map<String, dynamic>> _sounds = [];

  @override
  void initState() {
    super.initState();
    _focusNode.addListener(() {
      if (mounted) setState(() => _isFocused = _focusNode.hasFocus);
    });
    _runSearch('');
  }

  @override
  void dispose() {
    _ctrl.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  Future<void> _runSearch(String q) async {
    setState(() => _loading = true);
    try {
      final raw = await _repo.searchAll(q);
      if (mounted) {
        setState(() {
          _users = (raw['users'] is List
                  ? raw['users'] as List
                  : (raw['creators'] is List ? raw['creators'] as List : const []))
              .whereType<Map>()
              .map((e) => XhareAuthor.fromJson(Map<String, dynamic>.from(e)))
              .toList();
          _comms = (raw['communities'] is List ? raw['communities'] as List : const [])
              .whereType<Map>()
              .map((e) => XhareCommunity.fromJson(Map<String, dynamic>.from(e)))
              .toList();
          _videos = (raw['videos'] is List ? raw['videos'] as List : const [])
              .whereType<Map>()
              .map((e) => XhareVideo.fromJson(Map<String, dynamic>.from(e)))
              .toList();
          _posts = (raw['posts'] is List ? raw['posts'] as List : const [])
              .whereType<Map>()
              .map((e) => XharePost.fromJson(Map<String, dynamic>.from(e)))
              .toList();
          _hashtags = (raw['hashtags'] is List ? raw['hashtags'] as List : const [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          _sounds = (raw['sounds'] is List ? raw['sounds'] as List : const [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final showPeople = (_filter == 'all' || _filter == 'people') && _users.isNotEmpty;
    final showComms = (_filter == 'all' || _filter == 'community') && _comms.isNotEmpty;
    final showVideos = (_filter == 'all' || _filter == 'videos') && _videos.isNotEmpty;
    final showPosts = (_filter == 'all' || _filter == 'posts') && _posts.isNotEmpty;
    final showHashtags = (_filter == 'all' || _filter == 'hashtags') && _hashtags.isNotEmpty;
    final showSounds = (_filter == 'all' || _filter == 'sounds') && _sounds.isNotEmpty;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
              child: Row(
                children: [
                  InkWell(
                    onTap: () => Navigator.of(context).pop(),
                    borderRadius: BorderRadius.circular(22),
                    child: Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: context.palette.surface2,
                        border: Border.all(color: context.palette.border),
                      ),
                      child: Icon(XhareIcons.angleLeft, size: 17, color: context.palette.text),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _ctrl,
                      focusNode: _focusNode,
                      autofocus: false,
                      onChanged: _runSearch,
                      onSubmitted: _runSearch,
                      style: TextStyle(fontSize: 14, color: context.palette.text),
                      decoration: InputDecoration(
                        hintText: 'Search people, communities, videos...',
                        hintStyle: TextStyle(color: context.palette.textMuted, fontSize: 13.5),
                        isDense: true,
                        filled: true,
                        fillColor: _isFocused ? context.palette.surface1 : context.palette.surface2,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                        prefixIcon: Icon(
                          XhareIcons.search,
                          size: 16,
                          color: _isFocused ? XhareColors.primary : context.palette.textMuted,
                        ),
                        suffixIcon: _ctrl.text.isNotEmpty
                            ? IconButton(
                                icon: const Icon(XhareIcons.cross, size: 13),
                                onPressed: () {
                                  _ctrl.clear();
                                  _runSearch('');
                                },
                              )
                            : null,
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(26),
                          borderSide: BorderSide(color: context.palette.border, width: 1.2),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(26),
                          borderSide: const BorderSide(color: XhareColors.primary, width: 1.6),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  InkWell(
                    onTap: () {
                      _focusNode.unfocus();
                      _runSearch(_ctrl.text);
                    },
                    borderRadius: BorderRadius.circular(22),
                    child: Container(
                      height: 40,
                      padding: const EdgeInsets.symmetric(horizontal: 15),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: _isFocused ? XhareColors.primary : context.palette.surface2,
                        borderRadius: BorderRadius.circular(22),
                        border: Border.all(
                          color: _isFocused ? XhareColors.primary : context.palette.border,
                        ),
                      ),
                      child: Text('Go',
                          style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 13,
                              color: _isFocused ? XhareColors.onMedia : context.palette.text)),
                    ),
                  ),
                ],
              ),
            ),

            SizedBox(
              height: 42,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  _SearchFilterChip(
                    label: 'Top',
                    active: _filter == 'all',
                    onTap: () => setState(() => _filter = 'all'),
                  ),
                  _SearchFilterChip(
                    label: 'People (${_users.length})',
                    active: _filter == 'people',
                    onTap: () => setState(() => _filter = 'people'),
                  ),
                  _SearchFilterChip(
                    label: 'Community (${_comms.length})',
                    active: _filter == 'community',
                    onTap: () => setState(() => _filter = 'community'),
                  ),
                  _SearchFilterChip(
                    label: 'Videos (${_videos.length})',
                    active: _filter == 'videos',
                    onTap: () => setState(() => _filter = 'videos'),
                  ),
                  _SearchFilterChip(
                    label: 'Posts (${_posts.length})',
                    active: _filter == 'posts',
                    onTap: () => setState(() => _filter = 'posts'),
                  ),
                  _SearchFilterChip(
                    label: 'Hashtags (${_hashtags.length})',
                    active: _filter == 'hashtags',
                    onTap: () => setState(() => _filter = 'hashtags'),
                  ),
                  _SearchFilterChip(
                    label: 'Sounds (${_sounds.length})',
                    active: _filter == 'sounds',
                    onTap: () => setState(() => _filter = 'sounds'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 6),

            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(14, 8, 14, 40),
                      children: [
                        if (showPeople) ...[
                          Text(
                            _ctrl.text.trim().isEmpty ? 'POPULAR CREATORS' : 'PEOPLE',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: context.palette.textMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Container(
                            decoration: BoxDecoration(
                              color: context.palette.surface1,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: context.palette.border),
                              boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                            ),
                            child: Column(
                              children: _users.asMap().entries.map((entry) {
                                final idx = entry.key;
                                final u = entry.value;
                                return Column(
                                  children: [
                                    ListTile(
                                      dense: true,
                                      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 3),
                                      leading: XhareAvatar(
                                        imageUrl: u.avatarUrl,
                                        name: u.displayName,
                                        verified: u.verified,
                                        radius: 19,
                                      ),
                                      title: Text(u.displayName,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                                      subtitle: Text('@${u.username}',
                                          style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
                                      trailing: const Text(
                                        'View',
                                        style: TextStyle(
                                          color: XhareColors.primary,
                                          fontWeight: FontWeight.w800,
                                          fontSize: 13,
                                        ),
                                      ),
                                      onTap: () => Navigator.of(context).push(
                                        MaterialPageRoute(
                                          builder: (_) => PublicProfileScreen(
                                            usernameOrId: u.username,
                                            initialAuthor: u,
                                          ),
                                        ),
                                      ),
                                    ),
                                    if (idx < _users.length - 1)
                                      Divider(height: 1, color: context.palette.border),
                                  ],
                                );
                              }).toList(),
                            ),
                          ),
                          const SizedBox(height: 18),
                        ],
                        if (showComms) ...[
                          Text(
                            'COMMUNITIES',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: context.palette.textMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._comms.map(
                            (c) => Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              decoration: BoxDecoration(
                                color: context.palette.surface1,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: context.palette.border),
                                boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                              ),
                              child: ListTile(
                                leading: XhareAvatar(imageUrl: c.displayAvatarUrl, name: c.name, radius: 20),
                                title: Text(c.name, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                                subtitle: Text(
                                  'r/${c.slug} \u00b7 ${c.memberCount} members',
                                  style: TextStyle(fontSize: 12, color: context.palette.textMuted),
                                ),
                                trailing: Icon(XhareIcons.angleRight, size: 15, color: context.palette.textMuted),
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => CommunitiesScreen(
                                      initialCommunityId: c.id,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (showVideos) ...[
                          Text(
                            'VIDEOS',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: context.palette.textMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._videos.map(
                            (v) => Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              decoration: BoxDecoration(
                                color: context.palette.surface1,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: context.palette.border),
                                boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                              ),
                              child: ListTile(
                                contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                leading: ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: v.thumbUrl.isNotEmpty
                                      ? XhareNetworkImage(imageUrl: v.thumbUrl, width: 66, height: 48, fit: BoxFit.cover)
                                      : Container(width: 66, height: 48, color: context.palette.surface2),
                                ),
                                title: Text(
                                  v.title,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                                ),
                                subtitle: Text(
                                  '${v.author.displayName} \u00b7 ${formatCompactCount(v.viewCount)} views',
                                  style: TextStyle(fontSize: 12, color: context.palette.textMuted),
                                ),
                                trailing: const Icon(XhareIcons.playCircle, size: 19, color: XhareColors.primary),
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => VideoWatchScreen(video: v)),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (showPosts) ...[
                          Text(
                            'POSTS',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: context.palette.textMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._posts.map(
                            (p) => Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              decoration: BoxDecoration(
                                color: context.palette.surface1,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: context.palette.border),
                                boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                              ),
                              child: ListTile(
                                leading: p.coverUrl != null && p.coverUrl!.isNotEmpty
                                    ? ClipRRect(
                                        borderRadius: BorderRadius.circular(8),
                                        child: XhareNetworkImage(imageUrl: p.coverUrl!, width: 52, height: 42),
                                      )
                                    : const Icon(XhareIcons.article, color: XhareColors.primary, size: 20),
                                title: Text(p.title,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                                subtitle: Text('@${p.author.username} \u00b7 ${p.category}',
                                    style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
                                trailing: Icon(XhareIcons.angleRight, size: 15, color: context.palette.textMuted),
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => PostDetailScreen(post: p)),
                                ),
                              ),
                            ),
                          ),
                        ],
                        if (showHashtags) ...[
                          Text(
                            'HASHTAGS',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: context.palette.textMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._hashtags.map(
                            (h) => Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              decoration: BoxDecoration(
                                color: context.palette.surface1,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: context.palette.border),
                                boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                              ),
                              child: ListTile(
                                leading: CircleAvatar(
                                  backgroundColor: context.palette.surface2,
                                  child: Icon(XhareIcons.atSign, size: 17, color: context.palette.accentInk),
                                ),
                                title: Text(
                                  '#${(h['name'] ?? h['slug'] ?? 'trending').toString()}',
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                                ),
                                subtitle: Text(
                                  '${formatCompactCount((h['postCount'] ?? h['post_count'] ?? 0) is num ? ((h['postCount'] ?? h['post_count'] ?? 0) as num).toInt() : 0)} posts',
                                  style: TextStyle(fontSize: 12, color: context.palette.textMuted),
                                ),
                                trailing: Icon(XhareIcons.angleRight, size: 15, color: context.palette.textMuted),
                                onTap: () {
                                  _ctrl.text = '#${(h['name'] ?? h['slug'] ?? '').toString()}';
                                  _runSearch(_ctrl.text);
                                },
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (showSounds) ...[
                          Text(
                            'SOUNDS',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: context.palette.textMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._sounds.map(
                            (s) => Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              decoration: BoxDecoration(
                                color: context.palette.surface1,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: context.palette.border),
                                boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                              ),
                              child: ListTile(
                                leading: CircleAvatar(
                                  backgroundColor: context.palette.surface2,
                                  child: Icon(XhareIcons.music, size: 17, color: context.palette.accentInk),
                                ),
                                title: Text(
                                  (s['title'] ?? s['name'] ?? 'XHARE Sound').toString(),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                                ),
                                subtitle: Text(
                                  (s['artist'] ?? s['creatorName'] ?? 'XHARE Creator').toString(),
                                  style: TextStyle(fontSize: 12, color: context.palette.textMuted),
                                ),
                                trailing: const Icon(XhareIcons.playCircle, size: 19, color: XhareColors.primary),
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => const MusicHubScreen()),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (!showPeople && !showComms && !showVideos && !showPosts && !showHashtags && !showSounds)
                          Padding(
                            padding: EdgeInsets.symmetric(vertical: 48),
                            child: Center(
                              child: Text('No results matched your search.',
                                  style: TextStyle(color: context.palette.textMuted)),
                            ),
                          ),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SearchFilterChip extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _SearchFilterChip({required this.label, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(right: 8, top: 5, bottom: 5),
        padding: const EdgeInsets.symmetric(horizontal: 15),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active ? XhareColors.primary : context.palette.surface1,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: active ? XhareColors.primary : context.palette.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w800,
            color: active ? XhareColors.onMedia : context.palette.textMuted,
          ),
        ),
      ),
    );
  }
}
