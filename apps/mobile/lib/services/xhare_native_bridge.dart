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

  static Future<String> parseP2pStreamUrl(String url, {bool isLive = false}) =>
      XhareNativeBridgeImpl.parseP2pStreamUrl(url, isLive: isLive);

  static Future<void> stopP2p() => XhareNativeBridgeImpl.stopP2p();

  static Future<String?> getOfflineDownloadsDir() =>
      XhareNativeBridgeImpl.getOfflineDownloadsDir();

  static Future<bool> exportVideoToDownloads({
    required String filePath,
    required String displayName,
  }) =>
      XhareNativeBridgeImpl.exportVideoToDownloads(
        filePath: filePath,
        displayName: displayName,
      );

  static Future<void> setActiveConversation(String? conversationId) =>
      XhareNativeBridgeImpl.setActiveConversation(conversationId);

  static Future<Map<String, dynamic>> startVoiceRecord() =>
      XhareNativeBridgeImpl.startVoiceRecord();

  static Future<Map<String, dynamic>> stopVoiceRecord() =>
      XhareNativeBridgeImpl.stopVoiceRecord();

  static Future<void> cancelVoiceRecord() =>
      XhareNativeBridgeImpl.cancelVoiceRecord();

  static Future<double> getVoiceAmplitude() =>
      XhareNativeBridgeImpl.getVoiceAmplitude();
}
