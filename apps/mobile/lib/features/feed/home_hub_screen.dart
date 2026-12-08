import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_native_bridge.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/video_platform_view_stub.dart'
    if (dart.library.js_interop) '../../widgets/video_platform_view_web.dart';
import '../../widgets/xhare_rich_article.dart';
import '../../widgets/xhare_widgets.dart';
import '../comments/comments_sheet.dart';
import '../communities/communities_screen.dart';
import '../posts/post_detail_screen.dart';
import '../posts/post_editor_sheet.dart';
import '../profile/public_profile_screen.dart';
import '../videos/video_watch_screen.dart';

enum HomeSection { following, all, videos, posts, community }

/// Mirrors MobileTopTabs (`Following | All | Videos | Posts | Community`) with
/// dedicated Bunny Stream HD Reels, Web-parity cards, live engagement counts,
/// inline Follow, direct download pills, and community workspaces.
class HomeHubScreen extends StatefulWidget {
  final ValueNotifier<HomeSection>? sectionController;
  final bool isActiveTab;
  const HomeHubScreen({super.key, this.sectionController, this.isActiveTab = true});

  @override
  State<HomeHubScreen> createState() => _HomeHubScreenState();
}

class _HomeHubScreenState extends State<HomeHubScreen> {
  final _repo = XhareRepository.instance;
  HomeSection _section = HomeSection.all;

  // All / Videos / Following
  bool _loadingFeed = true;
  bool _loadingReels = false;
  bool _loadingMoreAll = false;
  bool _loadingMoreReels = false;
  bool _loadingMoreFollowing = false;
  String? _allCursor;
  String? _allRequestId;
  bool _allHasMore = true;
  String? _reelsCursor;
  String? _reelsRequestId;
  bool _reelsHasMore = true;
  String? _followingCursor;
  bool _followingHasMore = false;
  List<UnifiedFeedEntry> _allItems = [];
  List<XhareVideo> _videoReels = [];
  List<UnifiedFeedEntry> _followingItems = [];
  List<XhareAuthor> _followedCreators = [];
  String _selectedFollowingCreatorId = '';
  int _activeVideoPage = 0;
  final PageController _reelsPageCtrl = PageController();
  // Reels player controls & clean mode
  final Map<String, XharePlayerHandle> _reelHandles = {};
  final Set<String> _followedIds = {};
  final Set<String> _expandedCaptions = {};
  final Set<String> _landscapeVideoIds = {};
  bool _reelsMuted = false;
  bool _reelsCleanMode = false;
  bool _guestPromptShown = false;

  // Posts tab
  bool _loadingPosts = false;
  List<XharePost> _posts = [];
  bool _postSearchOpen = false;
  final _postSearchCtrl = TextEditingController();

  bool _didInit = false;

  @override
  void initState() {
    super.initState();
    widget.sectionController?.addListener(_onExternalSection);
    _repo.feedRefresh.addListener(_onFeedRefresh);
  }

  void _onFeedRefresh() {
    if (!mounted) return;
    final fresh = _repo.recentUpload;
    if (fresh != null && fresh.videoUrl.isNotEmpty) {
      setState(() {
        _videoReels = _withRecentUpload(_videoReels);
        _activeVideoPage = 0;
      });
      if (_reelsPageCtrl.hasClients) {
        _reelsPageCtrl.jumpToPage(0);
      }
    }
    _loadVideoReels(showNewUpload: true);
    _loadForYou();
  }

  void _onExternalSection() {
    final target = widget.sectionController?.value;
    if (target != null && target != _section && mounted) {
      _selectSection(target);
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_didInit) return;
    _didInit = true;
    final state = XhareStateScope.of(context);
    if (state.autoFetch) {
      _loadForYou();
      _loadVideoReels();
    } else {
      _loadingFeed = false;
    }
  }

  @override
  void dispose() {
    widget.sectionController?.removeListener(_onExternalSection);
    _repo.feedRefresh.removeListener(_onFeedRefresh);
    _reelsPageCtrl.dispose();
    _postSearchCtrl.dispose();
    super.dispose();
  }

  XharePlayerHandle _handleFor(String videoId) {
    return _reelHandles.putIfAbsent(videoId, () => XharePlayerHandle());
  }

