import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';

/// Modal bottom sheet to create a new Post/Article or edit an existing one.
Future<XharePost?> showPostEditorSheet(
  BuildContext context, {
  XharePost? existing,
}) {
  return showModalBottomSheet<XharePost>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _PostEditorSheet(existing: existing),
  );
}

class _PostEditorSheet extends StatefulWidget {
  final XharePost? existing;

  const _PostEditorSheet({this.existing});

  @override
  State<_PostEditorSheet> createState() => _PostEditorSheetState();
}

class _PostEditorSheetState extends State<_PostEditorSheet> {
  final _repo = XhareRepository.instance;
  late final TextEditingController _titleCtrl;
  late final TextEditingController _subtitleCtrl;
  late final TextEditingController _bodyCtrl;
  String _category = 'General';
  bool _saving = false;

  static const _categories = [
    'General',
    'Technology',
    'Movies & Cinema',
    'Filmmaking & Creators',
    'Tutorial & Guide',
    'Sri Lanka',
  ];

  @override
  void initState() {
    super.initState();
    _titleCtrl = TextEditingController(text: widget.existing?.title ?? '');
    _subtitleCtrl = TextEditingController(text: widget.existing?.subtitle ?? '');
    _bodyCtrl = TextEditingController(text: widget.existing?.body ?? '');
    if (widget.existing != null && _categories.contains(widget.existing!.category)) {
      _category = widget.existing!.category;
    }
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _subtitleCtrl.dispose();
    _bodyCtrl.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final title = _titleCtrl.text.trim();
    final body = _bodyCtrl.text.trim();
    if (title.isEmpty || body.isEmpty) {
      showXhareToast(context, 'Headline and body are required.', isError: true);
      return;
    }
    setState(() => _saving = true);
    try {
      if (widget.existing != null) {
        await _repo.updatePost(
          widget.existing!.id,
          title: title,
          subtitle: _subtitleCtrl.text.trim(),
          body: body,
        );
        if (mounted) {
          Navigator.of(context).pop(
            widget.existing!.copyWith(
              title: title,
              subtitle: _subtitleCtrl.text.trim(),
              body: body,
            ),
          );
        }
      } else {
        final created = await _repo.createPost(
          title: title,
          subtitle: _subtitleCtrl.text.trim(),
          body: body,
          category: _category,
        );
        if (mounted) Navigator.of(context).pop(created);
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    final isEdit = widget.existing != null;
    return Container(
      padding: EdgeInsets.fromLTRB(18, 12, 18, 18 + bottom),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                margin: const EdgeInsets.only(bottom: 14),
                decoration: BoxDecoration(
                  color: Colors.white24,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
            ),
            Row(
              children: [
                Expanded(
                  child: Text(
                    isEdit ? 'Edit Post' : 'Create Post & Article',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                  ),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 17),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _titleCtrl,
              decoration: const InputDecoration(hintText: 'Headline *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _subtitleCtrl,
              decoration: const InputDecoration(hintText: 'Optional subtitle...'),
            ),
            if (!isEdit) ...[
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: _category,
                items: _categories
                    .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setState(() => _category = v);
                },
                decoration: const InputDecoration(labelText: 'Category'),
              ),
            ],
            const SizedBox(height: 10),
            TextField(
              controller: _bodyCtrl,
              minLines: 5,
              maxLines: 9,
              decoration: InputDecoration(
                hintText: 'Share an insight, tutorial, or story...',
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(18)),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(18),
                  borderSide: const BorderSide(color: XhareColors.darkBorder),
                ),
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _saving ? null : _save,
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: const StadiumBorder(),
              ),
              child: _saving
                  ? const SizedBox(
                      height: 18,
                      width: 18,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : Text(
                      isEdit ? 'Save Changes' : 'Publish Post',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
