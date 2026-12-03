import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_dropdown.dart';
import '../../widgets/xhare_rich_article.dart';
import '../../widgets/xhare_widgets.dart';
import 'video_picker_sheet.dart';

/// Full-featured Industrial Post, Article & Community Composer Sheet matching Desktop PostEditorModal:
/// - Community Post vs Open Collaboration (`VIDEO_COLLAB` / `CO_ARTICLE`) when `community` is set
/// - Kind (`ARTICLE` / `VIDEO_POST` / `RESOURCE`), live taxonomy categories, comma-separated tags
/// - Searchable XHARE Site Video picker (`/posts/video-picker` All / Mine / Saved) + `TOP`/`BOTTOM` placement
/// - Real Cover & Inline Image upload (`POST /media/upload` -> WebP / B2 CDN) + URL fallback
/// - Inline Video upload (`POST /media/upload` -> Bunny Stream CDN), Site Video insert, or YouTube/MP4 URL
/// - Font family (`[font:sans|serif|modern|mono|display]`), Size (`[size:sm|md|lg]`), rich toolbar, & formatted Live Preview
/// - Typed resource attachments (Preset, Software, 3D Model, Course, Document, Audio, Other)
Future<XharePost?> showPostEditorSheet(
  BuildContext context, {
  XharePost? existing,
  XhareCommunity? community,
  bool initialCollabMode = false,
}) {
  return showModalBottomSheet<XharePost>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _PostEditorSheet(
      existing: existing,
      community: community,
      initialCollabMode: initialCollabMode,
    ),
  );
}

class _PostEditorSheet extends StatefulWidget {
  final XharePost? existing;
  final XhareCommunity? community;
  final bool initialCollabMode;

  const _PostEditorSheet({
    this.existing,
    this.community,
    this.initialCollabMode = false,
  });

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
  bool _isCollab = false;
  String _collabType = 'VIDEO_COLLAB';
  String _category = 'Technology';
  String _font = 'sans';
  String _fontSize = 'md';
  bool _previewMode = false;
  bool _commentsDisabled = false;
  bool _uploadingCover = false;
  bool _uploadingInline = false;
  bool _uploadingVideo = false;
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
    final comm = widget.community;
    _isCollab = ex?.isCollab ?? (comm != null && widget.initialCollabMode);
    _collabType = (ex?.collabType == 'CO_ARTICLE') ? 'CO_ARTICLE' : 'VIDEO_COLLAB';
    if (comm != null && comm.category.trim().isNotEmpty) {
      _category = comm.category.trim();
      if (!_categoryOptions.contains(_category)) {
        _categoryOptions = [_category, ..._categoryOptions];
      }
    }
    _titleCtrl = TextEditingController(text: ex?.title ?? '');
    _subtitleCtrl = TextEditingController(text: ex?.subtitle ?? '');
    final parsedDirectives = extractPostFontAndBody(ex?.body ?? '');
    _font = parsedDirectives.font;
    _fontSize = parsedDirectives.fontSize;
    _bodyCtrl = TextEditingController(text: parsedDirectives.cleanBody);
    _coverCtrl = TextEditingController(text: ex?.coverUrl ?? '');
    _tagsCtrl = TextEditingController(text: ex != null ? ex.tags.join(', ') : '');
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

  String _composedBody(String cleanBody) {
    final prefixes = <String>[
      if (_font != 'sans') '[font:$_font]',
      if (_fontSize != 'md') '[size:$_fontSize]',
    ];
    if (prefixes.isEmpty) return cleanBody;
    return '${prefixes.join('\n')}\n$cleanBody';
  }