  Future<void> _loadForYou() async {
    setState(() {
      _loadingFeed = true;
      _loadingMoreAll = false;
    });
    try {
      final page = await _repo.fetchForYouFeedPage(format: 'all', limit: 28);
      if (mounted) {
        setState(() {
          _allItems = page.items;
          _allCursor = page.nextCursor;
          _allRequestId = page.requestId;
          _allHasMore = page.hasMore;
          _loadingFeed = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingFeed = false);
    }
  }

  Future<void> _loadMoreForYou() async {
    if (_loadingFeed || _loadingMoreAll || !_allHasMore || _allCursor == null) return;
    setState(() => _loadingMoreAll = true);
    try {
      final page = await _repo.fetchForYouFeedPage(
        format: 'all',
        limit: 28,
        cursor: _allCursor,
        requestId: _allRequestId,
      );
      if (!mounted) return;
      final seen = _allItems.map((e) => e.contentKey).toSet();
      final fresh = page.items.where((e) => e.contentKey.isEmpty || seen.add(e.contentKey)).toList();
      setState(() {
        if (fresh.isNotEmpty) {
          _allItems = [..._allItems, ...fresh];
        }
        _allCursor = page.nextCursor;
        _allRequestId = page.requestId ?? _allRequestId;
        _allHasMore = page.hasMore && page.nextCursor != null && fresh.isNotEmpty;
        _loadingMoreAll = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingMoreAll = false);
    }
  }

  /// Puts the creator's freshly uploaded video first until the ranked feed returns it.
  List<XhareVideo> _withRecentUpload(List<XhareVideo> vids) {
    final fresh = _repo.recentUpload;
    if (fresh == null || fresh.videoUrl.isEmpty) return vids;
    if (vids.any((v) => v.id == fresh.id)) return vids;
    return [fresh, ...vids];
  }

  Future<void> _loadVideoReels({bool showNewUpload = false}) async {
    setState(() {
      _loadingReels = true;
      _loadingMoreReels = false;
    });
    try {
      final page = await _repo.fetchForYouFeedPage(format: 'video', limit: 30);
      final vids = _withRecentUpload(
        page.items
            .where((e) => e.video != null && e.video!.videoUrl.isNotEmpty)
            .map((e) => e.video!)
            .toList(),
      );
      if (mounted) {
        setState(() {
          _videoReels = vids;
          _reelsCursor = page.nextCursor;
          _reelsRequestId = page.requestId;
          _reelsHasMore = page.hasMore;
          _loadingReels = false;
          if (showNewUpload) _activeVideoPage = 0;
        });
        if (showNewUpload && _reelsPageCtrl.hasClients) {
          _reelsPageCtrl.jumpToPage(0);
        }
        if (vids.isNotEmpty) {
          _repo.recordVideoView(vids.first.id);
          if (vids.length > 1) prefetchWebVideo(vids[1].videoUrl);
        }
      }
    } catch (_) {
      if (mounted) setState(() => _loadingReels = false);
    }
  }

  Future<void> _loadMoreVideoReels() async {
    if (_loadingReels || _loadingMoreReels || !_reelsHasMore || _reelsCursor == null) return;
    setState(() => _loadingMoreReels = true);
    try {
      final page = await _repo.fetchForYouFeedPage(
        format: 'video',
        limit: 30,
        cursor: _reelsCursor,
        requestId: _reelsRequestId,
      );
      if (!mounted) return;
      final seen = _videoReels.map((v) => v.id).toSet();
      final fresh = page.items
          .where((e) => e.video != null && e.video!.videoUrl.isNotEmpty && seen.add(e.video!.id))
          .map((e) => e.video!)
          .toList();
      setState(() {
        if (fresh.isNotEmpty) {
          _videoReels = [..._videoReels, ...fresh];
        }
        _reelsCursor = page.nextCursor;
        _reelsRequestId = page.requestId ?? _reelsRequestId;
        _reelsHasMore = page.hasMore && page.nextCursor != null && fresh.isNotEmpty;
        _loadingMoreReels = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingMoreReels = false);
    }
  }

  Future<void> _loadFollowing() async {
    setState(() {
      _loadingFeed = true;
      _loadingMoreFollowing = false;
    });
    try {
      final res = await _repo.fetchFollowingFeed(
        authorId: _selectedFollowingCreatorId.isNotEmpty ? _selectedFollowingCreatorId : null,
        limit: 24,
      );
      if (mounted) {
        setState(() {
          _followingItems = res.items;
          _followedCreators = res.followedCreators;
          _followingCursor = res.nextCursor;
          _followingHasMore = res.hasMore;
          for (final c in res.followedCreators) {
            _followedIds.add(c.id);
          }
          _loadingFeed = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingFeed = false);
    }
  }

  Future<void> _loadMoreFollowing() async {
    if (_loadingFeed || _loadingMoreFollowing || !_followingHasMore || _followingCursor == null) return;
    setState(() => _loadingMoreFollowing = true);
    try {
      final res = await _repo.fetchFollowingFeed(
        authorId: _selectedFollowingCreatorId.isNotEmpty ? _selectedFollowingCreatorId : null,
        cursor: _followingCursor,
        limit: 24,
      );
      if (!mounted) return;
      final seen = _followingItems.map((e) => e.contentKey).toSet();
      final fresh = res.items.where((e) => e.contentKey.isEmpty || seen.add(e.contentKey)).toList();
      setState(() {
        if (fresh.isNotEmpty) {
          _followingItems = [..._followingItems, ...fresh];
        }
        _followingCursor = res.nextCursor;
        _followingHasMore = res.hasMore && res.nextCursor != null && fresh.isNotEmpty;
        _loadingMoreFollowing = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingMoreFollowing = false);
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

  Future<void> _toggleFollowCreator(String authorId, String username) async {
    if (!await requireSignedIn(context)) return;
    if (!mounted || authorId.isEmpty) return;
    final isNowFollowing = !_followedIds.contains(authorId);
    setState(() {
      if (isNowFollowing) {
        _followedIds.add(authorId);
      } else {
        _followedIds.remove(authorId);
      }
    });
    try {
      await _repo.followUser(authorId, follow: isNowFollowing);
      if (mounted) {
        showXhareToast(context, isNowFollowing ? 'Following @$username' : 'Unfollowed @$username');
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          if (isNowFollowing) {
            _followedIds.remove(authorId);
          } else {
            _followedIds.add(authorId);
          }
        });
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  void _syncVideoUpdate(XhareVideo updated) {
    setState(() {
      final rIdx = _videoReels.indexWhere((v) => v.id == updated.id);
      if (rIdx != -1) _videoReels[rIdx] = updated;
      for (int i = 0; i < _allItems.length; i++) {
        if (_allItems[i].video?.id == updated.id) {
          _allItems[i] = UnifiedFeedEntry(
            contentKey: _allItems[i].contentKey,
            itemType: _allItems[i].itemType,
            reasonText: _allItems[i].reasonText,
            video: updated,
          );
        }
      }
      for (int i = 0; i < _followingItems.length; i++) {
        if (_followingItems[i].video?.id == updated.id) {
          _followingItems[i] = UnifiedFeedEntry(
            contentKey: _followingItems[i].contentKey,
            itemType: _followingItems[i].itemType,
            reasonText: _followingItems[i].reasonText,
            video: updated,
          );
        }
      }
    });
  }

  void _removeAuthorItems(String authorId) {
    setState(() {
      _allItems.removeWhere((e) => e.post?.authorId == authorId || e.video?.authorId == authorId);
      _followingItems.removeWhere((e) => e.post?.authorId == authorId || e.video?.authorId == authorId);
      _posts.removeWhere((p) => p.authorId == authorId);
      _videoReels.removeWhere((v) => v.authorId == authorId);
    });
  }

  @override
  void didUpdateWidget(covariant HomeHubScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isActiveTab && !widget.isActiveTab) {
      XhareVideoPlayerBox.pauseAllPlayers();
    }
  }

  void _selectSection(HomeSection next) {
    if (next != HomeSection.videos) {
      XhareVideoPlayerBox.pauseAllPlayers();
    }
    setState(() => _section = next);
    if (next == HomeSection.following && _followingItems.isEmpty) {
      _loadFollowing();
    } else if (next == HomeSection.videos && _videoReels.isEmpty) {
      _loadVideoReels();
    } else if (next == HomeSection.posts && _posts.isEmpty) {
      _loadPosts();
    }
  }

  void _maybePromptGuestLogin() {
    if (_guestPromptShown) return;
    final state = XhareStateScope.of(context);
    if (state.isLoggedIn) return;
    _guestPromptShown = true;
    showXhareAuthDialog(context);
  }

  @override
  Widget build(BuildContext context) {
    final isVideosMode = _section == HomeSection.videos;
    return ValueListenableBuilder<bool>(
      valueListenable: XhareNativeBridge.inPipMode,
      builder: (context, inPip, _) => Column(
        children: [
          if (!inPip)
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
      ),
    );
  }

  Widget _buildBody() {
    switch (_section) {
      case HomeSection.following:
        return _buildFollowingBody();
      case HomeSection.all:
        return _buildUnifiedList(
          _allItems,
          onRefresh: () async {
            await Future.wait([_loadForYou(), _loadVideoReels()]);
          },
          hasMore: _allHasMore && _allCursor != null,
          loadingMore: _loadingMoreAll,
          onLoadMore: _loadMoreForYou,
        );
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
              Icon(XhareIcons.users, size: 44, color: context.palette.textMuted),
              const SizedBox(height: 12),
              const Text(
                'Follow your favorite creators',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
              ),
              const SizedBox(height: 6),
              const Text(
                'Sign in to see HD videos, posts, and live broadcasts from creators you follow.',
                textAlign: TextAlign.center,
                style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 13),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () async {
                  final ok = await showXhareAuthDialog(context);
                  if (ok && mounted) _loadFollowing();
                },
                style: FilledButton.styleFrom(
                  backgroundColor: XhareColors.primary,
                  foregroundColor: Colors.white,
                  shape: const StadiumBorder(),
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                ),
                child: const Text('Log in / Sign up', style: TextStyle(fontWeight: FontWeight.w800)),
              ),
              const SizedBox(height: 8),
              TextButton(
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
          child: _buildUnifiedList(
            _followingItems,
            onRefresh: _loadFollowing,
            hasMore: _followingHasMore && _followingCursor != null,
            loadingMore: _loadingMoreFollowing,
            onLoadMore: _loadMoreFollowing,
          ),
        ),
      ],
    );
  }

  Widget _buildUnifiedList(
    List<UnifiedFeedEntry> items, {
    required Future<void> Function() onRefresh,
    bool hasMore = false,
    bool loadingMore = false,
    Future<void> Function()? onLoadMore,
  }) {
    if (_loadingFeed) {
      return const Center(child: CircularProgressIndicator());
    }
    if (items.isEmpty) {
      return RefreshIndicator(
        onRefresh: onRefresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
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
    final showFooter = hasMore || loadingMore;
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: NotificationListener<ScrollNotification>(
        onNotification: (notif) {
          if (notif.metrics.pixels > 2200 && !XhareStateScope.of(context).isLoggedIn && !_guestPromptShown) {
            _maybePromptGuestLogin();
          }
          if (onLoadMore != null &&
              hasMore &&
              !loadingMore &&
              notif.metrics.axis == Axis.vertical &&
              notif.metrics.extentAfter < 700) {
            onLoadMore();
          }
          return false;
        },
        child: ListView.separated(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
          itemCount: items.length + (showFooter ? 1 : 0),
          separatorBuilder: (_, idx) =>
              idx >= items.length - 1 ? const SizedBox(height: 12) : const Divider(height: 28),
          itemBuilder: (ctx, idx) {
            if (idx >= items.length) {
              return Padding(
                padding: const EdgeInsets.symmetric(vertical: 16),
                child: Center(
                  child: loadingMore
                      ? const SizedBox(
                          width: 24,
                          height: 24,
                          child: CircularProgressIndicator(
                            strokeWidth: 2.4,
                            color: XhareColors.primary,
                          ),
                        )
                      : OutlinedButton.icon(
                          onPressed: onLoadMore,
                          style: OutlinedButton.styleFrom(
                            shape: const StadiumBorder(),
                            side: BorderSide(color: context.palette.border),
                            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                          ),
                          icon: const Icon(XhareIcons.refresh, size: 14),
                          label: const Text(
                            'Load more',
                            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                          ),
                        ),
                ),
              );
            }
            final entry = items[idx];
            if (entry.post != null) {
              return _PostFeedCard(
                post: entry.post!,
                contentKey: entry.contentKey,
                reasonText: entry.reasonText,
                isFollowed: _followedIds.contains(entry.post!.authorId) || entry.post!.author.following,
                onToggleFollow: () => _toggleFollowCreator(entry.post!.authorId, entry.post!.author.username),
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
                onHideAuthor: () => _removeAuthorItems(entry.post!.authorId),
              );
            }
            if (entry.video != null) {
              return _VideoFeedCard(
                video: entry.video!,
                contentKey: entry.contentKey,
                reasonText: entry.reasonText,
                isFollowed: _followedIds.contains(entry.video!.authorId) || entry.video!.author.following,
                onToggleFollow: () => _toggleFollowCreator(entry.video!.authorId, entry.video!.author.username),
                onUpdated: _syncVideoUpdate,
                onHidden: () => setState(() => items.removeAt(idx)),
                onHideAuthor: () => _removeAuthorItems(entry.video!.authorId),
              );
            }
            if (entry.liveStream != null) {
              return _LiveStreamCard(live: entry.liveStream!);
            }
            return const SizedBox.shrink();
          },
        ),
      ),
    );
  }

  /// Fullscreen TikTok/Reels Video Stage matching Web Mobile Videos Tab:
  /// - Dedicated Bunny Stream HD videos (`format: 'video'`)
  /// - Top-left `● LIVE` pill, Top-right Mute + Rotate + Fullscreen controls
  /// - Right Action Rail: Avatar + Follow `+`, Like, Comment, Save, Gift, Share, `☰` Playback Options
  /// - Bottom-left creator `@username`, expandable caption (`more`), `Original sound — @creator`
  ///   lifted cleanly ABOVE the draggable timeline scrubber (ZERO overlap!)
  Widget _buildVerticalVideoReels() {
    final videos = _videoReels.isNotEmpty
        ? _videoReels
        : _allItems
            .where((e) => e.video != null && e.video!.videoUrl.isNotEmpty)
            .map((e) => e.video!)
            .toList();

    if (_loadingReels && videos.isEmpty) {
      return const ColoredBox(
        color: Colors.black,
        child: Center(child: CircularProgressIndicator()),
      );
    }
    if (videos.isEmpty) {
      return ColoredBox(
        color: Colors.black,
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('No videos loaded yet.', style: TextStyle(color: Colors.white70)),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: _loadVideoReels,
                icon: const Icon(XhareIcons.refresh, size: 15),
                label: const Text('Reload Videos'),
              ),
            ],
          ),
        ),
      );
    }

    return ColoredBox(
      color: Colors.black,
      child: RefreshIndicator(
        notificationPredicate: (n) =>
            _activeVideoPage == 0 && n.metrics.axis == Axis.vertical && n.depth == 0,
        onRefresh: () => _loadVideoReels(showNewUpload: true),
        child: PageView.builder(
          controller: _reelsPageCtrl,
          scrollDirection: Axis.vertical,
        itemCount: videos.length,
        onPageChanged: (i) {
          setState(() => _activeVideoPage = i);
          _repo.recordVideoView(videos[i].id);
          // Warm the next posters and HLS manifests so swiping starts immediately.
          for (final j in [i + 1, i + 2]) {
            if (j >= videos.length) continue;
            final thumb = videos[j].thumbUrl;
            if (thumb.isNotEmpty) {
              precacheImage(NetworkImage(thumb), context).catchError((_) {});
            }
            if (j == i + 1) prefetchWebVideo(videos[j].videoUrl);
          }
          if (_videoReels.isNotEmpty && i >= videos.length - 5) {
            _loadMoreVideoReels();
          }
          if (i >= 3 && !XhareStateScope.of(context).isLoggedIn && !_guestPromptShown) {
            _maybePromptGuestLogin();
          }
        },
        itemBuilder: (ctx, i) {
          final v = videos[i];
          final handle = _handleFor(v.id);
          final isLong = v.kind.toUpperCase() == 'LONG';
          final me = XhareStateScope.of(context).me;
          final isOwnVideo = me != null && me.id == v.authorId;
          final isFollowing = _followedIds.contains(v.authorId) || v.author.following;
          final captionExpanded = _expandedCaptions.contains(v.id);
          final captionBody = v.caption.trim().isNotEmpty ? v.caption.trim() : v.title;
          final inPip = XhareNativeBridge.inPipMode.value;
          final hideOverlay = _reelsCleanMode || inPip;
          final isAndroid = !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

          return Stack(
            fit: StackFit.expand,
            children: [
              XhareVideoPlayerBox(
                key: ValueKey('reel-${v.id}'),
                videoId: v.id,
                creatorId: v.authorId,
                videoUrl: v.videoUrl,
                qualityStreams: v.qualityStreams,
                thumbUrl: v.thumbUrl,
                title: v.title,
                durationMs: v.durationMs,
                viewCount: v.viewCount,
                autoPlay: widget.isActiveTab && _section == HomeSection.videos && i == _activeVideoPage,
                fit: BoxFit.contain,
                reelsMode: true,
                cleanMode: _reelsCleanMode,
                initialMuted: _reelsMuted,
                onCleanModeChanged: (val) => setState(() => _reelsCleanMode = val),
                onMuteChanged: (m) => setState(() => _reelsMuted = m),
                onLandscapeDetected: (isLand) {
                  if (isLand && !_landscapeVideoIds.contains(v.id) && mounted) {
                    setState(() => _landscapeVideoIds.add(v.id));
                  }
                },
                onDoubleTapLike: () async {
                  if (v.liked) return;
                  if (!await requireSignedIn(context)) return;
                  final optimistic = v.copyWith(
                    liked: true,
                    likeCount: (v.likeCount + 1).clamp(0, 9999999),
                  );
                  _syncVideoUpdate(optimistic);
                  try {
                    await _repo.toggleVideoLike(v.id);
                  } catch (e) {
                    _syncVideoUpdate(v);
                    if (mounted) showXhareToast(context, e.toString(), isError: true);
                  }
                },
                handle: handle,
              ),

              // Soft readability gradient that fades all the way to the bottom edge
              // (no hard-edged dark band above the dock).
              if (!hideOverlay)
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: IgnorePointer(
                    child: Container(
                      height: 240,
                      decoration: const BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.bottomCenter,
                          end: Alignment.topCenter,
                          stops: [0.0, 0.5, 1.0],
                          colors: [Color(0x73000000), Color(0x33000000), Color(0x00000000)],
                        ),
                      ),
                    ),
                  ),
                ),

              // Top Controls: Exit Clean (when cleanMode) + Top-Right Mute / PiP / Rotate / Fullscreen
              if (!inPip)
                Positioned(
                  top: 10,
                  left: 14,
                  right: 12,
                  child: Row(
                    children: [
                      if (_reelsCleanMode)
                        InkWell(
                          onTap: () => setState(() => _reelsCleanMode = false),
                          borderRadius: BorderRadius.circular(16),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                            decoration: BoxDecoration(
                              color: Colors.black54,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: Colors.white24),
                            ),
                            child: const Text('Exit Clean',
                                style: TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w700)),
                          ),
                        ),
                      const Spacer(),
                      _ReelTopButton(
                        icon: _reelsMuted ? XhareIcons.volumeMute : XhareIcons.volume,
                        tooltip: _reelsMuted ? 'Unmute' : 'Mute',
                        onTap: handle.toggleMute,
                      ),
                      if (isAndroid) ...[
                        const SizedBox(width: 8),
                        _ReelTopButton(
                          icon: Icons.picture_in_picture_alt_rounded,
                          tooltip: 'Mini player (PiP)',
                          onTap: handle.enterPip,
                        ),
                      ],
                      if (isLong || _landscapeVideoIds.contains(v.id)) ...[
                        const SizedBox(width: 8),
                        _ReelTopButton(
                          icon: XhareIcons.rotateRight,
                          tooltip: 'Rotate fullscreen',
                          onTap: handle.toggleRotate,
                        ),
                      ],
                      const SizedBox(width: 8),
                      _ReelTopButton(
                        icon: XhareIcons.expand,
                        tooltip: 'Watch Fullscreen',
                        onTap: () => handle.openTheater(),
                      ),
                    ],
                  ),
                ),

              // Bottom-Left Metadata — Lifted cleanly ABOVE the timeline scrubber (`bottom: 66`)
              if (!hideOverlay)
                Positioned(
                  left: 14,
                  right: 78,
                  bottom: 66,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      GestureDetector(
                        onTap: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => PublicProfileScreen(
                              usernameOrId: v.author.username,
                              initialAuthor: v.author,
                            ),
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '@${v.author.username}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w900,
                                fontSize: 15,
                                shadows: [Shadow(color: Colors.black, blurRadius: 6)],
                              ),
                            ),
                            if (v.author.verified) ...[
                              const SizedBox(width: 5),
                              const Icon(XhareIcons.badgeCheck, color: XhareColors.accent, size: 15),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: 5),
                      GestureDetector(
                        onTap: () {
                          setState(() {
                            if (captionExpanded) {
                              _expandedCaptions.remove(v.id);
                            } else {
                              _expandedCaptions.add(v.id);
                            }
                          });
                        },
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              captionBody,
                              maxLines: captionExpanded ? 6 : 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w600,
                                fontSize: 13.5,
                                height: 1.35,
                                shadows: [Shadow(color: Colors.black, blurRadius: 5)],
                              ),
                            ),
                            if (captionBody.length > 68)
                              Text(
                                captionExpanded ? 'less' : 'more',
                                style: const TextStyle(
                                  color: Colors.white70,
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12,
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: Colors.black.withValues(alpha: 0.52),
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: Colors.white24),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(XhareIcons.music, color: XhareColors.accent, size: 13),
                            const SizedBox(width: 6),
                            Flexible(
                              child: Text(
                                'Original sound — @${v.author.username}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),

              // Right Action Rail — Compact spacing so ALL 7 icons (Avatar, Like, Comment, Save, Gift, Share, ☰ Options) fit cleanly
              if (!hideOverlay)
                Positioned(
                  right: 10,
                  bottom: 14,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Stack(
                        clipBehavior: Clip.none,
                        alignment: Alignment.bottomCenter,
                        children: [
                          GestureDetector(
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => PublicProfileScreen(
                                  usernameOrId: v.author.username,
                                  initialAuthor: v.author,
                                ),
                              ),
                            ),
                            child: XhareAvatar(
                              imageUrl: v.author.avatarUrl,
                              name: v.author.displayName,
                              verified: v.author.verified,
                              ring: true,
                              radius: 20,
                            ),
                          ),
                          if (!isOwnVideo && !isFollowing)
                            Positioned(
                              bottom: -7,
                              child: GestureDetector(
                                onTap: () => _toggleFollowCreator(v.authorId, v.author.username),
                                child: Container(
                                  width: 19,
                                  height: 19,
                                  decoration: const BoxDecoration(
                                    color: XhareColors.primary,
                                    shape: BoxShape.circle,
                                  ),
                                  child: const Icon(XhareIcons.plus, color: Colors.white, size: 10),
                                ),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      _RailAction(
                        icon: v.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                        color: v.liked ? XhareColors.primary : Colors.white,
                        label: formatCompactCount(v.likeCount),
                        onTap: () async {
                          if (!await requireSignedIn(context)) return;
                          final next = !v.liked;
                          final optimistic = v.copyWith(
                            liked: next,
                            likeCount: (v.likeCount + (next ? 1 : -1)).clamp(0, 9999999),
                          );
                          _syncVideoUpdate(optimistic);
                          try {
                            await _repo.toggleVideoLike(v.id);
                          } catch (e) {
                            _syncVideoUpdate(v);
                            if (mounted) showXhareToast(context, e.toString(), isError: true);
                          }
                        },
                      ),
                      const SizedBox(height: 6),
                      _RailAction(
                        icon: XhareIcons.commentSolid,
                        color: Colors.white,
                        label: formatCompactCount(v.commentCount),
                        onTap: () async {
                          final nextCount = await showXhareCommentsSheet(
                            context,
                            title: v.title,
                            initialCount: v.commentCount,
                            isPost: false,
                            targetId: v.id,
                          );
                          if (nextCount != null && mounted) {
                            _syncVideoUpdate(v.copyWith(commentCount: nextCount));
                          }
                        },
                      ),
                      const SizedBox(height: 6),
                      _RailAction(
                        icon: v.saved ? XhareIcons.bookmarkSolid : XhareIcons.bookmark,
                        color: v.saved ? XhareColors.accent : Colors.white,
                        label: formatCompactCount(v.saveCount),
                        onTap: () async {
                          if (!await requireSignedIn(context)) return;
                          final next = !v.saved;
                          final optimistic = v.copyWith(
                            saved: next,
                            saveCount: (v.saveCount + (next ? 1 : -1)).clamp(0, 9999999),
                          );
                          _syncVideoUpdate(optimistic);
                          try {
                            await _repo.toggleVideoSave(v.id);
                          } catch (e) {
                            _syncVideoUpdate(v);
                            if (mounted) showXhareToast(context, e.toString(), isError: true);
                          }
                        },
                      ),
                      if (AppConfig.enableVirtualGifting) ...[
                        const SizedBox(height: 6),
                        _RailAction(
                          icon: XhareIcons.gift,
                          color: Colors.white,
                          label: 'Gift',
                          onTap: () => showXhareGiftSheet(
                            context,
                            recipient: v.author,
                            videoId: v.id,
                          ),
                        ),
                      ],
                      const SizedBox(height: 8),
                      _RailAction(
                        icon: XhareIcons.share,
                        color: Colors.white,
                        label: formatCompactCount(v.shareCount),
                        onTap: () => showXhareShareSheet(
                          context,
                          title: v.title,
                          url: xhareWebLink('/watch/${v.id}'),
                          heading: 'Share video',
                          videoId: v.id,
                          thumbUrl: v.thumbUrl,
                          authorName: v.author.displayName,
                          durationMs: v.durationMs,
                          onShared: () => _syncVideoUpdate(v.copyWith(shareCount: v.shareCount + 1)),
                        ),
                      ),
                      const SizedBox(height: 6),
                      _RailAction(
                        icon: XhareIcons.list,
                        color: Colors.white,
                        label: '',
                        onTap: handle.openOptions,
                      ),
                    ],
                  ),
                ),
            ],
          );
        },
      ),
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
                  foregroundColor: Colors.white,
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
                  child: _posts.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.fromLTRB(16, 80, 16, 96),
                          children: const [
                            Center(
                              child: Text(
                                'No posts published yet. Pull to refresh.',
                                style: TextStyle(color: XhareColors.darkTextMuted),
                              ),
                            ),
                          ],
                        )
                      : ListView.separated(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                    itemCount: _posts.length,
                    separatorBuilder: (_, _) => const Divider(height: 28),
                    itemBuilder: (ctx, i) => _PostFeedCard(
                      post: _posts[i],
                      contentKey: 'post:${_posts[i].id}',
                      isFollowed: _followedIds.contains(_posts[i].authorId) || _posts[i].author.following,
                      onToggleFollow: () =>
                          _toggleFollowCreator(_posts[i].authorId, _posts[i].author.username),
                      onUpdated: (p) => setState(() => _posts[i] = p),
                      onDeleted: () => setState(() => _posts.removeAt(i)),
                      onHideAuthor: () => _removeAuthorItems(_posts[i].authorId),
                    ),
                  ),
                ),
        ),
      ],
    );
  }

  Widget _buildCommunityTab() {
    return const CommunitiesHubWorkspace();
  }
}

