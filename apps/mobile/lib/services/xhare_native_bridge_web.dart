import 'dart:convert';
import 'dart:js_interop';

@JS('XhareWebNative.share')
external JSBoolean _webShare(JSString title, JSString text, JSString url);

@JS('XhareWebNative.getClientTelemetry')
external JSString _webClientTelemetry();

class XhareNativeBridgeImpl {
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
}
