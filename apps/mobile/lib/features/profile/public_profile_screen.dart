import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/config/app_config.dart';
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
  String? _videosNextCursor;
  bool _videosHasMore = false;
  bool _loadingMoreVideos = false;
  int _videosTotal = 0;
  int _longVideosTotal = 0;
  List<XharePost> _posts = [];
  List<XharePlaylist> _playlists = [];
  bool _loading = true;
  bool _following = false;
  int _followerCount = 0;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 6, vsync: this);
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
        _repo.fetchUserVideosPage(user.id, limit: 48).catchError(
              (_) => (
                items: <XhareVideo>[],
                nextCursor: null,
                hasMore: false,
                total: 0,
                longCount: 0,
              ),
            ),
        _repo.fetchPosts(authorId: user.id).catchError((_) => <XharePost>[]),
        _repo.fetchUserPlaylists(user.id).catchError((_) => <XharePlaylist>[]),
      ]);
      final videoPage = results[0]
          as ({
            List<XhareVideo> items,
            String? nextCursor,
            bool hasMore,
            int total,
            int longCount,
          });
      if (mounted) {
        setState(() {
          _profile = user;
          _following = user.isFollowing;
          _followerCount = user.followerCount;
          _videos = videoPage.items;
          _videosNextCursor = videoPage.nextCursor;
          _videosHasMore = videoPage.hasMore;
          _videosTotal = videoPage.total > 0 ? videoPage.total : videoPage.items.length;
          _longVideosTotal = videoPage.longCount;
          _loadingMoreVideos = false;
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

  Future<void> _loadMoreVideos() async {
    final userId = _profile?.id;
    if (userId == null || userId.isEmpty) return;
    if (_loadingMoreVideos || !_videosHasMore || _videosNextCursor == null) return;
    setState(() => _loadingMoreVideos = true);
    try {
      final page = await _repo.fetchUserVideosPage(
        userId,
        cursor: _videosNextCursor,
        limit: 48,
      );
      if (!mounted) return;
      final existing = _videos.map((v) => v.id).toSet();
      final merged = [
        ..._videos,
        ...page.items.where((v) => existing.add(v.id)),
      ];
      setState(() {
        _videos = merged;
        _videosNextCursor = page.nextCursor;
        _videosHasMore = page.hasMore;
        if (page.total > _videosTotal) _videosTotal = page.total;
        if (page.longCount > _longVideosTotal) _longVideosTotal = page.longCount;
        _loadingMoreVideos = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingMoreVideos = false);
    }
  }

  Widget _buildVideoGrid(List<XhareVideo> list, String emptyMsg, {bool paginate = false}) {
    if (list.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(24, 56, 24, 64),
        children: [
          Center(
            child: Text(emptyMsg, style: TextStyle(color: context.palette.textMuted)),
          ),
        ],
      );
    }
    final showFooter = paginate && (_videosHasMore || _loadingMoreVideos);
    final grid = CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        SliverPadding(
          padding: EdgeInsets.fromLTRB(12, 12, 12, showFooter ? 12 : 40),
          sliver: SliverGrid(
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 3,
              crossAxisSpacing: 8,
              mainAxisSpacing: 8,
              childAspectRatio: 0.72,
            ),
            delegate: SliverChildBuilderDelegate(
              (_, i) {
                final v = list[i];
                return XhareVideoGridCard(
                  video: v,
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => VideoWatchScreen(video: v)),
                  ),
                );
              },
              childCount: list.length,
            ),
          ),
        ),
        if (showFooter)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 44),
              child: Center(
                child: _loadingMoreVideos
                    ? const SizedBox(
                        width: 24,
                        height: 24,
                        child: CircularProgressIndicator(strokeWidth: 2.2),
                      )
                    : OutlinedButton(
                        onPressed: _loadMoreVideos,
                        style: OutlinedButton.styleFrom(
                          shape: const StadiumBorder(),
                          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                        ),
                        child: Text(
                          'Load more (${_videos.length} of ${_videosTotal > _videos.length ? _videosTotal : _videos.length})',
                          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                        ),
                      ),
              ),
            ),
          ),
      ],
    );
    if (!paginate) return grid;
    return NotificationListener<ScrollNotification>(
      onNotification: (notif) {
        if (_videosHasMore &&
            !_loadingMoreVideos &&
            notif.metrics.axis == Axis.vertical &&
            notif.metrics.pixels >= notif.metrics.maxScrollExtent - 380) {
          _loadMoreVideos();
        }
        return false;
      },
      child: grid,
    );
  }

  Widget _buildLockedBody() {
    final username = _profile?.username ?? widget.usernameOrId;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(24, 36, 24, 64),
      children: [
        Center(
          child: Container(
            width: 78,
            height: 78,
            decoration: BoxDecoration(
              color: context.palette.surface2,
              shape: BoxShape.circle,
              border: Border.all(color: XhareColors.primary.withValues(alpha: 0.4)),
            ),
            child: const Icon(XhareIcons.lock, size: 30, color: XhareColors.primary),
          ),
        ),
        const SizedBox(height: 18),
        const Text(
          'This account is private',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
        ),
        const SizedBox(height: 8),
        Text(
          'Follow @$username to see their videos, posts, playlists and about information.',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 13, color: context.palette.textMuted, height: 1.45),
        ),
        const SizedBox(height: 18),
        if (!_following)
          Center(
            child: FilledButton(
              onPressed: _toggleFollow,
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                foregroundColor: Colors.white,
                shape: const StadiumBorder(),
                padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 12),
              ),
              child: const Text('Follow to view', style: TextStyle(fontWeight: FontWeight.w900)),
            ),
          ),
      ],
    );
  }

  Widget _buildAboutTab() {
    final profile = _profile;
    if (profile == null) {
      return Center(child: Text('Profile unavailable', style: TextStyle(color: context.palette.textMuted)));
    }
    final totalViews = _videos.fold<int>(0, (sum, v) => sum + v.viewCount);
    final totalLikes = _videos.fold<int>(0, (sum, v) => sum + v.likeCount);
    final likes = profile.likeCount > 0 ? profile.likeCount : totalLikes;
    final videoCount = profile.videoCount > 0 ? profile.videoCount : _videos.length;

    Widget infoRow(IconData icon, String label, String value) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 15, color: context.palette.accentInk),
            const SizedBox(width: 10),
            SizedBox(
              width: 92,
              child: Text(label, style: TextStyle(fontSize: 12, color: context.palette.textMuted, fontWeight: FontWeight.w700)),
            ),
            Expanded(
              child: Text(value, style: const TextStyle(fontSize: 12.5, height: 1.35)),
            ),
          ],
        ),
      );
    }

    final joinDate = DateTime.tryParse(profile.createdAt);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final joined = joinDate == null
        ? profile.createdAt
        : '${months[joinDate.month - 1]} ${joinDate.day}, ${joinDate.year}';

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 40),
      children: [
        Container(
          padding: const EdgeInsets.symmetric(vertical: 6),
          decoration: BoxDecoration(
            color: context.palette.surface1,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: context.palette.border),
            boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
          ),
          child: Column(
            children: [
              if (profile.createdAt.isNotEmpty) ...[
                infoRow(XhareIcons.cake, 'Joined', joined),
                Divider(height: 1, color: context.palette.border),
              ],
              if (profile.bio.isNotEmpty) ...[
                infoRow(XhareIcons.info, 'Bio', profile.bio),
                Divider(height: 1, color: context.palette.border),
              ],
              if (profile.location.isNotEmpty) ...[
                infoRow(XhareIcons.globe, 'Location', profile.location),
                Divider(height: 1, color: context.palette.border),
              ],
              if (profile.websiteUrl.isNotEmpty) ...[
                infoRow(XhareIcons.link, 'Website', profile.websiteUrl),
                Divider(height: 1, color: context.palette.border),
              ],
              if (profile.occupation.isNotEmpty) ...[
                infoRow(XhareIcons.user, 'Occupation', profile.occupation),
                Divider(height: 1, color: context.palette.border),
              ],
              infoRow(XhareIcons.badgeCheck, 'Account', profile.verified ? 'Verified creator' : 'Standard account'),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Text('TOTALS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _PillCount(count: formatCompactCount(_followerCount), label: 'Followers'),
            _PillCount(count: formatCompactCount(profile.followingCount), label: 'Following'),
            _PillCount(count: formatCompactCount(totalViews), label: 'Views'),
            _PillCount(count: formatCompactCount(likes), label: 'Likes'),
            _PillCount(count: formatCompactCount(videoCount), label: 'Videos'),
          ],
        ),
        const SizedBox(height: 16),
        Text('CONTENT', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6)),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.symmetric(vertical: 6),
          decoration: BoxDecoration(
            color: context.palette.surface1,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: context.palette.border),
            boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
          ),
          child: Column(
            children: [
              infoRow(XhareIcons.videoCamera, 'Videos', '${_videos.length} published videos'),
              Divider(height: 1, color: context.palette.border),
              infoRow(XhareIcons.timePast, 'Long videos', '${_videos.where((v) => v.kind.toUpperCase() == 'LONG' || v.durationMs >= 60000).length} long-form videos'),
              Divider(height: 1, color: context.palette.border),
              infoRow(XhareIcons.article, 'Posts', '${_posts.length} articles and posts'),
              Divider(height: 1, color: context.palette.border),
              infoRow(XhareIcons.folder, 'Playlists', '${_playlists.length} playlists'),
            ],
          ),
        ),
      ],
    );
  }

  Future<void> _handleMoreAction(String value) async {
    final profile = _profile;
    if (profile == null) return;
    switch (value) {
      case 'report':
        await showXhareReportSheet(
          context,
          targetType: 'profile',
          targetId: profile.id,
          label: '@${profile.username}',
        );
        break;
      case 'copy':
        await Clipboard.setData(ClipboardData(text: xhareWebLink('/@${profile.username}')));
        if (mounted) showXhareToast(context, 'Profile link copied');
        break;
      case 'block':
        final confirmed = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text('Block @${profile.username}?', style: const TextStyle(fontWeight: FontWeight.w900)),
            content: Text('They will not be able to message or follow you, and their content will be hidden from your feeds.',
                style: TextStyle(fontSize: 13, color: context.palette.textMuted, height: 1.4)),
            actions: [
              TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: XhareColors.danger,
                  foregroundColor: Colors.white,
                ),
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('Block'),
              ),
            ],
          ),
        );
        if (confirmed != true) return;
        try {
          await _repo.blockUser(profile.id);
          if (mounted) {
            showXhareToast(context, 'Blocked @${profile.username}');
            Navigator.of(context).pop();
          }
        } catch (e) {
          if (mounted) showXhareToast(context, e.toString(), isError: true);
        }
        break;
    }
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
    final totalViews = _videos.fold<int>(0, (sum, v) => sum + v.viewCount);
    final totalLikes = _videos.fold<int>(0, (sum, v) => sum + v.likeCount);
    final profileLikes = (_profile?.likeCount ?? 0) > 0 ? _profile!.likeCount : totalLikes;
    final profileVideos = (_profile?.videoCount ?? 0) > 0 ? _profile!.videoCount : _videos.length;
    final locked = !isSelf && (_profile?.isPrivate ?? false) && !_following;

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const XhareBrandLogo(height: 22),
        actions: [
          if (_profile != null && !isSelf)
            PopupMenuButton<String>(
              icon: const Icon(XhareIcons.moreDotsVertical, size: 19),
              constraints: const BoxConstraints(minWidth: 220),
              color: context.palette.menuBg,
              elevation: 12,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: BorderSide(color: context.palette.menuBorder),
              ),
              onSelected: (value) => _handleMoreAction(value),
              itemBuilder: (_) => [
                PopupMenuItem(
                  value: 'report',
                  child: ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(XhareIcons.flag, size: 17, color: XhareColors.danger),
                    title: Text('Report account', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
                  ),
                ),
                PopupMenuItem(
                  value: 'copy',
                  child: ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(XhareIcons.copy, size: 17, color: context.palette.accentInk),
                    title: Text('Copy profile link', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
                  ),
                ),
                PopupMenuItem(
                  value: 'block',
                  child: ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(XhareIcons.ban, size: 17, color: XhareColors.danger),
                    title: Text('Block account', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
                  ),
                ),
              ],
            ),
        ],
      ),
      body: _loading && _profile == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              notificationPredicate: (notif) =>
                  notif.metrics.axis == Axis.vertical && (notif.depth == 0 || notif.depth == 2),
              onRefresh: _load,
              child: NestedScrollView(
              headerSliverBuilder: (_, _) => [
                SliverToBoxAdapter(
                  child: Column(
                    children: [
                      // Web Image 11 Premium Overlapping Banner Profile Card
                      Container(
                        margin: const EdgeInsets.fromLTRB(14, 6, 14, 10),
                        decoration: BoxDecoration(
                          color: context.palette.surface1,
                          borderRadius: BorderRadius.circular(22),
                          border: Border.all(color: context.palette.border),
                          boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 12, offset: const Offset(0, 4))],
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
                                      decoration: BoxDecoration(
                                        gradient: LinearGradient(
                                          colors: [Color(0xFF24101B), Color(0xFF0F2122), context.palette.surface1],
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
                              decoration: BoxDecoration(
                                gradient: LinearGradient(
                                  begin: Alignment.topCenter,
                                  end: Alignment.bottomCenter,
                                  colors: [Colors.transparent, context.palette.surface1.withValues(alpha: 0.82), context.palette.surface1],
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
                                                      Icons.verified_rounded,
                                                      size: 16,
                                                      color: XhareColors.primary,
                                                    ),
                                                  ],
                                                ],
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                '@$username',
                                                style: TextStyle(
                                                  color: context.palette.accentInk,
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
                                      style: TextStyle(fontSize: 13.5, height: 1.4, color: context.palette.text),
                                    ),
                                  ],
                                  if ((_profile?.location ?? '').isNotEmpty || (_profile?.websiteUrl ?? '').isNotEmpty) ...[
                                    const SizedBox(height: 6),
                                    Wrap(
                                      spacing: 12,
                                      children: [
                                        if ((_profile?.location ?? '').isNotEmpty)
                                          Text(_profile!.location,
                                              style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
                                        if ((_profile?.websiteUrl ?? '').isNotEmpty)
                                          InkWell(
                                            onTap: () {
                                              final raw = _profile!.websiteUrl;
                                              final uri = Uri.tryParse(raw.startsWith('http') ? raw : 'https://$raw');
                                              if (uri != null) launchUrl(uri, mode: LaunchMode.externalApplication);
                                            },
                                            child: Text(
                                              _profile!.websiteUrl,
                                              style: TextStyle(
                                                  fontSize: 12, color: context.palette.accentInk, fontWeight: FontWeight.w700),
                                            ),
                                          ),
                                      ],
                                    ),
                                  ],
                                  const SizedBox(height: 14),
                                  // Rounded pill follower stats matching Web Image 11
                                  Wrap(
                                    spacing: 10,
                                    runSpacing: 8,
                                    children: [
                                      _PillCount(count: formatCompactCount(_followerCount), label: 'Followers'),
                                      _PillCount(
                                        count: formatCompactCount(_profile?.followingCount ?? 0),
                                        label: 'Following',
                                      ),
                                      if (totalViews > 0)
                                        _PillCount(count: formatCompactCount(totalViews), label: 'Views'),
                                      if (profileLikes > 0)
                                        _PillCount(count: formatCompactCount(profileLikes), label: 'Likes'),
                                      if (profileVideos > 0)
                                        _PillCount(count: formatCompactCount(profileVideos), label: 'Videos'),
                                    ],
                                  ),
                                  if (!isSelf) ...[
                                    const SizedBox(height: 14),
                                    Row(
                                      children: [
                                        FilledButton(
                                          onPressed: _toggleFollow,
                                          style: FilledButton.styleFrom(
                                            backgroundColor: _following ? context.palette.surface2 : context.palette.primary,
                                            foregroundColor: _following ? context.palette.text : XhareColors.onMedia,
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
                                            foregroundColor: context.palette.text,
                                            side: BorderSide(color: context.palette.border),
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
                                            side: BorderSide(color: context.palette.border),
                                          ),
                                          onPressed: () => showXhareShareSheet(
                                            context,
                                            title: '$name (@$username) on XHARE',
                                            url: xhareWebLink('/u/$username'),
                                            heading: 'Share profile',
                                          ),
                                          icon: Icon(XhareIcons.share, size: 16, color: context.palette.text),
                                        ),
                                        if (AppConfig.enableVirtualGifting) ...[
                                          const SizedBox(width: 6),
                                          IconButton.outlined(
                                            tooltip: 'Send Gift',
                                            style: IconButton.styleFrom(
                                              side: BorderSide(color: context.palette.border),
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
                                      ],
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (!locked)
                        TabBar(
                          controller: _tabs,
                          isScrollable: true,
                          tabAlignment: TabAlignment.start,
                          indicatorColor: XhareColors.primary,
                          labelColor: context.palette.text,
                          unselectedLabelColor: context.palette.textMuted,
                          labelStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                          tabs: [
                            Tab(text: 'Videos (${formatCompactCount(_videosTotal > _videos.length ? _videosTotal : _videos.length)})'),
                            Tab(text: 'Long videos (${formatCompactCount(_longVideosTotal > longVideos.length ? _longVideosTotal : longVideos.length)})'),
                            Tab(text: 'Posts (${formatCompactCount(_posts.length)})'),
                            Tab(text: 'Playlists (${_playlists.length})'),
                            Tab(text: 'Pinned (${pinnedVideos.length})'),
                            const Tab(text: 'About'),
                          ],
                        ),
                    ],
                  ),
                ),
              ],
              body: locked
                  ? _buildLockedBody()
                  : TabBarView(
                controller: _tabs,
                children: [
                  _buildVideoGrid(_videos, 'No published videos yet.', paginate: true),
                  _buildVideoGrid(longVideos, 'No long-form videos yet.', paginate: true),
                  ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 40),
                    children: [
                      Container(
                        padding: const EdgeInsets.all(14),
                        margin: const EdgeInsets.only(bottom: 14),
                        decoration: BoxDecoration(
                          color: context.palette.surface1,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: context.palette.border),
                          boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Articles, video stories, and downloadable resources published by @${_profile?.username ?? widget.usernameOrId}.',
                              style: TextStyle(
                                  fontSize: 12.5, color: context.palette.textMuted, height: 1.4),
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
                        Padding(
                          padding: EdgeInsets.symmetric(vertical: 36),
                          child: Center(
                            child: Text('No posts yet.',
                                style: TextStyle(color: context.palette.textMuted)),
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
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.fromLTRB(24, 56, 24, 40),
                          children: [
                            Center(child: Text('No public playlists yet.', style: TextStyle(color: context.palette.textMuted))),
                          ],
                        )
                      : ListView.separated(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: const EdgeInsets.all(12),
                          itemCount: _playlists.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 10),
                          itemBuilder: (_, i) {
                            final pl = _playlists[i];
                            return Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: context.palette.surface1,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: context.palette.border),
                                boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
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
                                            color: context.palette.surface2,
                                            child: Icon(XhareIcons.folder, color: context.palette.accentInk),
                                          ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(pl.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                                        Text('${pl.itemCount} videos',
                                            style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                  _buildVideoGrid(pinnedVideos, 'No pinned videos yet.'),
                  _buildAboutTab(),
                ],
              ),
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
        color: context.palette.surface1,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: context.palette.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(count, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13.5)),
          const SizedBox(width: 5),
          Text(label, style: TextStyle(color: context.palette.textMuted, fontSize: 12.5)),
        ],
      ),
    );
  }
}