class _ReelTopButton extends StatelessWidget {
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  const _ReelTopButton({required this.icon, required this.tooltip, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: Colors.black.withValues(alpha: 0.55),
            shape: BoxShape.circle,
          ),
          child: Icon(icon, color: Colors.white, size: 18),
        ),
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
            color: active ? XhareColors.primary : context.palette.textMuted,
          ),
        ),
      ),
    );
  }
}

class _PostFeedCard extends StatelessWidget {
  final XharePost post;
  final String contentKey;
  final String? reasonText;
  final bool isFollowed;
  final VoidCallback onToggleFollow;
  final ValueChanged<XharePost> onUpdated;
  final VoidCallback onDeleted;
  final VoidCallback onHideAuthor;

  const _PostFeedCard({
    required this.post,
    required this.contentKey,
    this.reasonText,
    required this.isFollowed,
    required this.onToggleFollow,
    required this.onUpdated,
    required this.onDeleted,
    required this.onHideAuthor,
  });

  @override
  Widget build(BuildContext context) {
    final appState = XhareStateScope.of(context);
    final isSelf = appState.me != null && appState.me!.id == post.authorId;
    final isOwner = appState.me != null &&
        (isSelf || appState.me!.role == 'SUPER_ADMIN' || appState.me!.role == 'ADMIN');
    final excerpt = stripFormattingForExcerpt(post.body, maxLen: 180);
    final shareLink = xhareWebLink('/posts/${post.id}');

    return InkWell(
      onTap: () async {
        final result = await Navigator.of(context).push<Object?>(
          MaterialPageRoute(builder: (_) => PostDetailScreen(post: post)),
        );
        if (result == true) {
          onDeleted();
        } else if (result is XharePost) {
          onUpdated(result);
        }
      },
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              GestureDetector(
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => PublicProfileScreen(
                      usernameOrId: post.author.username,
                      initialAuthor: post.author,
                    ),
                  ),
                ),
                child: XhareAvatar(
                  imageUrl: post.author.avatarUrl,
                  name: post.author.displayName,
                  verified: post.author.verified,
                  radius: 17,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: GestureDetector(
                            onTap: () => Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => PublicProfileScreen(
                                  usernameOrId: post.author.username,
                                  initialAuthor: post.author,
                                ),
                              ),
                            ),
                            child: Text(
                              post.author.displayName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                            ),
                          ),
                        ),
                        if (!isSelf) ...[
                          const Text(' \u00b7 ', style: TextStyle(color: XhareColors.darkTextMuted)),
                          InkWell(
                            onTap: onToggleFollow,
                            child: Text(
                              isFollowed ? 'Following' : 'Follow',
                              style: TextStyle(
                                color: isFollowed ? XhareColors.darkTextMuted : XhareColors.primary,
                                fontWeight: FontWeight.w800,
                                fontSize: 12.5,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    Text(
                      '@${post.author.username} \u00b7 ${formatRelativeTime(post.createdAt)}${reasonText != null && reasonText!.isNotEmpty ? ' \u00b7 $reasonText' : ''}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                    ),
                  ],
                ),
              ),
              XharePostOverflowButton(
                shareUrl: shareLink,
                shareTitle: post.title,
                contentKey: contentKey,
                targetId: post.id,
                targetType: 'post',
                authorId: post.authorId,
                authorUsername: post.author.username,
                reasonText: reasonText,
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
                onHideItem: onDeleted,
                onMuteAuthor: onHideAuthor,
                onBlockAuthor: onHideAuthor,
              ),
            ],
          ),
          const SizedBox(height: 8),
          GestureDetector(
            onTap: post.communityId != null && post.communityId!.isNotEmpty
                ? () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => CommunitiesScreen(
                          initialCommunityId: post.communityId!,
                        ),
                      ),
                    )
                : null,
            child: Container(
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
          ),
          const SizedBox(height: 8),
          Text(
            post.title,
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, height: 1.25),
          ),
          if (post.requiresAuth) ...[
            const SizedBox(height: 6),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: const [
                Icon(XhareIcons.lock, size: 12, color: XhareColors.accent),
                SizedBox(width: 4),
                Text(
                  'Sign in to read',
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w700,
                    color: XhareColors.accent,
                  ),
                ),
              ],
            ),
          ],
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
                        videoId: post.videoId,
                        videoUrl: post.videoUrl!,
                        thumbUrl: post.videoPosterUrl ?? post.coverUrl ?? '',
                        title: post.videoTitle ?? post.title,
                        autoPlay: false,
                        onDoubleTapLike: () async {
                          if (post.liked) return;
                          if (!await requireSignedIn(context)) return;
                          onUpdated(post.copyWith(
                            liked: true,
                            likeCount: (post.likeCount + 1).clamp(0, 999999),
                          ));
                          try {
                            await XhareRepository.instance.togglePostLike(post.id);
                          } catch (e) {
                            onUpdated(post);
                            if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                          }
                        },
                      )
                    : XhareNetworkImage(imageUrl: post.coverUrl!, fit: BoxFit.cover),
              ),
            ),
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
                  url: shareLink,
                  heading: 'Share post',
                  postId: post.id,
                  thumbUrl: post.coverUrl ?? '',
                  authorName: post.author.displayName,
                  onShared: () => onUpdated(post.copyWith(shareCount: post.shareCount + 1)),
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
  final String contentKey;
  final String? reasonText;
  final bool isFollowed;
  final VoidCallback onToggleFollow;
  final ValueChanged<XhareVideo> onUpdated;
  final VoidCallback onHidden;
  final VoidCallback onHideAuthor;

  const _VideoFeedCard({
    required this.video,
    required this.contentKey,
    this.reasonText,
    required this.isFollowed,
    required this.onToggleFollow,
    required this.onUpdated,
    required this.onHidden,
    required this.onHideAuthor,
  });

  @override
  Widget build(BuildContext context) {
    final appState = XhareStateScope.of(context);
    final isSelf = appState.me != null && appState.me!.id == video.authorId;
    final isOwner = appState.me != null &&
        (isSelf || appState.me!.role == 'SUPER_ADMIN' || appState.me!.role == 'ADMIN');
    final shareLink = xhareWebLink('/watch/${video.id}');

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            GestureDetector(
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => PublicProfileScreen(
                    usernameOrId: video.author.username,
                    initialAuthor: video.author,
                  ),
                ),
              ),
              child: XhareAvatar(
                imageUrl: video.author.avatarUrl,
                name: video.author.displayName,
                verified: video.author.verified,
                radius: 17,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: GestureDetector(
                          onTap: () => Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => PublicProfileScreen(
                                usernameOrId: video.author.username,
                                initialAuthor: video.author,
                              ),
                            ),
                          ),
                          child: Text(
                            video.author.displayName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                          ),
                        ),
                      ),
                      if (!isSelf) ...[
                        const Text(' \u00b7 ', style: TextStyle(color: XhareColors.darkTextMuted)),
                        InkWell(
                          onTap: onToggleFollow,
                          child: Text(
                            isFollowed ? 'Following' : 'Follow',
                            style: TextStyle(
                              color: isFollowed ? XhareColors.darkTextMuted : XhareColors.primary,
                              fontWeight: FontWeight.w800,
                              fontSize: 12.5,
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                  Text(
                    '@${video.author.username} \u00b7 ${formatRelativeTime(video.publishedAt)}${reasonText != null && reasonText!.isNotEmpty ? ' \u00b7 $reasonText' : ''}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                  ),
                ],
              ),
            ),
            XharePostOverflowButton(
              shareUrl: shareLink,
              shareTitle: video.title,
              contentKey: contentKey,
              targetId: video.id,
              targetType: 'video',
              authorId: video.authorId,
              authorUsername: video.author.username,
              reasonText: reasonText,
              isOwner: isOwner,
              onDelete: isOwner
                  ? () async {
                      try {
                        await XhareRepository.instance.deleteVideo(video.id);
                        onHidden();
                      } catch (e) {
                        if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                      }
                    }
                  : null,
              onHideItem: onHidden,
              onMuteAuthor: onHideAuthor,
              onBlockAuthor: onHideAuthor,
            ),
          ],
        ),
        const SizedBox(height: 8),
        GestureDetector(
          onTap: () async {
            final updated = await Navigator.of(context).push<XhareVideo>(
              MaterialPageRoute(builder: (_) => VideoWatchScreen(video: video)),
            );
            if (updated != null) onUpdated(updated);
          },
          child: Text(video.title,
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, height: 1.25)),
        ),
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
          child: ColoredBox(
            color: Colors.black,
            child: AspectRatio(
              aspectRatio: video.kind.toUpperCase() == 'LONG' ? 16 / 9 : 4 / 5,
              child: XhareVideoPlayerBox(
                videoId: video.id,
                creatorId: video.authorId,
                videoUrl: video.videoUrl,
                qualityStreams: video.qualityStreams,
                thumbUrl: video.thumbUrl,
                title: video.title,
                durationMs: video.durationMs,
                viewCount: video.viewCount,
                fit: BoxFit.contain,
                autoPlay: false,
                onDoubleTapLike: () async {
                  if (video.liked) return;
                  if (!await requireSignedIn(context)) return;
                  onUpdated(video.copyWith(
                    liked: true,
                    likeCount: (video.likeCount + 1).clamp(0, 999999),
                  ));
                  try {
                    await XhareRepository.instance.toggleVideoLike(video.id);
                  } catch (e) {
                    onUpdated(video);
                    if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                  }
                },
              ),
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
            const SizedBox(width: 16),
            _InlineMetric(
              icon: XhareIcons.comment,
              label: formatCompactCount(video.commentCount),
              onTap: () async {
                final nextCount = await showXhareCommentsSheet(
                  context,
                  title: video.title,
                  initialCount: video.commentCount,
                  isPost: false,
                  targetId: video.id,
                );
                if (nextCount != null) {
                  onUpdated(video.copyWith(commentCount: nextCount));
                }
              },
            ),
            const SizedBox(width: 16),
            _InlineMetric(
              icon: video.saved ? XhareIcons.bookmarkSolid : XhareIcons.bookmark,
              color: video.saved ? XhareColors.accent : XhareColors.darkTextMuted,
              label: formatCompactCount(video.saveCount),
              onTap: () async {
                if (!await requireSignedIn(context)) return;
                final next = !video.saved;
                onUpdated(video.copyWith(
                  saved: next,
                  saveCount: (video.saveCount + (next ? 1 : -1)).clamp(0, 999999),
                ));
                try {
                  await XhareRepository.instance.toggleVideoSave(video.id);
                } catch (e) {
                  onUpdated(video);
                  if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                }
              },
            ),
            if (AppConfig.enableVirtualGifting) ...[
              const SizedBox(width: 16),
              _InlineMetric(
                icon: XhareIcons.gift,
                color: XhareColors.warning,
                label: 'Gift',
                onTap: () => showXhareGiftSheet(
                  context,
                  recipient: video.author,
                  videoId: video.id,
                ),
              ),
            ],
            const Spacer(),
            _InlineMetric(
              icon: XhareIcons.share,
              label: formatCompactCount(video.shareCount),
              onTap: () => showXhareShareSheet(
                context,
                title: video.title,
                url: shareLink,
                heading: 'Share video',
                videoId: video.id,
                thumbUrl: video.thumbUrl,
                authorName: video.author.displayName,
                durationMs: video.durationMs,
                onShared: () => onUpdated(video.copyWith(shareCount: video.shareCount + 1)),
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
            padding: const EdgeInsets.all(7.5),
            decoration: BoxDecoration(
              color: Colors.black.withValues(alpha: 0.50),
              shape: BoxShape.circle,
            ),
            child: Icon(icon, color: color, size: 20),
          ),
          if (label.isNotEmpty) ...[
            const SizedBox(height: 2),
            Text(
              label,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 11,
                fontWeight: FontWeight.w800,
                shadows: [Shadow(color: Colors.black, blurRadius: 4)],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
