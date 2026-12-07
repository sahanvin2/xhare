import 'dart:async';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_offline_downloads.dart';
import '../../services/xhare_offline_io_stub.dart'
    if (dart.library.io) '../../services/xhare_offline_io.dart';
import '../../widgets/xhare_widgets.dart';

/// YouTube / VK-style In-App Offline Downloads Library.
/// Lets users track active MP4 downloads, watch saved videos 100% offline with zero internet,
/// export a copy to Android `Downloads/XHARE`, or delete to free storage.
class OfflineDownloadsScreen extends StatefulWidget {
  const OfflineDownloadsScreen({super.key});

  @override
  State<OfflineDownloadsScreen> createState() => _OfflineDownloadsScreenState();
}

class _OfflineDownloadsScreenState extends State<OfflineDownloadsScreen> {
  final _mgr = XhareOfflineDownloadManager.instance;

  @override
  void initState() {
    super.initState();
    unawaited(_mgr.ensureLoaded());
  }

  Future<void> _exportItem(XhareOfflineVideo item) async {
    final ok = await _mgr.exportToPhoneDownloads(item);
    if (!mounted) return;
    showXhareToast(
      context,
      ok ? 'Saved copy to Phone Downloads/XHARE!' : 'Could not export video to Downloads.',
      isError: !ok,
    );
  }

