import 'dart:convert';
import 'dart:js_interop';
import 'package:flutter/foundation.dart';

@JS('XhareWebNative.share')
external JSBoolean _webShare(JSString title, JSString text, JSString url);

@JS('XhareWebNative.getClientTelemetry')
external JSString _webClientTelemetry();

class XhareNativeBridgeImpl {
  static final ValueNotifier<bool> inPipMode = ValueNotifier<bool>(false);

  static void setMediaActionListener(
    void Function(String action, bool isMusic)? listener,
  ) {}
  static Future<bool> shareViaSystem({
    required String title,
    required String text,
    required String url,
  }) async {
    try {
      return _webShare(title.toJS, text.toJS, url.toJS).toDart;
    } catch (_) {
      return false;
    }
  }

  static Future<Map<String, dynamic>> getDeviceTelemetry() async {
    try {
      final raw = _webClientTelemetry().toDart;
      final parsed = jsonDecode(raw);
      if (parsed is Map) {
        return Map<String, dynamic>.from(parsed);
      }
    } catch (_) {}
    return {
      'deviceCategory': 'Mobile',
      'appPlatform': 'MOBILE_WEB',
      'appVersion': '1.0.0',
    };
  }

  static Future<String?> getInitialAuthLink() async => null;

  static void listenAuthCallbacks(void Function(String link) onLink) {}

  static Future<String> parseP2pStreamUrl(String url, {bool isLive = false}) async => url;

  static Future<void> stopP2p() async {}

  static Future<String?> getOfflineDownloadsDir() async => null;

  static Future<bool> exportVideoToDownloads({
    required String filePath,
    required String displayName,
  }) async =>
      false;

  static Future<void> setActiveConversation(String? conversationId) async {}

  static Future<Map<String, dynamic>> startVoiceRecord() async =>
      {'ok': false, 'error': 'Use xhare.cc desktop/mobile web or the Android app for voice notes.'};

  static Future<Map<String, dynamic>> stopVoiceRecord() async =>
      {'ok': false, 'error': 'Unsupported in Flutter web preview.'};

  static Future<void> cancelVoiceRecord() async {}

  static Future<double> getVoiceAmplitude() async => 0.0;

  static Future<void> setKeepScreenOn(bool enabled) async {}

  static Future<bool> enterPip({int width = 16, int height = 9}) async => false;

  static Future<void> setPipConfig({
    required bool enabled,
    int width = 16,
    int height = 9,
  }) async {}

  static Future<void> updateMediaNotification({
    required bool active,
    String title = 'XHARE',
    String subtitle = '',
    bool playing = true,
    bool isMusic = true,
  }) async {}

  static Future<bool> extractVideoThumb({
    required String videoPath,
    required String outPath,
  }) async =>
      false;
}
