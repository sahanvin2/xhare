import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../messages/messages_screen.dart';
import '../posts/post_detail_screen.dart';
import '../videos/video_watch_screen.dart';

/// Public Creator Profile Screen redesigned to match Web Image 11 & 12:
/// - Rounded profile card with tall top gradient/banner overlapping the circular avatar
/// - Videos, Long videos, Posts, Playlists, and Pinned tabs
/// - Pure black duration + view count badges on video grid cards
/// - Tapping any video opens full `VideoWatchScreen`
class PublicProfileScreen extends StatefulWidget {
  final String usernameOrId;
  final XhareAuthor? initialAuthor;

  const PublicProfileScreen({
    super.key,
    required this.usernameOrId,
    this.initialAuthor,
  });

  @override
  State<PublicProfileScreen> createState() => _PublicProfileScreenState();
}

class _PublicProfileScreenState extends State<PublicProfileScreen> with SingleTickerProviderStateMixin {
  final _repo = XhareRepository.instance;
  late final TabController _tabs;
  XhareUser? _profile;
  List<XhareVideo> _videos = [];
  List<XharePost> _posts = [];
  List<XharePlaylist> _playlists = [];
  bool _loading = true;
  bool _following = false;
  int _followerCount = 0;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 5, vsync: this);
    _following = widget.initialAuthor?.following ?? false;
    _followerCount = widget.initialAuthor?.followerCount ?? 0;
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final user = await _repo.fetchPublicProfile(widget.usernameOrId);
      final results = await Future.wait([
        _repo.fetchUserVideos(user.id).catchError((_) => <XhareVideo>[]),
        _repo.fetchPosts(authorId: user.id).catchError((_) => <XharePost>[]),
        _repo.fetchUserPlaylists(user.id).catchError((_) => <XharePlaylist>[]),
      ]);
      if (mounted) {
        setState(() {
          _profile = user;
          _following = user.isFollowing;
          _followerCount = user.followerCount;
          _videos = results[0] as List<XhareVideo>;
          _posts = results[1] as List<XharePost>;
          _playlists = results[2] as List<XharePlaylist>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _toggleFollow() async {
    if (!await requireSignedIn(context)) return;
    final targetId = _profile?.id ?? widget.initialAuthor?.id ?? '';
    if (targetId.isEmpty) return;
    final next = !_following;
    setState(() {
      _following = next;
      _followerCount = (_followerCount + (next ? 1 : -1)).clamp(0, 99999999);
    });
    try {
      await _repo.followUser(targetId, follow: next);
    } catch (e) {
      if (mounted) {
        setState(() {
          _following = !next;
          _followerCount = (_followerCount + (next ? -1 : 1)).clamp(0, 99999999);
        });
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _startChat() async {
    if (!await requireSignedIn(context)) return;
    if (!mounted) return;
    final me = XhareStateScope.of(context).me;
    final targetId = _profile?.id ?? widget.initialAuthor?.id ?? '';
    if (me == null || targetId.isEmpty || me.id == targetId) return;
    try {
      final conv = await _repo.createConversation(targetId, me.id);
      if (mounted) {
        Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => DirectChatScreen(conversation: conv)),
        );
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Widget _buildVideoGrid(List<XhareVideo> list, String emptyMsg) {
    if (list.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(emptyMsg, style: const TextStyle(color: XhareColors.darkTextMuted)),
        ),
      );
    }
    return GridView.builder(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 40),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        crossAxisSpacing: 8,
        mainAxisSpacing: 8,
        childAspectRatio: 0.72,
      ),
      itemCount: list.length,
      itemBuilder: (_, i) {
        final v = list[i];
        return XhareVideoGridCard(
          video: v,
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => VideoWatchScreen(video: v)),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final me = XhareStateScope.of(context).me;
    final name = _profile?.displayName ?? widget.initialAuthor?.displayName ?? widget.usernameOrId;
    final username = _profile?.username ?? widget.initialAuthor?.username ?? widget.usernameOrId;
    final avatar = _profile?.avatarUrl ?? widget.initialAuthor?.avatarUrl ?? '';
    final verified = _profile?.verified ?? widget.initialAuthor?.verified ?? false;
    final isSelf = me != null && (_profile?.id == me.id || username.toLowerCase() == me.username.toLowerCase());
    final longVideos = _videos.where((v) => v.kind.toUpperCase() == 'LONG' || v.durationMs >= 60000).toList();
    final pinnedVideos = _videos.where((v) => v.isPinned).toList();

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const XhareBrandLogo(height: 22),
      ),
      body: _loading && _profile == null
          ? const Center(child: CircularProgressIndicator())
          : NestedScrollView(
              headerSliverBuilder: (_, _) => [
                SliverToBoxAdapter(
                  child: Column(
                    children: [
                      // Web Image 11 Premium Overlapping Banner Profile Card
                      Container(
                        margin: const EdgeInsets.fromLTRB(14, 6, 14, 10),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0E0E12),
                          borderRadius: BorderRadius.circular(22),
                          border: Border.all(color: const Color(0xFF23232A)),
                        ),
                        clipBehavior: Clip.antiAlias,
                        child: Stack(
                          children: [
                            // Top Banner covering upper half behind avatar
                            SizedBox(
                              height: 126,
                              width: double.infinity,
                              child: (_profile?.bannerUrl ?? '').isNotEmpty
                                  ? XhareNetworkImage(imageUrl: _profile!.bannerUrl, fit: BoxFit.cover)
                                  : Container(
                                      decoration: const BoxDecoration(
                                        gradient: LinearGradient(
                                          colors: [Color(0xFF24101B), Color(0xFF0F2122), Color(0xFF0E0E12)],
                                          begin: Alignment.topLeft,
                                          end: Alignment.bottomRight,
                                        ),
                                      ),
                                      alignment: Alignment.center,
                                      child: Opacity(
                                        opacity: 0.78,
                                        child: Image.asset(
                                          'assets/images/logo_dark.png',
                                          height: 78,
                                          fit: BoxFit.contain,
                                        ),
                                      ),
                                    ),
                            ),
                            Container(
                              height: 126,
                              decoration: const BoxDecoration(
                                gradient: LinearGradient(
                                  begin: Alignment.topCenter,
                                  end: Alignment.bottomCenter,
                                  colors: [Colors.transparent, Color(0xCC0E0E12), Color(0xFF0E0E12)],
                                ),
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.fromLTRB(16, 76, 16, 16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.end,
                                    children: [
                                      XhareAvatar(
                                        imageUrl: avatar,
                                        name: name,
                                        verified: verified,
                                        radius: 36,
                                        ring: true,
                                      ),
                                      const SizedBox(width: 14),
                                      Expanded(
                                        child: Padding(
                                          padding: const EdgeInsets.only(bottom: 4),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Row(
                                                children: [
                                                  Flexible(
                                                    child: Text(
                                                      name,
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                      style: const TextStyle(
                                                        fontSize: 18,
                                                        fontWeight: FontWeight.w900,
                                                      ),
                                                    ),
                                                  ),
                                                  if (verified) ...[
                                                    const SizedBox(width: 6),
                                                    const Icon(
                                                      XhareIcons.badgeCheckSolid,
                                                      size: 16,
                                                      color: XhareColors.primary,
                                                    ),
                                                  ],
                                                ],
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                '@$username',
                                                style: const TextStyle(
                                                  color: XhareColors.accent,
                                                  fontWeight: FontWeight.w800,
                                                  fontSize: 13,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  if ((_profile?.bio ?? '').isNotEmpty) ...[
                                    const SizedBox(height: 12),
                                    Text(
                                      _profile!.bio,
                                      style: const TextStyle(fontSize: 13.5, height: 1.4, color: Colors.white),
                                    ),
                                  ],
                                  if ((_profile?.location ?? '').isNotEmpty || (_profile?.websiteUrl ?? '').isNotEmpty) ...[
                                    const SizedBox(height: 6),
                                    Wrap(
                                      spacing: 12,
                                      children: [
                                        if ((_profile?.location ?? '').isNotEmpty)
                                          Text(_profile!.location,
                                              style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
                                        if ((_profile?.websiteUrl ?? '').isNotEmpty)
                                          InkWell(
                                            onTap: () {
                                              final raw = _profile!.websiteUrl;
                                              final uri = Uri.tryParse(raw.startsWith('http') ? raw : 'https://$raw');
                                              if (uri != null) launchUrl(uri, mode: LaunchMode.externalApplication);
                                            },
                                            child: Text(
                                              _profile!.websiteUrl,
                                              style: const TextStyle(
                                                  fontSize: 12, color: XhareColors.accent, fontWeight: FontWeight.w700),
                                            ),
                                          ),
                                      ],
                                    ),
                                  ],
                                  const SizedBox(height: 14),
                                  // Rounded pill follower stats matching Web Image 11
                                  Row(
                                    children: [
                                      _PillCount(count: formatCompactCount(_followerCount), label: 'Followers'),
                                      const SizedBox(width: 10),
                                      _PillCount(
                                        count: formatCompactCount(_profile?.followingCount ?? 0),
                                        label: 'Following',
                                      ),
                                    ],
                                  ),
                                  if (!isSelf) ...[
                                    const SizedBox(height: 14),
                                    Row(
                                      children: [
                                        FilledButton(
                                          onPressed: _toggleFollow,
                                          style: FilledButton.styleFrom(
                                            backgroundColor: _following ? XhareColors.darkSurface2 : XhareColors.primary,
                                            foregroundColor: Colors.white,
                                            shape: const StadiumBorder(),
                                            padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 11),
                                          ),
                                          child: Text(
                                            _following ? 'Following' : 'Follow',
                                            style: const TextStyle(fontWeight: FontWeight.w800),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        OutlinedButton.icon(
                                          onPressed: _startChat,
                                          style: OutlinedButton.styleFrom(
                                            foregroundColor: Colors.white,
                                            side: const BorderSide(color: Color(0xFF2D2D36)),
                                            shape: const StadiumBorder(),
                                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
                                          ),
                                          icon: const Icon(XhareIcons.paperPlane, size: 15),
                                          label: const Text('Message', style: TextStyle(fontWeight: FontWeight.w800)),
                                        ),
                                        const SizedBox(width: 8),
                                        IconButton.outlined(
                                          tooltip: 'Share Profile',
                                          style: IconButton.styleFrom(
                                            side: const BorderSide(color: Color(0xFF2D2D36)),
                                          ),
                                          onPressed: () => showXhareShareSheet(
                                            context,
                                            title: '$name (@$username) on XHARE',
                                            url: xhareWebLink('/u/$username'),
                                            heading: 'Share profile',
                                          ),
                                          icon: const Icon(XhareIcons.share, size: 16, color: Colors.white),
                                        ),
                                        const SizedBox(width: 6),
                                        IconButton.outlined(
                                          tooltip: 'Send Gift',
                                          style: IconButton.styleFrom(
                                            side: const BorderSide(color: Color(0xFF2D2D36)),
                                          ),
                                          onPressed: () {
                                            if (_profile != null) {
                                              showXhareGiftSheet(
                                                context,
                                                recipient: XhareAuthor(
                                                  id: _profile!.id,
                                                  username: _profile!.username,
                                                  displayName: _profile!.displayName,
                                                  avatarUrl: _profile!.avatarUrl,
                                                  verified: _profile!.verified,
                                                ),
                                              );
                                            }
                                          },
                                          icon: const Icon(XhareIcons.gift, size: 16, color: XhareColors.warning),
                                        ),
                                      ],
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      TabBar(
                        controller: _tabs,
                        isScrollable: true,
                        tabAlignment: TabAlignment.start,
                        indicatorColor: XhareColors.primary,
                        labelColor: Colors.white,
                        unselectedLabelColor: XhareColors.darkTextMuted,
                        labelStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                        tabs: [
                          Tab(text: 'Videos (${_videos.length})'),
                          Tab(text: 'Long videos (${longVideos.length})'),
                          Tab(text: 'Posts (${_posts.length})'),
                          Tab(text: 'Playlists (${_playlists.length})'),
                          Tab(text: 'Pinned (${pinnedVideos.length})'),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
              body: TabBarView(
                controller: _tabs,
                children: [
                  _buildVideoGrid(_videos, 'No published videos yet.'),
                  _buildVideoGrid(longVideos, 'No long-form videos yet.'),
                  ListView(
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 40),
                    children: [
                      Container(
                        padding: const EdgeInsets.all(14),
                        margin: const EdgeInsets.only(bottom: 14),
                        decoration: BoxDecoration(
                          color: const Color(0xFF111116),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: const Color(0xFF23232D)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Articles, video stories, and downloadable resources published by @${_profile?.username ?? widget.usernameOrId}.',
                              style: const TextStyle(
                                  fontSize: 12.5, color: XhareColors.darkTextMuted, height: 1.4),
                            ),
                            const SizedBox(height: 10),
                            FilledButton.icon(
                              onPressed: () {
                                if (_posts.isNotEmpty) {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => PostDetailScreen(post: _posts.first),
                                    ),
                                  );
                                }
                              },
                              style: FilledButton.styleFrom(
                                backgroundColor: XhareColors.primary,
                                foregroundColor: Colors.white,
                                shape: const StadiumBorder(),
                                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                                minimumSize: Size.zero,
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              ),
                              icon: const Icon(XhareIcons.article, size: 13),
                              label: const Text('Open Posts Hub',
                                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                            ),
                          ],
                        ),
                      ),
                      if (_posts.isEmpty)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 36),
                          child: Center(
                            child: Text('No posts yet.',
                                style: TextStyle(color: XhareColors.darkTextMuted)),
                          ),
                        )
                      else
                        ..._posts.asMap().entries.map((entry) {
                          final idx = entry.key;
                          final p = entry.value;
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 14),
                            child: XhareProfilePostCard(
                              post: p,
                              onOpen: () async {
                                final updated = await Navigator.of(context).push<dynamic>(
                                  MaterialPageRoute(builder: (_) => PostDetailScreen(post: p)),
                                );
                                if (updated is XharePost && mounted) {
                                  setState(() => _posts[idx] = updated);
                                }
                              },
                              onLike: () async {
                                if (!await requireSignedIn(context)) return;
                                final next = !p.liked;
                                setState(() {
                                  _posts[idx] = p.copyWith(
                                    liked: next,
                                    likeCount: (p.likeCount + (next ? 1 : -1)).clamp(0, 999999),
                                  );
                                });
                                try {
                                  await _repo.togglePostLike(p.id);
                                } catch (_) {
                                  if (mounted) setState(() => _posts[idx] = p);
                                }
                              },
                              onSave: () async {
                                if (!await requireSignedIn(context)) return;
                                final next = !p.saved;
                                setState(() {
                                  _posts[idx] = p.copyWith(
                                    saved: next,
                                    saveCount: (p.saveCount + (next ? 1 : -1)).clamp(0, 999999),
                                  );
                                });
                                try {
                                  await _repo.togglePostSave(p.id);
                                } catch (_) {
                                  if (mounted) setState(() => _posts[idx] = p);
                                }
                              },
                              onShare: () => showXhareShareSheet(
                                context,
                                title: p.title,
                                url: xhareWebLink('/posts/${p.id}'),
                                heading: 'Share post',
                                postId: p.id,
                              ),
                            ),
                          );
                        }),
                    ],
                  ),
                  _playlists.isEmpty
                      ? const Center(child: Text('No public playlists yet.', style: TextStyle(color: XhareColors.darkTextMuted)))
                      : ListView.separated(
                          padding: const EdgeInsets.all(12),
                          itemCount: _playlists.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 10),
                          itemBuilder: (_, i) {
                            final pl = _playlists[i];
                            return Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: XhareColors.darkSurface1,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: XhareColors.darkBorder),
                              ),
                              child: Row(
                                children: [
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(10),
                                    child: pl.coverUrl.isNotEmpty
                                        ? XhareNetworkImage(imageUrl: pl.coverUrl, width: 74, height: 54)
                                        : Container(
                                            width: 74,
                                            height: 54,
                                            color: XhareColors.darkSurface2,
                                            child: const Icon(XhareIcons.folder, color: XhareColors.accent),
                                          ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(pl.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                                        Text('${pl.itemCount} videos',
                                            style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                  _buildVideoGrid(pinnedVideos, 'No pinned videos yet.'),
                ],
              ),
            ),
    );
  }
}

class _PillCount extends StatelessWidget {
  final String count;
  final String label;
  const _PillCount({required this.count, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
      decoration: BoxDecoration(
        color: const Color(0xFF14141A),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFF26262F)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(count, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13.5)),
          const SizedBox(width: 5),
          Text(label, style: const TextStyle(color: XhareColors.darkTextMuted, fontSize: 12.5)),
        ],
      ),
    );
  }
}
