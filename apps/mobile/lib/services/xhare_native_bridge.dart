import 'package:flutter/foundation.dart';
import 'xhare_native_bridge_stub.dart'
    if (dart.library.js_interop) 'xhare_native_bridge_web.dart';

class XhareNativeBridge {
  XhareNativeBridge._();

  /// Live Android Picture-in-Picture state so video players can hide chrome cleanly.
  static ValueNotifier<bool> get inPipMode => XhareNativeBridgeImpl.inPipMode;

  /// Callback dispatched from Android lock-screen / shade MediaSession buttons
  /// (`play`, `pause`, `next`, `prev`, `stop`).
  static void setMediaActionListener(
    void Function(String action, bool isMusic)? listener,
  ) =>
      XhareNativeBridgeImpl.setMediaActionListener(listener);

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

  static Future<void> setKeepScreenOn(bool enabled) =>
      XhareNativeBridgeImpl.setKeepScreenOn(enabled);

  static Future<bool> enterPip({int width = 16, int height = 9}) =>
      XhareNativeBridgeImpl.enterPip(width: width, height: height);

  static Future<void> setPipConfig({
    required bool enabled,
    int width = 16,
    int height = 9,
  }) =>
      XhareNativeBridgeImpl.setPipConfig(
        enabled: enabled,
        width: width,
        height: height,
      );

  static Future<void> updateMediaNotification({
    required bool active,
    String title = 'XHARE',
    String subtitle = '',
    bool playing = true,
    bool isMusic = true,
  }) =>
      XhareNativeBridgeImpl.updateMediaNotification(
        active: active,
        title: title,
        subtitle: subtitle,
        playing: playing,
        isMusic: isMusic,
      );

  static Future<bool> extractVideoThumb({
    required String videoPath,
    required String outPath,
  }) =>
      XhareNativeBridgeImpl.extractVideoThumb(
        videoPath: videoPath,
        outPath: outPath,
      );
}
