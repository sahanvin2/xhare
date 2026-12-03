import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';

class _CommentsSheetBody extends StatefulWidget {
  final String title;
  final int initialCount;
  final bool isPost;
  final String targetId;

  const _CommentsSheetBody({
    required this.title,
    required this.initialCount,
    required this.isPost,
    required this.targetId,
  });

  @override
  State<_CommentsSheetBody> createState() => _CommentsSheetBodyState();
}

/// Draggable bottom sheet displaying video or post comments and adding new comments.
Future<int?> showXhareCommentsSheet(
  BuildContext context, {
  required String title,
  required int initialCount,
  required bool isPost,
  required String targetId,
}) {
  return showModalBottomSheet<int>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _CommentsSheetBody(
      title: title,
      initialCount: initialCount,
      isPost: isPost,
      targetId: targetId,
    ),
  );
}

class _CommentsSheetBodyState extends State<_CommentsSheetBody> {
  final _repo = XhareRepository.instance;
  final _draftCtrl = TextEditingController();
  List<XhareComment> _comments = [];
  bool _loading = true;
  bool _sending = false;
  late int _count;

  @override
  void initState() {
    super.initState();
    _count = widget.initialCount;
    _load();
  }

  @override
  void dispose() {
    _draftCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = widget.isPost
          ? await _repo.fetchPostComments(widget.targetId)
          : await _repo.fetchVideoComments(widget.targetId);
      if (mounted) {
        setState(() {
          _comments = list;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _submit() async {
    if (!await requireSignedIn(context)) return;
    final text = _draftCtrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final created = widget.isPost
          ? await _repo.addPostComment(widget.targetId, text)
          : await _repo.addVideoComment(widget.targetId, text);
      if (mounted) {
        _draftCtrl.clear();
        setState(() {
          _comments = [created, ..._comments];
          _count += 1;
        });
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return DraggableScrollableSheet(
      initialChildSize: 0.72,
      minChildSize: 0.4,
      maxChildSize: 0.94,
      expand: false,
      builder: (ctx, scrollCtrl) {
        return Container(
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            border: Border.all(color: XhareColors.darkBorder),
          ),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 10, bottom: 6),
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.white24,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Comments ($_count)',
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(XhareIcons.cross, size: 17),
                      onPressed: () => Navigator.of(context).pop(_count),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: _loading
                    ? const Center(child: CircularProgressIndicator())
                    : _comments.isEmpty
                        ? const Center(
                            child: Text(
                              'No comments yet. Start the conversation.',
                              style: TextStyle(color: XhareColors.darkTextMuted),
                            ),
                          )
                        : ListView.builder(
                            controller: scrollCtrl,
                            padding: const EdgeInsets.all(16),
                            itemCount: _comments.length,
                            itemBuilder: (_, i) {
                              final c = _comments[i];
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 14),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    XhareAvatar(
                                      imageUrl: c.author.avatarUrl,
                                      name: c.author.displayName,
                                      verified: c.author.verified,
                                      radius: 17,
                                    ),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            '${c.author.displayName} \u00b7 ${formatRelativeTime(c.createdAt)}',
                                            style: const TextStyle(
                                              fontSize: 12,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(c.body, style: const TextStyle(fontSize: 14)),
                                          if (c.replies.isNotEmpty) ...[
                                            const SizedBox(height: 6),
                                            Padding(
                                              padding: const EdgeInsets.only(left: 10),
                                              child: Column(
                                                crossAxisAlignment: CrossAxisAlignment.start,
                                                children: c.replies
                                                    .map(
                                                      (r) => Padding(
                                                        padding: const EdgeInsets.only(top: 6),
                                                        child: Text(
                                                          '@${r.author.username}: ${r.body}',
                                                          style: const TextStyle(
                                                            fontSize: 12.5,
                                                            color: XhareColors.darkTextMuted,
                                                          ),
                                                        ),
                                                      ),
                                                    )
                                                    .toList(),
                                              ),
                                            ),
                                          ],
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
              ),
              Container(
                padding: EdgeInsets.fromLTRB(14, 10, 14, 12 + bottomInset),
                decoration: const BoxDecoration(
                  border: Border(top: BorderSide(color: XhareColors.darkBorder)),
                ),
                child: SafeArea(
                  top: false,
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _draftCtrl,
                          minLines: 1,
                          maxLines: 3,
                          textInputAction: TextInputAction.send,
                          onSubmitted: (_) => _submit(),
                          decoration: const InputDecoration(
                            hintText: 'Add a comment...',
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton.filled(
                        onPressed: _sending ? null : _submit,
                        style: IconButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                        ),
                        icon: _sending
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(XhareIcons.paperPlane, size: 17, color: Colors.white),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