  Future<void> _confirmDelete(XhareOfflineVideo item) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: ctx.palette.surface1,
        title: const Text('Remove offline video?', style: TextStyle(fontWeight: FontWeight.w800)),
        content: Text(
          'Delete "${item.title}" (${item.quality} · ${formatBytesCompact(item.sizeBytes)}) from offline storage?',
          style: TextStyle(color: ctx.palette.textMuted, fontSize: 13),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: XhareColors.danger),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Delete', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
          ),
        ],
      ),
    );
    if (yes == true) {
      await _mgr.deleteDownload(item);
      if (mounted) showXhareToast(context, 'Removed from offline library');
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return AnimatedBuilder(
      animation: _mgr,
      builder: (context, _) {
        final active = _mgr.activeDownloads;
        final saved = _mgr.items;
        return Scaffold(
          appBar: AppBar(
            leading: IconButton(
              icon: const Icon(XhareIcons.arrowLeft, size: 18),
              onPressed: () => Navigator.of(context).pop(),
            ),
            title: const Text('Offline Downloads', style: TextStyle(fontWeight: FontWeight.w900)),
          ),
          body: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 36),
            children: [
              // Storage summary header
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: palette.surface2,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: palette.border),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [XhareColors.primary, Color(0xFFFF4D6D)],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(13),
                        boxShadow: [
                          BoxShadow(
                            color: XhareColors.primary.withValues(alpha: 0.30),
                            blurRadius: 12,
                            offset: const Offset(0, 4),
                          ),
                        ],
                      ),
                      child: const Icon(XhareIcons.download, color: Colors.white, size: 20),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${saved.length} ${saved.length == 1 ? 'video' : 'videos'} saved · ${formatBytesCompact(_mgr.totalBytes)}',
                            style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Watch anytime without internet · All HD qualities free',
                            style: TextStyle(fontSize: 11.5, color: palette.textMuted),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              if (active.isNotEmpty) ...[
                const SizedBox(height: 18),
                Text(
                  'DOWNLOADING (${active.length})',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.7,
                    color: palette.textMuted,
                  ),
                ),
                const SizedBox(height: 8),
                ...active.map((d) {
                  final failed = d.status == 'failed';
                  final pct = d.progress != null ? '${(d.progress! * 100).round()}%' : null;
                  final statusLabel = failed
                      ? (d.error ?? 'Failed')
                      : d.status == 'preparing'
                          ? 'Preparing ${d.quality} MP4 (${d.audioLabel})...'
                          : d.totalBytes > 0
                              ? '${formatBytesCompact(d.receivedBytes)} / ${formatBytesCompact(d.totalBytes)} ($pct)'
                              : '${formatBytesCompact(d.receivedBytes)} downloaded...';
                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: palette.surface1,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: failed
                            ? XhareColors.danger.withValues(alpha: 0.5)
                            : XhareColors.primary.withValues(alpha: 0.48),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                d.title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                              decoration: BoxDecoration(
                                color: palette.surface2,
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                '${d.quality} · ${d.audioLang == 'si' ? 'සිං' : d.audioLang.toUpperCase()}',
                                style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w800),
                              ),
                            ),
                            IconButton(
                              visualDensity: VisualDensity.compact,
                              icon: const Icon(XhareIcons.cross, size: 15),
                              tooltip: failed ? 'Dismiss' : 'Cancel',
                              onPressed: () => failed
                                  ? _mgr.dismissFailed(d.key)
                                  : _mgr.cancelDownload(d.key),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        if (!failed)
                          ClipRRect(
                            borderRadius: BorderRadius.circular(99),
                            child: LinearProgressIndicator(
                              value: d.progress,
                              minHeight: 6,
                              backgroundColor: palette.surface2,
                              color: XhareColors.primary,
                            ),
                          ),
                        const SizedBox(height: 6),
                        Text(
                          statusLabel,
                          style: TextStyle(
                            fontSize: 11.5,
                            color: failed ? XhareColors.danger : palette.textMuted,
                            fontWeight: failed ? FontWeight.w700 : FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  );
                }),
              ],

              const SizedBox(height: 18),
              Text(
                'SAVED VIDEOS',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.7,
                  color: palette.textMuted,
                ),
              ),
              const SizedBox(height: 8),
              if (saved.isEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(vertical: 42, horizontal: 20),
                  decoration: BoxDecoration(
                    color: palette.surface1,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: palette.border),
                  ),
                  child: Column(
                    children: [
                      Icon(XhareIcons.download, size: 36, color: palette.textMuted),
                      const SizedBox(height: 12),
                      const Text(
                        'No offline videos yet',
                        style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Tap Share → Download on any video to save it in up to 1080p Full HD (with Original or සිංහල AI audio) for offline watching.',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 12.5, color: palette.textMuted, height: 1.4),
                      ),
                    ],
                  ),
                )
              else
                ...saved.map((item) {
                  final localThumb = offlineFileImage(item.thumbPath, fit: BoxFit.cover);
                  final isSi = item.audioLang == 'si';
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: InkWell(
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => OfflineVideoPlayerScreen(video: item)),
                      ),
                      borderRadius: BorderRadius.circular(16),
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: palette.surface1,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: palette.border),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(12),
                              child: SizedBox(
                                width: 118,
                                height: 74,
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    if (localThumb != null)
                                      localThumb
                                    else if (item.thumbUrl.isNotEmpty)
                                      XhareNetworkImage(imageUrl: item.thumbUrl, fit: BoxFit.cover)
                                    else
                                      Container(color: const Color(0xFF1A1A22)),
                                    Container(color: Colors.black.withValues(alpha: 0.25)),
                                    const Center(
                                      child: Icon(XhareIcons.playCircle, color: Colors.white, size: 28),
                                    ),
                                    if (item.durationMs > 0)
                                      Positioned(
                                        right: 5,
                                        bottom: 5,
                                        child: Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                                          decoration: BoxDecoration(
                                            color: Colors.black.withValues(alpha: 0.82),
                                            borderRadius: BorderRadius.circular(5),
                                          ),
                                          child: Text(
                                            formatDurationMs(item.durationMs),
                                            style: const TextStyle(
                                              color: Colors.white,
                                              fontSize: 9.5,
                                              fontWeight: FontWeight.w800,
                                            ),
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(width: 11),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    item.title,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                      height: 1.28,
                                    ),
                                  ),
                                  const SizedBox(height: 5),
                                  Wrap(
                                    spacing: 5,
                                    runSpacing: 4,
                                    children: [
                                      _Pill(label: item.quality, bg: XhareColors.primary.withValues(alpha: 0.16), fg: XhareColors.primary),
                                      _Pill(
                                        label: isSi ? 'සිංහල AI' : item.audioLang.toUpperCase(),
                                        bg: isSi ? XhareColors.primary.withValues(alpha: 0.22) : palette.surface2,
                                        fg: isSi ? const Color(0xFFFF4D6D) : palette.textMuted,
                                      ),
                                      _Pill(label: formatBytesCompact(item.sizeBytes), bg: palette.surface2, fg: palette.textMuted),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                            PopupMenuButton<String>(
                              icon: Icon(Icons.more_vert_rounded, size: 19, color: palette.textMuted),
                              onSelected: (choice) {
                                if (choice == 'export') unawaited(_exportItem(item));
                                if (choice == 'delete') unawaited(_confirmDelete(item));
                              },
                              itemBuilder: (_) => const [
                                PopupMenuItem(
                                  value: 'export',
                                  child: Row(
                                    children: [
                                      Icon(Icons.save_alt_rounded, size: 18),
                                      SizedBox(width: 10),
                                      Text('Save copy to Phone Downloads'),
                                    ],
                                  ),
                                ),
                                PopupMenuItem(
                                  value: 'delete',
                                  child: Row(
                                    children: [
                                      Icon(Icons.delete_outline_rounded, size: 18, color: XhareColors.danger),
                                      SizedBox(width: 10),
                                      Text('Delete offline copy', style: TextStyle(color: XhareColors.danger)),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                }),
            ],
          ),
        );
      },
    );
  }
}

