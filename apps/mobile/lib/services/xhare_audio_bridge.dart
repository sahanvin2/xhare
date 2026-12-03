import 'xhare_audio_bridge_stub.dart'
    if (dart.library.js_interop) 'xhare_audio_bridge_web.dart';

class XhareAudioBridge {
  XhareAudioBridge._();

  static Future<void> play(
    String url,
    void Function(bool playing, double posSec, double durSec, bool ended) onState,
  ) =>
      XhareAudioBridgeImpl.play(url, onState);

  static void pause() => XhareAudioBridgeImpl.pause();
  static void resume() => XhareAudioBridgeImpl.resume();
  static void seek(double sec) => XhareAudioBridgeImpl.seek(sec);
  static Future<void> stop() => XhareAudioBridgeImpl.stop();
  static Future<Map<String, String>?> pickAudioFile() => XhareAudioBridgeImpl.pickAudioFile();
  static Future<Map<String, String>?> pickSubtitleFile() => XhareAudioBridgeImpl.pickSubtitleFile();
}
