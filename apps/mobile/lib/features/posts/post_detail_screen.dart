import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_rich_article.dart';
import '../../widgets/xhare_widgets.dart';
import '../comments/comments_sheet.dart';
import '../communities/communities_screen.dart';
import '../profile/public_profile_screen.dart';
import 'post_editor_sheet.dart';

class PostDetailScreen extends StatefulWidget {
  final XharePost post;

  const PostDetailScreen({super.key, required this.post});

  @override
  State<PostDetailScreen> createState() => _PostDetailScreenState();
}

class _PostDetailScreenState extends State<PostDetailScreen> {
  final _repo = XhareRepository.instance;
  final _scrollCtrl = ScrollController();
  late XharePost _post;
  bool _following = false;
  late final DateTime _openedAt;
  double _maxScrollDepth = 0.0;
  String? _gateMessage;

  @override
  void initState() {
    super.initState();
    _post = widget.post;
    _following = widget.post.author.following;
    _openedAt = DateTime.now();
    _scrollCtrl.addListener(_onScroll);
    _loadFullPost();
    XhareTelemetryService.instance.trackPage('/mobile/posts/${_post.id}');
    XhareTelemetryService.instance.trackEvent(
      eventType: 'ARTICLE_OPENED',
      contentKey: 'post:${_post.id}',
      contentType: 'ARTICLE',
      sourceId: _post.id,
      creatorId: _post.authorId,
      surface: 'article_reader',
    );
  }

  Future<void> _loadFullPost() async {
    final fresh = await _repo.fetchPostById(_post.id);
    if (!mounted || fresh == null) return;
    setState(() {
      _post = fresh;
      _following = fresh.author.following;
    });
  }

  Future<void> _signInToUnlock() async {
    final signedIn = await showXhareAuthDialog(context);
    if (!signedIn || !mounted) return;
    final fresh = await _repo.fetchPostById(_post.id);
    if (!mounted) return;
    setState(() {
      if (fresh != null) {
        _post = fresh;
        _following = fresh.author.following;
      }
      _gateMessage = (fresh == null || fresh.requiresAuth)
          ? 'We could not unlock the full article. Please try signing in again.'
          : null;
    });
  }

  void _onScroll() {
    if (!_scrollCtrl.hasClients) return;
    final maxExt = _scrollCtrl.position.maxScrollExtent;
    if (maxExt > 0) {
      final depth = (_scrollCtrl.offset / maxExt).clamp(0.0, 1.0);
      if (depth > _maxScrollDepth) _maxScrollDepth = depth;
    }
  }

