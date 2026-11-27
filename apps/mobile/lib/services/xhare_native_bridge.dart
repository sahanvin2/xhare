import 'xhare_native_bridge_stub.dart'
    if (dart.library.js_interop) 'xhare_native_bridge_web.dart';

class XhareNativeBridge {
  XhareNativeBridge._();

  static Future<bool> shareViaSystem({
    required String title,
    required String text,
    required String url,
  }) =>
      XhareNativeBridgeImpl.shareViaSystem(title: title, text: text, url: url);

  static Future<Map<String, dynamic>> getDeviceTelemetry() =>
      XhareNativeBridgeImpl.getDeviceTelemetry();

  static Future<String?> getInitialAuthLink() =>
      XhareNativeBridgeImpl.getInitialAuthLink();

  static void listenAuthCallbacks(void Function(String link) onLink) =>
      XhareNativeBridgeImpl.listenAuthCallbacks(onLink);
}
