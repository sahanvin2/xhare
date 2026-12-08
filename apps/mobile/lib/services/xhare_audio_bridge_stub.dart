import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';

class XhareAudioBridgeImpl {
  static const MethodChannel _channel = MethodChannel('cc.xhare/native');
  static VideoPlayerController? _ctrl;
  static void Function(bool playing, double posSec, double durSec, bool ended)? _cb;
  static bool _sentEnd = false;

  static Future<void> play(
    String url,
    void Function(bool playing, double posSec, double durSec, bool ended) onState,
  ) async {
    _cb = onState;
    _sentEnd = false;
    await stop();
    final uri = Uri.tryParse(url);
    if (uri == null) return;
    if (defaultTargetPlatform != TargetPlatform.android &&
        defaultTargetPlatform != TargetPlatform.iOS &&
        defaultTargetPlatform != TargetPlatform.macOS) {
      return;
    }
    try {
      final c = VideoPlayerController.networkUrl(
        uri,
        videoPlayerOptions: VideoPlayerOptions(allowBackgroundPlayback: true),
      );
      _ctrl = c;
      await c.initialize();
      c.addListener(() {
        final v = c.value;
        final dur = v.duration.inMilliseconds / 1000.0;
        final pos = v.position.inMilliseconds / 1000.0;
        final ended = dur > 0.5 && pos >= dur - 0.35 && !v.isPlaying;
        if (ended && !_sentEnd) {
          _sentEnd = true;
          _cb?.call(false, pos, dur, true);
        } else {
          _cb?.call(v.isPlaying, pos, dur, false);
        }
      });
      await c.play();
    } catch (_) {}
  }

  static void pause() {
    _ctrl?.pause();
  }

  static void resume() {
    _ctrl?.play();
  }

  static void seek(double sec) {
    _ctrl?.seekTo(Duration(milliseconds: (sec * 1000).round()));
  }

  static Future<void> stop() async {
    try {
      await _ctrl?.pause();
      await _ctrl?.dispose();
    } catch (_) {}
    _ctrl = null;
  }

  static Future<Map<String, String>?> pickAudioFile() async {
    if (defaultTargetPlatform != TargetPlatform.android) return null;
    try {
      final raw = await _channel.invokeMethod<dynamic>('pickAudioFile');
      if (raw is Map) {
        return {
          'filename': (raw['filename'] ?? 'song.mp3').toString(),
          'mimeType': (raw['mimeType'] ?? 'audio/mpeg').toString(),
          'dataUri': (raw['dataUri'] ?? '').toString(),
        };
      }
    } catch (_) {}
    return null;
  }

  static Future<Map<String, String>?> pickSubtitleFile() async {
    if (defaultTargetPlatform != TargetPlatform.android) return null;
    try {
      final raw = await _channel.invokeMethod<dynamic>('pickSubtitleFile');
      if (raw is Map) {
        return {
          'filename': (raw['filename'] ?? 'subtitles.srt').toString(),
          'content': (raw['content'] ?? '').toString(),
        };
      }
    } catch (_) {}
    return null;
  }
}
