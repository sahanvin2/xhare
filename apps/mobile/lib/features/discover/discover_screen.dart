import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../posts/post_detail_screen.dart';

/// Unified Explore screen + modal Search overlay across People, Communities, Videos & Posts.
class DiscoverScreen extends StatefulWidget {
  const DiscoverScreen({super.key});

  @override
  State<DiscoverScreen> createState() => _DiscoverScreenState();
}

class _DiscoverScreenState extends State<DiscoverScreen> {
  final _repo = XhareRepository.instance;
  bool _loading = true;
  List<UnifiedFeedEntry> _trending = [];
  List<UnifiedFeedEntry> _popularVideos = [];
  List<XhareCommunity> _communities = [];
  List<XhareAuthor> _creators = [];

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
      final raw = await _repo.fetchExploreSections();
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
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
        children: [
          if (_creators.isNotEmpty) ...[
            const Text('Creators to Follow', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            const SizedBox(height: 10),
            SizedBox(
              height: 112,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: _creators.length,
                itemBuilder: (_, i) {
                  final c = _creators[i];
                  return Container(
                    width: 112,
                    margin: const EdgeInsets.only(right: 10),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.surface,
                      borderRadius: BorderRadius.circular(16),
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
                  );
                },
              ),
            ),
            const SizedBox(height: 20),
          ],

          if (_communities.isNotEmpty) ...[
            const Text('Recommended Communities', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            const SizedBox(height: 10),
            SizedBox(
              height: 120,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: _communities.length,
                itemBuilder: (_, i) {
                  final cm = _communities[i];
                  return Container(
                    width: 196,
                    margin: const EdgeInsets.only(right: 12),
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.surface,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: XhareColors.darkBorder),
                    ),
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Row(
                          children: [
                            XhareAvatar(
                              imageUrl: cm.displayAvatarUrl,
                              name: cm.name,
                              radius: 18,
                            ),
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
                  );
                },
              ),
            ),
            const SizedBox(height: 20),
          ],

          if (_popularVideos.isNotEmpty) ...[
            const Text('Popular Videos', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            const SizedBox(height: 10),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                childAspectRatio: 0.72,
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
              ),
              itemCount: _popularVideos.length.clamp(0, 8),
              itemBuilder: (_, i) {
                final v = _popularVideos[i].video;
                if (v == null) return const SizedBox.shrink();
                return GestureDetector(
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => XhareTheaterPlayerScreen(
                        videoUrl: v.videoUrl,
                        thumbUrl: v.thumbUrl,
                        title: v.title,
                      ),
                    ),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(14),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        if (v.thumbUrl.isNotEmpty)
                          XhareNetworkImage(imageUrl: v.thumbUrl, fit: BoxFit.cover)
                        else
                          Container(color: XhareColors.darkSurface2),
                        Container(
                          decoration: const BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.bottomCenter,
                              end: Alignment.topCenter,
                              colors: [Colors.black87, Colors.transparent],
                            ),
                          ),
                        ),
                        const Center(
                          child: Icon(XhareIcons.playCircle, color: Colors.white70, size: 32),
                        ),
                        Positioned(
                          left: 10,
                          right: 10,
                          bottom: 10,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                v.title,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12.5,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${formatCompactCount(v.viewCount)} views',
                                style: const TextStyle(color: Colors.white70, fontSize: 11),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
            const SizedBox(height: 20),
          ],

          if (_trending.isNotEmpty) ...[
            const Text('Trending Posts & Stories', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            const SizedBox(height: 10),
            ..._trending.where((e) => e.post != null).take(6).map((e) {
              final p = e.post!;
              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  title: Text(p.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                  subtitle: Text('@${p.author.username} \u00b7 ${p.category}'),
                  trailing: const Icon(XhareIcons.angleRight, size: 15),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => PostDetailScreen(post: p)),
                  ),
                ),
              );
            }),
          ],
        ],
      ),
    );
  }
}

/// Full-screen search overlay returning People, Communities, Videos, and Posts.
class SearchOverlayScreen extends StatefulWidget {
  const SearchOverlayScreen({super.key});

  @override
  State<SearchOverlayScreen> createState() => _SearchOverlayScreenState();
}

class _SearchOverlayScreenState extends State<SearchOverlayScreen> {
  final _repo = XhareRepository.instance;
  final _ctrl = TextEditingController();
  bool _loading = true;
  List<XhareAuthor> _users = [];
  List<XhareCommunity> _comms = [];
  List<XhareVideo> _videos = [];
  List<XharePost> _posts = [];

  @override
  void initState() {
    super.initState();
    _runSearch('');
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _runSearch(String q) async {
    setState(() => _loading = true);
    try {
      final raw = await _repo.searchAll(q);
      if (mounted) {
        setState(() {
          _users = (raw['users'] is List ? raw['users'] as List : const [])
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
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: TextField(
          controller: _ctrl,
          autofocus: true,
          onChanged: _runSearch,
          onSubmitted: _runSearch,
          decoration: InputDecoration(
            hintText: 'Search people, communities, videos, posts...',
            isDense: true,
            prefixIcon: const Icon(XhareIcons.search, size: 16),
            suffixIcon: _ctrl.text.isNotEmpty
                ? IconButton(
                    icon: const Icon(XhareIcons.cross, size: 14),
                    onPressed: () {
                      _ctrl.clear();
                      _runSearch('');
                    },
                  )
                : null,
          ),
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (_users.isNotEmpty) ...[
                  const Text('PEOPLE', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted)),
                  const SizedBox(height: 8),
                  ..._users.map(
                    (u) => ListTile(
                      leading: XhareAvatar(imageUrl: u.avatarUrl, name: u.displayName, verified: u.verified, radius: 19),
                      title: Text(u.displayName, style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('@${u.username}'),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                if (_comms.isNotEmpty) ...[
                  const Text('COMMUNITIES', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted)),
                  const SizedBox(height: 8),
                  ..._comms.map(
                    (c) => ListTile(
                      leading: XhareAvatar(imageUrl: c.displayAvatarUrl, name: c.name, radius: 19),
                      title: Text(c.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('r/${c.slug} \u00b7 ${c.memberCount} members'),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                if (_videos.isNotEmpty) ...[
                  const Text('VIDEOS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted)),
                  const SizedBox(height: 8),
                  ..._videos.map(
                    (v) => ListTile(
                      leading: ClipRRect(
                        borderRadius: BorderRadius.circular(8),
                        child: v.thumbUrl.isNotEmpty
                            ? XhareNetworkImage(imageUrl: v.thumbUrl, width: 52, height: 38, fit: BoxFit.cover)
                            : Container(width: 52, height: 38, color: XhareColors.darkSurface2),
                      ),
                      title: Text(v.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                      subtitle: Text('${v.author.displayName} \u00b7 ${formatCompactCount(v.viewCount)} views'),
                      trailing: const Icon(XhareIcons.playCircle, size: 17, color: XhareColors.primary),
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => XhareTheaterPlayerScreen(
                            videoUrl: v.videoUrl,
                            thumbUrl: v.thumbUrl,
                            title: v.title,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                if (_posts.isNotEmpty) ...[
                  const Text('POSTS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted)),
                  const SizedBox(height: 8),
                  ..._posts.map(
                    (p) => ListTile(
                      leading: const Icon(XhareIcons.article, color: XhareColors.primary, size: 19),
                      title: Text(p.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                      subtitle: Text('@${p.author.username} \u00b7 ${p.category}'),
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => PostDetailScreen(post: p)),
                      ),
                    ),
                  ),
                ],
              ],
            ),
    );
  }
}
