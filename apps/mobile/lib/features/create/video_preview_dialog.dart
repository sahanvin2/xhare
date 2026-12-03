import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../widgets/xhare_widgets.dart';
import 'upload_seo.dart';
import 'video_probe.dart';

/// Plays the currently selected local video and optionally returns a captured
/// cover frame (PNG bytes). Playback is best-effort: Windows/web builds that
/// cannot initialize `video_player` fall back to a metadata card.
Future<Uint8List?> showUploadVideoPreviewDialog(
  BuildContext context, {
  required String path,
  required String fileName,
  required int durationMs,
  required int sizeBytes,
}) {
  return showDialog<Uint8List?>(
    context: context,
    builder: (_) => _UploadVideoPreviewDialog(
      path: path,
      fileName: fileName,
      durationMs: durationMs,
      sizeBytes: sizeBytes,
    ),
  );
}

class _UploadVideoPreviewDialog extends StatefulWidget {
  final String path;
  final String fileName;
  final int durationMs;
  final int sizeBytes;

  const _UploadVideoPreviewDialog({
    required this.path,
    required this.fileName,
    required this.durationMs,
    required this.sizeBytes,
  });

  @override
  State<_UploadVideoPreviewDialog> createState() =>
      _UploadVideoPreviewDialogState();
}

