import 'package:material_ui/material_ui.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../comments/comments_sheet.dart';
import '../posts/post_detail_screen.dart';
import '../posts/post_editor_sheet.dart';

enum HomeSection { following, all, videos, posts, community }

/// Mirrors MobileTopTabs (`Following | All | Videos | Posts | Community`) with
/// Bunny Stream HLS playback, editorial post stream, and community workspaces.
class HomeHubScreen extends StatefulWidget {
  const HomeHubScreen({super.key});

  @override
  State<HomeHubScreen> createState() => _HomeHubScreenState();
}

class _HomeHubScreenState extends State<HomeHubScreen> {
  final _repo = XhareRepository.instance;
  HomeSection _section = HomeSection.all;

  // All / Videos / Following
  bool _loadingFeed = true;
  List<UnifiedFeedEntry> _allItems = [];
  List<UnifiedFeedEntry> _followingItems = [];
  List<XhareAuthor> _followedCreators = [];
  String _selectedFollowingCreatorId = '';
  int _activeVideoPage = 0;

  // Posts tab
  bool _loadingPosts = false;
  List<XharePost> _posts = [];
  bool _postSearchOpen = false;
  final _postSearchCtrl = TextEditingController();

  // Community tab
  bool _loadingComm = false;
  List<XhareCommunity> _communities = [];
  XhareCommunity? _activeCommunity;
  List<XharePost> _commPosts = [];
  List<Map<String, dynamic>> _commChat = [];
  int _commSubTab = 0; // 0 Feed, 1 Guidance, 2 Chat
  bool _sendingCommChat = false;
  final _commChatCtrl = TextEditingController();

