import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_dropdown.dart';
import '../../widgets/xhare_widgets.dart';
import 'video_picker_sheet.dart';

/// Full-featured Industrial Post & Article Editor Sheet matching Desktop PostEditorModal:
/// - Kind (ARTICLE / VIDEO_POST / RESOURCE), live taxonomy categories, comma-separated tags
/// - Attached XHARE video picker (`/posts/video-picker`) with TOP media position default
/// - Cover image upload/URL + data-URI fallback, live card preview
/// - Font family (`[font:sans|serif|modern|mono]`), Rich formatting toolbar (`B`, `I`, `U`,
///   `H1`, `H2`, `Quote`, `List`, `Code`, `Link`, `Inline Image`), Color accents & Live Preview
/// - Typed resource attachments (Preset, Software, 3D Model, Course, Document, Audio, Other)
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
  String _category = 'Technology';
  String _font = 'sans';
  String _fontSize = 'md';
  bool _previewMode = false;
  bool _commentsDisabled = false;
  bool _uploadingCover = false;
  bool _uploadingInline = false;
  bool _saving = false;
  bool _loadingTopics = true;
  String _mediaPosition = 'TOP';
  String _attType = 'Preset';
  PostVideoSelection? _selectedVideo;
  List<String> _categoryOptions = List<String>.of(_fallbackCategories);

  final List<Map<String, dynamic>> _attachments = [];
  final _attLabelCtrl = TextEditingController();
  final _attUrlCtrl = TextEditingController();
  final _attSizeCtrl = TextEditingController();

  static const _fallbackCategories = [
    'General',
    'Technology',
    'Movies & Cinema',
    'Filmmaking & Creators',
    'Tutorial & Guide',
    'Sri Lanka',
  ];

  static const _attachmentTypes = [
    'Preset',
    'Software',
    '3D Model',
    'Course',
    'Document',
    'Audio',
    'Other',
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
      if (ex.category.trim().isNotEmpty) {
        _category = ex.category;
        if (!_categoryOptions.contains(_category)) {
          _categoryOptions = [_category, ..._categoryOptions];
        }
      }
      _commentsDisabled = ex.commentsDisabled;
      final videoId = (ex.videoId ?? '').trim();
      final videoUrl = (ex.videoUrl ?? '').trim();
      if (videoId.isNotEmpty || videoUrl.isNotEmpty) {
        _selectedVideo = PostVideoSelection(
          id: videoId,
          url: videoUrl,
          title: (ex.videoTitle ?? '').trim().isEmpty
              ? 'Attached XHARE Video'
              : ex.videoTitle!.trim(),
          posterUrl: (ex.videoPosterUrl ?? '').trim().isEmpty
              ? null
              : ex.videoPosterUrl!.trim(),
        );
        if (_kind == 'ARTICLE') _kind = 'VIDEO_POST';
      }
      for (final a in ex.attachments) {
        _attachments.add({
          'label': a.label,
          'url': a.url,
          if (a.fileSize != null && a.fileSize!.isNotEmpty) 'fileSize': a.fileSize!,
          'provider': a.provider,
        });
      }
    }
    for (final ctrl in <TextEditingController>[
      _titleCtrl,
      _subtitleCtrl,
      _bodyCtrl,
      _coverCtrl,
      _tagsCtrl,
      _attLabelCtrl,
      _attUrlCtrl,
      _attSizeCtrl,
    ]) {
      ctrl.addListener(_onPreviewChanged);
    }
    _loadTopics();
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

  void _onPreviewChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _loadTopics() async {
    try {
      final data = await _repo.fetchTopicTaxonomy(lang: 'en');
      final domains = data['domains'];
      final options = <String>[];
      if (domains is List) {
        for (final raw in domains) {
          if (raw is! Map) continue;
          final domainName = (raw['name'] ?? raw['slug'] ?? '').toString().trim();
          if (domainName.isEmpty) continue;
          options.add(domainName);
          final children = raw['children'];
          if (children is List) {
            for (final childRaw in children) {
              if (childRaw is! Map) continue;
              final childName = (childRaw['name'] ?? childRaw['slug'] ?? '').toString().trim();
              if (childName.isNotEmpty) options.add('$domainName · $childName');
            }
          }
        }
      }
      if (!mounted) return;
      if (options.isNotEmpty) {
        final current = _category;
        setState(() {
          _categoryOptions = <String>[
            if (!options.contains(current)) current,
            ...options,
          ];
          _loadingTopics = false;
        });
      } else {
        setState(() => _loadingTopics = false);
      }
    } catch (_) {
      if (mounted) setState(() => _loadingTopics = false);
    }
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
    final picked = await picker.pickImage(
      source: ImageSource.gallery,
      imageQuality: isCover ? 82 : 85,
      maxWidth: isCover ? 1280 : 1600,
    );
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
      String url = '';
      try {
        url = await _repo.uploadMediaImage(bytes, filename: picked.name);
      } catch (_) {
        url = '';
      }
      final usedFallback = url.isEmpty;
      if (usedFallback) {
        url = XhareRepository.encodeImageDataUri(bytes, picked.name);
      }
      if (!mounted) return;
      if (isCover) {
        setState(() => _coverCtrl.text = url);
        showXhareToast(
          context,
          usedFallback
              ? 'Cover embedded locally (server media upload unavailable).'
              : 'Cover image uploaded!',
        );
      } else {
        _insertLinePrefix('![image]($url)\n');
        showXhareToast(
          context,
          usedFallback ? 'Inline image embedded locally.' : 'Inline image inserted!',
        );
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
        backgroundColor: context.palette.surface1,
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

  Future<void> _pickVideoForPost() async {
    final picked = await showPostVideoPickerSheet(context);
    if (picked == null || !mounted) return;
    setState(() {
      _selectedVideo = picked;
      if (_kind == 'ARTICLE') _kind = 'VIDEO_POST';
    });
  }

  Map<String, dynamic>? _pendingAttachment() {
    final url = _attUrlCtrl.text.trim();
    if (!RegExp(r'^https?://', caseSensitive: false).hasMatch(url)) return null;
    final label = _attLabelCtrl.text.trim();
    final size = _attSizeCtrl.text.trim();
    return {
      'label': label.isEmpty ? 'External Resource' : label,
      'url': url,
      if (size.isNotEmpty) 'fileSize': size,
      'provider': 'DIRECT',
      'fileType': _attType,
    };
  }

  void _addAttachment() {
    final url = _attUrlCtrl.text.trim();
    if (url.isEmpty) {
      showXhareToast(context, 'Enter an attachment URL.', isError: true);
      return;
    }
    if (!RegExp(r'^https?://', caseSensitive: false).hasMatch(url)) {
      showXhareToast(context, 'Attachment URL must start with http:// or https://.', isError: true);
      return;
    }
    final pending = _pendingAttachment();
    if (pending == null) return;
    setState(() {
      _attachments.add(pending);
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
        .split(',')
        .map((t) => t.replaceFirst(RegExp(r'^#+'), '').trim())
        .where((t) => t.isNotEmpty)
        .toList();
    final resolvedKind =
        (_selectedVideo != null && _kind == 'ARTICLE') ? 'VIDEO_POST' : _kind;
    final finalAttachments = <Map<String, dynamic>>[..._attachments];
    final pending = _pendingAttachment();
    if (pending != null &&
        !finalAttachments.any((a) => a['url'] == pending['url'])) {
      finalAttachments.add(pending);
    }
    final video = _selectedVideo;

    setState(() => _saving = true);
    try {
      if (widget.existing != null) {
        final updated = await _repo.updatePost(
          widget.existing!.id,
          title: title,
          subtitle: _subtitleCtrl.text.trim(),
          body: finalBody,
          category: _category,
          kind: resolvedKind,
          coverUrl: _coverCtrl.text.trim(),
          tags: tags.isNotEmpty ? tags : null,
          commentsDisabled: _commentsDisabled,
          attachments: finalAttachments,
          mediaPosition: _mediaPosition,
          videoId: video?.id,
          videoUrl: video?.url,
          videoTitle: video?.title,
          videoPosterUrl: video?.posterUrl,
        );
        if (mounted) Navigator.of(context).pop(updated);
      } else {
        final created = await _repo.createPost(
          title: title,
          subtitle: _subtitleCtrl.text.trim(),
          body: finalBody,
          category: _category,
          kind: resolvedKind,
          coverUrl: _coverCtrl.text.trim(),
          tags: tags,
          commentsDisabled: _commentsDisabled,
          attachments: finalAttachments,
          mediaPosition: _mediaPosition,
          videoId: video?.id,
          videoUrl: video?.url,
          videoTitle: video?.title,
          videoPosterUrl: video?.posterUrl,
        );
        if (mounted) Navigator.of(context).pop(created);
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String _plainPreview(String raw) {
    var text = raw
        .replaceAll(RegExp(r'```[\s\S]*?```'), ' [code] ')
        .replaceAll(RegExp(r'!\[[^\]]*\]\([^)]*\)'), ' [image] ')
        .replaceAllMapped(
          RegExp(r'\[([^\]]*)\]\([^)]*\)'),
          (m) => m.group(1) ?? '',
        )
        .replaceAll(RegExp(r'[#>*_`]+'), '')
        .replaceAll(RegExp(r'\s+'), ' ')
        .trim();
    return text.length > 220 ? '${text.substring(0, 220)}…' : text;
  }

  TextStyle _previewStyle(BuildContext context) {
    final double sz = _fontSize == 'lg' ? 16.5 : (_fontSize == 'sm' ? 13 : 14.5);
    return TextStyle(
      fontSize: sz,
      height: 1.55,
      fontFamily: _font == 'mono' ? 'monospace' : (_font == 'serif' ? 'serif' : null),
      color: context.palette.text.withValues(alpha: 0.92),
    );
  }

  Widget _miniChip(BuildContext context, String label, {bool accent = false}) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: accent ? palette.primary.withValues(alpha: 0.14) : palette.surface3,
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: accent ? palette.primary.withValues(alpha: 0.5) : palette.border),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 9.5,
          fontWeight: FontWeight.w800,
          color: accent ? palette.primary : palette.textMuted,
        ),
      ),
    );
  }

  Widget _buildCardPreview(BuildContext context) {
    final palette = context.palette;
    final cover = _coverCtrl.text.trim();
    final title = _titleCtrl.text.trim();
    final subtitle = _subtitleCtrl.text.trim();
    final bodyText = _plainPreview(_bodyCtrl.text);
    final tags = _tagsCtrl.text
        .split(',')
        .map((t) => t.replaceFirst(RegExp(r'^#+'), '').trim())
        .where((t) => t.isNotEmpty)
        .toList();
    final video = _selectedVideo;
    return Container(
      decoration: BoxDecoration(
        color: palette.surface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: palette.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
            color: palette.surface2,
            child: Row(
              children: [
                Icon(XhareIcons.eye, size: 13, color: palette.textMuted),
                const SizedBox(width: 6),
                Text(
                  'LIVE CARD PREVIEW',
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.6,
                    color: palette.textMuted,
                  ),
                ),
              ],
            ),
          ),
          if (cover.isNotEmpty)
            XhareNetworkImage(
              imageUrl: AppConfig.resolveMediaUrl(cover),
              height: 120,
              width: double.infinity,
              fit: BoxFit.cover,
            )
          else
            Container(
              height: 84,
              color: palette.surface3,
              child: Center(
                child: Icon(XhareIcons.article, size: 28, color: palette.textMuted),
              ),
            ),
          Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 5,
                  runSpacing: 4,
                  children: [
                    _miniChip(context, resolvedKindLabel(_kind)),
                    _miniChip(context, _category, accent: true),
                    if (video != null) _miniChip(context, 'VIDEO'),
                    if (_commentsDisabled) _miniChip(context, 'COMMENTS OFF'),
                    if (_mediaPosition == 'BOTTOM' && video != null)
                      _miniChip(context, 'MEDIA BOTTOM'),
                  ],
                ),
                const SizedBox(height: 7),
                Text(
                  title.isEmpty ? 'Your headline appears here' : title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w900,
                    color: title.isEmpty ? palette.textMuted : palette.text,
                  ),
                ),
                if (subtitle.isNotEmpty) ...[
                  const SizedBox(height: 3),
                  Text(
                    subtitle,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11.5, color: palette.textMuted),
                  ),
                ],
                if (bodyText.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(
                    bodyText,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.5,
                      height: 1.4,
                      color: palette.text.withValues(alpha: 0.82),
                    ),
                  ),
                ],
                if (video != null) ...[
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(7),
                        child: video.posterUrl == null
                            ? Container(
                                width: 48,
                                height: 30,
                                color: palette.surface3,
                                child: Icon(XhareIcons.play, size: 14, color: palette.textMuted),
                              )
                            : XhareNetworkImage(
                                imageUrl: AppConfig.resolveMediaUrl(video.posterUrl!),
                                width: 48,
                                height: 30,
                                fit: BoxFit.cover,
                              ),
                      ),
                      const SizedBox(width: 7),
                      Expanded(
                        child: Text(
                          video.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            color: palette.textMuted,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                if (tags.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 5,
                    runSpacing: 4,
                    children: tags
                        .take(8)
                        .map((t) => _miniChip(context, '#$t'))
                        .toList(),
                  ),
                ],
                if (_attachments.isNotEmpty || _pendingAttachment() != null) ...[
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Icon(XhareIcons.download, size: 12, color: palette.textMuted),
                      const SizedBox(width: 5),
                      Text(
                        '${_attachments.length + (_pendingAttachment() != null ? 1 : 0)} downloadable resources',
                        style: TextStyle(fontSize: 10.5, color: palette.textMuted),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    final isEdit = widget.existing != null;
    final palette = context.palette;
    return Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.92),
      padding: EdgeInsets.fromLTRB(16, 12, 16, 18 + bottom),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: palette.border),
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
                decoration: BoxDecoration(color: palette.border, borderRadius: BorderRadius.circular(99)),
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
                  child: XhareDropdownFormField<String>(
                    initialValue: _category,
                    label: 'Category',
                    items: _categoryOptions
                        .map((c) => XhareDropdownItem(value: c, label: c))
                        .toList(),
                    enabled: !_loadingTopics || _categoryOptions.isNotEmpty,
                    searchable: true,
                    onChanged: (v) {
                      if (v != null) setState(() => _category = v);
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _tagsCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Tags',
                      hintText: 'tech, guide (comma separated)',
                      isDense: true,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Attached XHARE video picker
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: palette.surface2,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: palette.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Icon(XhareIcons.videoCamera, size: 15, color: palette.primary),
                      const SizedBox(width: 7),
                      const Expanded(
                        child: Text(
                          'Attached XHARE Video',
                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w900),
                        ),
                      ),
                      TextButton(
                        onPressed: _saving ? null : _pickVideoForPost,
                        child: Text(
                          _selectedVideo == null ? 'Attach video' : 'Change',
                          style: TextStyle(fontSize: 11.5, color: palette.primary),
                        ),
                      ),
                    ],
                  ),
                  if (_selectedVideo == null)
                    Text(
                      'Optional. Embed any public XHARE video — attaching one switches the post to Video Post automatically.',
                      style: TextStyle(fontSize: 11, color: palette.textMuted),
                    )
                  else ...[
                    Row(
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(9),
                          child: _selectedVideo!.posterUrl == null
                              ? Container(
                                  width: 76,
                                  height: 46,
                                  color: palette.surface3,
                                  child: Icon(XhareIcons.play, size: 16, color: palette.textMuted),
                                )
                              : XhareNetworkImage(
                                  imageUrl: AppConfig.resolveMediaUrl(_selectedVideo!.posterUrl!),
                                  width: 76,
                                  height: 46,
                                  fit: BoxFit.cover,
                                ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _selectedVideo!.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                _selectedVideo!.id.isEmpty
                                    ? _selectedVideo!.url
                                    : 'ID: ${_selectedVideo!.id}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(fontSize: 10.5, color: palette.textMuted),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Remove video',
                          icon: const Icon(XhareIcons.trash, size: 15, color: XhareColors.danger),
                          onPressed: _saving
                              ? null
                              : () => setState(() => _selectedVideo = null),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Text(
                          'Media position:',
                          style: TextStyle(fontSize: 11, color: palette.textMuted),
                        ),
                        const SizedBox(width: 8),
                        XhareDropdown<String>(
                          value: _mediaPosition,
                          dense: true,
                          width: 128,
                          items: const [
                            XhareDropdownItem(value: 'TOP', label: 'Top'),
                            XhareDropdownItem(value: 'BOTTOM', label: 'Bottom'),
                          ],
                          onChanged: (v) {
                            if (v != null) setState(() => _mediaPosition = v);
                          },
                        ),
                      ],
                    ),
                  ],
                ],
              ),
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
            const SizedBox(height: 12),            // Typography + Rich Toolbar
            Row(
              children: [
                Expanded(
                  child: XhareDropdownFormField<String>(
                    initialValue: _font,
                    label: 'Font',
                    dense: true,
                    items: const [
                      XhareDropdownItem(value: 'sans', label: 'Sans'),
                      XhareDropdownItem(value: 'serif', label: 'Serif'),
                      XhareDropdownItem(value: 'modern', label: 'Modern'),
                      XhareDropdownItem(value: 'mono', label: 'Mono'),
                    ],
                    onChanged: (v) {
                      if (v != null) setState(() => _font = v);
                    },
                  ),
                ),
                const SizedBox(width: 8),
                XhareDropdown<String>(
                  value: _fontSize,
                  dense: true,
                  width: 86,
                  items: const [
                    XhareDropdownItem(value: 'sm', label: 'Size S'),
                    XhareDropdownItem(value: 'md', label: 'Size M'),
                    XhareDropdownItem(value: 'lg', label: 'Size L'),
                  ],
                  onChanged: (v) {
                    if (v != null) setState(() => _fontSize = v);
                  },
                ),
                const SizedBox(width: 6),
                ChoiceChip(
                  label: Text(_previewMode ? 'Edit' : 'Preview', style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                  selected: _previewMode,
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
                  color: palette.surface1,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: palette.border),
                ),
                child: Text(_bodyCtrl.text.trim().isEmpty ? 'Nothing to preview yet...' : _bodyCtrl.text, style: _previewStyle(context)),
              )
            else
              TextField(
                controller: _bodyCtrl,
                minLines: 6,
                maxLines: 12,
                style: _previewStyle(context),
                decoration: InputDecoration(
                  hintText: 'Write rich content, links, images, and code...',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(16),
                    borderSide: BorderSide(color: palette.border),
                  ),
                ),
              ),
            const SizedBox(height: 12),

            // Live post card preview
            _buildCardPreview(context),
            const SizedBox(height: 12),

            // Resource / Download Links Vault
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: palette.surface2,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: palette.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'DOWNLOAD & RESOURCE LINKS',
                    style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: palette.primary, letterSpacing: 0.6),
                  ),
                  const SizedBox(height: 8),
                  if (_attachments.isNotEmpty)
                    ..._attachments.asMap().entries.map((entry) => ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(XhareIcons.link, size: 15, color: palette.textMuted),
                          title: Text(entry.value['label'] ?? 'Link', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                          subtitle: Text(
                            '${entry.value['fileType'] ?? 'Other'} · ${entry.value['url'] ?? ''}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11),
                          ),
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
                      SizedBox(
                        width: 118,
                        child: XhareDropdown<String>(
                          value: _attType,
                          dense: true,
                          items: _attachmentTypes
                              .map((t) => XhareDropdownItem(value: t, label: t))
                              .toList(),
                          onChanged: (v) {
                            if (v != null) setState(() => _attType = v);
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _attUrlCtrl,
                          decoration: const InputDecoration(hintText: 'https://...', isDense: true),
                        ),
                      ),
                      const SizedBox(width: 6),
                      SizedBox(
                        width: 72,
                        child: TextField(
                          controller: _attSizeCtrl,
                          decoration: const InputDecoration(hintText: 'Size', isDense: true),
                        ),
                      ),
                      const SizedBox(width: 6),
                      FilledButton(
                        onPressed: _addAttachment,
                        style: FilledButton.styleFrom(backgroundColor: XhareColors.primary, foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(horizontal: 12)),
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

  String resolvedKindLabel(String kind) {
    switch (kind) {
      case 'VIDEO_POST':
        return 'Video Post';
      case 'RESOURCE':
        return 'Resource';
      default:
        return 'Article';
    }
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
            color: accent ? context.palette.primary.withValues(alpha: 0.14) : context.palette.surface2,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: accent ? context.palette.primary : context.palette.border),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w900,
              color: accent ? context.palette.primary : context.palette.text,
            ),
          ),
        ),
      ),
    );
  }
}