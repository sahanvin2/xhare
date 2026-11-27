import 'dart:typed_data';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';

/// Center `+` action: opens the video upload & scheduling sheet directly.
/// Post/Article composing and Creator Studio were removed from this shortcut;
/// Creators reach the Studio from their profile.
Future<void> showCreateActionSheet(BuildContext context) async {
  if (!await requireSignedIn(context)) return;
  if (!context.mounted) return;
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (_) => const _UploadVideoSheet(),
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
  final _tagsCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _seoTitleCtrl = TextEditingController();
  final _seoDescCtrl = TextEditingController();
  String _kind = 'SHORT';
  String _visibility = 'PUBLIC';
  String _category = 'Entertainment';
  XFile? _pickedVideo;
  XFile? _pickedThumb;
  Uint8List? _thumbPreview;
  bool _scheduleEnabled = false;
  DateTime? _scheduledAt;
  bool _allowComments = true;
  bool _allowDuet = true;
  bool _allowStitch = true;
  bool _allowDownload = true;
  bool _aiGenerated = false;
  bool _brandedContent = false;
  bool _ageRestricted = false;
  bool _showAdvanced = false;
  bool _uploading = false;
  double _progress = 0;
  String _stage = '';

  static const _categories = [
    'Entertainment',
    'Movies & Series',
    'Education',
    'Technology',
    'Music & Arts',
    'Gaming',
    'Lifestyle',
    'Sports',
  ];

  @override
  void dispose() {
    _titleCtrl.dispose();
    _captionCtrl.dispose();
    _tagsCtrl.dispose();
    _locationCtrl.dispose();
    _seoTitleCtrl.dispose();
    _seoDescCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickVideo() async {
    try {
      final picker = ImagePicker();
      final f = await picker.pickVideo(source: ImageSource.gallery);
      if (f != null && mounted) {
        setState(() => _pickedVideo = f);
        if (_titleCtrl.text.trim().isEmpty) {
          _titleCtrl.text = f.name.replaceAll(RegExp(r'\.[^.]+$'), '').replaceAll(RegExp(r'[_-]+'), ' ');
        }
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _pickThumb() async {
    try {
      final picker = ImagePicker();
      final f = await picker.pickImage(source: ImageSource.gallery, maxWidth: 1280, imageQuality: 85);
      if (f != null) {
        final bytes = await f.readAsBytes();
        if (mounted) {
          setState(() {
            _pickedThumb = f;
            _thumbPreview = bytes;
          });
        }
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _pickScheduleDateTime() async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: _scheduledAt ?? now.add(const Duration(days: 1)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_scheduledAt ?? now.add(const Duration(hours: 2))),
    );
    if (time == null || !mounted) return;
    setState(() {
      _scheduleEnabled = true;
      _scheduledAt = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    });
  }

  Future<void> _submit() async {
    final title = _titleCtrl.text.trim();
    if (_pickedVideo == null || title.isEmpty) {
      showXhareToast(context, 'Select a video file and enter a title.', isError: true);
      return;
    }
    if (_scheduleEnabled && _scheduledAt == null) {
      showXhareToast(context, 'Choose a schedule date & time first.', isError: true);
      return;
    }
    setState(() {
      _uploading = true;
      _progress = 0.02;
      _stage = 'Reading video file...';
    });
    try {
      final bytes = await _pickedVideo!.readAsBytes();
      final tags = _tagsCtrl.text
          .split(RegExp(r'[\s,]+'))
          .map((t) => t.replaceFirst('#', '').trim())
          .where((t) => t.isNotEmpty)
          .toList();

      await XhareRepository.instance.createAndUploadVideo(
        title: title,
        caption: _captionCtrl.text.trim(),
        kind: _kind,
        filename: _pickedVideo!.name,
        bytes: bytes,
        thumbnailBytes: _thumbPreview,
        thumbnailFilename: _pickedThumb?.name,
        visibility: _visibility,
        category: _category,
        hashtags: tags,
        scheduledAt: _scheduleEnabled ? _scheduledAt : null,
        allowComments: _allowComments,
        allowDuet: _allowDuet,
        allowStitch: _allowStitch,
        allowDownload: _allowDownload,
        aiGenerated: _aiGenerated,
        brandedContent: _brandedContent,
        ageRestricted: _ageRestricted,
        seoTitle: _seoTitleCtrl.text.trim(),
        seoDescription: _seoDescCtrl.text.trim(),
        location: _locationCtrl.text.trim(),
        onProgress: (p, st) {
          if (mounted) {
            setState(() {
              _progress = p;
              _stage = st;
            });
          }
        },
      );
      if (mounted) {
        Navigator.of(context).pop();
        showXhareToast(
          context,
          _scheduleEnabled
              ? 'Video uploaded & scheduled on Bunny Stream!'
              : 'Video uploaded & published to Bunny Stream!',
        );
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
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.90),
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
                  child: Text('Upload & Schedule Video',
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 17),
                  onPressed: _uploading ? null : () => Navigator.of(context).pop(),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _uploading ? null : _pickVideo,
                    icon: const Icon(XhareIcons.videoCamera, size: 16),
                    label: Text(
                      _pickedVideo == null ? 'Select Video *' : _pickedVideo!.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                OutlinedButton.icon(
                  onPressed: _uploading ? null : _pickThumb,
                  icon: const Icon(XhareIcons.picture, size: 16),
                  label: Text(_pickedThumb == null ? 'Thumb' : 'Picked'),
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 13, horizontal: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                ),
              ],
            ),
            if (_thumbPreview != null) ...[
              const SizedBox(height: 10),
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.memory(_thumbPreview!, height: 110, width: double.infinity, fit: BoxFit.cover),
              ),
            ],
            const SizedBox(height: 10),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'SHORT', label: Text('Short Reel')),
                ButtonSegment(value: 'LONG', label: Text('Long HD Video')),
              ],
              selected: {_kind},
              onSelectionChanged: _uploading ? null : (s) => setState(() => _kind = s.first),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _titleCtrl,
              enabled: !_uploading,
              decoration: const InputDecoration(hintText: 'Video Title *'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _captionCtrl,
              enabled: !_uploading,
              maxLines: 3,
              decoration: const InputDecoration(hintText: 'Description / Caption'),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _category,
                    items: _categories.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
                    onChanged: _uploading
                        ? null
                        : (v) {
                            if (v != null) setState(() => _category = v);
                          },
                    decoration: const InputDecoration(labelText: 'Category', isDense: true),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _visibility,
                    items: const [
                      DropdownMenuItem(value: 'PUBLIC', child: Text('Public')),
                      DropdownMenuItem(value: 'FRIENDS', child: Text('Friends only')),
                      DropdownMenuItem(value: 'FOLLOWERS', child: Text('Followers')),
                      DropdownMenuItem(value: 'UNLISTED', child: Text('Unlisted')),
                      DropdownMenuItem(value: 'PRIVATE', child: Text('Private')),
                    ],
                    onChanged: _uploading
                        ? null
                        : (v) {
                            if (v != null) setState(() => _visibility = v);
                          },
                    decoration: const InputDecoration(labelText: 'Visibility', isDense: true),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _tagsCtrl,
              enabled: !_uploading,
              decoration: const InputDecoration(hintText: 'Hashtags (e.g. #xhare #srilanka #cinema)'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _locationCtrl,
              enabled: !_uploading,
              decoration: const InputDecoration(hintText: 'Location (optional, e.g. Colombo, Sri Lanka)', isDense: true),
            ),
            const SizedBox(height: 10),
            InkWell(
              onTap: () => setState(() => _showAdvanced = !_showAdvanced),
              borderRadius: BorderRadius.circular(14),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: XhareColors.darkSurface2,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: XhareColors.darkBorder),
                ),
                child: Row(
                  children: [
                    const Icon(XhareIcons.settings, size: 16, color: XhareColors.accent),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text('Permissions, SEO & Content Disclosures',
                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800)),
                    ),
                    Icon(_showAdvanced ? XhareIcons.cross : XhareIcons.angleDown, size: 14),
                  ],
                ),
              ),
            ),
            if (_showAdvanced) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFF101018),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: XhareColors.darkBorder),
                ),
                child: Column(
                  children: [
                    TextField(
                      controller: _seoTitleCtrl,
                      enabled: !_uploading,
                      decoration: const InputDecoration(labelText: 'SEO Meta Title', isDense: true),
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _seoDescCtrl,
                      enabled: !_uploading,
                      maxLines: 2,
                      decoration: const InputDecoration(labelText: 'SEO Meta Description', isDense: true),
                    ),
                    const SizedBox(height: 6),
                    SwitchListTile(dense: true, contentPadding: EdgeInsets.zero, title: const Text('Allow comments', style: TextStyle(fontSize: 12.5)), value: _allowComments, activeThumbColor: XhareColors.primary, onChanged: _uploading ? null : (v) => setState(() => _allowComments = v)),
                    SwitchListTile(dense: true, contentPadding: EdgeInsets.zero, title: const Text('Allow Duet', style: TextStyle(fontSize: 12.5)), value: _allowDuet, activeThumbColor: XhareColors.primary, onChanged: _uploading ? null : (v) => setState(() => _allowDuet = v)),
                    SwitchListTile(dense: true, contentPadding: EdgeInsets.zero, title: const Text('Allow Stitch', style: TextStyle(fontSize: 12.5)), value: _allowStitch, activeThumbColor: XhareColors.primary, onChanged: _uploading ? null : (v) => setState(() => _allowStitch = v)),
                    SwitchListTile(dense: true, contentPadding: EdgeInsets.zero, title: const Text('Allow video download', style: TextStyle(fontSize: 12.5)), value: _allowDownload, activeThumbColor: XhareColors.primary, onChanged: _uploading ? null : (v) => setState(() => _allowDownload = v)),
                    SwitchListTile(dense: true, contentPadding: EdgeInsets.zero, title: const Text('AI-generated content', style: TextStyle(fontSize: 12.5)), value: _aiGenerated, activeThumbColor: XhareColors.accent, onChanged: _uploading ? null : (v) => setState(() => _aiGenerated = v)),
                    SwitchListTile(dense: true, contentPadding: EdgeInsets.zero, title: const Text('Branded content', style: TextStyle(fontSize: 12.5)), value: _brandedContent, activeThumbColor: XhareColors.accent, onChanged: _uploading ? null : (v) => setState(() => _brandedContent = v)),
                    SwitchListTile(dense: true, contentPadding: EdgeInsets.zero, title: const Text('Age restriction (18+)', style: TextStyle(fontSize: 12.5)), value: _ageRestricted, activeThumbColor: XhareColors.warning, onChanged: _uploading ? null : (v) => setState(() => _ageRestricted = v)),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: XhareColors.darkSurface2,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: Row(
                children: [
                  const Icon(XhareIcons.timePast, size: 17, color: XhareColors.accent),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Schedule Publish', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                        Text(
                          _scheduleEnabled && _scheduledAt != null
                              ? _scheduledAt!.toLocal().toString().substring(0, 16)
                              : 'Publish immediately after Bunny Stream upload',
                          style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                        ),
                      ],
                    ),
                  ),
                  Switch(
                    value: _scheduleEnabled,
                    activeThumbColor: XhareColors.primary,
                    onChanged: _uploading
                        ? null
                        : (val) {
                            if (val) {
                              _pickScheduleDateTime();
                            } else {
                              setState(() {
                                _scheduleEnabled = false;
                                _scheduledAt = null;
                              });
                            }
                          },
                  ),
                ],
              ),
            ),
            if (_scheduleEnabled)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: _uploading ? null : _pickScheduleDateTime,
                  child: const Text('Change date & time', style: TextStyle(color: XhareColors.accent)),
                ),
              ),
            if (_uploading) ...[
              const SizedBox(height: 12),
              LinearProgressIndicator(
                value: _progress > 0 ? _progress : null,
                color: XhareColors.primary,
                backgroundColor: Colors.white12,
                borderRadius: BorderRadius.circular(8),
              ),
              const SizedBox(height: 6),
              Text(
                _stage,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 12, color: XhareColors.accent, fontWeight: FontWeight.w700),
              ),
            ],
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
                  : Text(
                      _scheduleEnabled ? 'Upload & Schedule Video' : 'Upload & Publish to XHARE',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
