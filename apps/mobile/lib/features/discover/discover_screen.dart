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
import 'bazaar_screen.dart';

/// Super-Interactive Discover Super-Hub:
/// 6 Flaticon Hub Launchers (Games, Music, Communities, Videos, Posts, Bazaar)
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
      ]);
      final raw = results[0] as Map<String, dynamic>;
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
        () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CommunitiesScreen())),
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
        'Bazaar',
        'assets/logos/hub_bazaar.webp',
        const [Color(0xFFF59E0B), Color(0xFFEF4444)],
        () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const BazaarScreen())),
      ),
      (
        'Live',
        'assets/logos/hub_videos.webp',
        const [Color(0xFFFE2C55), Color(0xFFEC4899)],
        () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const LiveStreamsScreen())),
      ),
    ];

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 96),
        children: [
          // Clean Discover Header (duplicate search pill removed — top navbar already has Search!)
          const Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Discover XHARE', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w900)),
              SizedBox(height: 2),
              Text('Games, music, communities, videos & posts',
                  style: TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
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
                    ClipRRect(
                      borderRadius: BorderRadius.circular(20),
                      child: Image.asset(h.$2, width: 76, height: 76, fit: BoxFit.cover),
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
          const SizedBox(height: 20),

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
                  child: const Text('All 9 Games →', style: TextStyle(color: XhareColors.accent, fontSize: 12, fontWeight: FontWeight.w800)),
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
                const Icon(XhareIcons.headphones, size: 16, color: XhareColors.accent),
                const SizedBox(width: 7),
                const Text('Trending Free Music', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                const Spacer(),
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const MusicHubScreen()),
                  ),
                  child: const Text('Open Music →', style: TextStyle(color: XhareColors.accent, fontSize: 12, fontWeight: FontWeight.w800)),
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
                        color: const Color(0xFF111118),
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: XhareColors.darkBorder),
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
                              style: const TextStyle(fontSize: 10.5, color: XhareColors.darkTextMuted)),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 20),
          ],

          if (_popularVideos.isNotEmpty) ...[
            Row(
              children: [
                const Text('Videos For You', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                const Spacer(),
                TextButton(
                  onPressed: () => widget.onNavigateHomeSection?.call(HomeSection.videos),
                  child: const Text('Watch Reels →', style: TextStyle(color: XhareColors.accent, fontSize: 12, fontWeight: FontWeight.w800)),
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
              itemCount: _popularVideos.length.clamp(0, 6),
              itemBuilder: (_, i) {
                final v = _popularVideos[i].video;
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

          if (_trending.isNotEmpty) ...[
            Row(
              children: [
                const Text('Trending Posts & Stories', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
                const Spacer(),
                TextButton(
                  onPressed: () => widget.onNavigateHomeSection?.call(HomeSection.posts),
                  child: const Text('All Posts →', style: TextStyle(color: XhareColors.accent, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            ..._trending.where((e) => e.post != null).take(5).map((e) {
              final p = e.post!;
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                decoration: BoxDecoration(
                  color: const Color(0xFF111118),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: XhareColors.darkBorder),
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
                      style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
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
                  child: const Text('Explore →', style: TextStyle(color: XhareColors.accent, fontSize: 12, fontWeight: FontWeight.w800)),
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
                    onTap: () => widget.onNavigateHomeSection?.call(HomeSection.community),
                    child: Container(
                      width: 205,
                      margin: const EdgeInsets.only(right: 12),
                      decoration: BoxDecoration(
                        color: Theme.of(context).colorScheme.surface,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: XhareColors.darkBorder),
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
                            style: const TextStyle(color: XhareColors.accent, fontSize: 11.5, fontWeight: FontWeight.w700),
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
                        color: Theme.of(context).colorScheme.surface,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: XhareColors.darkBorder),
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
                            style: const TextStyle(fontSize: 10.5, color: XhareColors.darkTextMuted),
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

    return Scaffold(
      backgroundColor: Colors.black,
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
                        color: const Color(0xFF16161B),
                        border: Border.all(color: const Color(0xFF2B2B33)),
                      ),
                      child: const Icon(XhareIcons.angleLeft, size: 17, color: Colors.white),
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
                      style: const TextStyle(fontSize: 14, color: Colors.white),
                      decoration: InputDecoration(
                        hintText: 'Search people, communities, videos...',
                        hintStyle: const TextStyle(color: XhareColors.darkTextMuted, fontSize: 13.5),
                        isDense: true,
                        filled: true,
                        fillColor: _isFocused ? const Color(0xFF14141A) : const Color(0xFF101014),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                        prefixIcon: Icon(
                          XhareIcons.search,
                          size: 16,
                          color: _isFocused ? XhareColors.primary : XhareColors.darkTextMuted,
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
                          borderSide: const BorderSide(color: Color(0xFF2B2B33), width: 1.2),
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
                        color: _isFocused ? XhareColors.primary : const Color(0xFF16161B),
                        borderRadius: BorderRadius.circular(22),
                        border: Border.all(
                          color: _isFocused ? XhareColors.primary : const Color(0xFF2B2B33),
                        ),
                      ),
                      child: const Text('Go',
                          style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: Colors.white)),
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
                    label: 'All',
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
                            style: const TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: XhareColors.darkTextMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Container(
                            decoration: BoxDecoration(
                              color: const Color(0xFF101014),
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: const Color(0xFF23232A)),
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
                                          style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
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
                                      const Divider(height: 1, color: Color(0xFF23232A)),
                                  ],
                                );
                              }).toList(),
                            ),
                          ),
                          const SizedBox(height: 18),
                        ],
                        if (showComms) ...[
                          const Text(
                            'COMMUNITIES',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: XhareColors.darkTextMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._comms.map(
                            (c) => Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              decoration: BoxDecoration(
                                color: const Color(0xFF101014),
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(color: const Color(0xFF23232A)),
                              ),
                              child: ListTile(
                                leading: XhareAvatar(imageUrl: c.displayAvatarUrl, name: c.name, radius: 20),
                                title: Text(c.name, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                                subtitle: Text(
                                  'r/${c.slug} \u00b7 ${c.memberCount} members',
                                  style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted),
                                ),
                                trailing: const Icon(XhareIcons.angleRight, size: 15, color: XhareColors.darkTextMuted),
                                onTap: () async {
                                  if (!await requireSignedIn(context)) return;
                                  try {
                                    final joined = await _repo.toggleJoinCommunity(c.id);
                                    if (context.mounted) {
                                      showXhareToast(context, joined ? 'Joined ${c.name}' : 'Left ${c.name}');
                                    }
                                  } catch (e) {
                                    if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                                  }
                                },
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (showVideos) ...[
                          const Text(
                            'VIDEOS',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: XhareColors.darkTextMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._videos.map(
                            (v) => Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              decoration: BoxDecoration(
                                color: const Color(0xFF101014),
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(color: const Color(0xFF23232A)),
                              ),
                              child: ListTile(
                                contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                leading: ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: v.thumbUrl.isNotEmpty
                                      ? XhareNetworkImage(imageUrl: v.thumbUrl, width: 66, height: 48, fit: BoxFit.cover)
                                      : Container(width: 66, height: 48, color: XhareColors.darkSurface2),
                                ),
                                title: Text(
                                  v.title,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                                ),
                                subtitle: Text(
                                  '${v.author.displayName} \u00b7 ${formatCompactCount(v.viewCount)} views',
                                  style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted),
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
                          const Text(
                            'POSTS',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.6,
                              color: XhareColors.darkTextMuted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._posts.map(
                            (p) => Container(
                              margin: const EdgeInsets.only(bottom: 10),
                              decoration: BoxDecoration(
                                color: const Color(0xFF101014),
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(color: const Color(0xFF23232A)),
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
                                    style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
                                trailing: const Icon(XhareIcons.angleRight, size: 15, color: XhareColors.darkTextMuted),
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => PostDetailScreen(post: p)),
                                ),
                              ),
                            ),
                          ),
                        ],
                        if (!showPeople && !showComms && !showVideos && !showPosts)
                          const Padding(
                            padding: EdgeInsets.symmetric(vertical: 48),
                            child: Center(
                              child: Text('No results matched your search.',
                                  style: TextStyle(color: XhareColors.darkTextMuted)),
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
          color: active ? XhareColors.primary : const Color(0xFF1A1A20),
          borderRadius: BorderRadius.circular(22),
          border: Border.all(
            color: active ? XhareColors.primary : const Color(0xFF2A2A32),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w800,
            color: active ? Colors.white : Colors.white70,
          ),
        ),
      ),
    );
  }
}
