import 'package:material_ui/material_ui.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';
import '../posts/post_editor_sheet.dart';

/// Action sheet triggered by the center elevated cyan-to-pink `+` button.
Future<void> showCreateActionSheet(BuildContext context) async {
  if (!await requireSignedIn(context)) return;
  if (!context.mounted) return;

  await showModalBottomSheet<void>(
    context: context,
    backgroundColor: Colors.transparent,
    builder: (ctx) => Container(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 26),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                margin: const EdgeInsets.only(bottom: 16),
                decoration: BoxDecoration(
                  color: Colors.white24,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
            ),
            const Text('Create on XHARE',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
            const SizedBox(height: 14),
            ListTile(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              tileColor: XhareColors.darkSurface2,
              leading: Container(
                padding: const EdgeInsets.all(10),
                decoration: const BoxDecoration(
                  gradient: XhareColors.brandGradient,
                  shape: BoxShape.circle,
                ),
                child: const Icon(XhareIcons.videoCamera, color: Colors.white, size: 19),
              ),
              title: const Text('Upload Video (Bunny HLS)',
                  style: TextStyle(fontWeight: FontWeight.w800)),
              subtitle: const Text('Shorts & Long-form videos transcoded automatically'),
              onTap: () {
                Navigator.of(ctx).pop();
                showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  backgroundColor: Colors.transparent,
                  builder: (_) => const _UploadVideoSheet(),
                );
              },
            ),
            const SizedBox(height: 10),
            ListTile(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              tileColor: XhareColors.darkSurface2,
              leading: CircleAvatar(
                backgroundColor: XhareColors.primary.withValues(alpha: 0.16),
                child: const Icon(XhareIcons.article, color: XhareColors.primary, size: 19),
              ),
              title: const Text('Write Post or Article',
                  style: TextStyle(fontWeight: FontWeight.w800)),
              subtitle: const Text('Share rich essays, stories, and resource links'),
              onTap: () async {
                Navigator.of(ctx).pop();
                final created = await showPostEditorSheet(context);
                if (created != null && context.mounted) {
                  showXhareToast(context, 'Post published cleanly!');
                }
              },
            ),
          ],
        ),
      ),
    ),
  );
}

class _UploadVideoSheet extends StatefulWidget {
  const _UploadVideoSheet();

  @override
  State<_UploadVideoSheet> createState() => _UploadVideoSheetState();
}

class _UploadVideoSheetState extends State<_UploadVideoSheet> {
  final _titleCtrl = TextEditingController();
  final _captionCtrl = TextEditingController();
  String _kind = 'SHORT';
  XFile? _pickedFile;
  bool _uploading = false;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _captionCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickVideo() async {
    try {
      final picker = ImagePicker();
      final f = await picker.pickVideo(source: ImageSource.gallery);
      if (f != null && mounted) {
        setState(() => _pickedFile = f);
        if (_titleCtrl.text.trim().isEmpty) {
          _titleCtrl.text = f.name.replaceAll(RegExp(r'\.[^.]+$'), '');
        }
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _submit() async {
    final title = _titleCtrl.text.trim();
    if (_pickedFile == null || title.isEmpty) {
      showXhareToast(context, 'Pick a video and add a title.', isError: true);
      return;
    }
    setState(() => _uploading = true);
    try {
      final bytes = await _pickedFile!.readAsBytes();
      await XhareRepository.instance.createAndUploadVideo(
        title: title,
        caption: _captionCtrl.text.trim(),
        kind: _kind,
        filename: _pickedFile!.name,
        bytes: bytes,
      );
      if (mounted) {
        Navigator.of(context).pop();
        showXhareToast(context, 'Video uploaded to Bunny Stream!');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Container(
      padding: EdgeInsets.fromLTRB(18, 12, 18, 20 + bottom),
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
            Row(
              children: [
                const Expanded(
                  child: Text('Upload Video',
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 17),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: _uploading ? null : _pickVideo,
              icon: const Icon(XhareIcons.picture, size: 17),
              label: Text(_pickedFile == null ? 'Select Video File' : _pickedFile!.name),
              style: OutlinedButton.styleFrom(
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              ),
            ),
            const SizedBox(height: 10),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'SHORT', label: Text('Short Video')),
                ButtonSegment(value: 'LONG', label: Text('Long Video')),
              ],
              selected: {_kind},
              onSelectionChanged: (s) => setState(() => _kind = s.first),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _titleCtrl,
              decoration: const InputDecoration(hintText: 'Video Title *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _captionCtrl,
              maxLines: 3,
              decoration: const InputDecoration(hintText: 'Caption & hashtags (#xhare)'),
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: _uploading ? null : _submit,
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: const StadiumBorder(),
              ),
              child: _uploading
                  ? const SizedBox(
                      height: 18,
                      width: 18,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : const Text('Publish to XHARE', style: TextStyle(fontWeight: FontWeight.w800)),
            ),
          ],
        ),
      ),
    );
  }
}
