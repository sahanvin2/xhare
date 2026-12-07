import 'dart:async';
import 'dart:math' as math;

import 'package:audioplayers/audioplayers.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';

String formatChatAudioDuration(Duration d) {
  final totalSec = math.max(0, d.inSeconds);
  final m = totalSec ~/ 60;
  final s = totalSec % 60;
  return '$m:${s < 10 ? '0' : ''}$s';
}

/// Global single-instance voice note playback manager so playing a new voice
/// message automatically pauses the previous one cleanly.
class XhareVoicePlaybackHub extends ChangeNotifier {
  XhareVoicePlaybackHub._() {
    _posSub = _player.onPositionChanged.listen((pos) {
      _position = pos;
      notifyListeners();
    });
    _durSub = _player.onDurationChanged.listen((dur) {
      if (dur.inMilliseconds > 0) {
        _duration = dur;
        notifyListeners();
      }
    });
    _stateSub = _player.onPlayerStateChanged.listen((st) {
      _state = st;
      if (st == PlayerState.completed) {
        _position = Duration.zero;
        _playing = false;
      } else {
        _playing = st == PlayerState.playing;
      }
      notifyListeners();
    });
  }

  static final XhareVoicePlaybackHub instance = XhareVoicePlaybackHub._();

  final AudioPlayer _player = AudioPlayer();
  StreamSubscription<Duration>? _posSub;
  StreamSubscription<Duration>? _durSub;
  StreamSubscription<PlayerState>? _stateSub;

  String? _activeId;
  bool _playing = false;
  bool _loading = false;
  double _speed = 1.0;
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;
  PlayerState _state = PlayerState.stopped;

  String? get activeId => _activeId;
  bool get isPlaying => _playing;
  bool get isLoading => _loading;
  double get speed => _speed;
  Duration get position => _position;
  Duration get duration => _duration;
  PlayerState get state => _state;

  Future<void> toggle(String messageId, String url, {int fallbackDurationMs = 0}) async {
    if (url.isEmpty) return;
    if (_activeId == messageId) {
      if (_playing) {
        await _player.pause();
      } else if (_state == PlayerState.paused) {
        await _player.resume();
      } else {
        _position = Duration.zero;
        _loading = true;
        notifyListeners();
        try {
          await _player.play(UrlSource(url));
          await _player.setPlaybackRate(_speed);
        } finally {
          _loading = false;
          notifyListeners();
        }
      }
      return;
    }

    _activeId = messageId;
    _position = Duration.zero;
    _duration = fallbackDurationMs > 0
        ? Duration(milliseconds: fallbackDurationMs)
        : Duration.zero;
    _loading = true;
    notifyListeners();
    try {
      await _player.stop();
      await _player.play(UrlSource(url));
      await _player.setPlaybackRate(_speed);
    } catch (_) {
      _playing = false;
    } finally {
      _loading = false;
      notifyListeners();
    }
  }

  Future<void> seekRatio(String messageId, double ratio, int fallbackDurationMs) async {
    if (_activeId != messageId) return;
    final totalMs = _duration.inMilliseconds > 0 ? _duration.inMilliseconds : fallbackDurationMs;
    if (totalMs <= 0) return;
    final clamped = ratio.clamp(0.0, 1.0);
    final target = Duration(milliseconds: (totalMs * clamped).round());
    _position = target;
    notifyListeners();
    try {
      await _player.seek(target);
    } catch (_) {}
  }

  Future<void> cycleSpeed() async {
    _speed = _speed == 1.0 ? 1.5 : (_speed == 1.5 ? 2.0 : 1.0);
    notifyListeners();
    try {
      if (_playing) {
        await _player.setPlaybackRate(_speed);
      }
    } catch (_) {}
  }

  Future<void> stopAll() async {
    _activeId = null;
    _playing = false;
    _loading = false;
    _position = Duration.zero;
    notifyListeners();
    try {
      await _player.stop();
    } catch (_) {}
  }

  @override
  void dispose() {
    _posSub?.cancel();
    _durSub?.cancel();
    _stateSub?.cancel();
    _player.dispose();
    super.dispose();
  }
}

/// WhatsApp / Instagram-style voice note message bubble with scrubbable waveform
/// bars, speed toggle (1x / 1.5x / 2x), and shared single-player audio control.
class XhareChatVoiceBubble extends StatelessWidget {
  final String messageId;
  final XhareChatAttachment attachment;
  final bool isMe;

