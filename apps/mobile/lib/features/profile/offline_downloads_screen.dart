import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:video_player/video_player.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_audio_controller.dart';
import '../../services/xhare_native_bridge.dart';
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
    unawaited(_mgr.ensureLoaded().then((_) => _mgr.repairMissingThumbnails()));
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
                        MaterialPageRoute(
                          builder: (_) => OfflineVideoPlayerScreen(
                            video: item,
                            playlist: saved,
                          ),
                        ),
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
                                width: 122,
                                height: 74,
                                child: Stack(
                                  fit: StackFit.expand,
                                  children: [
                                    Container(
                                      decoration: const BoxDecoration(
                                        gradient: LinearGradient(
                                          begin: Alignment.topLeft,
                                          end: Alignment.bottomRight,
                                          colors: [Color(0xFF2B121B), Color(0xFF14141D)],
                                        ),
                                      ),
                                    ),
                                    if (localThumb != null)
                                      localThumb
                                    else if (item.thumbUrl.isNotEmpty)
                                      XhareNetworkImage(
                                        imageUrl: item.thumbUrl,
                                        fit: BoxFit.cover,
                                        errorBg: const Color(0xFF22131A),
                                      ),
                                    Container(color: Colors.black.withValues(alpha: 0.24)),
                                    Center(
                                      child: Container(
                                        width: 32,
                                        height: 32,
                                        decoration: BoxDecoration(
                                          color: XhareColors.primary.withValues(alpha: 0.90),
                                          shape: BoxShape.circle,
                                          boxShadow: [
                                            BoxShadow(
                                              color: Colors.black.withValues(alpha: 0.45),
                                              blurRadius: 8,
                                            ),
                                          ],
                                        ),
                                        child: const Icon(XhareIcons.play, color: Colors.white, size: 15),
                                      ),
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

/// Fullscreen-capable 100% offline local MP4 video player (MX-Player / YouTube grade).
/// Features:
/// - Smooth non-blocking timeline scrubber (seeks once on drag end + throttled 250ms ticks)
/// - `« 10s` / `10s »` buttons + left/right double-tap seek with animated badge feedback
/// - Working Portrait ↔ Landscape rotate + Fit/Fill zoom toggle
/// - Reliable Screen Lock / Unlock pill (blocks accidental taps & shows tap-to-unlock hint)
/// - Keep Screen Awake (`FLAG_KEEP_SCREEN_ON`) while playing
/// - Background Audio playback when screen turns OFF + lock-screen MediaSession controls
/// - Android Picture-in-Picture (PiP) floating mini player
/// - Prev / Next saved video controls when opened from the Offline Downloads list
class OfflineVideoPlayerScreen extends StatefulWidget {
  final XhareOfflineVideo video;
  final List<XhareOfflineVideo> playlist;

  const OfflineVideoPlayerScreen({
    super.key,
    required this.video,
    this.playlist = const [],
  });

  @override
  State<OfflineVideoPlayerScreen> createState() => _OfflineVideoPlayerScreenState();
}

class _OfflineVideoPlayerScreenState extends State<OfflineVideoPlayerScreen>
    with WidgetsBindingObserver {
  static const String _prefBgVideoPlayKey = 'xhare_bg_video_play';
  static const List<double> _speeds = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

  late List<XhareOfflineVideo> _queue;
  int _queueIndex = 0;
  VideoPlayerController? _ctrl;
  bool _ready = false;
  bool _playing = false;
  bool _showChrome = true;
  bool _locked = false;
  bool _showUnlockHint = false;
  bool _landscape = false;
  bool _zoomFill = false;
  bool _bgAudioEnabled = true;
  bool _inPip = false;
  bool _holdingWakeLock = false;
  bool _ownsMediaSession = false;
  double _speed = 1.0;
  double? _draggingMs;
  int _lastPaintedPosMs = 0;
  String? _error;
  String? _seekBadgeText;
  bool _seekBadgeLeft = true;
  Offset? _lastDoubleTapLocal;
  Timer? _hideTimer;
  Timer? _unlockHintTimer;
  Timer? _seekBadgeTimer;
  int _loadEpoch = 0;

  XhareOfflineVideo get _current => _queue[_queueIndex];
  bool get _hasPrev => _queue.length > 1 && _queueIndex > 0;
  bool get _hasNext => _queue.length > 1 && _queueIndex < _queue.length - 1;
  bool get _isAndroid => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _inPip = XhareNativeBridge.inPipMode.value;
    XhareNativeBridge.inPipMode.addListener(_onPipChanged);
    _queue = widget.playlist.isNotEmpty
        ? List<XhareOfflineVideo>.from(widget.playlist)
        : [widget.video];
    final idx = _queue.indexWhere((e) => e.key == widget.video.key);
    _queueIndex = idx >= 0 ? idx : 0;
    XhareVideoPlayerBox.pauseAllPlayers();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    unawaited(_loadBgPref());
    unawaited(_loadCurrentVideo());
  }

  Future<void> _loadBgPref() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getBool(_prefBgVideoPlayKey);
      if (saved != null && mounted) {
        setState(() => _bgAudioEnabled = saved);
        _syncPipConfig(_playing);
      }
    } catch (_) {}
  }

  Future<void> _toggleBgAudio() async {
    final next = !_bgAudioEnabled;
    setState(() => _bgAudioEnabled = next);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_prefBgVideoPlayKey, next);
    } catch (_) {}
    _syncPipConfig(_playing);
    if (!next && _ownsMediaSession) {
      _ownsMediaSession = false;
      XhareAudioController.clearVideoMediaSession();
    }
    if (mounted) {
      showXhareToast(
        context,
        next
            ? 'Background audio ON (plays with screen OFF)'
            : 'Background audio OFF',
      );
    }
    _scheduleHide();
  }

  void _syncWakeLock(bool wantOn) {
    if (!_isAndroid || wantOn == _holdingWakeLock) return;
    _holdingWakeLock = wantOn;
    unawaited(XhareNativeBridge.setKeepScreenOn(wantOn));
  }

  void _syncPipConfig(bool playing) {
    if (!_isAndroid) return;
    final sz = _ctrl?.value.size;
    final w = (sz != null && sz.width > 0) ? sz.width.round() : 16;
    final h = (sz != null && sz.height > 0) ? sz.height.round() : 9;
    unawaited(XhareNativeBridge.setPipConfig(
      enabled: playing && _bgAudioEnabled,
      width: w,
      height: h,
    ));
  }

  void _onPipChanged() {
    if (!mounted) return;
    final next = XhareNativeBridge.inPipMode.value;
    if (next != _inPip) {
      setState(() {
        _inPip = next;
        if (next) {
          _showChrome = false;
          _showUnlockHint = false;
        }
      });
    }
  }

  void _handleMediaAction(String action) {
    final c = _ctrl;
    if (!mounted || c == null || !_ready) return;
    switch (action) {
      case 'play':
        c.play();
        _registerMediaNotification(true);
        break;
      case 'pause':
        c.pause();
        _registerMediaNotification(false);
        break;
      case 'next':
        if (_hasNext) unawaited(_playIndex(_queueIndex + 1));
        break;
      case 'prev':
        if (_hasPrev) {
          unawaited(_playIndex(_queueIndex - 1));
        } else {
          c.seekTo(Duration.zero);
        }
        break;
      case 'stop':
        c.pause();
        _ownsMediaSession = false;
        XhareAudioController.clearVideoMediaSession();
        break;
    }
  }

  void _registerMediaNotification(bool playing) {
    _ownsMediaSession = true;
    XhareAudioController.registerVideoMediaSession(
      title: _current.title,
      subtitle: 'Offline · ${_current.quality} · ${_current.audioLabel}',
      playing: playing,
      onAction: _handleMediaAction,
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      if (_ownsMediaSession) {
        _ownsMediaSession = false;
        XhareAudioController.clearVideoMediaSession();
      }
      final playing = _ctrl?.value.isPlaying ?? false;
      _syncWakeLock(playing);
      _syncPipConfig(playing);
      if (mounted && playing != _playing) {
        setState(() => _playing = playing);
      }
      return;
    }
    if (XhareNativeBridge.inPipMode.value) return;
    if (state == AppLifecycleState.inactive) {
      if (_isAndroid && _bgAudioEnabled && _playing && _ready) {
        _registerMediaNotification(true);
      }
      return;
    }
    if (_isAndroid && _bgAudioEnabled && _playing && _ready) {
      _syncWakeLock(false);
      _registerMediaNotification(true);
    } else {
      _syncWakeLock(false);
      _ctrl?.pause();
    }
  }

  void _onVideoTick() {
    final c = _ctrl;
    if (c == null || !mounted) return;
    if (c.value.hasError) {
      _syncWakeLock(false);
      setState(() {
        _playing = false;
        _error = 'Playback error on local MP4 file.';
      });
      return;
    }
    final isPlaying = c.value.isPlaying;
    final posMs = c.value.position.inMilliseconds;
    final durMs = c.value.duration.inMilliseconds;
    final isFg = WidgetsBinding.instance.lifecycleState == null ||
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed;
    _syncWakeLock(isPlaying && isFg);

    // Auto-advance to next saved video on completion
    if (_hasNext && durMs > 1000 && posMs >= durMs - 250 && !isPlaying && _draggingMs == null) {
      unawaited(_playIndex(_queueIndex + 1));
      return;
    }

    if (isPlaying != _playing) {
      _lastPaintedPosMs = posMs;
      _syncPipConfig(isPlaying);
      if (_ownsMediaSession) {
        _registerMediaNotification(isPlaying);
      }
      setState(() => _playing = isPlaying);
    } else if (_draggingMs == null && (posMs - _lastPaintedPosMs).abs() >= 250) {
      _lastPaintedPosMs = posMs;
      setState(() {});
    }
  }

  Future<void> _playIndex(int idx) async {
    if (idx < 0 || idx >= _queue.length) return;
    setState(() {
      _queueIndex = idx;
      _draggingMs = null;
      _lastPaintedPosMs = 0;
    });
    await _loadCurrentVideo();
  }

  Future<void> _loadCurrentVideo() async {
    final epoch = ++_loadEpoch;
    final old = _ctrl;
    _ctrl = null;
    old?.removeListener(_onVideoTick);
    await old?.dispose().catchError((_) {});

    if (mounted) {
      setState(() {
        _ready = false;
        _playing = false;
        _error = null;
        _draggingMs = null;
      });
    }

    final c = createOfflineFileVideoController(_current.filePath);
    if (c == null) {
      _syncWakeLock(false);
      if (mounted) setState(() => _error = 'Offline video file not found on device.');
      return;
    }

    try {
      await c.initialize();
      if (!mounted || epoch != _loadEpoch) {
        await c.dispose().catchError((_) {});
        return;
      }
      await c.setLooping(false);
      await c.setPlaybackSpeed(_speed);
      c.addListener(_onVideoTick);
      await c.play();
      _ctrl = c;
      _syncWakeLock(true);
      _syncPipConfig(true);
      if (_ownsMediaSession) {
        _registerMediaNotification(true);
      }
      if (mounted) {
        setState(() {
          _ready = true;
          _playing = true;
        });
        if (!_locked && _showChrome) _scheduleHide();
      }
    } catch (_) {
      await c.dispose().catchError((_) {});
      _syncWakeLock(false);
      if (mounted && epoch == _loadEpoch) {
        setState(() => _error = 'Could not play offline MP4 file.');
      }
    }
  }

  void _scheduleHide() {
    _hideTimer?.cancel();
    if (_draggingMs != null) return;
    _hideTimer = Timer(const Duration(seconds: 3), () {
      if (mounted && _draggingMs == null && (_ctrl?.value.isPlaying ?? false)) {
        setState(() => _showChrome = false);
      }
    });
  }

  void _flashUnlockHint() {
    _unlockHintTimer?.cancel();
    setState(() => _showUnlockHint = true);
    _unlockHintTimer = Timer(const Duration(seconds: 3), () {
      if (mounted && _locked) {
        setState(() => _showUnlockHint = false);
      }
    });
  }

  void _toggleLock() {
    HapticFeedback.selectionClick();
    _hideTimer?.cancel();
    _unlockHintTimer?.cancel();
    final nextLocked = !_locked;
    setState(() {
      _locked = nextLocked;
      _showChrome = !nextLocked;
      _showUnlockHint = nextLocked;
    });
    if (nextLocked) {
      _flashUnlockHint();
    } else {
      _scheduleHide();
    }
  }

  void _toggleRotate() {
    HapticFeedback.selectionClick();
    final next = !_landscape;
    setState(() => _landscape = next);
    SystemChrome.setPreferredOrientations(
      next
          ? [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]
          : [DeviceOrientation.portraitUp],
    );
    _scheduleHide();
  }

  void _toggleZoom() {
    HapticFeedback.selectionClick();
    setState(() => _zoomFill = !_zoomFill);
    showXhareToast(context, _zoomFill ? 'Zoom: Fill screen' : 'Zoom: Fit video');
    _scheduleHide();
  }

  void _cycleSpeed() {
    final curIdx = _speeds.indexOf(_speed);
    final next = _speeds[(curIdx + 1) % _speeds.length];
    setState(() => _speed = next);
    _ctrl?.setPlaybackSpeed(next);
    _scheduleHide();
  }

  Future<void> _seekBy(int deltaMs, {bool showBadge = true}) async {
    final c = _ctrl;
    if (c == null || !_ready) return;
    final dur = c.value.duration.inMilliseconds;
    if (dur <= 0) return;
    final basePos = _draggingMs?.round() ?? c.value.position.inMilliseconds;
    final next = (basePos + deltaMs).clamp(0, dur);
    setState(() => _lastPaintedPosMs = next);
    await c.seekTo(Duration(milliseconds: next));
    if (showBadge && mounted) {
      _seekBadgeTimer?.cancel();
      setState(() {
        _seekBadgeLeft = deltaMs < 0;
        _seekBadgeText = deltaMs < 0 ? '« ${(-deltaMs / 1000).round()}s' : '${(deltaMs / 1000).round()}s »';
      });
      _seekBadgeTimer = Timer(const Duration(milliseconds: 650), () {
        if (mounted) setState(() => _seekBadgeText = null);
      });
    }
    if (_showChrome) _scheduleHide();
  }

  void _handleDoubleTap() {
    if (_locked || !_ready || _inPip) return;
    final width = MediaQuery.of(context).size.width;
    final tapX = _lastDoubleTapLocal?.dx ?? (width / 2);
    if (tapX < width * 0.36) {
      HapticFeedback.lightImpact();
      unawaited(_seekBy(-10000));
    } else if (tapX > width * 0.64) {
      HapticFeedback.lightImpact();
      unawaited(_seekBy(10000));
    } else {
      _togglePlayPause();
    }
  }

  void _togglePlayPause() {
    final c = _ctrl;
    if (c == null || !_ready) return;
    if (c.value.isPlaying) {
      c.pause();
      setState(() => _playing = false);
      _hideTimer?.cancel();
    } else {
      final dur = c.value.duration.inMilliseconds;
      if (dur > 0 && c.value.position.inMilliseconds >= dur - 300) {
        c.seekTo(Duration.zero);
      }
      c.play();
      setState(() => _playing = true);
      _scheduleHide();
    }
  }

  Future<void> _enterPip() async {
    if (!_isAndroid) return;
    final sz = _ctrl?.value.size;
    final w = (sz != null && sz.width > 0) ? sz.width.round() : 16;
    final h = (sz != null && sz.height > 0) ? sz.height.round() : 9;
    final ok = await XhareNativeBridge.enterPip(width: w, height: h);
    if (!ok && mounted) {
      showXhareToast(
        context,
        'Mini player (PiP) is unavailable or disabled in Android settings.',
        isError: true,
      );
    }
  }

  Future<void> _exportCurrent() async {
    final ok = await XhareOfflineDownloadManager.instance.exportToPhoneDownloads(_current);
    if (!mounted) return;
    showXhareToast(
      context,
      ok ? 'Saved copy to Phone Downloads/XHARE!' : 'Could not export video.',
      isError: !ok,
    );
    _scheduleHide();
  }

  @override
  void dispose() {
    _loadEpoch += 1;
    _hideTimer?.cancel();
    _unlockHintTimer?.cancel();
    _seekBadgeTimer?.cancel();
    XhareNativeBridge.inPipMode.removeListener(_onPipChanged);
    WidgetsBinding.instance.removeObserver(this);
    _syncWakeLock(false);
    _syncPipConfig(false);
    if (_ownsMediaSession) {
      _ownsMediaSession = false;
      XhareAudioController.clearVideoMediaSession();
    }
    _ctrl?.removeListener(_onVideoTick);
    _ctrl?.dispose();
    SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = _ctrl;
    final livePosMs = c?.value.position.inMilliseconds ?? 0;
    final rawDurMs = c?.value.duration.inMilliseconds ?? _current.durationMs;
    final durMs = rawDurMs > 0 ? rawDurMs : 1;
    final displayPosMs = (_draggingMs?.round() ?? livePosMs).clamp(0, durMs);
    final pad = MediaQuery.of(context).padding;
    final showControls = !_inPip && !_locked && _showChrome;
    final videoSize = c?.value.size;
    final vw = (videoSize != null && videoSize.width > 0) ? videoSize.width : 1280.0;
    final vh = (videoSize != null && videoSize.height > 0) ? videoSize.height : 720.0;

    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // 1. Video surface + Tap / Double-Tap Gesture layer (underneath explicit control buttons)
          Positioned.fill(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                if (_inPip) return;
                if (_locked) {
                  _flashUnlockHint();
                  return;
                }
                setState(() => _showChrome = !_showChrome);
                if (_showChrome) {
                  _scheduleHide();
                } else {
                  _hideTimer?.cancel();
                }
              },
              onDoubleTapDown: (d) => _lastDoubleTapLocal = d.localPosition,
              onDoubleTap: _handleDoubleTap,
              child: _error != null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(Icons.error_outline_rounded, color: XhareColors.primary, size: 38),
                            const SizedBox(height: 10),
                            Text(
                              _error!,
                              textAlign: TextAlign.center,
                              style: const TextStyle(color: Colors.white70, fontSize: 13.5),
                            ),
                            const SizedBox(height: 14),
                            FilledButton.icon(
                              onPressed: () => unawaited(_loadCurrentVideo()),
                              style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
                              icon: const Icon(XhareIcons.refresh, size: 15, color: Colors.white),
                              label: const Text('Retry', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                            ),
                          ],
                        ),
                      ),
                    )
                  : (!_ready || c == null)
                      ? const Center(child: CircularProgressIndicator(color: XhareColors.primary))
                      : FittedBox(
                          fit: _zoomFill ? BoxFit.cover : BoxFit.contain,
                          clipBehavior: Clip.hardEdge,
                          child: SizedBox(
                            width: vw,
                            height: vh,
                            child: VideoPlayer(c),
                          ),
                        ),
            ),
          ),

          // 2. Animated double-tap ±10s seek badge
          if (!_inPip && _seekBadgeText != null)
            Positioned(
              left: _seekBadgeLeft ? 28 : null,
              right: _seekBadgeLeft ? null : 28,
              top: 0,
              bottom: 0,
              child: IgnorePointer(
                child: Center(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.78),
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: Colors.white24),
                    ),
                    child: Text(
                      _seekBadgeText!,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 15,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                ),
              ),
            ),

          // 3. Separate Screen Unlock Overlay (NEVER swallowed by underlying video GestureDetector!)
          if (!_inPip && _locked && _showUnlockHint)
            Positioned(
              left: 0,
              right: 0,
              bottom: pad.bottom + 34,
              child: Center(
                child: Material(
                  color: Colors.transparent,
                  child: InkWell(
                    onTap: _toggleLock,
                    borderRadius: BorderRadius.circular(999),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 11),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.84),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: XhareColors.primary, width: 1.6),
                        boxShadow: [
                          BoxShadow(
                            color: XhareColors.primary.withValues(alpha: 0.32),
                            blurRadius: 16,
                          ),
                        ],
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.lock_open_rounded, color: XhareColors.primary, size: 18),
                          SizedBox(width: 8),
                          Text(
                            'Screen Locked · Tap to Unlock',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 12.5,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),

          // 4. Full Interactive Controls Chrome
          if (showControls) ...[
            // Top bar
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: Container(
                padding: EdgeInsets.fromLTRB(
                  pad.left + 8,
                  pad.top + 8,
                  pad.right + 10,
                  18,
                ),
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0xD9000000), Colors.transparent],
                  ),
                ),
                child: Row(
                  children: [
                    IconButton(
                      icon: const Icon(XhareIcons.arrowLeft, color: Colors.white, size: 19),
                      tooltip: 'Back',
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _current.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 14,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 1),
                          Text(
                            'Offline · ${_current.quality} · ${_current.audioLabel}${_queue.length > 1 ? ' · ${_queueIndex + 1}/${_queue.length}' : ''}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: Colors.white70, fontSize: 11),
                          ),
                        ],
                      ),
                    ),
                    if (_isAndroid)
                      IconButton(
                        icon: const Icon(Icons.picture_in_picture_alt_rounded, color: Colors.white, size: 19),
                        tooltip: 'Mini player (PiP)',
                        onPressed: () => unawaited(_enterPip()),
                      ),
                    IconButton(
                      icon: const Icon(Icons.save_alt_rounded, color: Colors.white, size: 19),
                      tooltip: 'Save copy to Phone Downloads',
                      onPressed: () => unawaited(_exportCurrent()),
                    ),
                    IconButton(
                      icon: const Icon(Icons.lock_outline_rounded, color: Colors.white, size: 19),
                      tooltip: 'Lock screen',
                      onPressed: _toggleLock,
                    ),
                  ],
                ),
              ),
            ),

            // Center transport bar: [Prev] «10s  [Play/Pause]  10s» [Next]
            if (_ready)
              Center(
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (_queue.length > 1) ...[
                      IconButton(
                        iconSize: 28,
                        color: _hasPrev ? Colors.white : Colors.white30,
                        style: IconButton.styleFrom(backgroundColor: Colors.black54),
                        tooltip: 'Previous video',
                        onPressed: _hasPrev ? () => unawaited(_playIndex(_queueIndex - 1)) : null,
                        icon: const Icon(Icons.skip_previous_rounded),
                      ),
                      const SizedBox(width: 10),
                    ],
                    IconButton(
                      iconSize: 32,
                      color: Colors.white,
                      style: IconButton.styleFrom(
                        backgroundColor: Colors.black54,
                        padding: const EdgeInsets.all(10),
                      ),
                      tooltip: 'Rewind 10s',
                      onPressed: () => unawaited(_seekBy(-10000)),
                      icon: const Icon(Icons.replay_10_rounded),
                    ),
                    const SizedBox(width: 18),
                    IconButton(
                      iconSize: 40,
                      color: Colors.white,
                      style: IconButton.styleFrom(
                        backgroundColor: XhareColors.primary.withValues(alpha: 0.94),
                        padding: const EdgeInsets.all(14),
                      ),
                      tooltip: _playing ? 'Pause' : 'Play',
                      onPressed: _togglePlayPause,
                      icon: Icon(_playing ? XhareIcons.pause : XhareIcons.play),
                    ),
                    const SizedBox(width: 18),
                    IconButton(
                      iconSize: 32,
                      color: Colors.white,
                      style: IconButton.styleFrom(
                        backgroundColor: Colors.black54,
                        padding: const EdgeInsets.all(10),
                      ),
                      tooltip: 'Forward 10s',
                      onPressed: () => unawaited(_seekBy(10000)),
                      icon: const Icon(Icons.forward_10_rounded),
                    ),
                    if (_queue.length > 1) ...[
                      const SizedBox(width: 10),
                      IconButton(
                        iconSize: 28,
                        color: _hasNext ? Colors.white : Colors.white30,
                        style: IconButton.styleFrom(backgroundColor: Colors.black54),
                        tooltip: 'Next video',
                        onPressed: _hasNext ? () => unawaited(_playIndex(_queueIndex + 1)) : null,
                        icon: const Icon(Icons.skip_next_rounded),
                      ),
                    ],
                  ],
                ),
              ),

            // Bottom timeline scrubber + utility pills (Bg Audio, Speed, Fit/Fill, Rotate)
            if (_ready)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: Container(
                  padding: EdgeInsets.fromLTRB(
                    pad.left + 16,
                    18,
                    pad.right + 16,
                    pad.bottom + 12,
                  ),
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.bottomCenter,
                      end: Alignment.topCenter,
                      colors: [Color(0xE0000000), Colors.transparent],
                    ),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      SliderTheme(
                        data: SliderTheme.of(context).copyWith(
                          trackHeight: 4.5,
                          activeTrackColor: XhareColors.primary,
                          inactiveTrackColor: Colors.white30,
                          thumbColor: Colors.white,
                          overlayColor: XhareColors.primary.withValues(alpha: 0.25),
                          thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 7.5),
                          overlayShape: const RoundSliderOverlayShape(overlayRadius: 16),
                        ),
                        child: Slider(
                          value: displayPosMs.toDouble(),
                          min: 0,
                          max: durMs.toDouble(),
                          onChangeStart: (v) {
                            _hideTimer?.cancel();
                            setState(() => _draggingMs = v);
                          },
                          onChanged: (v) {
                            setState(() => _draggingMs = v);
                          },
                          onChangeEnd: (v) async {
                            final target = v.round().clamp(0, durMs);
                            setState(() {
                              _draggingMs = null;
                              _lastPaintedPosMs = target;
                            });
                            await c?.seekTo(Duration(milliseconds: target));
                            _scheduleHide();
                          },
                        ),
                      ),
                      Row(
                        children: [
                          Text(
                            '${formatDurationMs(displayPosMs)} / ${formatDurationMs(durMs)}',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const Spacer(),
                          if (_isAndroid) ...[
                            _PlayerChip(
                              icon: Icons.headphones_rounded,
                              label: _bgAudioEnabled ? 'Bg ON' : 'Bg OFF',
                              active: _bgAudioEnabled,
                              onTap: () => unawaited(_toggleBgAudio()),
                            ),
                            const SizedBox(width: 6),
                          ],
                          _PlayerChip(
                            label: '${_speed == 1.0 ? '1' : _speed}x',
                            active: _speed != 1.0,
                            onTap: _cycleSpeed,
                          ),
                          const SizedBox(width: 6),
                          _PlayerChip(
                            icon: Icons.fit_screen_rounded,
                            label: _zoomFill ? 'Fill' : 'Fit',
                            active: _zoomFill,
                            onTap: _toggleZoom,
                          ),
                          const SizedBox(width: 6),
                          _PlayerChip(
                            icon: XhareIcons.rotateRight,
                            label: _landscape ? 'Portrait' : 'Rotate',
                            active: _landscape,
                            onTap: _toggleRotate,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }
}

class _PlayerChip extends StatelessWidget {
  final IconData? icon;
  final String label;
  final bool active;
  final VoidCallback onTap;

  const _PlayerChip({
    this.icon,
    required this.label,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
          decoration: BoxDecoration(
            color: active
                ? XhareColors.primary.withValues(alpha: 0.28)
                : Colors.white.withValues(alpha: 0.16),
            borderRadius: BorderRadius.circular(999),
            border: Border.all(
              color: active ? XhareColors.primary : Colors.white24,
            ),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 12.5, color: Colors.white),
                const SizedBox(width: 4),
              ],
              Text(
                label,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