  Future<void> _pickAndUploadImage({required bool isCover}) async {
    final picker = ImagePicker();
    final picked = await picker.pickImage(
      source: ImageSource.gallery,
      imageQuality: isCover ? 84 : 86,
      maxWidth: isCover ? 1400 : 1600,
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
      final url = await _repo.uploadMediaImage(bytes, filename: picked.name);
      if (url.isEmpty) {
        throw Exception('Upload succeeded without an image URL.');
      }
      if (!mounted) return;
      if (isCover) {
        setState(() => _coverCtrl.text = url);
        showXhareToast(context, 'Cover image uploaded!');
      } else {
        final alt = picked.name.replaceFirst(RegExp(r'\.[^.]+$'), '').trim();
        _insertLinePrefix('![${alt.isEmpty ? 'image' : alt}]($url)\n');
        showXhareToast(context, 'Image uploaded & inserted into post!');
      }
    } catch (e) {
      if (mounted) {
        showXhareToast(
          context,
          'Image upload failed: ${e.toString()}',
          isError: true,
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _uploadingCover = false;
          _uploadingInline = false;
        });
      }
    }
  }

  Future<void> _showInsertImageDialog() async {
    final capCtrl = TextEditingController();
    final urlCtrl = TextEditingController();
    final action = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: context.palette.surface1,
        title: const Text(
          'Insert Image',
          style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FilledButton.icon(
              onPressed: () => Navigator.of(ctx).pop('upload'),
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                foregroundColor: Colors.white,
              ),
              icon: const Icon(XhareIcons.picture, size: 15),
              label: const Text(
                'Upload Image from Device',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: capCtrl,
              decoration: const InputDecoration(
                labelText: 'Caption (optional)',
                isDense: true,
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: urlCtrl,
              decoration: const InputDecoration(
                labelText: 'Or paste image https:// URL',
                hintText: 'https://...',
                isDense: true,
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop('url'),
            child: const Text('Insert URL'),
          ),
        ],
      ),
    );
    if (action == 'upload' && mounted) {
      await _pickAndUploadImage(isCover: false);
    } else if (action == 'url') {
      final rawUrl = urlCtrl.text.trim();
      if (RegExp(r'^https?:\/\/', caseSensitive: false).hasMatch(rawUrl)) {
        final cap = capCtrl.text.trim().isEmpty ? 'Image' : capCtrl.text.trim();
        _insertLinePrefix('![$cap]($rawUrl)\n');
      } else if (mounted) {
        showXhareToast(context, 'Please enter a valid https:// image URL.', isError: true);
      }
    }
    capCtrl.dispose();
    urlCtrl.dispose();
  }

  Future<void> _showInsertVideoDialog() async {
    final capCtrl = TextEditingController();
    final urlCtrl = TextEditingController();
    final action = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: context.palette.surface1,
        title: const Text(
          'Insert Video in Content',
          style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FilledButton.icon(
              onPressed: () => Navigator.of(ctx).pop('site'),
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                foregroundColor: Colors.white,
              ),
              icon: const Icon(XhareIcons.videoCamera, size: 15),
              label: const Text(
                'Pick from XHARE Site Videos',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
            ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: () => Navigator.of(ctx).pop('upload'),
              icon: const Icon(XhareIcons.cloudUpload, size: 15),
              label: const Text(
                'Upload Video File (Bunny CDN)',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: capCtrl,
              decoration: const InputDecoration(
                labelText: 'Caption (optional)',
                isDense: true,
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: urlCtrl,
              decoration: const InputDecoration(
                labelText: 'Or paste video URL (MP4, YouTube, Vimeo)',
                hintText: 'https://...',
                isDense: true,
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop('url'),
            child: const Text('Insert URL'),
          ),
        ],
      ),
    );
    if (action == 'site' && mounted) {
      final picked = await showPostVideoPickerSheet(context);
      if (picked != null && picked.url.isNotEmpty && mounted) {
        _insertLinePrefix('![video:${picked.title}](${picked.url})\n');
      }
    } else if (action == 'upload' && mounted) {
      await _pickAndUploadInlineVideo();
    } else if (action == 'url') {
      final rawUrl = urlCtrl.text.trim();
      if (RegExp(r'^https?:\/\/', caseSensitive: false).hasMatch(rawUrl)) {
        final cap = capCtrl.text.trim();
        _insertLinePrefix(cap.isNotEmpty ? '![video:$cap]($rawUrl)\n' : '[video:$rawUrl]\n');
      } else if (mounted) {
        showXhareToast(context, 'Please enter a valid https:// video URL.', isError: true);
      }
    }
    capCtrl.dispose();
    urlCtrl.dispose();
  }

  Future<void> _pickAndUploadInlineVideo() async {
    final picker = ImagePicker();
    final picked = await picker.pickVideo(source: ImageSource.gallery);
    if (picked == null) return;
    setState(() => _uploadingVideo = true);
    try {
      final bytes = await picked.readAsBytes();
      final res = await _repo.uploadMediaVideo(bytes, filename: picked.name);
      final url = (res['hlsUrl'] ?? res['url'] ?? '').toString().trim();
      if (url.isEmpty) throw Exception('Server did not return video URL.');
      final title = picked.name.replaceFirst(RegExp(r'\.[^.]+$'), '').trim();
      if (mounted) {
        _insertLinePrefix('![video:${title.isEmpty ? 'Video' : title}]($url)\n');
        showXhareToast(context, 'Video uploaded to Bunny CDN & inserted!');
      }
    } catch (e) {
      if (mounted) showXhareToast(context, 'Video upload failed: $e', isError: true);
    } finally {
      if (mounted) setState(() => _uploadingVideo = false);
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
    final video = _selectedVideo;
    final finalAttachments = <Map<String, dynamic>>[..._attachments];
    final pending = _pendingAttachment();
    if (pending != null &&
        !finalAttachments.any((a) => a['url'] == pending['url'])) {
      finalAttachments.add(pending);
    }
    if (title.isEmpty ||
        (cleanBody.isEmpty && video == null && finalAttachments.isEmpty)) {
      showXhareToast(
        context,
        'Headline and post content (or an attached video/link) are required.',
        isError: true,
      );
      return;
    }
    final finalBody = _composedBody(cleanBody);
    final tags = _tagsCtrl.text
        .split(',')
        .map((t) => t.replaceFirst(RegExp(r'^#+'), '').trim())
        .where((t) => t.isNotEmpty)
        .toList();
    final resolvedKind =
        (widget.community != null && _isCollab)
            ? 'COLLAB'
            : (video != null && _kind == 'ARTICLE')
                ? 'VIDEO_POST'
                : _kind;
    final resolvedCover = _coverCtrl.text.trim().isNotEmpty
        ? _coverCtrl.text.trim()
        : (video?.posterUrl ?? '');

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
          coverUrl: resolvedCover,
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
      } else if (widget.community != null) {
        final created = await _repo.createCommunityPost(
          widget.community!.id,
          title: title,
          subtitle: _subtitleCtrl.text.trim(),
          body: finalBody,
          category: _isCollab ? 'Collab Project' : _category,
          kind: resolvedKind,
          tags: tags,
          commentsDisabled: _commentsDisabled,
          attachments: finalAttachments,
          mediaPosition: _mediaPosition,
          isCollab: _isCollab,
          collabType: _collabType,
          videoId: video?.id,
          videoUrl: video?.url,
          videoTitle: video?.title,
          videoPosterUrl: video?.posterUrl,
          coverUrl: resolvedCover.isEmpty ? null : resolvedCover,
        );
        if (mounted) {
          Navigator.of(context).pop(created);
          showXhareToast(
            context,
            created.moderationStatus == 'PENDING'
                ? 'Submitted to Community Moderators for approval!'
                : _isCollab
                    ? 'Open Collaboration published!'
                    : 'Post published to r/${widget.community!.slug}!',
          );
        }
      } else {
        final created = await _repo.createPost(
          title: title,
          subtitle: _subtitleCtrl.text.trim(),
          body: finalBody,
          category: _category,
          kind: resolvedKind,
          coverUrl: resolvedCover.isEmpty ? null : resolvedCover,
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

  TextStyle _previewStyle(BuildContext context) {
    final double sz = _fontSize == 'lg' ? 16.5 : (_fontSize == 'sm' ? 13 : 14.5);
    return TextStyle(
      fontSize: sz,
      height: 1.55,
      letterSpacing: _font == 'modern' ? -0.2 : (_font == 'display' ? 0.35 : null),
      fontWeight: _font == 'display' ? FontWeight.w500 : null,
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
    final bodyText = stripFormattingForExcerpt(_composedBody(_bodyCtrl.text), maxLen: 220);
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
                    isEdit
                        ? 'Edit Post & Article'
                        : widget.community != null
                            ? _isCollab
                                ? 'Start Collaboration in r/${widget.community!.slug}'
                                : 'Create Post in r/${widget.community!.slug}'
                            : 'Create Post & Article',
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

            if (widget.community != null && !isEdit) ...[
              SegmentedButton<bool>(
                segments: const [
                  ButtonSegment(
                    value: false,
                    label: Text('Community Post', style: TextStyle(fontSize: 12)),
                  ),
                  ButtonSegment(
                    value: true,
                    label: Text('Open Collaboration', style: TextStyle(fontSize: 12)),
                  ),
                ],
                selected: {_isCollab},
                onSelectionChanged: _saving
                    ? null
                    : (s) => setState(() => _isCollab = s.first),
              ),
              if (_isCollab) ...[
                const SizedBox(height: 10),
                XhareDropdownFormField<String>(
                  initialValue: _collabType,
                  label: 'Collaboration Format',
                  enabled: !_saving,
                  items: const [
                    XhareDropdownItem(
                      value: 'VIDEO_COLLAB',
                      label: 'Video Production Collaboration',
                    ),
                    XhareDropdownItem(
                      value: 'CO_ARTICLE',
                      label: 'Co-Authored Article / Story',
                    ),
                  ],
                  onChanged: (v) {
                    if (v != null) setState(() => _collabType = v);
                  },
                ),
              ],
              if (widget.community!.requirePostApproval) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: XhareColors.warning.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: XhareColors.warning.withValues(alpha: 0.35)),
                  ),
                  child: const Text(
                    'This community requires Admin/Moderator approval before posts go public.',
                    style: TextStyle(fontSize: 11.5),
                  ),
                ),
              ],
              const SizedBox(height: 10),
            ],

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
                      Icon(XhareIcons.videoCamera, size: 15, color: palette.textMuted),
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
                          style: TextStyle(fontSize: 11.5, color: palette.text),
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
                      XhareDropdownItem(value: 'sans', label: 'Default Sans'),
                      XhareDropdownItem(value: 'serif', label: 'Editorial Serif'),
                      XhareDropdownItem(value: 'modern', label: 'Modern Clean'),
                      XhareDropdownItem(value: 'mono', label: 'Tech Monospace'),
                      XhareDropdownItem(value: 'display', label: 'Bold Display'),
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
                  width: 98,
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
                  label: Text(
                    _previewMode ? 'Edit' : 'Preview',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      color: _previewMode ? Colors.white : palette.text,
                    ),
                  ),
                  selected: _previewMode,
                  selectedColor: XhareColors.primary,
                  checkmarkColor: Colors.white,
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
                  _ToolChip(label: 'U', onTap: () => _wrapSelection('++', '++', 'underline')),
                  _ToolChip(label: 'S', onTap: () => _wrapSelection('~~', '~~', 'strike')),
                  _ToolChip(label: 'Highlight', accent: true, onTap: () => _wrapSelection('==', '==', 'highlighted')),
                  _ToolChip(label: 'H1', onTap: () => _insertLinePrefix('# ')),
                  _ToolChip(label: 'H2', onTap: () => _insertLinePrefix('## ')),
                  _ToolChip(label: 'H3', onTap: () => _insertLinePrefix('### ')),
                  _ToolChip(label: 'Callout', onTap: () => _insertLinePrefix('> [!INFO] ')),
                  _ToolChip(label: 'Quote', onTap: () => _insertLinePrefix('> ')),
                  _ToolChip(label: '• List', onTap: () => _insertLinePrefix('- ')),
                  _ToolChip(label: '1. List', onTap: () => _insertLinePrefix('1. ')),
                  _ToolChip(label: '— Rule', onTap: () => _insertLinePrefix('---\n')),
                  _ToolChip(label: 'Code', onTap: () => _wrapSelection('```\n', '\n```', 'code')),
                  _ToolChip(label: 'Link', onTap: _showInsertLinkDialog),
                  _ToolChip(
                    label: _uploadingInline ? 'Img...' : '+ Image',
                    accent: true,
                    onTap: _uploadingInline ? () {} : _showInsertImageDialog,
                  ),
                  _ToolChip(
                    label: _uploadingVideo ? 'Vid...' : '+ Video',
                    accent: true,
                    onTap: _uploadingVideo ? () {} : _showInsertVideoDialog,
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
                child: _bodyCtrl.text.trim().isEmpty
                    ? Text(
                        'Nothing to preview yet...',
                        style: TextStyle(fontSize: 13, color: palette.textMuted),
                      )
                    : XhareRichArticleView(
                        body: _composedBody(_bodyCtrl.text),
                        surface: 'preview',
                      ),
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
                    style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: palette.textMuted, letterSpacing: 0.6),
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
                        style: FilledButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                        ),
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
              activeThumbColor: palette.text,
              onChanged: (v) => setState(() => _commentsDisabled = v),
            ),
            const SizedBox(height: 10),

            FilledButton(
              onPressed: _saving ? null : _save,
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                foregroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: const StadiumBorder(),
              ),
              child: _saving
                  ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : Text(
                      isEdit
                          ? 'Save All Changes'
                          : widget.community != null
                              ? _isCollab
                                  ? 'Launch Collaboration'
                                  : 'Publish to Community'
                              : 'Publish Post',
                      style: const TextStyle(fontWeight: FontWeight.w900),
                    ),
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