  bool _didInit = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_didInit) return;
    _didInit = true;
    final state = XhareStateScope.of(context);
    if (state.autoFetch) {
      _loadForYou();
    } else {
      _loadingFeed = false;
    }
  }

  @override
  void dispose() {
    _postSearchCtrl.dispose();
    _commChatCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadForYou() async {
    setState(() => _loadingFeed = true);
    try {
      final list = await _repo.fetchForYouFeed(format: 'all', limit: 20);
      if (mounted) {
        setState(() {
          _allItems = list;
          _loadingFeed = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingFeed = false);
    }
  }

  Future<void> _loadFollowing() async {
    setState(() => _loadingFeed = true);
    try {
      final res = await _repo.fetchFollowingFeed(
        authorId: _selectedFollowingCreatorId.isNotEmpty
            ? _selectedFollowingCreatorId
            : null,
      );
      if (mounted) {
        setState(() {
          _followingItems = res.items;
          _followedCreators = res.followedCreators;
          _loadingFeed = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingFeed = false);
    }
  }

  Future<void> _loadPosts() async {
    setState(() => _loadingPosts = true);
    try {
      final list = await _repo.fetchPosts(query: _postSearchCtrl.text);
      if (mounted) {
        setState(() {
          _posts = list;
          _loadingPosts = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingPosts = false);
    }
  }

  Future<void> _loadCommunities() async {
    setState(() => _loadingComm = true);
    try {
      final list = await _repo.fetchCommunities();
      if (mounted) {
        final selected = _activeCommunity != null
            ? list.firstWhere(
                (c) => c.id == _activeCommunity!.id,
                orElse: () => list.isNotEmpty
                    ? list.first
                    : const XhareCommunity(id: '', slug: '', name: ''),
              )
            : (list.isNotEmpty ? list.first : null);
        setState(() {
          _communities = list;
          _activeCommunity = (selected != null && selected.id.isNotEmpty) ? selected : null;
          _loadingComm = false;
        });
        if (_activeCommunity != null) {
          _loadCommunityWorkspace(_activeCommunity!.id);
        }
      }
    } catch (_) {
      if (mounted) setState(() => _loadingComm = false);
    }
  }

  Future<void> _loadCommunityWorkspace(String communityId) async {
    try {
      final results = await Future.wait([
        _repo.fetchCommunityPosts(communityId),
        _repo.fetchCommunityChat(communityId),
      ]);
      if (mounted) {
        setState(() {
          _commPosts = results[0] as List<XharePost>;
          _commChat = results[1] as List<Map<String, dynamic>>;
        });
      }
    } catch (_) {}
  }

  Future<void> _sendCommunityChat() async {
    if (_activeCommunity == null || _sendingCommChat) return;
    if (!await requireSignedIn(context)) return;
    final txt = _commChatCtrl.text.trim();
    if (txt.isEmpty) return;
    setState(() => _sendingCommChat = true);
    try {
      await _repo.sendCommunityChat(_activeCommunity!.id, txt);
      if (mounted) {
        _commChatCtrl.clear();
        await _loadCommunityWorkspace(_activeCommunity!.id);
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _sendingCommChat = false);
    }
  }

  void _selectSection(HomeSection next) {
    setState(() => _section = next);
    if (next == HomeSection.following && _followingItems.isEmpty) {
      _loadFollowing();
    } else if (next == HomeSection.posts && _posts.isEmpty) {
      _loadPosts();
    } else if (next == HomeSection.community && _communities.isEmpty) {
      _loadCommunities();
    }
  }

  @override
  Widget build(BuildContext context) {
    final isVideosMode = _section == HomeSection.videos;
    return Column(
      children: [
        Container(
          color: isVideosMode ? Colors.black : Theme.of(context).scaffoldBackgroundColor,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _SectionTab(
                  label: 'Following',
                  active: _section == HomeSection.following,
                  onTap: () => _selectSection(HomeSection.following),
                ),
                _SectionTab(
                  label: 'All',
                  active: _section == HomeSection.all,
                  onTap: () => _selectSection(HomeSection.all),
                ),
                _SectionTab(
                  label: 'Videos',
                  active: _section == HomeSection.videos,
                  onTap: () => _selectSection(HomeSection.videos),
                ),
                _SectionTab(
                  label: 'Posts',
                  active: _section == HomeSection.posts,
                  onTap: () => _selectSection(HomeSection.posts),
                ),
                _SectionTab(
                  label: 'Community',
                  active: _section == HomeSection.community,
                  onTap: () => _selectSection(HomeSection.community),
                ),
              ],
            ),
          ),
        ),
        Expanded(child: _buildBody()),
      ],
    );
  }

  Widget _buildBody() {
    switch (_section) {
      case HomeSection.following:
        return _buildFollowingBody();
      case HomeSection.all:
        return _buildUnifiedList(_allItems, onRefresh: _loadForYou);
      case HomeSection.videos:
        return _buildVerticalVideoReels();
      case HomeSection.posts:
        return _buildPostsTab();
      case HomeSection.community:
        return _buildCommunityTab();
    }
  }

  Widget _buildFollowingBody() {
    final appState = XhareStateScope.of(context);
    if (!appState.isLoggedIn) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(XhareIcons.users, size: 42, color: XhareColors.primary),
              const SizedBox(height: 12),
              const Text(
                'Follow your favorite creators',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 6),
              const Text(
                'Sign in from the Profile tab to see videos, posts, and live broadcasts from creators you follow.',
                textAlign: TextAlign.center,
                style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 13),
              ),
              const SizedBox(height: 16),
              OutlinedButton(
                onPressed: () => _selectSection(HomeSection.all),
                child: const Text('Browse All Feed'),
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      children: [
        if (_followedCreators.isNotEmpty)
          SizedBox(
            height: 82,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              children: [
                GestureDetector(
                  onTap: () {
                    setState(() => _selectedFollowingCreatorId = '');
                    _loadFollowing();
                  },
                  child: Padding(
                    padding: const EdgeInsets.only(right: 12),
                    child: Column(
                      children: [
                        Container(
                          width: 46,
                          height: 46,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: _selectedFollowingCreatorId.isEmpty
                                ? XhareColors.primary
                                : XhareColors.darkSurface2,
                            border: Border.all(color: XhareColors.primary),
                          ),
                          child: const Text('All',
                              style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
                        ),
                        const SizedBox(height: 4),
                        const Text('All', style: TextStyle(fontSize: 11)),
                      ],
                    ),
                  ),
                ),
                ..._followedCreators.map((c) {
                  final selected = _selectedFollowingCreatorId == c.id;
                  return GestureDetector(
                    onTap: () {
                      setState(() => _selectedFollowingCreatorId = selected ? '' : c.id);
                      _loadFollowing();
                    },
                    child: Padding(
                      padding: const EdgeInsets.only(right: 12),
                      child: SizedBox(
                        width: 56,
                        child: Column(
                          children: [
                            XhareAvatar(
                              imageUrl: c.avatarUrl,
                              name: c.displayName,
                              radius: 23,
                              ring: selected,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              c.displayName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11,
                                color: selected ? XhareColors.primary : null,
                                fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                }),
              ],
            ),
          ),
        Expanded(
          child: _buildUnifiedList(_followingItems, onRefresh: _loadFollowing),
        ),
      ],
    );
  }

  Widget _buildUnifiedList(
    List<UnifiedFeedEntry> items, {
    required Future<void> Function() onRefresh,
  }) {
    if (_loadingFeed) {
      return const Center(child: CircularProgressIndicator());
    }
    if (items.isEmpty) {
      return RefreshIndicator(
        onRefresh: onRefresh,
        child: ListView(
          children: const [
            SizedBox(height: 120),
            Center(
              child: Text(
                'No items found right now. Pull to refresh.',
                style: TextStyle(color: XhareColors.darkTextMuted),
              ),
            ),
          ],
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
        itemCount: items.length,
        separatorBuilder: (_, _) => const Divider(height: 28),
        itemBuilder: (ctx, idx) {
          final entry = items[idx];
          if (entry.post != null) {
            return _PostFeedCard(
              post: entry.post!,
              reasonText: entry.reasonText,
              onUpdated: (p) {
                setState(() {
                  items[idx] = UnifiedFeedEntry(
                    contentKey: entry.contentKey,
                    itemType: entry.itemType,
                    reasonText: entry.reasonText,
                    post: p,
                  );
                });
              },
              onDeleted: () => setState(() => items.removeAt(idx)),
            );
          }
          if (entry.video != null) {
            return _VideoFeedCard(
              video: entry.video!,
              reasonText: entry.reasonText,
              onUpdated: (v) {
                setState(() {
                  items[idx] = UnifiedFeedEntry(
                    contentKey: entry.contentKey,
                    itemType: entry.itemType,
                    reasonText: entry.reasonText,
                    video: v,
                  );
                });
              },
            );
          }
          if (entry.liveStream != null) {
            return _LiveStreamCard(live: entry.liveStream!);
          }
          return const SizedBox.shrink();
        },
      ),
    );
  }

  Widget _buildVerticalVideoReels() {
    final videos = _allItems
        .where((e) => e.video != null && e.video!.videoUrl.isNotEmpty)
        .map((e) => e.video!)
        .toList();
    if (_loadingFeed) {
      return const ColoredBox(
        color: Colors.black,
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (videos.isEmpty) {
      return const ColoredBox(
        color: Colors.black,
        child: Center(
          child: Text('No videos available yet.', style: TextStyle(color: Colors.white70)),
        ),
      );
    }
    return ColoredBox(
      color: Colors.black,
      child: PageView.builder(
        scrollDirection: Axis.vertical,
        itemCount: videos.length,
        onPageChanged: (i) {
          setState(() => _activeVideoPage = i);
          _repo.recordVideoView(videos[i].id);
        },
        itemBuilder: (ctx, i) {
          final v = videos[i];
          return Stack(
            fit: StackFit.expand,
            children: [
              XhareVideoPlayerBox(
                videoUrl: v.videoUrl,
                thumbUrl: v.thumbUrl,
                title: v.title,
                durationMs: v.durationMs,
                autoPlay: i == _activeVideoPage,
              ),
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: IgnorePointer(
                  child: Container(
                    height: 220,
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.bottomCenter,
                        end: Alignment.topCenter,
                        colors: [Colors.black87, Colors.transparent],
                      ),
                    ),
                  ),
                ),
              ),
              Positioned(
                left: 16,
                right: 84,
                bottom: 24,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(
                          '@${v.author.username}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w800,
                            fontSize: 15,
                          ),
                        ),
                        if (v.author.verified) ...[
                          const SizedBox(width: 4),
                          const Icon(XhareIcons.badgeCheck, color: XhareColors.accent, size: 15),
                        ],
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      v.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w700,
                        fontSize: 14.5,
                      ),
                    ),
                    if (v.caption.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        v.caption,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.white70, fontSize: 13),
                      ),
                    ],
                  ],
                ),
              ),
              Positioned(
                right: 12,
                bottom: 28,
                child: Column(
                  children: [
                    XhareAvatar(
                      imageUrl: v.author.avatarUrl,
                      name: v.author.displayName,
                      verified: v.author.verified,
                      ring: true,
                      radius: 22,
                    ),
                    const SizedBox(height: 18),
                    _RailAction(
                      icon: v.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                      color: v.liked ? XhareColors.primary : Colors.white,
                      label: formatCompactCount(v.likeCount),
                      onTap: () async {
                        if (!await requireSignedIn(context)) return;
                        final idx = _allItems.indexWhere((e) => e.video?.id == v.id);
                        if (idx == -1) return;
                        final prev = _allItems[idx];
                        final next = !v.liked;
                        setState(() {
                          _allItems[idx] = UnifiedFeedEntry(
                            contentKey: prev.contentKey,
                            itemType: prev.itemType,
                            video: v.copyWith(
                              liked: next,
                              likeCount: (v.likeCount + (next ? 1 : -1)).clamp(0, 999999),
                            ),
                          );
                        });
                        try {
                          await _repo.toggleVideoLike(v.id);
                        } catch (e) {
                          if (mounted) {
                            setState(() => _allItems[idx] = prev);
                            showXhareToast(context, e.toString(), isError: true);
                          }
                        }
                      },
                    ),
                    const SizedBox(height: 14),
                    _RailAction(
                      icon: XhareIcons.commentSolid,
                      color: Colors.white,
                      label: formatCompactCount(v.commentCount),
                      onTap: () => showXhareCommentsSheet(
                        context,
                        title: v.title,
                        initialCount: v.commentCount,
                        isPost: false,
                        targetId: v.id,
                      ),
                    ),
                    const SizedBox(height: 14),
                    _RailAction(
                      icon: v.saved ? XhareIcons.bookmarkSolid : XhareIcons.bookmark,
                      color: v.saved ? XhareColors.accent : Colors.white,
                      label: formatCompactCount(v.saveCount),
                      onTap: () async {
                        if (!await requireSignedIn(context)) return;
                        final idx = _allItems.indexWhere((e) => e.video?.id == v.id);
                        if (idx == -1) return;
                        final prev = _allItems[idx];
                        final next = !v.saved;
                        setState(() {
                          _allItems[idx] = UnifiedFeedEntry(
                            contentKey: prev.contentKey,
                            itemType: prev.itemType,
                            video: v.copyWith(
                              saved: next,
                              saveCount: (v.saveCount + (next ? 1 : -1)).clamp(0, 999999),
                            ),
                          );
                        });
                        try {
                          await _repo.toggleVideoSave(v.id);
                        } catch (e) {
                          if (mounted) {
                            setState(() => _allItems[idx] = prev);
                            showXhareToast(context, e.toString(), isError: true);
                          }
                        }
                      },
                    ),
                    const SizedBox(height: 14),
                    _RailAction(
                      icon: XhareIcons.share,
                      color: Colors.white,
                      label: 'Share',
                      onTap: () => showXhareShareSheet(
                        context,
                        title: v.title,
                        url: 'https://xhare.cc/watch/${v.id}',
                      ),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildPostsTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 8),
          child: Row(
            children: [
              InkWell(
                onTap: () => setState(() => _postSearchOpen = !_postSearchOpen),
                borderRadius: BorderRadius.circular(20),
                child: Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: _postSearchOpen
                        ? XhareColors.primary.withValues(alpha: 0.16)
                        : XhareColors.darkSurface2,
                    border: Border.all(color: XhareColors.darkBorder),
                  ),
                  child: Icon(
                    XhareIcons.search,
                    size: 17,
                    color: _postSearchOpen ? XhareColors.primary : null,
                  ),
                ),
              ),
              if (_postSearchOpen) ...[
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _postSearchCtrl,
                    onSubmitted: (_) => _loadPosts(),
                    onChanged: (_) => _loadPosts(),
                    decoration: const InputDecoration(
                      hintText: 'Search posts...',
                      isDense: true,
                      contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    ),
                  ),
                ),
              ] else
                const Spacer(),
              const SizedBox(width: 8),
              FilledButton.icon(
                onPressed: () async {
                  if (!await requireSignedIn(context)) return;
                  if (!mounted) return;
                  final created = await showPostEditorSheet(context);
                  if (created != null) {
                    setState(() => _posts = [created, ..._posts]);
                  }
                },
                icon: const Icon(XhareIcons.plus, size: 14),
                label: const Text('Create Post', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                style: FilledButton.styleFrom(
                  backgroundColor: XhareColors.primary,
                  shape: const StadiumBorder(),
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: _loadingPosts
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: _loadPosts,
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                    itemCount: _posts.length,
                    separatorBuilder: (_, _) => const Divider(height: 28),
                    itemBuilder: (ctx, i) => _PostFeedCard(
                      post: _posts[i],
                      onUpdated: (p) => setState(() => _posts[i] = p),
                      onDeleted: () => setState(() => _posts.removeAt(i)),
                    ),
                  ),
                ),
        ),
      ],
    );
  }

  Widget _buildCommunityTab() {
    if (_loadingComm) {
      return const Center(child: CircularProgressIndicator());
    }
    return RefreshIndicator(
      onRefresh: _loadCommunities,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
        children: [
          if (_communities.isNotEmpty)
            SizedBox(
              height: 88,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                itemCount: _communities.length,
                itemBuilder: (_, i) {
                  final c = _communities[i];
                  final selected = _activeCommunity?.id == c.id;
                  return GestureDetector(
                    onTap: () {
                      setState(() => _activeCommunity = c);
                      _loadCommunityWorkspace(c.id);
                    },
                    child: Padding(
                      padding: const EdgeInsets.only(right: 14),
                      child: SizedBox(
                        width: 68,
                        child: Column(
                          children: [
                            XhareAvatar(
                              imageUrl: c.displayAvatarUrl,
                              name: c.name,
                              radius: 26,
                              ring: selected,
                            ),
                            const SizedBox(height: 5),
                            Text(
                              c.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: selected ? FontWeight.w800 : FontWeight.w500,
                                color: selected ? XhareColors.primary : null,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          if (_activeCommunity != null) ...[
            Card(
              clipBehavior: Clip.antiAlias,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    height: 110,
                    width: double.infinity,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        if (_activeCommunity!.bannerUrl.isNotEmpty)
                          XhareNetworkImage(
                            imageUrl: _activeCommunity!.bannerUrl,
                            fit: BoxFit.cover,
                          )
                        else
                          Container(color: XhareColors.darkSurface2),
                        Container(color: Colors.black.withValues(alpha: 0.42)),
                        Positioned(
                          left: 14,
                          bottom: 12,
                          right: 14,
                          child: Row(
                            children: [
                              XhareAvatar(
                                imageUrl: _activeCommunity!.displayAvatarUrl,
                                name: _activeCommunity!.name,
                                radius: 22,
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      _activeCommunity!.name,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 16,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                    Text(
                                      'r/${_activeCommunity!.slug} \u00b7 ${_activeCommunity!.memberCount} members',
                                      style: const TextStyle(color: Colors.white70, fontSize: 11.5),
                                    ),
                                  ],
                                ),
                              ),
                              FilledButton(
                                onPressed: () async {
                                  if (!await requireSignedIn(context)) return;
                                  try {
                                    final joined =
                                        await _repo.toggleJoinCommunity(_activeCommunity!.id);
                                    if (!mounted) return;
                                    showXhareToast(
                                      context,
                                      joined
                                          ? 'Joined ${_activeCommunity!.name}'
                                          : 'Left ${_activeCommunity!.name}',
                                    );
                                    _loadCommunities();
                                  } catch (e) {
                                    if (mounted) showXhareToast(context, e.toString(), isError: true);
                                  }
                                },
                                style: FilledButton.styleFrom(
                                  backgroundColor: _activeCommunity!.joined
                                      ? XhareColors.darkSurface2
                                      : XhareColors.primary,
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                                  shape: const StadiumBorder(),
                                ),
                                child: Text(
                                  _activeCommunity!.joined ? 'Joined' : 'Join',
                                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    child: Row(
                      children: [
                        _MiniChipTab(
                          label: 'Feed (${_commPosts.length})',
                          active: _commSubTab == 0,
                          onTap: () => setState(() => _commSubTab = 0),
                        ),
                        const SizedBox(width: 8),
                        _MiniChipTab(
                          label: 'Guidance',
                          active: _commSubTab == 1,
                          onTap: () => setState(() => _commSubTab = 1),
                        ),
                        const SizedBox(width: 8),
                        _MiniChipTab(
                          label: 'Live Chat (${_commChat.length})',
                          active: _commSubTab == 2,
                          onTap: () => setState(() => _commSubTab = 2),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            if (_commSubTab == 0)
              ..._commPosts.map(
                (p) => Padding(
                  padding: const EdgeInsets.only(bottom: 18),
                  child: _PostFeedCard(
                    post: p,
                    onUpdated: (_) => _loadCommunityWorkspace(_activeCommunity!.id),
                    onDeleted: () => _loadCommunityWorkspace(_activeCommunity!.id),
                  ),
                ),
              )
            else if (_commSubTab == 1)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'COMMUNITY GUIDELINES',
                        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.darkTextMuted),
                      ),
                      const SizedBox(height: 8),
                      Text(_activeCommunity!.description, style: const TextStyle(fontSize: 14)),
                      const Divider(height: 22),
                      ..._activeCommunity!.rules.asMap().entries.map(
                            (e) => Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('${e.key + 1}  ',
                                      style: const TextStyle(
                                          color: XhareColors.primary, fontWeight: FontWeight.w800)),
                                  Expanded(child: Text(e.value)),
                                ],
                              ),
                            ),
                          ),
                    ],
                  ),
                ),
              )
            else ...[
              if (_commChat.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 20),
                  child: Center(
                    child: Text('No live chat messages yet. Say hello!',
                        style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 13)),
                  ),
                ),
              ..._commChat.map((m) {
                final sender = m['sender'] is Map
                    ? Map<String, dynamic>.from(m['sender'] as Map)
                    : null;
                final displayName = (sender?['displayName'] ??
                        m['authorDisplayName'] ??
                        sender?['username'] ??
                        'Member')
                    .toString();
                final rawAvatar = (sender?['avatarUrl'] ?? m['authorAvatarUrl'] ?? '').toString();
                final avatarUrl = AppConfig.resolveMediaUrl(rawAvatar);
                final verified = sender?['verified'] == true;
                return ListTile(
                  dense: true,
                  leading: XhareAvatar(
                    imageUrl: avatarUrl,
                    name: displayName,
                    verified: verified,
                    radius: 16,
                  ),
                  title: Text(
                    displayName,
                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  subtitle: Text((m['body'] ?? '').toString()),
                );
              }),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _commChatCtrl,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _sendCommunityChat(),
                      decoration: const InputDecoration(hintText: 'Message community...', isDense: true),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filled(
                    onPressed: _sendingCommChat ? null : _sendCommunityChat,
                    style: IconButton.styleFrom(backgroundColor: XhareColors.primary),
                    icon: _sendingCommChat
                        ? const SizedBox(
                            width: 15,
                            height: 15,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(XhareIcons.paperPlane, size: 17, color: Colors.white),
                  ),
                ],
              ),
            ],
          ],
        ],
      ),
    );
  }
}

class _SectionTab extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _SectionTab({required this.label, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(right: 18),
        padding: const EdgeInsets.only(bottom: 5, top: 4),
        decoration: BoxDecoration(
          border: Border(
            bottom: BorderSide(
              color: active ? XhareColors.primary : Colors.transparent,
              width: 2.2,
            ),
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 13.5,
            fontWeight: FontWeight.w800,
            color: active ? Colors.white : XhareColors.darkTextMuted,
          ),
        ),
      ),
    );
  }
}

class _MiniChipTab extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _MiniChipTab({required this.label, required this.active, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: active ? XhareColors.primary : XhareColors.darkSurface2,
          borderRadius: BorderRadius.circular(18),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: active ? Colors.white : XhareColors.darkTextMuted,
          ),
        ),
      ),
    );
  }
}

class _PostFeedCard extends StatelessWidget {
  final XharePost post;
  final String? reasonText;
  final ValueChanged<XharePost> onUpdated;
  final VoidCallback onDeleted;

  const _PostFeedCard({
    required this.post,
    this.reasonText,
    required this.onUpdated,
    required this.onDeleted,
  });

  @override
  Widget build(BuildContext context) {
    final appState = XhareStateScope.of(context);
    final isOwner = appState.me != null &&
        (appState.me!.id == post.authorId ||
            appState.me!.role == 'SUPER_ADMIN' ||
            appState.me!.role == 'ADMIN');
    final preview = post.body.replaceAll(RegExp(r'<[^>]*>'), '').trim();
    final excerpt = preview.length > 180 ? '${preview.substring(0, 180)}...' : preview;

    return InkWell(
      onTap: () async {
        final deleted = await Navigator.of(context).push<bool>(
          MaterialPageRoute(builder: (_) => PostDetailScreen(post: post)),
        );
        if (deleted == true) onDeleted();
      },
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              XhareAvatar(
                imageUrl: post.author.avatarUrl,
                name: post.author.displayName,
                verified: post.author.verified,
                radius: 17,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      post.author.displayName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                    ),
                    Text(
                      '@${post.author.username} \u00b7 ${formatRelativeTime(post.createdAt)}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                    ),
                  ],
                ),
              ),
              XharePostOverflowButton(
                shareUrl: 'https://xhare.cc/posts/${post.id}',
                shareTitle: post.title,
                isOwner: isOwner,
                onEdit: isOwner
                    ? () async {
                        final updated = await showPostEditorSheet(context, existing: post);
                        if (updated != null) onUpdated(updated);
                      }
                    : null,
                onDelete: isOwner
                    ? () async {
                        try {
                          await XhareRepository.instance.deletePost(post.id);
                          onDeleted();
                        } catch (e) {
                          if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                        }
                      }
                    : null,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
            decoration: BoxDecoration(
              color: XhareColors.accent.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Text(
              post.communitySlug != null ? 'r/${post.communitySlug}' : post.category,
              style: const TextStyle(
                color: XhareColors.accent,
                fontSize: 11,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            post.title,
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, height: 1.25),
          ),
          if (excerpt.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text.rich(
              TextSpan(
                text: '$excerpt ',
                style: const TextStyle(fontSize: 14, color: XhareColors.darkTextMuted, height: 1.45),
                children: const [
                  TextSpan(
                    text: 'Read more',
                    style: TextStyle(color: XhareColors.primary, fontWeight: FontWeight.w800),
                  ),
                ],
              ),
            ),
          ],
          if ((post.videoUrl != null && post.videoUrl!.isNotEmpty) ||
              (post.coverUrl != null && post.coverUrl!.isNotEmpty)) ...[
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: post.videoUrl != null && post.videoUrl!.isNotEmpty
                    ? XhareVideoPlayerBox(
                        videoUrl: post.videoUrl!,
                        thumbUrl: post.videoPosterUrl ?? post.coverUrl ?? '',
                        title: post.videoTitle ?? post.title,
                        autoPlay: false,
                      )
                    : XhareNetworkImage(
                        imageUrl: post.coverUrl!,
                        fit: BoxFit.cover,
                      ),
              ),
            ),
            if (post.videoUrl != null && post.videoUrl!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  const Icon(XhareIcons.playCircle, size: 15, color: XhareColors.primary),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      post.videoTitle ?? 'XHARE Adaptive Stream',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => XhareTheaterPlayerScreen(
                          videoUrl: post.videoUrl!,
                          thumbUrl: post.videoPosterUrl ?? post.coverUrl ?? '',
                          title: post.videoTitle ?? post.title,
                        ),
                      ),
                    ),
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      minimumSize: Size.zero,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    icon: const Icon(XhareIcons.expand, size: 13, color: XhareColors.accent),
                    label: const Text('Theater',
                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: XhareColors.accent)),
                  ),
                ],
              ),
            ],
          ],
          const SizedBox(height: 10),
          Row(
            children: [
              _InlineMetric(
                icon: post.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                color: post.liked ? XhareColors.primary : XhareColors.darkTextMuted,
                label: formatCompactCount(post.likeCount),
                onTap: () async {
                  if (!await requireSignedIn(context)) return;
                  final next = !post.liked;
                  onUpdated(post.copyWith(
                    liked: next,
                    likeCount: (post.likeCount + (next ? 1 : -1)).clamp(0, 999999),
                  ));
                  try {
                    await XhareRepository.instance.togglePostLike(post.id);
                  } catch (e) {
                    onUpdated(post);
                    if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                  }
                },
              ),
              const SizedBox(width: 18),
              _InlineMetric(
                icon: XhareIcons.comment,
                label: formatCompactCount(post.commentCount),
                onTap: () async {
                  final nextCount = await showXhareCommentsSheet(
                    context,
                    title: post.title,
                    initialCount: post.commentCount,
                    isPost: true,
                    targetId: post.id,
                  );
                  if (nextCount != null) {
                    onUpdated(post.copyWith(commentCount: nextCount));
                  }
                },
              ),
              const SizedBox(width: 18),
              _InlineMetric(
                icon: post.saved ? XhareIcons.bookmarkSolid : XhareIcons.bookmark,
                color: post.saved ? XhareColors.accent : XhareColors.darkTextMuted,
                label: formatCompactCount(post.saveCount),
                onTap: () async {
                  if (!await requireSignedIn(context)) return;
                  final next = !post.saved;
                  onUpdated(post.copyWith(
                    saved: next,
                    saveCount: (post.saveCount + (next ? 1 : -1)).clamp(0, 999999),
                  ));
                  try {
                    await XhareRepository.instance.togglePostSave(post.id);
                  } catch (e) {
                    onUpdated(post);
                    if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                  }
                },
              ),
              const SizedBox(width: 18),
              _InlineMetric(
                icon: XhareIcons.share,
                label: formatCompactCount(post.shareCount),
                onTap: () => showXhareShareSheet(
                  context,
                  title: post.title,
                  url: 'https://xhare.cc/posts/${post.id}',
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _VideoFeedCard extends StatelessWidget {
  final XhareVideo video;
  final String? reasonText;
  final ValueChanged<XhareVideo> onUpdated;

  const _VideoFeedCard({
    required this.video,
    this.reasonText,
    required this.onUpdated,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            XhareAvatar(
              imageUrl: video.author.avatarUrl,
              name: video.author.displayName,
              verified: video.author.verified,
              radius: 17,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(video.author.displayName,
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                  Text(
                    '@${video.author.username} \u00b7 ${formatRelativeTime(video.publishedAt)}',
                    style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                  ),
                ],
              ),
            ),
            XharePostOverflowButton(
              shareUrl: 'https://xhare.cc/watch/${video.id}',
              shareTitle: video.title,
              isOwner: false,
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(video.title,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, height: 1.25)),
        if (video.caption.isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            video.caption,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 13.5, color: XhareColors.darkTextMuted),
          ),
        ],
        const SizedBox(height: 10),
        ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: AspectRatio(
            aspectRatio: video.kind == 'LONG' ? 16 / 9 : 4 / 5,
            child: XhareVideoPlayerBox(
              videoUrl: video.videoUrl,
              thumbUrl: video.thumbUrl,
              title: video.title,
              durationMs: video.durationMs,
              autoPlay: false,
            ),
          ),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            _InlineMetric(
              icon: video.liked ? XhareIcons.heartSolid : XhareIcons.heart,
              color: video.liked ? XhareColors.primary : XhareColors.darkTextMuted,
              label: formatCompactCount(video.likeCount),
              onTap: () async {
                if (!await requireSignedIn(context)) return;
                final next = !video.liked;
                onUpdated(video.copyWith(
                  liked: next,
                  likeCount: (video.likeCount + (next ? 1 : -1)).clamp(0, 999999),
                ));
                try {
                  await XhareRepository.instance.toggleVideoLike(video.id);
                } catch (e) {
                  onUpdated(video);
                  if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                }
              },
            ),
            const SizedBox(width: 18),
            _InlineMetric(
              icon: XhareIcons.comment,
              label: formatCompactCount(video.commentCount),
              onTap: () => showXhareCommentsSheet(
                context,
                title: video.title,
                initialCount: video.commentCount,
                isPost: false,
                targetId: video.id,
              ),
            ),
            const SizedBox(width: 18),
            _InlineMetric(
              icon: XhareIcons.eye,
              label: formatCompactCount(video.viewCount),
              onTap: () {},
            ),
            const SizedBox(width: 18),
            _InlineMetric(
              icon: XhareIcons.share,
              label: formatCompactCount(video.shareCount),
              onTap: () => showXhareShareSheet(
                context,
                title: video.title,
                url: 'https://xhare.cc/watch/${video.id}',
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _LiveStreamCard extends StatelessWidget {
  final XhareLiveStream live;

  const _LiveStreamCard({required this.live});

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Stack(
            children: [
              AspectRatio(
                aspectRatio: 16 / 9,
                child: live.thumbUrl != null && live.thumbUrl!.isNotEmpty
                    ? XhareNetworkImage(imageUrl: live.thumbUrl!, fit: BoxFit.cover)
                    : Container(color: XhareColors.darkSurface2),
              ),
              Positioned(
                top: 10,
                left: 10,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: live.status == 'LIVE' ? XhareColors.primary : Colors.black87,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(
                    live.status == 'LIVE'
                        ? 'LIVE \u00b7 ${formatCompactCount(live.viewerCount)}'
                        : 'SCHEDULED',
                    style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800),
                  ),
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                XhareAvatar(
                  imageUrl: live.author.avatarUrl,
                  name: live.author.displayName,
                  verified: live.author.verified,
                  radius: 17,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(live.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5)),
                      Text('@${live.author.username}',
                          style: const TextStyle(color: XhareColors.darkTextMuted, fontSize: 12)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _InlineMetric extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color? color;
  final VoidCallback onTap;

  const _InlineMetric({
    required this.icon,
    required this.label,
    this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = color ?? XhareColors.darkTextMuted;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 16, color: c),
            const SizedBox(width: 5),
            Text(label, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: c)),
          ],
        ),
      ),
    );
  }
}

class _RailAction extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String label;
  final VoidCallback onTap;

  const _RailAction({
    required this.icon,
    required this.color,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.black.withValues(alpha: 0.45),
              shape: BoxShape.circle,
            ),
            child: Icon(icon, color: color, size: 22),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              shadows: [Shadow(color: Colors.black87, blurRadius: 4)],
            ),
          ),
        ],
      ),
    );
  }
}