class _UploadVideoPreviewDialogState extends State<_UploadVideoPreviewDialog> {
  final GlobalKey _frameKey = GlobalKey();
  VideoPlayerController? _controller;
  bool _initializing = true;
  bool _failed = false;
  bool _capturing = false;
  int _lastSecond = -1;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    VideoPlayerController? controller;
    try {
      controller = createLocalVideoController(widget.path);
      await controller.initialize().timeout(const Duration(seconds: 15));
      controller.setLooping(true);
      controller.addListener(_onTick);
      if (!mounted) {
        await controller.dispose();
        return;
      }
      setState(() {
        _controller = controller;
        _initializing = false;
      });
    } catch (_) {
      if (controller != null) {
        await controller.dispose();
      }
      if (mounted) {
        setState(() {
          _failed = true;
          _initializing = false;
        });
      }
    }
  }

  void _onTick() {
    final second = _controller?.value.position.inSeconds ?? -1;
    if (second != _lastSecond && mounted) {
      _lastSecond = second;
      setState(() {});
    }
  }

  @override
  void dispose() {
    _controller?.removeListener(_onTick);
    _controller?.dispose();
    super.dispose();
  }

  void _togglePlay() {
    final c = _controller;
    if (c == null || !c.value.isInitialized) return;
    if (c.value.isPlaying) {
      c.pause();
    } else {
      c.play();
    }
  }

  Future<void> _captureFrame() async {
    final c = _controller;
    if (c == null || !c.value.isInitialized) return;
    setState(() => _capturing = true);
    try {
      final boundary =
          _frameKey.currentContext?.findRenderObject() as RenderRepaintBoundary?;
      if (boundary == null) {
        throw StateError('Preview surface unavailable.');
      }
      final image = await boundary.toImage(pixelRatio: 1.2);
      final raw = await image.toByteData(format: ui.ImageByteFormat.rawRgba);
      final png = await image.toByteData(format: ui.ImageByteFormat.png);
      if (raw == null || png == null) {
        throw StateError('Frame data unavailable.');
      }
      final rawBytes = raw.buffer.asUint8List(raw.offsetInBytes, raw.lengthInBytes);
      if (_looksBlank(rawBytes)) {
        if (mounted) {
          showXhareToast(
            context,
            'This platform returned a blank frame. Use the auto Bunny frame or upload a custom image instead.',
            isError: true,
          );
        }
        return;
      }
      if (mounted) {
        Navigator.of(context).pop(png.buffer.asUint8List(png.offsetInBytes, png.lengthInBytes));
      }
    } catch (_) {
      if (mounted) {
        showXhareToast(
          context,
          'Frame capture is not available here — use the auto Bunny frame or a custom image.',
          isError: true,
        );
      }
    } finally {
      if (mounted) setState(() => _capturing = false);
    }
  }

  /// Textures / platform views cannot always be rasterized; reject uniform output.
  bool _looksBlank(Uint8List rgba) {
    if (rgba.length < 4) return true;
    final stride = ((rgba.length ~/ 4) ~/ 4000).clamp(1, 1000).toInt();
    final step = stride * 4;
    var min = 255;
    var max = 0;
    for (var i = 0; i + 2 < rgba.length; i += step) {
      final lum = (rgba[i] + rgba[i + 1] + rgba[i + 2]) ~/ 3;
      if (lum < min) min = lum;
      if (lum > max) max = lum;
    }
    return (max - min) < 4;
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final controller = _controller;
    final duration = widget.durationMs > 0
        ? widget.durationMs
        : (controller?.value.duration.inMilliseconds ?? 0);
    final position = controller?.value.position.inMilliseconds ?? 0;
    final sizeLabel = formatFileSize(widget.sizeBytes);
    final durationLabel = formatDurationClock(duration);

    return Dialog(
      backgroundColor: palette.surface1,
      insetPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 24),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      widget.fileName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: Icon(XhareIcons.cross, size: 17, color: palette.textMuted),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              Text(
                '$durationLabel · $sizeLabel',
                style: TextStyle(fontSize: 11.5, color: palette.textMuted),
              ),
              const SizedBox(height: 10),
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  color: palette.bg,
                  height: 250,
                  child: _initializing
                      ? const Center(child: CircularProgressIndicator())
                      : _failed
                          ? _FallbackFrame(
                              fileName: widget.fileName,
                              durationLabel: durationLabel,
                              sizeLabel: sizeLabel,
                            )
                          : RepaintBoundary(
                              key: _frameKey,
                              child: Center(
                                child: AspectRatio(
                                  aspectRatio: controller!.value.aspectRatio == 0
                                      ? 16 / 9
                                      : controller.value.aspectRatio,
                                  child: VideoPlayer(controller),
                                ),
                              ),
                            ),
                ),
              ),
              if (controller != null && controller.value.isInitialized) ...[
                const SizedBox(height: 8),
                VideoProgressIndicator(
                  controller,
                  allowScrubbing: true,
                  colors: VideoProgressColors(
                    playedColor: palette.primary,
                    bufferedColor: palette.surface3,
                    backgroundColor: palette.surface2,
                  ),
                ),
                Row(
                  children: [
                    IconButton(
                      tooltip: controller.value.isPlaying ? 'Pause' : 'Play',
                      icon: Icon(
                        controller.value.isPlaying
                            ? XhareIcons.pause
                            : XhareIcons.play,
                        size: 20,
                      ),
                      onPressed: _togglePlay,
                    ),
                    Expanded(
                      child: Text(
                        '${formatDurationClock(position)} / $durationLabel',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontFamily: 'monospace',
                          color: palette.textMuted,
                        ),
                      ),
                    ),
                    Text(
                      'Scrub to pick a cover frame',
                      style: TextStyle(fontSize: 11, color: palette.textMuted),
                    ),
                  ],
                ),
              ],
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(
                    onPressed: () => Navigator.of(context).pop(),
                    child: const Text('Keep auto frame'),
                  ),
                  const SizedBox(width: 6),
                  FilledButton.icon(
                    onPressed: _capturing ||
                            controller == null ||
                            !controller.value.isInitialized
                        ? null
                        : _captureFrame,
                    icon: _capturing
                        ? const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(XhareIcons.picture, size: 14),
                    label: Text(
                      _capturing ? 'Capturing...' : 'Use frame as cover',
                    ),
                    style: FilledButton.styleFrom(
                      backgroundColor: Theme.of(context).brightness == Brightness.dark
                          ? Colors.white
                          : const Color(0xFF18181B),
                      foregroundColor: Theme.of(context).brightness == Brightness.dark
                          ? Colors.black
                          : Colors.white,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FallbackFrame extends StatelessWidget {
  final String fileName;
  final String durationLabel;
  final String sizeLabel;

  const _FallbackFrame({
    required this.fileName,
    required this.durationLabel,
    required this.sizeLabel,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const XhareMediaPlayButton(size: 56),
            const SizedBox(height: 10),
            Text(
              fileName,
              maxLines: 2,
              textAlign: TextAlign.center,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w800,
                color: palette.text,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              '$durationLabel · $sizeLabel',
              style: TextStyle(fontSize: 11.5, color: palette.textMuted),
            ),
            const SizedBox(height: 8),
            Text(
              'In-app playback is not available on this platform. The video still uploads normally.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 11, color: palette.textMuted),
            ),
          ],
        ),
      ),
    );
  }
}