import 'dart:typed_data';

import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_audio_controller.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_dropdown.dart';
import '../../widgets/xhare_widgets.dart';
import 'upload_seo.dart';
import 'video_preview_dialog.dart';
import 'video_probe.dart';

/// Center `+` action: opens the video upload & scheduling sheet directly.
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
  final _captionCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _seoTitleCtrl = TextEditingController();
  final _seoDescCtrl = TextEditingController();
  final _seoKeywordsCtrl = TextEditingController();

  XFile? _pickedVideo;
  int _videoDurationMs = 0;
  int _videoSizeBytes = 0;
  bool _probing = false;
  Uint8List? _thumbBytes;
  String? _thumbFilename;
  String _thumbMode = 'auto';

  String _visibility = 'PUBLIC';
  String _category = kUploadCategories.first;
  String _soundId = 'none';
  List<XhareMusicTrack> _sounds = const [];
  bool _loadingSounds = true;
  DateTime? _scheduledAt;
  bool _allowComments = true;
  bool _allowDuet = true;
  bool _allowStitch = true;
  bool _allowDownload = true;
  bool _aiGenerated = false;
  bool _brandedContent = false;
  bool _ageRestricted = false;
  bool _showAdvanced = false;

  bool _seoAuto = true;
  bool _syncingSeo = false;

  bool _uploading = false;
  double _progress = 0;
  String _stage = '';

  String get _detectedKind => _videoDurationMs >= 60000 ? 'LONG' : 'SHORT';

  List<XhareDropdownItem<String>> get _soundItems => <XhareDropdownItem<String>>[
        const XhareDropdownItem<String>(
          value: 'none',
          label: 'Original video audio',
          subtitle: 'Keep original sound from your clip',
          icon: XhareIcons.volume,
        ),
        for (final t in _sounds)
          XhareDropdownItem<String>(
            value: t.id,
            label: t.title,
            subtitle: '${t.artistName} · ${t.genre}',
            icon: XhareIcons.music,
          ),
      ];

  static const _visibilityItems = <XhareDropdownItem<String>>[
    XhareDropdownItem(
      value: 'PUBLIC',
      label: 'Public',
      subtitle: 'Anyone on Xhare can watch',
    ),
    XhareDropdownItem(
      value: 'FRIENDS',
      label: 'Friends only',
      subtitle: 'Only mutual followers can view',
    ),
    XhareDropdownItem(
      value: 'FOLLOWERS',
      label: 'Followers only',
      subtitle: 'Only your followers can view',
    ),
    XhareDropdownItem(
      value: 'PRIVATE',
      label: 'Private',
      subtitle: 'Only visible to you',
    ),
    XhareDropdownItem(
      value: 'SCHEDULED',
      label: 'Scheduled',
      subtitle: 'Publish at a future date and time',
    ),
  ];

  @override
  void initState() {
    super.initState();
    _captionCtrl.addListener(_onMetaChanged);
    _locationCtrl.addListener(_onMetaChanged);
    _seoTitleCtrl.addListener(_onSeoEdited);
    _seoDescCtrl.addListener(_onSeoEdited);
    _seoKeywordsCtrl.addListener(_onSeoEdited);
    _syncSeo();
    _loadSounds();
  }

  Future<void> _loadSounds() async {
    try {
      final list = await XhareRepository.instance.fetchMusicTracks(limit: 30);
      if (mounted) {
        setState(() {
          _sounds = list;
          _loadingSounds = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingSounds = false);
    }
  }

  @override
  void dispose() {
    _captionCtrl.dispose();
    _locationCtrl.dispose();
    _seoTitleCtrl.dispose();
    _seoDescCtrl.dispose();
    _seoKeywordsCtrl.dispose();
    super.dispose();
  }

  void _onMetaChanged() {
    if (!mounted) return;
    if (_seoAuto && !_syncingSeo) _syncSeo();
    setState(() {});
  }

  void _onSeoEdited() {
    if (_syncingSeo) return;
    if (mounted) setState(() => _seoAuto = false);
  }

  void _syncSeo() {
    final generated = buildUploadSeo(
      caption: _captionCtrl.text,
      fileName: _pickedVideo?.name,
      categoryLabel: _category,
      location: _locationCtrl.text,
    );
    _syncingSeo = true;
    if (_seoTitleCtrl.text != generated.title) {
      _seoTitleCtrl.text = generated.title;
    }
    if (_seoDescCtrl.text != generated.description) {
      _seoDescCtrl.text = generated.description;
    }
    final keywords = generated.keywords.join(', ');
    if (_seoKeywordsCtrl.text != keywords) {
      _seoKeywordsCtrl.text = keywords;
    }
    _syncingSeo = false;
  }

  void _regenerateSeo() {
    setState(() => _seoAuto = true);
    _syncSeo();
    showXhareToast(context, 'SEO title, description & keywords regenerated!');
  }

  Future<void> _pickVideo() async {
    try {
      final picker = ImagePicker();
      final picked = await picker.pickVideo(source: ImageSource.gallery);
      if (picked == null || !mounted) return;
      var size = 0;
      try {
        size = await picked.length();
      } catch (_) {}
      if (!mounted) return;
      setState(() {
        _pickedVideo = picked;
        _videoDurationMs = 0;
        _videoSizeBytes = size;
        _probing = true;
        _thumbBytes = null;
        _thumbFilename = null;
        _thumbMode = 'auto';
      });
      if (_seoAuto) _syncSeo();
      final duration = await probeLocalVideoDuration(picked.path);
      if (!mounted) return;
      setState(() {
        _videoDurationMs = duration?.inMilliseconds ?? 0;
        _probing = false;
      });
      if (_seoAuto) _syncSeo();
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _pickCustomThumb() async {
    try {
      final picker = ImagePicker();
      final picked = await picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 1280,
        imageQuality: 82,
      );
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      if (!mounted) return;
      setState(() {
        _thumbBytes = bytes;
        _thumbFilename = picked.name;
        _thumbMode = 'custom';
      });
      showXhareToast(context, 'Custom cover image selected!');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _openVideoPreview() async {
    final picked = _pickedVideo;
    if (picked == null) return;
    final captured = await showUploadVideoPreviewDialog(
      context,
      path: picked.path,
      fileName: picked.name,
      durationMs: _videoDurationMs,
      sizeBytes: _videoSizeBytes,
    );
    if (captured != null && mounted) {
      setState(() {
        _thumbBytes = captured;
        _thumbFilename = 'thumb-${DateTime.now().millisecondsSinceEpoch}.png';
        _thumbMode = 'frame';
      });
      showXhareToast(context, 'Cover frame captured from the selected video!');
    }
  }

  Future<void> _pickScheduleDateTime() async {
    final now = DateTime.now();
    final initial = (_scheduledAt != null && _scheduledAt!.isAfter(now))
        ? _scheduledAt!
        : now.add(const Duration(hours: 2));
    final date = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(initial),
    );
    if (time == null || !mounted) return;
    final picked = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    if (picked.isBefore(DateTime.now().add(const Duration(seconds: 60)))) {
      showXhareToast(
        context,
        'Scheduled publish time must be at least 1 minute in the future.',
        isError: true,
      );
      return;
    }
    setState(() => _scheduledAt = picked);
  }

  String _formatScheduled(DateTime value) {
    final local = value.toLocal();
    final day = local.day.toString().padLeft(2, '0');
    final month = local.month.toString().padLeft(2, '0');
    final hour = local.hour.toString().padLeft(2, '0');
    final minute = local.minute.toString().padLeft(2, '0');
    return '${local.year}-$month-$day $hour:$minute';
  }

  String get _visibilityLabel => _visibilityItems
      .firstWhere((item) => item.value == _visibility)
      .label;
  Future<void> _submit({bool asDraft = false}) async {
    final picked = _pickedVideo;
    if (picked == null) {
      showXhareToast(context, 'Select a video file first.', isError: true);
      return;
    }
    if (!asDraft && _visibility == 'SCHEDULED') {
      final scheduled = _scheduledAt;
      if (scheduled == null) {
        showXhareToast(context, 'Choose a schedule date & time first.', isError: true);
        return;
      }
      if (scheduled.isBefore(DateTime.now().add(const Duration(seconds: 60)))) {
        showXhareToast(
          context,
          'Scheduled publish time must be at least 1 minute in the future.',
          isError: true,
        );
        return;
      }
    }

    setState(() {
      _uploading = true;
      _progress = 0.02;
      _stage = 'Reading video file...';
    });

    try {
      final bytes = await picked.readAsBytes();
      var durationMs = _videoDurationMs;
      if (durationMs <= 0) {
        setState(() => _stage = 'Measuring video duration...');
        final probed = await probeLocalVideoDuration(picked.path);
        durationMs = probed?.inMilliseconds ?? 0;
      }
      if (!mounted) return;

      final caption = _captionCtrl.text.trim();
      final hashtags = extractHashtags(caption);
      final mentions = extractMentions(caption);
      final generated = buildUploadSeo(
        caption: caption,
        fileName: picked.name,
        categoryLabel: _category,
        location: _locationCtrl.text.trim(),
      );
      final seoTitle = _seoTitleCtrl.text.trim().isNotEmpty
          ? _seoTitleCtrl.text.trim()
          : generated.title;
      final seoDescription = _seoDescCtrl.text.trim().isNotEmpty
          ? _seoDescCtrl.text.trim()
          : generated.description;
      final parsedKeywords = parseSeoKeywords(_seoKeywordsCtrl.text);
      final seoKeywords = parsedKeywords.isNotEmpty ? parsedKeywords : generated.keywords;
      final derivedTitle = seoTitle.isNotEmpty
          ? seoTitle
          : (caption.isNotEmpty ? caption : filenameToTitle(picked.name));
      final title = derivedTitle.length > 200
          ? derivedTitle.substring(0, 200)
          : derivedTitle;
      final kind = durationMs >= 60000 ? 'LONG' : 'SHORT';
      final effectiveVisibility = asDraft ? 'PRIVATE' : _visibility;
      final scheduled = (!asDraft && _visibility == 'SCHEDULED') ? _scheduledAt : null;

      final video = await XhareRepository.instance.createAndUploadVideo(
        title: title,
        caption: caption,
        kind: kind,
        filename: picked.name,
        bytes: bytes,
        thumbnailBytes: _thumbBytes,
        thumbnailFilename: _thumbFilename,
        visibility: effectiveVisibility,
        category: _category,
        soundId: _soundId != 'none' ? _soundId : null,
        hashtags: hashtags,
        mentions: mentions,
        scheduledAt: scheduled,
        allowComments: _allowComments,
        allowDuet: _allowDuet,
        allowStitch: _allowStitch,
        allowDownload: _allowDownload,
        aiGenerated: _aiGenerated,
        brandedContent: _brandedContent,
        ageRestricted: _ageRestricted,
        seoTitle: seoTitle,
        seoDescription: seoDescription,
        seoKeywords: seoKeywords,
        location: _locationCtrl.text.trim(),
        durationMs: durationMs,
        onProgress: (progress, stage) {
          if (mounted) {
            setState(() {
              _progress = progress;
              _stage = stage;
            });
          }
        },
      );

      if (!mounted) return;
      setState(() {
        _progress = 0.98;
        _stage = 'Checking adaptive HD encoding...';
      });
      final encoding = await XhareRepository.instance.pollVideoEncoding(
        video.id,
        attempts: 10,
        onPoll: (attempt, status) {
          if (!mounted) return;
          final pct = status['encodeProgress'];
          final resolutions = status['availableResolutions'];
          var stage = pct is num && pct > 0
              ? 'Optimizing adaptive HD quality... ${pct.round()}%'
              : 'Optimizing adaptive HD quality...';
          if (resolutions is List && resolutions.isNotEmpty) {
            stage += ' (${resolutions.take(3).join(', ')})';
          }
          setState(() => _stage = stage);
        },
      );
      final ready = encoding['isReady'] == true;

      if (!mounted) return;
      if (ready) setState(() => _progress = 1.0);
      final isImmediatePublic = !asDraft && scheduled == null;
      final repo = XhareRepository.instance;
      Navigator.of(context).pop();
      repo.announceUploadedVideo(video, openVideos: isImmediatePublic);
      if (!ready) {
        // Encoding finishes in the background: reload the feeds again once it is likely live.
        Future<void>.delayed(const Duration(seconds: 15), repo.requestFeedRefresh);
        Future<void>.delayed(const Duration(seconds: 35), repo.requestFeedRefresh);
      }
      if (scheduled != null) {
        showXhareToast(
          context,
          'Video uploaded & scheduled for ${_formatScheduled(scheduled)}!',
        );
      } else if (ready) {
        showXhareToast(context, 'Video uploaded & published live on Xhare!');
      } else {
        showXhareToast(
          context,
          'Upload complete! HD streams are optimizing — your video goes live automatically.',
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
    final palette = context.palette;
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return Container(
      constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.92),
      padding: EdgeInsets.fromLTRB(18, 12, 18, 20 + bottom),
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
                decoration: BoxDecoration(
                  color: palette.border,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
            ),
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'Upload Video',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                  ),
                ),
                IconButton(
                  icon: const Icon(XhareIcons.cross, size: 17),
                  onPressed: _uploading ? null : () => Navigator.of(context).pop(),
                ),
              ],
            ),
            Text(
              'Create, add creator sounds or your own music, and publish or schedule on Xhare.',
              style: TextStyle(fontSize: 11.5, color: palette.textMuted),
            ),
            const SizedBox(height: 12),
            InkWell(
              onTap: _uploading ? null : _pickVideo,
              borderRadius: BorderRadius.circular(18),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 14),
                decoration: BoxDecoration(
                  color: palette.surface2,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: _pickedVideo != null ? palette.text.withValues(alpha: 0.45) : palette.border,
                    width: _pickedVideo != null ? 1.4 : 1,
                  ),
                ),
                child: Column(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: palette.surface3,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: palette.border),
                      ),
                      child: Icon(
                        _pickedVideo == null ? XhareIcons.cloudUpload : XhareIcons.videoCamera,
                        size: 20,
                        color: palette.text,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      _pickedVideo == null ? 'Drop or select video file *' : _pickedVideo!.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w800,
                        color: palette.text,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      _pickedVideo == null
                          ? 'MP4, MOV, or WebM · Up to 4 GB'
                          : 'Tap to choose another video file',
                      style: TextStyle(fontSize: 11.5, color: palette.textMuted),
                    ),
                  ],
                ),
              ),
            ),
            if (_pickedVideo != null) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  _DetectedChip(
                    probing: _probing,
                    kind: _detectedKind,
                    durationMs: _videoDurationMs,
                  ),
                  const SizedBox(width: 8),
                  Text(
                    formatFileSize(_videoSizeBytes),
                    style: TextStyle(
                      fontSize: 11.5,
                      color: palette.textMuted,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ],
            if (_pickedVideo != null) ...[
              const SizedBox(height: 12),
              _PreviewCard(
                fileName: _pickedVideo!.name,
                thumbnail: _thumbBytes,
                kind: _detectedKind,
                durationMs: _videoDurationMs,
                sizeBytes: _videoSizeBytes,
                title: _seoTitleCtrl.text.trim().isEmpty
                    ? 'Your video title preview'
                    : _seoTitleCtrl.text.trim(),
                caption: _captionCtrl.text.trim(),
                category: _category,
                visibility: _visibilityLabel,
                hashtags: extractHashtags(_captionCtrl.text),
                mentions: extractMentions(_captionCtrl.text),
                onPreview: _uploading ? null : _openVideoPreview,
              ),
            ],
            const SizedBox(height: 14),
            TextField(
              controller: _captionCtrl,
              enabled: !_uploading,
              maxLines: 4,
              maxLength: 2200,
              decoration: const InputDecoration(
                labelText: 'Caption',
                hintText: 'Describe your video. Add #hashtags and @mentions...',
                alignLabelWithHint: true,
              ),
            ),
            const SizedBox(height: 2),
            Row(
              children: [
                Expanded(
                  child: XhareDropdownFormField<String>(
                    initialValue: _category,
                    label: 'Category',
                    items: kUploadCategories
                        .map((c) => XhareDropdownItem(value: c, label: c))
                        .toList(),
                    enabled: !_uploading,
                    searchable: true,
                    onChanged: (value) {
                      if (value == null) return;
                      setState(() => _category = value);
                      if (_seoAuto) _syncSeo();
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: XhareDropdownFormField<String>(
                    initialValue: _visibility,
                    label: 'Visibility',
                    items: _visibilityItems,
                    enabled: !_uploading,
                    onChanged: (value) {
                      if (value == null) return;
                      setState(() => _visibility = value);
                      if (value == 'SCHEDULED' && _scheduledAt == null) {
                        _pickScheduleDateTime();
                      }
                    },
                  ),
                ),
              ],
            ),
            if (_visibility == 'SCHEDULED') ...[
              const SizedBox(height: 10),
              _ScheduleCard(
                scheduledAt: _scheduledAt,
                formatScheduled: _formatScheduled,
                enabled: !_uploading,
                onPick: _pickScheduleDateTime,
              ),
            ],
            const SizedBox(height: 10),
            XhareDropdownFormField<String>(
              initialValue: _soundId,
              label: _loadingSounds ? 'Sound / Music (loading...)' : 'Sound / Music',
              items: _soundItems,
              enabled: !_uploading,
              searchable: true,
              onChanged: (value) {
                if (value == null) return;
                setState(() => _soundId = value);
              },
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _locationCtrl,
              enabled: !_uploading,
              decoration: const InputDecoration(
                labelText: 'Location',
                hintText: 'Add a location (optional)',
                isDense: true,
              ),
            ),
            const SizedBox(height: 14),
            _ThumbnailSection(
              thumbnail: _thumbBytes,
              mode: _thumbMode,
              hasVideo: _pickedVideo != null,
              enabled: !_uploading,
              onCustom: _pickCustomThumb,
              onCapture: _openVideoPreview,
              onAuto: () => setState(() {
                _thumbBytes = null;
                _thumbFilename = null;
                _thumbMode = 'auto';
              }),
            ),
            const SizedBox(height: 14),            _SectionHeader(
              icon: XhareIcons.sparkles,
              title: 'SEO & Meta Tags',
              subtitle:
                  'Auto-generated from your caption & category for search engines and link previews.',
              action: TextButton.icon(
                onPressed: _uploading ? null : _regenerateSeo,
                icon: const Icon(XhareIcons.refresh, size: 14),
                label: const Text('Auto-generate', style: TextStyle(fontSize: 11.5)),
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _seoTitleCtrl,
              enabled: !_uploading,
              maxLength: 160,
              decoration: const InputDecoration(
                labelText: 'SEO Meta Title',
                hintText: 'Engaging title for Google & social cards',
                isDense: true,
              ),
            ),
            const SizedBox(height: 6),
            TextField(
              controller: _seoDescCtrl,
              enabled: !_uploading,
              maxLines: 2,
              maxLength: 400,
              decoration: const InputDecoration(
                labelText: 'SEO Meta Description',
                hintText: 'Concise summary for search results and link previews...',
                isDense: true,
              ),
            ),
            const SizedBox(height: 6),
            TextField(
              controller: _seoKeywordsCtrl,
              enabled: !_uploading,
              decoration: const InputDecoration(
                labelText: 'Meta Keywords',
                hintText: 'comma, #hash or newline separated keywords',
                isDense: true,
              ),
            ),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: palette.surface2,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: palette.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'SEARCH & SOCIAL CARD PREVIEW',
                    style: TextStyle(
                      fontSize: 9.5,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 0.6,
                      color: palette.textMuted,
                    ),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    _seoTitleCtrl.text.trim().isEmpty
                        ? 'Untitled Video | Xhare'
                        : _seoTitleCtrl.text.trim(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w800,
                      color: palette.accentInk,
                    ),
                  ),
                  Text(
                    'https://xhare.cc/video/...',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 10.5,
                      fontFamily: 'monospace',
                      color: palette.success,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    _seoDescCtrl.text.trim().isEmpty
                        ? 'Watch short-form creator videos on Xhare.'
                        : _seoDescCtrl.text.trim(),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: palette.text.withValues(alpha: 0.8),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            InkWell(
              onTap: () => setState(() => _showAdvanced = !_showAdvanced),
              borderRadius: BorderRadius.circular(14),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: palette.surface2,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: palette.border),
                ),
                child: Row(
                  children: [
                    Icon(XhareIcons.settings, size: 16, color: palette.textMuted),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text(
                        'Engagement, Permissions & Content Disclosures',
                        style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
                      ),
                    ),
                    Icon(
                      _showAdvanced ? XhareIcons.angleDown : XhareIcons.angleRight,
                      size: 14,
                    ),
                  ],
                ),
              ),
            ),
            if (_showAdvanced) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: palette.surface1,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: palette.border),
                ),
                child: Column(
                  children: [
                    _SwitchRow(
                      label: 'Allow comments',
                      value: _allowComments,
                      onChanged: (v) => setState(() => _allowComments = v),
                    ),
                    _SwitchRow(
                      label: 'Allow Duet',
                      value: _allowDuet,
                      onChanged: (v) => setState(() => _allowDuet = v),
                    ),
                    _SwitchRow(
                      label: 'Allow Stitch',
                      value: _allowStitch,
                      onChanged: (v) => setState(() => _allowStitch = v),
                    ),
                    _SwitchRow(
                      label: 'Allow video download',
                      value: _allowDownload,
                      onChanged: (v) => setState(() => _allowDownload = v),
                    ),
                    const Divider(height: 12),
                    _SwitchRow(
                      label: 'AI-generated content',
                      subtitle: 'Required when visuals or voices are synthetic.',
                      value: _aiGenerated,
                      onChanged: (v) => setState(() => _aiGenerated = v),
                    ),
                    _SwitchRow(
                      label: 'Branded content / sponsorship',
                      subtitle: 'Disclose paid partnerships or promotions.',
                      value: _brandedContent,
                      onChanged: (v) => setState(() => _brandedContent = v),
                    ),
                    _SwitchRow(
                      label: 'Age restriction (18+)',
                      subtitle: 'Restrict this video to adult viewers only.',
                      value: _ageRestricted,
                      danger: true,
                      onChanged: (v) => setState(() => _ageRestricted = v),
                    ),
                  ],
                ),
              ),
            ],
            if (_uploading) ...[
              const SizedBox(height: 14),
              LinearProgressIndicator(
                value: _progress > 0 ? _progress.clamp(0.0, 1.0).toDouble() : null,
                color: palette.text,
                backgroundColor: palette.surface3,
                borderRadius: BorderRadius.circular(8),
              ),
              const SizedBox(height: 6),
              Text(
                _stage,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 12,
                  color: palette.textMuted,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
            const SizedBox(height: 16),
            Row(
              children: [
                OutlinedButton(
                  onPressed: _uploading ? null : () => _submit(asDraft: true),
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                    shape: const StadiumBorder(),
                  ),
                  child: const Text('Save draft', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    onPressed: _uploading ? null : () => _submit(),
                    style: FilledButton.styleFrom(
                      backgroundColor: XhareColors.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: const StadiumBorder(),
                    ),
                    child: _uploading
                        ? const SizedBox(
                            height: 18,
                            width: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : Text(
                            _visibility == 'SCHEDULED'
                                ? 'Schedule Video'
                                : 'Publish Video',
                            style: const TextStyle(fontWeight: FontWeight.w800),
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
class _DetectedChip extends StatelessWidget {
  final bool probing;
  final String kind;
  final int durationMs;

  const _DetectedChip({
    required this.probing,
    required this.kind,
    required this.durationMs,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final color = kind == 'SHORT' ? palette.accentInk : palette.primary;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: color.withValues(alpha: 0.45)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(XhareIcons.info, size: 12, color: color),
          const SizedBox(width: 5),
          Text(
            probing
                ? 'Detecting duration...'
                : 'Detected: ${kind == 'SHORT' ? 'Short' : 'Long'} (${formatDurationClock(durationMs)})',
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _PreviewCard extends StatelessWidget {
  final String fileName;
  final Uint8List? thumbnail;
  final String kind;
  final int durationMs;
  final int sizeBytes;
  final String title;
  final String caption;
  final String category;
  final String visibility;
  final List<String> hashtags;
  final List<String> mentions;
  final VoidCallback? onPreview;

  const _PreviewCard({
    required this.fileName,
    required this.thumbnail,
    required this.kind,
    required this.durationMs,
    required this.sizeBytes,
    required this.title,
    required this.caption,
    required this.category,
    required this.visibility,
    required this.hashtags,
    required this.mentions,
    required this.onPreview,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final tags = <String>[
      ...hashtags.map((h) => '#$h'),
      ...mentions.map((m) => '@$m'),
    ];
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: palette.surface2,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: palette.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: Container(
              height: 150,
              color: palette.bg,
              child: thumbnail != null
                  ? Image.memory(
                      thumbnail!,
                      width: double.infinity,
                      height: 150,
                      fit: BoxFit.cover,
                    )
                  : Stack(
                      fit: StackFit.expand,
                      children: [
                        const Center(
                          child: XhareMediaPlayButton(size: 52),
                        ),
                        Positioned(
                          left: 8,
                          bottom: 8,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              color: palette.scrim,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              '${kind == 'SHORT' ? 'Short' : 'Long'} · ${formatDurationClock(durationMs)} · ${formatFileSize(sizeBytes)}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    if (caption.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Text(
                        caption,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11.5, color: palette.textMuted),
                      ),
                    ],
                    const SizedBox(height: 4),
                    Text(
                      '$category · $visibility · $fileName',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 10.5, color: palette.textMuted),
                    ),
                    if (tags.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        tags.join('  '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: palette.primary,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (onPreview != null) ...[
                const SizedBox(width: 6),
                OutlinedButton.icon(
                  onPressed: onPreview,
                  icon: const Icon(XhareIcons.play, size: 13),
                  label: const Text('Preview', style: TextStyle(fontSize: 11.5)),
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    visualDensity: VisualDensity.compact,
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
class _ThumbnailSection extends StatelessWidget {
  final Uint8List? thumbnail;
  final String mode;
  final bool hasVideo;
  final bool enabled;
  final VoidCallback onCustom;
  final VoidCallback onCapture;
  final VoidCallback onAuto;

  const _ThumbnailSection({
    required this.thumbnail,
    required this.mode,
    required this.hasVideo,
    required this.enabled,
    required this.onCustom,
    required this.onCapture,
    required this.onAuto,
  });

  String get _modeLabel {
    switch (mode) {
      case 'custom':
        return 'Custom image';
      case 'frame':
        return 'Video frame';
      default:
        return 'Auto frame (Bunny)';
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Icon(XhareIcons.picture, size: 15, color: palette.textMuted),
            const SizedBox(width: 7),
            const Expanded(
              child: Text(
                'Cover Thumbnail (optional)',
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w900),
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: palette.surface2,
                borderRadius: BorderRadius.circular(99),
                border: Border.all(color: palette.border),
              ),
              child: Text(
                _modeLabel,
                style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: palette.textMuted),
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          'Pick a frame from your video, upload a custom image, or let Bunny auto-generate the cover.',
          style: TextStyle(fontSize: 11, color: palette.textMuted),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            OutlinedButton.icon(
              onPressed: enabled ? onCustom : null,
              icon: const Icon(XhareIcons.picture, size: 14),
              label: const Text('Custom image', style: TextStyle(fontSize: 11.5)),
            ),
            OutlinedButton.icon(
              onPressed: enabled && hasVideo ? onCapture : null,
              icon: const Icon(XhareIcons.play, size: 13),
              label: const Text('Capture frame', style: TextStyle(fontSize: 11.5)),
            ),
            if (thumbnail != null)
              TextButton(
                onPressed: enabled ? onAuto : null,
                child: Text(
                  'Use auto frame',
                  style: TextStyle(fontSize: 11.5, color: palette.text),
                ),
              ),
          ],
        ),
        if (thumbnail != null) ...[
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: Image.memory(
              thumbnail!,
              height: 120,
              width: double.infinity,
              fit: BoxFit.cover,
            ),
          ),
        ],
      ],
    );
  }
}

class _ScheduleCard extends StatelessWidget {
  final DateTime? scheduledAt;
  final String Function(DateTime) formatScheduled;
  final bool enabled;
  final VoidCallback onPick;

  const _ScheduleCard({
    required this.scheduledAt,
    required this.formatScheduled,
    required this.enabled,
    required this.onPick,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: palette.surface2,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: palette.border),
      ),
      child: Row(
        children: [
          Icon(XhareIcons.timePast, size: 17, color: palette.textMuted),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Schedule date & time',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                ),
                Text(
                  scheduledAt == null
                      ? 'Pick at least 1 minute in the future'
                      : formatScheduled(scheduledAt!),
                  style: TextStyle(fontSize: 11.5, color: palette.textMuted),
                ),
              ],
            ),
          ),
          TextButton(
            onPressed: enabled ? onPick : null,
            child: Text(
              scheduledAt == null ? 'Pick' : 'Change',
              style: TextStyle(color: palette.text, fontSize: 12),
            ),
          ),
        ],
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final Widget? action;

  const _SectionHeader({
    required this.icon,
    required this.title,
    required this.subtitle,
    this.action,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 15, color: palette.textMuted),
        const SizedBox(width: 7),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w900),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: TextStyle(fontSize: 10.5, color: palette.textMuted),
              ),
            ],
          ),
        ),
        ?action,
      ],
    );
  }
}

class _SwitchRow extends StatelessWidget {
  final String label;
  final String? subtitle;
  final bool value;
  final bool danger;
  final ValueChanged<bool> onChanged;

  const _SwitchRow({
    required this.label,
    this.subtitle,
    required this.value,
    required this.onChanged,
    this.danger = false,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return SwitchListTile(
      dense: true,
      contentPadding: EdgeInsets.zero,
      title: Text(
        label,
        style: TextStyle(
          fontSize: 12.5,
          fontWeight: FontWeight.w700,
          color: danger ? palette.danger : null,
        ),
      ),
      subtitle: subtitle == null
          ? null
          : Text(
              subtitle!,
              style: TextStyle(fontSize: 10.5, color: palette.textMuted),
            ),
      value: value,
      activeThumbColor: danger ? XhareColors.warning : palette.text,
      onChanged: onChanged,
    );
  }
}