class _Pill extends StatelessWidget {
  final String label;
  final Color bg;
  final Color fg;

  const _Pill({required this.label, required this.bg, required this.fg});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
      child: Text(label, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: fg)),
    );
  }
}

/// Fullscreen-capable 100% offline local MP4 video player (works with airplane mode ON!).
class OfflineVideoPlayerScreen extends StatefulWidget {
  final XhareOfflineVideo video;

  const OfflineVideoPlayerScreen({super.key, required this.video});

  @override
  State<OfflineVideoPlayerScreen> createState() => _OfflineVideoPlayerScreenState();
}

class _OfflineVideoPlayerScreenState extends State<OfflineVideoPlayerScreen> {
  VideoPlayerController? _ctrl;
  bool _ready = false;
  bool _showChrome = true;
  bool _landscape = false;
  double _speed = 1.0;
  String? _error;
  Timer? _hideTimer;

  @override
  void initState() {
    super.initState();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    _init();
  }

  Future<void> _init() async {
    final c = createOfflineFileVideoController(widget.video.filePath);
    if (c == null) {
      setState(() => _error = 'Offline video file not found on device.');
      return;
    }
    _ctrl = c;
    try {
      await c.initialize();
      await c.setLooping(false);
      await c.play();
      c.addListener(() {
        if (mounted) setState(() {});
      });
      if (mounted) {
        setState(() => _ready = true);
        _scheduleHide();
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not play offline MP4 file.');
    }
  }

  void _scheduleHide() {
    _hideTimer?.cancel();
    _hideTimer = Timer(const Duration(seconds: 3), () {
      if (mounted && (_ctrl?.value.isPlaying ?? false)) {
        setState(() => _showChrome = false);
      }
    });
  }

  void _toggleRotate() {
    setState(() => _landscape = !_landscape);
    SystemChrome.setPreferredOrientations(
      _landscape
          ? [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]
          : [DeviceOrientation.portraitUp],
    );
  }

  void _cycleSpeed() {
    const speeds = [0.75, 1.0, 1.25, 1.5, 2.0];
    final next = speeds[(speeds.indexOf(_speed) + 1) % speeds.length];
    setState(() => _speed = next);
    _ctrl?.setPlaybackSpeed(next);
  }

  void _seekBy(int deltaMs) {
    final c = _ctrl;
    if (c == null || !_ready) return;
    final dur = c.value.duration.inMilliseconds;
    final next = (c.value.position.inMilliseconds + deltaMs).clamp(0, dur);
    c.seekTo(Duration(milliseconds: next));
    _scheduleHide();
  }

  @override
  void dispose() {
    _hideTimer?.cancel();
    _ctrl?.dispose();
    SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = _ctrl;
    final posMs = c?.value.position.inMilliseconds ?? 0;
    final durMs = (c?.value.duration.inMilliseconds ?? 0).clamp(1, 86400000);
    final playing = c?.value.isPlaying ?? false;

    return Scaffold(
      backgroundColor: Colors.black,
      body: GestureDetector(
        onTap: () {
          setState(() => _showChrome = !_showChrome);
          if (_showChrome) _scheduleHide();
        },
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (_error != null)
              Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(_error!, style: const TextStyle(color: Colors.white70)),
                ),
              )
            else if (!_ready || c == null)
              const Center(child: CircularProgressIndicator(color: XhareColors.primary))
            else
              Center(
                child: AspectRatio(
                  aspectRatio: c.value.aspectRatio > 0 ? c.value.aspectRatio : 16 / 9,
                  child: VideoPlayer(c),
                ),
              ),

            if (_showChrome) ...[
              // Top bar
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: Container(
                  padding: EdgeInsets.fromLTRB(10, MediaQuery.of(context).padding.top + 8, 12, 16),
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Colors.black87, Colors.transparent],
                    ),
                  ),
                  child: Row(
                    children: [
                      IconButton(
                        icon: const Icon(XhareIcons.arrowLeft, color: Colors.white, size: 19),
                        onPressed: () => Navigator.of(context).pop(),
                      ),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              widget.video.title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            Text(
                              'Offline · ${widget.video.quality} · ${widget.video.audioLabel}',
                              style: const TextStyle(color: Colors.white70, fontSize: 11),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        icon: const Icon(XhareIcons.rotateRight, color: Colors.white, size: 18),
                        tooltip: 'Rotate',
                        onPressed: _toggleRotate,
                      ),
                    ],
                  ),
                ),
              ),

              // Center play/pause & ±10s
              if (_ready)
                Center(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        iconSize: 32,
                        color: Colors.white,
                        style: IconButton.styleFrom(backgroundColor: Colors.black54),
                        onPressed: () => _seekBy(-10000),
                        icon: const Icon(Icons.replay_10_rounded),
                      ),
                      const SizedBox(width: 22),
                      IconButton(
                        iconSize: 42,
                        color: Colors.white,
                        style: IconButton.styleFrom(
                          backgroundColor: XhareColors.primary.withValues(alpha: 0.92),
                          padding: const EdgeInsets.all(14),
                        ),
                        onPressed: () {
                          playing ? c!.pause() : c!.play();
                          _scheduleHide();
                        },
                        icon: Icon(playing ? XhareIcons.pause : XhareIcons.play),
                      ),
                      const SizedBox(width: 22),
                      IconButton(
                        iconSize: 32,
                        color: Colors.white,
                        style: IconButton.styleFrom(backgroundColor: Colors.black54),
                        onPressed: () => _seekBy(10000),
                        icon: const Icon(Icons.forward_10_rounded),
                      ),
                    ],
                  ),
                ),

              // Bottom scrubber
              if (_ready)
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: Container(
                    padding: EdgeInsets.fromLTRB(
                      16,
                      14,
                      16,
                      MediaQuery.of(context).padding.bottom + 12,
                    ),
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.bottomCenter,
                        end: Alignment.topCenter,
                        colors: [Colors.black87, Colors.transparent],
                      ),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Row(
                          children: [
                            Text(
                              '${formatDurationMs(posMs)} / ${formatDurationMs(durMs)}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 12,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const Spacer(),
                            InkWell(
                              onTap: _cycleSpeed,
                              borderRadius: BorderRadius.circular(999),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.18),
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  '${_speed == 1.0 ? '1' : _speed}x',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                        SliderTheme(
                          data: SliderTheme.of(context).copyWith(
                            trackHeight: 4,
                            activeTrackColor: XhareColors.primary,
                            inactiveTrackColor: Colors.white30,
                            thumbColor: Colors.white,
                            thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6.5),
                          ),
                          child: Slider(
                            value: posMs.clamp(0, durMs).toDouble(),
                            max: durMs.toDouble(),
                            onChanged: (v) => c!.seekTo(Duration(milliseconds: v.round())),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
