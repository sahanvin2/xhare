import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../comments/comments_sheet.dart';
import 'post_editor_sheet.dart';

class PostDetailScreen extends StatefulWidget {
  final XharePost post;

  const PostDetailScreen({super.key, required this.post});

  @override
  State<PostDetailScreen> createState() => _PostDetailScreenState();
}

class _PostDetailScreenState extends State<PostDetailScreen> {
  final _repo = XhareRepository.instance;
  late XharePost _post;

  @override
  void initState() {
    super.initState();
    _post = widget.post;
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

  @override
  Widget build(BuildContext context) {
    final appState = XhareStateScope.of(context);
    final isOwner = appState.me != null &&
        (appState.me!.id == _post.authorId ||
            appState.me!.role == 'SUPER_ADMIN' ||
            appState.me!.role == 'ADMIN');

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(_post.category, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 40),
        children: [
          if (_post.videoUrl != null && _post.videoUrl!.isNotEmpty) ...[
            ClipRRect(
              borderRadius: BorderRadius.circular(18),
              child: AspectRatio(
                aspectRatio: 16 / 9,
                child: XhareVideoPlayerBox(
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
              child: XhareNetworkImage(
                imageUrl: _post.coverUrl!,
                height: 210,
                width: double.infinity,
                fit: BoxFit.cover,
              ),
            ),
            const SizedBox(height: 16),
          ],

          // Creator Strip with Edit neatly inside 3-dots on the right
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              XhareAvatar(
                imageUrl: _post.author.avatarUrl,
                name: _post.author.displayName,
                verified: _post.author.verified,
                radius: 20,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _post.author.displayName,
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                    ),
                    Text(
                      '@${_post.author.username} \u00b7 ${formatRelativeTime(_post.createdAt)}',
                      style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted),
                    ),
                  ],
                ),
              ),
              XharePostOverflowButton(
                shareUrl: 'https://xhare.cc/posts/${_post.id}',
                shareTitle: _post.title,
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
              ),
            ],
          ),
          const Divider(height: 24),
          Text(
            _post.title,
            style: const TextStyle(fontSize: 23, fontWeight: FontWeight.w900, height: 1.2),
          ),
          if (_post.subtitle.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              _post.subtitle,
              style: const TextStyle(
                fontSize: 15,
                fontStyle: FontStyle.italic,
                color: XhareColors.darkTextMuted,
              ),
            ),
          ],
          const SizedBox(height: 14),
          Text(
            _post.body.replaceAll(RegExp(r'<[^>]*>'), ''),
            style: const TextStyle(fontSize: 15.5, height: 1.58),
          ),
          if (_post.attachments.isNotEmpty) ...[
            const SizedBox(height: 20),
            const Text('Resources & Attachments',
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            ..._post.attachments.map(
              (att) => Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  leading: const Icon(XhareIcons.link, color: XhareColors.accent, size: 18),
                  title: Text(att.label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                  subtitle: Text('${att.provider}${att.fileSize != null ? ' \u00b7 ${att.fileSize}' : ''}'),
                  trailing: const Icon(XhareIcons.angleRight, size: 15),
                  onTap: () {
                    final uri = Uri.tryParse(att.url);
                    if (uri != null) launchUrl(uri, mode: LaunchMode.externalApplication);
                  },
                ),
              ),
            ),
          ],
          const SizedBox(height: 24),
          Row(
            children: [
              _ActionPill(
                icon: _post.liked ? XhareIcons.heartSolid : XhareIcons.heart,
                color: _post.liked ? XhareColors.primary : null,
                label: formatCompactCount(_post.likeCount),
                onTap: _toggleLike,
              ),
              const SizedBox(width: 10),
              _ActionPill(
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
              const SizedBox(width: 10),
              _ActionPill(
                icon: _post.saved ? XhareIcons.bookmarkSolid : XhareIcons.bookmark,
                color: _post.saved ? XhareColors.accent : null,
                label: formatCompactCount(_post.saveCount),
                onTap: _toggleSave,
              ),
              const SizedBox(width: 10),
              _ActionPill(
                icon: XhareIcons.share,
                label: 'Share',
                onTap: () => showXhareShareSheet(
                  context,
                  title: _post.title,
                  url: 'https://xhare.cc/posts/${_post.id}',
                ),
              ),
            ],
          ),
        ],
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
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.surface,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: XhareColors.darkBorder),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: color),
            const SizedBox(width: 6),
            Text(label, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: color)),
          ],
        ),
      ),
    );
  }
}