  @override
  void dispose() {
    if (!_post.requiresAuth) {
      final readMs = DateTime.now().difference(_openedAt).inMilliseconds;
      XhareTelemetryService.instance.recordArticleReadSession(
        postId: _post.id,
        creatorId: _post.authorId,
        readMs: readMs,
        scrollDepth: _maxScrollDepth > 0 ? _maxScrollDepth : 0.35,
      );
    }
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _toggleFollow() async {
    if (!await requireSignedIn(context)) return;
    final next = !_following;
    setState(() => _following = next);
    try {
      await _repo.followUser(_post.authorId, follow: next);
      if (mounted) {
        showXhareToast(context, next ? 'Following @${_post.author.username}' : 'Unfollowed @${_post.author.username}');
      }
    } catch (e) {
      if (mounted) {
        setState(() => _following = !next);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _toggleLike() async {
    if (!await requireSignedIn(context)) return;
    final prev = _post;
    final next = !_post.liked;
    setState(() {
      _post = _post.copyWith(
        liked: next,
        likeCount: (_post.likeCount + (next ? 1 : -1)).clamp(0, 999999),
      );
    });
    try {
      await _repo.togglePostLike(_post.id);
    } catch (e) {
      if (mounted) {
        setState(() => _post = prev);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Future<void> _toggleSave() async {
    if (!await requireSignedIn(context)) return;
    final prev = _post;
    final next = !_post.saved;
    setState(() {
      _post = _post.copyWith(
        saved: next,
        saveCount: (_post.saveCount + (next ? 1 : -1)).clamp(0, 999999),
      );
    });
    try {
      await _repo.togglePostSave(_post.id);
    } catch (e) {
      if (mounted) {
        setState(() => _post = prev);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Widget _buildGatedArticle() {
    final rawTeaser = (_post.teaser != null && _post.teaser!.trim().isNotEmpty)
        ? _post.teaser!
        : _post.body;
    final teaserText = stripFormattingForExcerpt(rawTeaser, maxLen: 900);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (teaserText.isNotEmpty)
          Text(
            teaserText,
            style: const TextStyle(
              fontSize: 14.5,
              height: 1.5,
              color: Colors.white70,
            ),
          ),
        const SizedBox(height: 18),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: const Color(0xFF14141A),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: XhareColors.darkBorder),
          ),
          child: Column(
            children: [
              const Icon(XhareIcons.lock, size: 22, color: XhareColors.accent),
              const SizedBox(height: 8),
              const Text(
                'This is a long-form article',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 4),
              const Text(
                'Sign in to read the full article.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12.5, color: XhareColors.darkTextMuted),
              ),
              if (_gateMessage != null) ...[
                const SizedBox(height: 8),
                Text(
                  _gateMessage!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 12.5, color: XhareColors.danger),
                ),
              ],
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _signInToUnlock,
                  style: FilledButton.styleFrom(
                    backgroundColor: XhareColors.primary,
                    foregroundColor: Colors.white,
                    shape: const StadiumBorder(),
                    padding: const EdgeInsets.symmetric(vertical: 12),
                  ),
                  child: const Text(
                    'Sign in to read the full article',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
                  ),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final appState = XhareStateScope.of(context);
    final isSelf = appState.me != null && appState.me!.id == _post.authorId;
    final isOwner = appState.me != null &&
        (isSelf || appState.me!.role == 'SUPER_ADMIN' || appState.me!.role == 'ADMIN');
    final shareLink = xhareWebLink('/posts/${_post.id}');

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_post);
      },
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: Colors.black,
          leading: IconButton(
            icon: const Icon(XhareIcons.arrowLeft, size: 18),
            onPressed: () => Navigator.of(context).pop(_post),
          ),
          titleSpacing: 0,
          title: Row(
            children: [
              const Text('Back to Posts', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800)),
              const Text('  /  ', style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 13)),
              Flexible(
                child: Text(
                  _post.category,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: XhareColors.darkTextMuted),
                ),
              ),
            ],
          ),
        ),
        backgroundColor: Colors.black,
        body: ListView(
          controller: _scrollCtrl,
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 44),
          children: [
            if (_post.videoUrl != null && _post.videoUrl!.isNotEmpty) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: AspectRatio(
                  aspectRatio: 16 / 9,
                  child: XhareVideoPlayerBox(
                    videoId: _post.videoId,
                    creatorId: _post.authorId,
                    videoUrl: _post.videoUrl!,
                    thumbUrl: _post.videoPosterUrl ?? _post.coverUrl ?? '',
                    title: _post.videoTitle ?? _post.title,
                    autoPlay: false,
                    fit: BoxFit.contain,
                  ),
                ),
              ),
              const SizedBox(height: 16),
            ] else if (_post.coverUrl != null && _post.coverUrl!.isNotEmpty) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: AspectRatio(
                  aspectRatio: 16 / 9.5,
                  child: XhareNetworkImage(
                    imageUrl: _post.coverUrl!,
                    width: double.infinity,
                    fit: BoxFit.cover,
                  ),
                ),
              ),
              const SizedBox(height: 16),
            ],

            // Web-matched Creator Strip (Image 4): Avatar + Name + Category pill + @handle + compact Follow + •••
            Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                GestureDetector(
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => PublicProfileScreen(
                        usernameOrId: _post.author.username,
                        initialAuthor: _post.author,
                      ),
                    ),
                  ),
                  child: XhareAvatar(
                    imageUrl: _post.author.avatarUrl,
                    name: _post.author.displayName,
                    verified: false,
                    radius: 21,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: GestureDetector(
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => PublicProfileScreen(
                          usernameOrId: _post.author.username,
                          initialAuthor: _post.author,
                        ),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: Text(
                                _post.author.displayName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5),
                              ),
                            ),
                            if (_post.author.verified) ...[
                              const SizedBox(width: 4),
                              const Icon(XhareIcons.badgeCheck, size: 13.5, color: XhareColors.accent),
                            ],
                          ],
                        ),
                        const SizedBox(height: 4),
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0xFF1A1A22),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: const Color(0xFF2B2B36)),
                              ),
                              child: Text(
                                _post.category,
                                style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: Colors.white70),
                              ),
                            ),
                            if (_post.communitySlug != null && _post.communitySlug!.isNotEmpty)
                              GestureDetector(
                                onTap: _post.communityId != null && _post.communityId!.isNotEmpty
                                    ? () => Navigator.of(context).push(
                                          MaterialPageRoute(
                                            builder: (_) => CommunitiesScreen(
                                              initialCommunityId: _post.communityId!,
                                            ),
                                          ),
                                        )
                                    : null,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: XhareColors.accent.withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(10),
                                    border: Border.all(color: XhareColors.accent.withValues(alpha: 0.35)),
                                  ),
                                  child: Text(
                                    'r/${_post.communitySlug}',
                                    style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: XhareColors.accent),
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '@${_post.author.username} \u00b7 ${formatRelativeTime(_post.createdAt)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                if (!isSelf) ...[
                  FilledButton(
                    onPressed: _toggleFollow,
                    style: FilledButton.styleFrom(
                      backgroundColor: _following ? XhareColors.darkSurface2 : XhareColors.primary,
                      foregroundColor: Colors.white,
                      shape: const StadiumBorder(),
                      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                      minimumSize: const Size(88, 38),
                    ),
                    child: Text(
                      _following ? 'Following' : 'Follow',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                XharePostOverflowButton(
                  shareUrl: shareLink,
                  shareTitle: _post.title,
                  contentKey: 'post:${_post.id}',
                  targetId: _post.id,
                  targetType: 'post',
                  authorId: _post.authorId,
                  authorUsername: _post.author.username,
                  isOwner: isOwner,
                  onEdit: isOwner
                      ? () async {
                          final updated = await showPostEditorSheet(context, existing: _post);
                          if (updated != null && mounted) {
                            setState(() => _post = updated);
                          }
                        }
                      : null,
                  onDelete: isOwner
                      ? () async {
                          try {
                            await _repo.deletePost(_post.id);
                            if (context.mounted) Navigator.of(context).pop(true);
                          } catch (e) {
                            if (context.mounted) showXhareToast(context, e.toString(), isError: true);
                          }
                        }
                      : null,
                  onHideItem: () => Navigator.of(context).pop(true),
                  onMuteAuthor: () => Navigator.of(context).pop(true),
                  onBlockAuthor: () => Navigator.of(context).pop(true),
                ),
              ],
            ),
            const Divider(height: 26, color: Color(0xFF23232D)),
            Text(
              _post.title,
              style: const TextStyle(fontSize: 20.5, fontWeight: FontWeight.w900, height: 1.24),
            ),
            if (_post.subtitle.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(
                '"${_post.subtitle}"',
                style: const TextStyle(
                  fontSize: 14,
                  fontStyle: FontStyle.italic,
                  color: XhareColors.darkTextMuted,
                ),
              ),
            ],
            const SizedBox(height: 14),
            if (_post.requiresAuth) ...[
              _buildGatedArticle(),
            ] else ...[
              XhareRichArticleView(
                body: _post.body,
                postId: _post.id,
                creatorId: _post.authorId,
                surface: 'article_reader',
              ),
              if (_post.attachments.isNotEmpty) ...[
                const SizedBox(height: 20),
                const Text('Resources & Direct Downloads',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                ..._post.attachments.map(
                  (att) => Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      leading: const Icon(XhareIcons.download, color: XhareColors.accent, size: 19),
                      title: Text(att.label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                      subtitle: Text('${att.provider}${att.fileSize != null ? ' \u00b7 ${att.fileSize}' : ''}'),
                      trailing: const Icon(XhareIcons.angleRight, size: 15),
                      onTap: () async {
                        final messenger = ScaffoldMessenger.of(context);
                        final rawUrl = AppConfig.normalizeXhareUrl(att.url);
                        final resolved = AppConfig.resolveMediaUrl(rawUrl, fallback: rawUrl);
                        final uri = Uri.tryParse(resolved);
                        if (uri == null) {
                          messenger.showSnackBar(
                            const SnackBar(content: Text('Invalid download link.')),
                          );
                          return;
                        }
                        _repo.recordAttachmentDownload(_post.id, att.id);
                        try {
                          final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
                          if (!ok) {
                            final fallbackOk = await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
                            if (!fallbackOk && mounted) {
                              messenger.showSnackBar(
                                const SnackBar(content: Text('Could not open file. Please check your browser app.')),
                              );
                            }
                          }
                        } catch (_) {
                          if (mounted) {
                            messenger.showSnackBar(
                              const SnackBar(content: Text('Could not open download link.')),
                            );
                          }
                        }
                      },
                    ),
                  ),
                ),
              ],
            ],
            const SizedBox(height: 22),
            Row(
              children: [
                Expanded(
                  child: _ActionPill(
                    icon: _post.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                    color: _post.liked ? XhareColors.primary : null,
                    label: formatCompactCount(_post.likeCount),
                    onTap: _toggleLike,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _ActionPill(
                    icon: XhareIcons.comment,
                    label: formatCompactCount(_post.commentCount),
                    onTap: () async {
                      final nextCount = await showXhareCommentsSheet(
                        context,
                        title: _post.title,
                        initialCount: _post.commentCount,
                        isPost: true,
                        targetId: _post.id,
                      );
                      if (nextCount != null && mounted) {
                        setState(() => _post = _post.copyWith(commentCount: nextCount));
                      }
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _ActionPill(
                    icon: _post.saved ? XhareIcons.bookmarkSolid : XhareIcons.bookmark,
                    color: _post.saved ? XhareColors.accent : null,
                    label: formatCompactCount(_post.saveCount),
                    onTap: _toggleSave,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _ActionPill(
                    icon: XhareIcons.share,
                    label: formatCompactCount(_post.shareCount),
                    onTap: () => showXhareShareSheet(
                      context,
                      title: _post.title,
                      url: shareLink,
                      heading: 'Share post',
                      postId: _post.id,
                      onShared: () {
                        if (mounted) setState(() => _post = _post.copyWith(shareCount: _post.shareCount + 1));
                      },
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _ActionPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color? color;
  final VoidCallback onTap;

  const _ActionPill({
    required this.icon,
    required this.label,
    this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        height: 36,
        padding: const EdgeInsets.symmetric(horizontal: 8),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: const Color(0xFF14141A),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: XhareColors.darkBorder),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: color ?? Colors.white),
            const SizedBox(width: 5),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12, color: color ?? Colors.white),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
