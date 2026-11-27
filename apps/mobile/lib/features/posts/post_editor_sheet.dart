import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';

/// Full-featured Industrial Post & Article Editor Sheet matching Desktop PostEditorModal:
/// - Kind (ARTICLE / VIDEO_POST / RESOURCE), Category, Tags
/// - Cover image upload/URL + preview
/// - Font family (`[font:sans|serif|modern|mono]`), Rich formatting toolbar (`B`, `I`, `U`,
///   `H1`, `H2`, `Quote`, `List`, `Code`, `Link`, `Inline Image`), Color accents & Live Preview
/// - Resource / Download Vault links (`attachments`) + Disable Comments toggle.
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
  late final TextEditingController _coverCtrl;
  late final TextEditingController _tagsCtrl;

  String _kind = 'ARTICLE';
  String _category = 'General';
  String _font = 'sans';
  String _fontSize = 'md';
  bool _previewMode = false;
  bool _commentsDisabled = false;
  bool _uploadingCover = false;
  bool _uploadingInline = false;
  bool _saving = false;

  final List<Map<String, String>> _attachments = [];
  final _attLabelCtrl = TextEditingController();
  final _attUrlCtrl = TextEditingController();
  final _attSizeCtrl = TextEditingController();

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
    final ex = widget.existing;
    _titleCtrl = TextEditingController(text: ex?.title ?? '');
    _subtitleCtrl = TextEditingController(text: ex?.subtitle ?? '');
    String rawBody = ex?.body ?? '';
    final fontMatch = RegExp(r'^\[font:(sans|serif|modern|mono)\]\s*\n?').firstMatch(rawBody);
    if (fontMatch != null) {
      _font = fontMatch.group(1) ?? 'sans';
      rawBody = rawBody.substring(fontMatch.end);
    }
    _bodyCtrl = TextEditingController(text: rawBody);
    _coverCtrl = TextEditingController(text: ex?.coverUrl ?? '');
    _tagsCtrl = TextEditingController();
    if (ex != null) {
      _kind = (ex.kind == 'VIDEO_POST' || ex.kind == 'RESOURCE') ? ex.kind : 'ARTICLE';
      if (_categories.contains(ex.category)) _category = ex.category;
      _commentsDisabled = ex.commentsDisabled;
      for (final a in ex.attachments) {
        _attachments.add({
          'label': a.label,
          'url': a.url,
          if (a.fileSize != null && a.fileSize!.isNotEmpty) 'fileSize': a.fileSize!,
          'provider': a.provider,
        });
      }
    }
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _subtitleCtrl.dispose();
    _bodyCtrl.dispose();
    _coverCtrl.dispose();
    _tagsCtrl.dispose();
    _attLabelCtrl.dispose();
    _attUrlCtrl.dispose();
    _attSizeCtrl.dispose();
    super.dispose();
  }

  void _wrapSelection(String before, String after, String fallback) {
    final text = _bodyCtrl.text;
    final sel = _bodyCtrl.selection;
    final start = sel.isValid ? sel.start : text.length;
    final end = sel.isValid ? sel.end : text.length;
    final chosen = start < end ? text.substring(start, end) : fallback;
    final next = text.replaceRange(start, end, '$before$chosen$after');
    _bodyCtrl.value = TextEditingValue(
      text: next,
      selection: TextSelection.collapsed(offset: start + before.length + chosen.length + after.length),
    );
  }

  void _insertLinePrefix(String prefix) {
    final text = _bodyCtrl.text;
    final sel = _bodyCtrl.selection;
    final idx = sel.isValid ? sel.start : text.length;
    final insert = (idx > 0 && text[idx - 1] != '\n') ? '\n$prefix' : prefix;
    final next = text.replaceRange(idx, idx, insert);
    _bodyCtrl.value = TextEditingValue(
      text: next,
      selection: TextSelection.collapsed(offset: idx + insert.length),
    );
  }

  Future<void> _pickAndUploadImage({required bool isCover}) async {
    final picker = ImagePicker();
    final picked = await picker.pickImage(source: ImageSource.gallery, imageQuality: 85, maxWidth: 1600);
    if (picked == null) return;
    setState(() {
      if (isCover) {
        _uploadingCover = true;
      } else {
        _uploadingInline = true;
      }
    });
    try {
      final bytes = await picked.readAsBytes();
      final url = await _repo.uploadMediaImage(bytes, filename: picked.name);
      if (url.isNotEmpty && mounted) {
        if (isCover) {
          setState(() => _coverCtrl.text = url);
          showXhareToast(context, 'Cover image uploaded!');
        } else {
          _insertLinePrefix('![image]($url)\n');
          showXhareToast(context, 'Inline image inserted!');
        }
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) {
        setState(() {
          _uploadingCover = false;
          _uploadingInline = false;
        });
      }
    }
  }

  Future<void> _showInsertLinkDialog() async {
    final lblCtrl = TextEditingController();
    final urlCtrl = TextEditingController(text: 'https://');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF14141D),
        title: const Text('Insert Hyperlink', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: lblCtrl, decoration: const InputDecoration(labelText: 'Link Label')),
            const SizedBox(height: 10),
            TextField(controller: urlCtrl, decoration: const InputDecoration(labelText: 'URL (https://...)')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Insert')),
        ],
      ),
    );
    if (ok == true && urlCtrl.text.trim().isNotEmpty) {
      final lbl = lblCtrl.text.trim().isNotEmpty ? lblCtrl.text.trim() : urlCtrl.text.trim();
      _wrapSelection('[', '](${urlCtrl.text.trim()})', lbl);
    }
    lblCtrl.dispose();
    urlCtrl.dispose();
  }

  void _addAttachment() {
    final label = _attLabelCtrl.text.trim();
    final url = _attUrlCtrl.text.trim();
    if (label.isEmpty || url.isEmpty) {
      showXhareToast(context, 'Enter both link label and URL.', isError: true);
      return;
    }
    setState(() {
      _attachments.add({
        'label': label,
        'url': url,
        if (_attSizeCtrl.text.trim().isNotEmpty) 'fileSize': _attSizeCtrl.text.trim(),
        'provider': 'DIRECT',
      });
      _attLabelCtrl.clear();
      _attUrlCtrl.clear();
      _attSizeCtrl.clear();
    });
  }

  Future<void> _save() async {
    final title = _titleCtrl.text.trim();
    final cleanBody = _bodyCtrl.text.trim();
    if (title.isEmpty || cleanBody.isEmpty) {
      showXhareToast(context, 'Headline and content are required.', isError: true);
      return;
    }
    final finalBody = _font == 'sans' ? cleanBody : '[font:$_font]\n$cleanBody';
    final tags = _tagsCtrl.text
        .split(RegExp(r'[\s,]+'))
        .map((t) => t.replaceFirst('#', '').trim())
        .where((t) => t.isNotEmpty)
        .toList();

    setState(() => _saving = true);
    try {
      if (widget.existing != null) {
        final updated = await _repo.updatePost(
          widget.existing!.id,
          title: title,
          subtitle: _subtitleCtrl.text.trim(),
          body: finalBody,
          category: _category,
          kind: _kind,
          coverUrl: _coverCtrl.text.trim(),
          tags: tags.isNotEmpty ? tags : null,
          commentsDisabled: _commentsDisabled,
          attachments: _attachments,
        );
        if (mounted) Navigator.of(context).pop(updated);
      } else {
        final created = await _repo.createPost(
          title: title,
          subtitle: _subtitleCtrl.text.trim(),
          body: finalBody,
          category: _category,
          kind: _kind,
          coverUrl: _coverCtrl.text.trim(),
          tags: tags,
          commentsDisabled: _commentsDisabled,
          attachments: _attachments,
        );
        if (mounted) Navigator.of(context).pop(created);
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  TextStyle _previewStyle() {
    final double sz = _fontSize == 'lg' ? 16.5 : (_fontSize == 'sm' ? 13 : 14.5);
    return TextStyle(
      fontSize: sz,
      height: 1.55,
      fontFamily: _font == 'mono' ? 'monospace' : (_font == 'serif' ? 'serif' : null),
      color: Colors.white.withValues(alpha: 0.92),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    final isEdit = widget.existing != null;
    return Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.92),
      padding: EdgeInsets.fromLTRB(16, 12, 16, 18 + bottom),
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
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(99)),
              ),
            ),
            Row(
              children: [
                Expanded(
                  child: Text(
                    isEdit ? 'Edit Post & Article' : 'Create Post & Article',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                  ),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 17),
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ],
            ),
            const SizedBox(height: 8),

            // Post Kind
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'ARTICLE', label: Text('Article', style: TextStyle(fontSize: 12))),
                ButtonSegment(value: 'VIDEO_POST', label: Text('Video Post', style: TextStyle(fontSize: 12))),
                ButtonSegment(value: 'RESOURCE', label: Text('Resource', style: TextStyle(fontSize: 12))),
              ],
              selected: {_kind},
              onSelectionChanged: (s) => setState(() => _kind = s.first),
            ),
            const SizedBox(height: 10),

            TextField(
              controller: _titleCtrl,
              decoration: const InputDecoration(labelText: 'Headline *', hintText: 'Post title'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _subtitleCtrl,
              decoration: const InputDecoration(labelText: 'Subtitle', hintText: 'Optional summary...'),
            ),
            const SizedBox(height: 10),

            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _category,
                    items: _categories.map((c) => DropdownMenuItem(value: c, child: Text(c, style: const TextStyle(fontSize: 13)))).toList(),
                    onChanged: (v) {
                      if (v != null) setState(() => _category = v);
                    },
                    decoration: const InputDecoration(labelText: 'Category', isDense: true),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _tagsCtrl,
                    decoration: const InputDecoration(labelText: 'Tags', hintText: '#tech #guide', isDense: true),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Cover Image Picker & URL
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _coverCtrl,
                    decoration: const InputDecoration(labelText: 'Cover Image URL', hintText: 'https://... or upload', isDense: true),
                  ),
                ),
                const SizedBox(width: 8),
                OutlinedButton.icon(
                  onPressed: _uploadingCover ? null : () => _pickAndUploadImage(isCover: true),
                  icon: const Icon(XhareIcons.picture, size: 15),
                  label: Text(_uploadingCover ? '...' : 'Upload', style: const TextStyle(fontSize: 12)),
                ),
              ],
            ),
            if (_coverCtrl.text.trim().isNotEmpty) ...[
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: XhareNetworkImage(
                  imageUrl: AppConfig.resolveMediaUrl(_coverCtrl.text.trim()),
                  height: 110,
                  width: double.infinity,
                  fit: BoxFit.cover,
                ),
              ),
            ],
            const SizedBox(height: 12),

            // Typography + Rich Toolbar
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _font,
                    items: const [
                      DropdownMenuItem(value: 'sans', child: Text('Font: Sans', style: TextStyle(fontSize: 12.5))),
                      DropdownMenuItem(value: 'serif', child: Text('Font: Serif', style: TextStyle(fontSize: 12.5))),
                      DropdownMenuItem(value: 'modern', child: Text('Font: Modern', style: TextStyle(fontSize: 12.5))),
                      DropdownMenuItem(value: 'mono', child: Text('Font: Mono', style: TextStyle(fontSize: 12.5))),
                    ],
                    onChanged: (v) {
                      if (v != null) setState(() => _font = v);
                    },
                    decoration: const InputDecoration(isDense: true, contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 8)),
                  ),
                ),
                const SizedBox(width: 8),
                DropdownButton<String>(
                  value: _fontSize,
                  underline: const SizedBox.shrink(),
                  items: const [
                    DropdownMenuItem(value: 'sm', child: Text('Size: S', style: TextStyle(fontSize: 12))),
                    DropdownMenuItem(value: 'md', child: Text('Size: M', style: TextStyle(fontSize: 12))),
                    DropdownMenuItem(value: 'lg', child: Text('Size: L', style: TextStyle(fontSize: 12))),
                  ],
                  onChanged: (v) {
                    if (v != null) setState(() => _fontSize = v);
                  },
                ),
                const SizedBox(width: 6),
                ChoiceChip(
                  label: Text(_previewMode ? 'Edit' : 'Preview', style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                  selected: _previewMode,
                  selectedColor: XhareColors.accent,
                  onSelected: (v) => setState(() => _previewMode = v),
                ),
              ],
            ),
            const SizedBox(height: 8),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _ToolChip(label: 'B', onTap: () => _wrapSelection('**', '**', 'bold')),
                  _ToolChip(label: 'I', onTap: () => _wrapSelection('*', '*', 'italic')),
                  _ToolChip(label: 'U', onTap: () => _wrapSelection('__', '__', 'underline')),
                  _ToolChip(label: 'H1', onTap: () => _insertLinePrefix('# ')),
                  _ToolChip(label: 'H2', onTap: () => _insertLinePrefix('## ')),
                  _ToolChip(label: 'Quote', onTap: () => _insertLinePrefix('> ')),
                  _ToolChip(label: 'List', onTap: () => _insertLinePrefix('- ')),
                  _ToolChip(label: 'Code', onTap: () => _wrapSelection('```\n', '\n```', 'code')),
                  _ToolChip(label: 'Link', onTap: _showInsertLinkDialog),
                  _ToolChip(
                    label: _uploadingInline ? 'Img...' : 'Image',
                    accent: true,
                    onTap: _uploadingInline ? () {} : () => _pickAndUploadImage(isCover: false),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),

            if (_previewMode)
              Container(
                constraints: const BoxConstraints(minHeight: 150),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFF0E0E16),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: XhareColors.darkBorder),
                ),
                child: Text(_bodyCtrl.text.trim().isEmpty ? 'Nothing to preview yet...' : _bodyCtrl.text, style: _previewStyle()),
              )
            else
              TextField(
                controller: _bodyCtrl,
                minLines: 6,
                maxLines: 12,
                style: _previewStyle(),
                decoration: InputDecoration(
                  hintText: 'Write rich content, links, images, and code...',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(16),
                    borderSide: const BorderSide(color: XhareColors.darkBorder),
                  ),
                ),
              ),
            const SizedBox(height: 12),

            // Resource / Download Links Vault
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: XhareColors.darkSurface2,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('DOWNLOAD & RESOURCE LINKS',
                      style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: XhareColors.accent, letterSpacing: 0.6)),
                  const SizedBox(height: 8),
                  if (_attachments.isNotEmpty)
                    ..._attachments.asMap().entries.map((entry) => ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(XhareIcons.link, size: 15, color: XhareColors.accent),
                          title: Text(entry.value['label'] ?? 'Link', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                          subtitle: Text(entry.value['url'] ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11)),
                          trailing: IconButton(
                            icon: const Icon(XhareIcons.cross, size: 13, color: XhareColors.danger),
                            onPressed: () => setState(() => _attachments.removeAt(entry.key)),
                          ),
                        )),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _attLabelCtrl,
                          decoration: const InputDecoration(hintText: 'Link Label (e.g. Drive)', isDense: true),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: TextField(
                          controller: _attUrlCtrl,
                          decoration: const InputDecoration(hintText: 'https://...', isDense: true),
                        ),
                      ),
                      const SizedBox(width: 6),
                      FilledButton(
                        onPressed: _addAttachment,
                        style: FilledButton.styleFrom(backgroundColor: XhareColors.accent, foregroundColor: Colors.black, padding: const EdgeInsets.symmetric(horizontal: 12)),
                        child: const Text('Add', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 12)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),

            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Disable comments on this post', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
              value: _commentsDisabled,
              activeThumbColor: XhareColors.primary,
              onChanged: (v) => setState(() => _commentsDisabled = v),
            ),
            const SizedBox(height: 10),

            FilledButton(
              onPressed: _saving ? null : _save,
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: const StadiumBorder(),
              ),
              child: _saving
                  ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : Text(isEdit ? 'Save All Changes' : 'Publish Post', style: const TextStyle(fontWeight: FontWeight.w900)),
            ),
          ],
        ),
      ),
    );
  }
}

class _ToolChip extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  final bool accent;

  const _ToolChip({required this.label, required this.onTap, this.accent = false});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(10),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: accent ? XhareColors.accent.withValues(alpha: 0.16) : const Color(0xFF1A1A26),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: accent ? XhareColors.accent : XhareColors.darkBorder),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w900,
              color: accent ? XhareColors.accent : Colors.white,
            ),
          ),
        ),
      ),
    );
  }
}