  const XhareChatVoiceBubble({
    super.key,
    required this.messageId,
    required this.attachment,
    required this.isMe,
  });

  List<double> _waveformBars() {
    var seed = 17;
    for (final code in messageId.codeUnits) {
      seed = ((seed * 31) + code) & 0x7fffffff;
    }
    final out = <double>[];
    for (var i = 0; i < 26; i++) {
      seed = ((seed * 1103515245) + 12345) & 0x7fffffff;
      final n = (seed % 100) / 100.0;
      final envelope = math.sin(((i + 1) / 27.0) * math.pi);
      out.add((0.24 + (n * 0.56 + envelope * 0.25)).clamp(0.22, 1.0));
    }
    return out;
  }

  @override
  Widget build(BuildContext context) {
    final hub = XhareVoicePlaybackHub.instance;
    final palette = context.palette;
    final bars = _waveformBars();

    return AnimatedBuilder(
      animation: hub,
      builder: (context, _) {
        final isActive = hub.activeId == messageId;
        final isPlaying = isActive && hub.isPlaying;
        final isLoading = isActive && hub.isLoading;
        final totalMs = isActive && hub.duration.inMilliseconds > 0
            ? hub.duration.inMilliseconds
            : attachment.durationMs;
        final posMs = isActive ? hub.position.inMilliseconds : 0;
        final progress = totalMs > 0 ? (posMs / totalMs).clamp(0.0, 1.0) : 0.0;
        final shownDur = isActive && (isPlaying || posMs > 0)
            ? formatChatAudioDuration(Duration(milliseconds: posMs))
            : formatChatAudioDuration(Duration(milliseconds: totalMs));

        final fg = isMe ? Colors.white : palette.text;
        final mutedFg = isMe ? Colors.white70 : palette.textMuted;
        final btnBg = isMe ? Colors.white : XhareColors.primary;
        final btnFg = isMe ? XhareColors.primary : Colors.white;
        final activeBar = isMe ? Colors.white : XhareColors.primary;
        final idleBar = isMe
            ? Colors.white.withValues(alpha: 0.36)
            : palette.textMuted.withValues(alpha: 0.35);

        return SizedBox(
          width: 228,
          child: Row(
            children: [
              InkWell(
                onTap: () => hub.toggle(
                  messageId,
                  attachment.url,
                  fallbackDurationMs: attachment.durationMs,
                ),
                borderRadius: BorderRadius.circular(999),
                child: Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: btnBg,
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: isLoading
                      ? SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: btnFg,
                          ),
                        )
                      : Icon(
                          isPlaying ? XhareIcons.pause : XhareIcons.playSolid,
                          size: 16,
                          color: btnFg,
                        ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    LayoutBuilder(
                      builder: (ctx, box) => GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTapDown: (d) {
                          if (!isActive) {
                            hub.toggle(
                              messageId,
                              attachment.url,
                              fallbackDurationMs: attachment.durationMs,
                            );
                          } else if (box.maxWidth > 0) {
                            hub.seekRatio(
                              messageId,
                              d.localPosition.dx / box.maxWidth,
                              attachment.durationMs,
                            );
                          }
                        },
                        child: SizedBox(
                          height: 26,
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              for (var i = 0; i < bars.length; i++)
                                Container(
                                  width: 2.6,
                                  height: 6 + bars[i] * 18,
                                  decoration: BoxDecoration(
                                    color: (i / bars.length) <= progress && isActive
                                        ? activeBar
                                        : idleBar,
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 3),
                    Row(
                      children: [
                        Text(
                          shownDur,
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
                            color: mutedFg,
                          ),
                        ),
                        const Spacer(),
                        if (isActive)
                          InkWell(
                            onTap: hub.cycleSpeed,
                            borderRadius: BorderRadius.circular(99),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                              decoration: BoxDecoration(
                                color: isMe
                                    ? Colors.white.withValues(alpha: 0.22)
                                    : palette.surface2,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Text(
                                '${hub.speed == hub.speed.roundToDouble() ? hub.speed.toInt() : hub.speed}x',
                                style: TextStyle(
                                  fontSize: 9.5,
                                  fontWeight: FontWeight.w900,
                                  color: fg,
                                ),
                              ),
                            ),
                          )
                        else
                          Text(
                            'Voice',
                            style: TextStyle(fontSize: 10, color: mutedFg),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// Crisp rounded image attachment bubble with fullscreen pinch-to-zoom viewer.
class XhareChatImageBubble extends StatelessWidget {
  final XhareChatAttachment attachment;
  final String? caption;

  const XhareChatImageBubble({
    super.key,
    required this.attachment,
    this.caption,
  });

  void _openLightbox(BuildContext context) {
    Navigator.of(context).push(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (ctx) => Scaffold(
          backgroundColor: Colors.black,
          appBar: AppBar(
            backgroundColor: Colors.black.withValues(alpha: 0.7),
            foregroundColor: Colors.white,
            elevation: 0,
            leading: IconButton(
              icon: const Icon(XhareIcons.cross, size: 18, color: Colors.white),
              onPressed: () => Navigator.of(ctx).pop(),
            ),
            title: const Text('Photo', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
          ),
          body: Column(
            children: [
              Expanded(
                child: InteractiveViewer(
                  minScale: 0.8,
                  maxScale: 4.5,
                  child: Center(
                    child: CachedNetworkImage(
                      imageUrl: attachment.url,
                      fit: BoxFit.contain,
                      placeholder: (_, _) => const CircularProgressIndicator(color: Colors.white),
                      errorWidget: (_, _, _) => const Icon(
                        XhareIcons.picture,
                        color: Colors.white54,
                        size: 48,
                      ),
                    ),
                  ),
                ),
              ),
              if (caption != null && caption!.trim().isNotEmpty)
                SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(18, 8, 18, 18),
                    child: Text(
                      caption!.trim(),
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white, fontSize: 13.5),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return GestureDetector(
      onTap: () => _openLightbox(context),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            maxWidth: 236,
            maxHeight: 290,
            minWidth: 140,
            minHeight: 110,
          ),
          child: Container(
            color: palette.surface2,
            child: CachedNetworkImage(
              imageUrl: attachment.url,
              fit: BoxFit.cover,
              placeholder: (_, _) => const SizedBox(
                width: 210,
                height: 170,
                child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
              ),
              errorWidget: (_, _, _) => SizedBox(
                width: 210,
                height: 120,
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(XhareIcons.picture, color: palette.textMuted, size: 28),
                      const SizedBox(height: 4),
                      Text(
                        'Photo unavailable',
                        style: TextStyle(fontSize: 11, color: palette.textMuted),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Live voice-note recording strip with pulsing dot, elapsed timer, live mic
/// amplitude waveform, cancel button, and instant send button.
class XhareChatVoiceRecorderBar extends StatelessWidget {
  final Duration elapsed;
  final List<double> levels;
  final bool sending;
  final VoidCallback onCancel;
  final VoidCallback onSend;

  const XhareChatVoiceRecorderBar({
    super.key,
    required this.elapsed,
    required this.levels,
    required this.sending,
    required this.onCancel,
    required this.onSend,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final visible = levels.length > 22 ? levels.sublist(levels.length - 22) : levels;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: palette.surface2,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: XhareColors.primary.withValues(alpha: 0.55)),
      ),
      child: Row(
        children: [
          InkWell(
            onTap: sending ? null : onCancel,
            borderRadius: BorderRadius.circular(999),
            child: Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                color: XhareColors.danger.withValues(alpha: 0.14),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.delete_outline_rounded, size: 18, color: XhareColors.danger),
            ),
          ),
          const SizedBox(width: 8),
          Container(
            width: 8,
            height: 8,
            decoration: const BoxDecoration(
              color: XhareColors.primary,
              shape: BoxShape.circle,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            formatChatAudioDuration(elapsed),
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w900,
              fontFeatures: [FontFeature.tabularFigures()],
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: SizedBox(
              height: 24,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.end,
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  for (final lv in visible)
                    Container(
                      width: 2.8,
                      height: 4 + lv.clamp(0.08, 1.0) * 19,
                      margin: const EdgeInsets.symmetric(horizontal: 1.2),
                      decoration: BoxDecoration(
                        color: XhareColors.primary,
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 8),
          InkWell(
            onTap: sending ? null : onSend,
            borderRadius: BorderRadius.circular(999),
            child: Container(
              width: 38,
              height: 38,
              decoration: const BoxDecoration(
                color: XhareColors.primary,
                shape: BoxShape.circle,
              ),
              alignment: Alignment.center,
              child: sending
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : const Icon(XhareIcons.paperPlaneSolid, size: 16, color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }
}
