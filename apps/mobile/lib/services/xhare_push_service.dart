import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../core/network/api_client.dart';

/// Android FCM registration is tied to the XHARE account, including token
/// rotation, sign-out and permission changes. Web keeps its existing flow.
class XharePushService {
  XharePushService._();
  static final instance = XharePushService._();
  static const _commands = MethodChannel('cc.xhare/native');
  static const _events = MethodChannel('cc.xhare/push');
  final _api = ApiClient.instance;
  String? _userId;
  String? _registeredToken;
  String? _registeredUser;
  bool _listening = false;
  Future<void>? _syncing;
  void Function(Map<String, String> payload)? onNotificationOpened;
  void Function(Map<String, String> payload)? onNotificationReceived;

  static Map<String, String> _normalizePayload(dynamic raw) {
    final out = <String, String>{};
    if (raw is Map) {
      raw.forEach((k, v) {
        if (k != null && v != null) {
          final s = v.toString().trim();
          if (s.isNotEmpty) out[k.toString()] = s;
        }
      });
    }
    return out;
  }

  bool get supported => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  Future<Map<String, dynamic>> status() async {
    if (!supported) return {'configured': false, 'permissionGranted': false};
    try {
      final value = await _commands.invokeMapMethod<String, dynamic>('getPushStatus');
      return value ?? {'configured': false, 'permissionGranted': false};
    } catch (_) {
      return {'configured': false, 'permissionGranted': false};
    }
  }

  Future<void> attachUser(String userId, {bool requestPermission = false}) async {
    if (!supported) return;
    _userId = userId;
    if (!_listening) {
      _listening = true;
      _events.setMethodCallHandler((call) async {
        if (call.method == 'onPushToken') {
          unawaited(sync());
        } else if (call.method == 'onNotificationOpen' && _userId != null) {
          onNotificationOpened?.call(_normalizePayload(call.arguments));
        } else if (call.method == 'onPushReceived' && _userId != null) {
          onNotificationReceived?.call(_normalizePayload(call.arguments));
        }
      });
    }
    await sync(requestPermission: requestPermission);
    try {
      final initial = await _commands.invokeMethod<dynamic>('getInitialNotificationData');
      if (initial is Map && _userId != null) {
        onNotificationOpened?.call(_normalizePayload(initial));
      }
    } catch (_) {}
  }

  Future<void> sync({bool requestPermission = false}) async {
    if (!supported || _userId == null) return;
    if (_syncing != null) return _syncing;
    final task = _sync(requestPermission: requestPermission);
    _syncing = task;
    try {
      await task;
    } finally {
      _syncing = null;
    }
  }

  Future<void> _sync({required bool requestPermission}) async {
    final userId = _userId;
    try {
      final state = await status();
      if (state['configured'] != true) return;
      var granted = state['permissionGranted'] == true;
      if (!granted && requestPermission) {
        granted = await _commands.invokeMethod<bool>('requestPushPermission') == true;
      }
      if (!granted || _userId != userId) return;
      await _commands.invokeMethod<void>('setPushSignedIn', {'signedIn': true});
      final token = await _commands.invokeMethod<String>('getPushToken');
      if (token == null || token.isEmpty || _userId != userId) return;
      if (token == _registeredToken && userId == _registeredUser) return;
      await _api.post('/notifications/devices', data: {
        'token': token, 'platform': 'android', 'deviceName': 'XHARE Android',
      });
      if (_userId == userId) {
        _registeredToken = token;
        _registeredUser = userId;
      }
    } catch (_) {
      // Registration retries on resume. Notification failure must not fail login.
    }
  }

  Future<void> detachUser() async {
    _userId = null;
    final token = _registeredToken;
    _registeredToken = null;
    _registeredUser = null;
    try {
      await _syncing;
      if (token != null) await _api.delete('/notifications/devices', data: {'token': token});
    } catch (_) {}
    if (supported) {
      try {
        await _commands.invokeMethod<void>('setPushSignedIn', {'signedIn': false});
      } catch (_) {}
    }
  }
}
