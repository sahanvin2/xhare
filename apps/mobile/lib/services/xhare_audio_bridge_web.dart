import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';

@JS('XhareWebAudio.play')
external void _webAudioPlay(JSString url, JSFunction onState);

@JS('XhareWebAudio.pause')
external void _webAudioPause();

@JS('XhareWebAudio.resume')
external void _webAudioResume();

@JS('XhareWebAudio.seek')
external void _webAudioSeek(JSNumber sec);

@JS('XhareWebAudio.stop')
external void _webAudioStop();

@JS('XhareWebAudio.pickAudio')
external void _webPickAudio(JSFunction onDone);

@JS('XhareWebAudio.pickSubtitle')
external void _webPickSubtitle(JSFunction onDone);

class XhareAudioBridgeImpl {
  static Future<void> play(
    String url,
    void Function(bool playing, double posSec, double durSec, bool ended) onState,
  ) async {
    void handleState(JSString raw) {
      try {
        final m = Map<String, dynamic>.from(jsonDecode(raw.toDart) as Map);
        onState(
          m['playing'] == true,
          (m['posSec'] is num) ? (m['posSec'] as num).toDouble() : 0.0,
          (m['durSec'] is num) ? (m['durSec'] as num).toDouble() : 0.0,
          m['ended'] == true,
        );
      } catch (_) {}
    }

    try {
      _webAudioPlay(url.toJS, handleState.toJS);
    } catch (_) {}
  }

  static void pause() {
    try {
      _webAudioPause();
    } catch (_) {}
  }

  static void resume() {
    try {
      _webAudioResume();
    } catch (_) {}
  }

  static void seek(double sec) {
    try {
      _webAudioSeek(sec.toJS);
    } catch (_) {}
  }

  static Future<void> stop() async {
    try {
      _webAudioStop();
    } catch (_) {}
  }

  static Future<Map<String, String>?> pickAudioFile() async {
    final comp = Completer<Map<String, String>?>();
    void onDone(JSString raw) {
      if (comp.isCompleted) return;
      final str = raw.toDart;
      if (str.isEmpty) {
        comp.complete(null);
        return;
      }
      try {
        final m = Map<String, dynamic>.from(jsonDecode(str) as Map);
        comp.complete({
          'filename': (m['filename'] ?? 'song.mp3').toString(),
          'mimeType': (m['mimeType'] ?? 'audio/mpeg').toString(),
          'dataUri': (m['dataUri'] ?? '').toString(),
        });
      } catch (_) {
        comp.complete(null);
      }
    }

    try {
      _webPickAudio(onDone.toJS);
    } catch (_) {
      if (!comp.isCompleted) comp.complete(null);
    }
    return comp.future.timeout(const Duration(minutes: 2), onTimeout: () => null);
  }

  static Future<Map<String, String>?> pickSubtitleFile() async {
    final comp = Completer<Map<String, String>?>();
    void onDone(JSString raw) {
      if (comp.isCompleted) return;
      final str = raw.toDart;
      if (str.isEmpty) {
        comp.complete(null);
        return;
      }
      try {
        final m = Map<String, dynamic>.from(jsonDecode(str) as Map);
        comp.complete({
          'filename': (m['filename'] ?? 'subtitles.srt').toString(),
          'content': (m['content'] ?? '').toString(),
        });
      } catch (_) {
        comp.complete(null);
      }
    }

    try {
      _webPickSubtitle(onDone.toJS);
    } catch (_) {
      if (!comp.isCompleted) comp.complete(null);
    }
    return comp.future.timeout(const Duration(minutes: 2), onTimeout: () => null);
  }
}
