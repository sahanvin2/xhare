import 'dart:ui';

class WebVideoQualityLevel {
  final int index;
  final int height;
  final String label;

  const WebVideoQualityLevel({
    required this.index,
    required this.height,
    required this.label,
  });
}

class WebVideoState {
  final bool initialized;
  final bool playing;
  final bool buffering;
  final bool muted;
  final int positionMs;
  final int durationMs;
  final double rate;
  final int currentLevel;
  final List<WebVideoQualityLevel> levels;
  final String error;

  const WebVideoState({
    this.initialized = false,
    this.playing = false,
    this.buffering = false,
    this.muted = true,
    this.positionMs = 0,
    this.durationMs = 0,
    this.rate = 1.0,
    this.currentLevel = -1,
    this.levels = const [],
    this.error = '',
  });
}

class XhareWebVideoController {
  void Function(String cmd, Object? arg)? _dispatch;
  VoidCallback? _remount;

  void attach(
    void Function(String cmd, Object? arg) dispatcher, {
    VoidCallback? remount,
  }) {
    _dispatch = dispatcher;
    _remount = remount;
  }

  void detach() {
    _dispatch = null;
    _remount = null;
  }

  void play() => _dispatch?.call('play', null);
  void pause() => _dispatch?.call('pause', null);
  void setMuted(bool muted) => _dispatch?.call('mute', muted);
  void seekToMs(int ms) => _dispatch?.call('seek', ms);
  void setRate(double rate) => _dispatch?.call('rate', rate);
  void setQualityLevel(int index) => _dispatch?.call('quality', index);
  void setAudioLang(String lang) => _dispatch?.call('audio', lang);
  void setSubtitleUrl(String url) => _dispatch?.call('subtitle', url);
  void retry() => _remount?.call();
}
