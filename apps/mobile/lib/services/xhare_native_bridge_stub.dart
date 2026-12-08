import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

class XhareNativeBridgeImpl {
  static const MethodChannel _channel = MethodChannel('cc.xhare/native');
  static bool _handlerInstalled = false;
  static void Function(String link)? _authListener;
  static void Function(String action, bool isMusic)? _mediaListener;
  static final ValueNotifier<bool> inPipMode = ValueNotifier<bool>(false);
  static int _wakeLockRefs = 0;

  static void _ensureHandler() {
    if (defaultTargetPlatform != TargetPlatform.android || _handlerInstalled) return;
    _handlerInstalled = true;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'onAuthCallback' && call.arguments is String) {
        _authListener?.call(call.arguments as String);
      } else if (call.method == 'onPipChanged') {
        inPipMode.value = call.arguments == true;
      } else if (call.method == 'onMediaAction' && call.arguments is Map) {
        final m = Map<String, dynamic>.from(call.arguments as Map);
        final action = (m['action'] ?? '').toString();
        final isMusic = m['isMusic'] == true;
        if (action.isNotEmpty) {
          _mediaListener?.call(action, isMusic);
        }
      }
    });
  }

  static void setMediaActionListener(
    void Function(String action, bool isMusic)? listener,
  ) {
    _ensureHandler();
    _mediaListener = listener;
  }

  static Future<bool> shareViaSystem({
    required String title,
    required String text,
    required String url,
  }) async {
    if (defaultTargetPlatform != TargetPlatform.android &&
        defaultTargetPlatform != TargetPlatform.iOS) {
      return false;
    }
    try {
      final res = await _channel.invokeMethod<bool>('shareText', {
        'title': title,
        'text': text.isNotEmpty ? '$text\n$url' : url,
      });
      return res == true;
    } catch (_) {
      return false;
    }
  }

  static Future<Map<String, dynamic>> getDeviceTelemetry() async {
    if (defaultTargetPlatform == TargetPlatform.android) {
      try {
        final raw = await _channel.invokeMethod<dynamic>('getDeviceInfo');
        if (raw is Map) {
          return Map<String, dynamic>.from(raw);
        }
      } catch (_) {}
      return {
        'deviceModel': 'Android Device (XHARE APK)',
        'deviceCategory': 'Mobile',
        'osName': 'Android',
        'browserName': 'XHARE Android App v1.0',
        'appPlatform': 'ANDROID_APP',
        'appVersion': '1.0.0',
      };
    }
    if (defaultTargetPlatform == TargetPlatform.iOS) {
      return {
        'deviceModel': 'iPhone (XHARE App)',
        'deviceCategory': 'Mobile',
        'osName': 'iOS',
        'browserName': 'XHARE iOS App v1.0',
        'appPlatform': 'IOS_APP',
        'appVersion': '1.0.0',
      };
    }
    return {
      'deviceModel': 'Desktop App',
      'deviceCategory': 'Desktop',
      'osName': defaultTargetPlatform.name,
      'browserName': 'XHARE Desktop App',
      'appPlatform': 'DESKTOP_WEB',
      'appVersion': '1.0.0',
    };
  }

  static Future<String?> getInitialAuthLink() async {
    if (defaultTargetPlatform != TargetPlatform.android) return null;
    try {
      return await _channel.invokeMethod<String>('getInitialAuthLink');
    } catch (_) {
      return null;
    }
  }

  static void listenAuthCallbacks(void Function(String link) onLink) {
    _ensureHandler();
    _authListener = onLink;
  }

  static Future<String> parseP2pStreamUrl(String url, {bool isLive = false}) async {
    if (defaultTargetPlatform != TargetPlatform.android || url.isEmpty) return url;
    try {
      final parsed = await _channel.invokeMethod<String>('parseP2pUrl', {
        'url': url,
        'isLive': isLive,
      });
      if (parsed != null && parsed.isNotEmpty) return parsed;
    } catch (_) {}
    return url;
  }

  static Future<void> stopP2p() async {
    if (defaultTargetPlatform != TargetPlatform.android) return;
    try {
      await _channel.invokeMethod<void>('stopP2p');
    } catch (_) {}
  }

  static Future<String?> getOfflineDownloadsDir() async {
    if (defaultTargetPlatform != TargetPlatform.android) return null;
    try {
      return await _channel.invokeMethod<String>('getOfflineDownloadsDir');
    } catch (_) {
      return null;
    }
  }

  static Future<bool> exportVideoToDownloads({
    required String filePath,
    required String displayName,
  }) async {
    if (defaultTargetPlatform != TargetPlatform.android) return false;
    try {
      final ok = await _channel.invokeMethod<bool>('exportVideoToDownloads', {
        'filePath': filePath,
        'displayName': displayName,
      });
      return ok == true;
    } catch (_) {
      return false;
    }
  }

  static Future<void> setActiveConversation(String? conversationId) async {
    if (defaultTargetPlatform != TargetPlatform.android) return;
    try {
      await _channel.invokeMethod<void>('setActiveConversation', {
        'conversationId': conversationId ?? '',
      });
    } catch (_) {}
  }

  static Future<Map<String, dynamic>> startVoiceRecord() async {
    if (defaultTargetPlatform != TargetPlatform.android) {
      return {'ok': false, 'error': 'Voice recording is available on Android and xhare.cc web.'};
    }
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('startVoiceRecord');
      return raw ?? {'ok': false, 'error': 'Could not start recording.'};
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  static Future<Map<String, dynamic>> stopVoiceRecord() async {
    if (defaultTargetPlatform != TargetPlatform.android) {
      return {'ok': false, 'error': 'Unsupported platform.'};
    }
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('stopVoiceRecord');
      return raw ?? {'ok': false, 'error': 'Could not finish recording.'};
    } catch (e) {
      return {'ok': false, 'error': e.toString()};
    }
  }

  static Future<void> cancelVoiceRecord() async {
    if (defaultTargetPlatform != TargetPlatform.android) return;
    try {
      await _channel.invokeMethod<void>('cancelVoiceRecord');
    } catch (_) {}
  }

  static Future<double> getVoiceAmplitude() async {
    if (defaultTargetPlatform != TargetPlatform.android) return 0.0;
    try {
      final raw = await _channel.invokeMethod<num>('getVoiceAmplitude');
      return (raw?.toDouble() ?? 0.0).clamp(0.0, 1.0);
    } catch (_) {
      return 0.0;
    }
  }

  static Future<void> setKeepScreenOn(bool enabled) async {
    if (defaultTargetPlatform != TargetPlatform.android) return;
    final prevActive = _wakeLockRefs > 0;
    if (enabled) {
      _wakeLockRefs += 1;
    } else if (_wakeLockRefs > 0) {
      _wakeLockRefs -= 1;
    }
    final nextActive = _wakeLockRefs > 0;
    if (prevActive == nextActive) return;
    try {
      await _channel.invokeMethod<void>('setKeepScreenOn', {'enabled': nextActive});
    } catch (_) {}
  }

  static Future<bool> enterPip({int width = 16, int height = 9}) async {
    if (defaultTargetPlatform != TargetPlatform.android) return false;
    _ensureHandler();
    try {
      final ok = await _channel.invokeMethod<bool>('enterPip', {
        'width': width > 0 ? width : 16,
        'height': height > 0 ? height : 9,
      });
      return ok == true;
    } catch (_) {
      return false;
    }
  }

  static Future<void> setPipConfig({
    required bool enabled,
    int width = 16,
    int height = 9,
  }) async {
    if (defaultTargetPlatform != TargetPlatform.android) return;
    _ensureHandler();
    try {
      await _channel.invokeMethod<void>('setPipConfig', {
        'enabled': enabled,
        'width': width > 0 ? width : 16,
        'height': height > 0 ? height : 9,
      });
    } catch (_) {}
  }

  static Future<void> updateMediaNotification({
    required bool active,
    String title = 'XHARE',
    String subtitle = '',
    bool playing = true,
    bool isMusic = true,
  }) async {
    if (defaultTargetPlatform != TargetPlatform.android) return;
    _ensureHandler();
    try {
      await _channel.invokeMethod<void>('updateMediaNotification', {
        'active': active,
        'title': title,
        'subtitle': subtitle,
        'playing': playing,
        'isMusic': isMusic,
      });
    } catch (_) {}
  }

  static Future<bool> extractVideoThumb({
    required String videoPath,
    required String outPath,
  }) async {
    if (defaultTargetPlatform != TargetPlatform.android) return false;
    try {
      final ok = await _channel.invokeMethod<bool>('extractVideoThumb', {
        'videoPath': videoPath,
        'outPath': outPath,
      });
      return ok == true;
    } catch (_) {
      return false;
    }
  }
}
