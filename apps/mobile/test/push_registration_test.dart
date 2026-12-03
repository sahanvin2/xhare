import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:xhare_mobile/core/network/api_client.dart';
import 'package:xhare_mobile/services/xhare_push_service.dart';

class PushAdapter implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  @override
  Future<ResponseBody> fetch(RequestOptions request, Stream<Uint8List>? stream, Future<void>? cancel) async {
    requests.add(request);
    return ResponseBody.fromString(jsonEncode({'registered': true}), 200,
      headers: {Headers.contentTypeHeader: ['application/json']});
  }
  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const commands = MethodChannel('cc.xhare/native');
  final binding = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  late PushAdapter adapter;
  late List<MethodCall> nativeCalls;
  bool configured = true;
  bool allowed = true;

  setUp(() {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    SharedPreferences.setMockInitialValues({});
    adapter = PushAdapter();
    ApiClient.instance.raw.httpClientAdapter = adapter;
    nativeCalls = [];
    configured = true;
    allowed = true;
    binding.setMockMethodCallHandler(commands, (call) async {
      nativeCalls.add(call);
      return switch (call.method) {
        'getPushStatus' => {'configured': configured, 'permissionGranted': allowed},
        'getPushToken' => 'fixture-device-token',
        'requestPushPermission' => allowed,
        'getInitialNotification' => false,
        _ => null,
      };
    });
  });

  tearDown(() async {
    await XharePushService.instance.detachUser();
    binding.setMockMethodCallHandler(commands, null);
    debugDefaultTargetPlatformOverride = null;
  });

  test('Device token binds to the account and repeated resume does not duplicate registration', () async {
    await XharePushService.instance.attachUser('user-one');
    await XharePushService.instance.sync();
    expect(adapter.requests.length, 1);
    expect(adapter.requests.single.path, '/notifications/devices');
    expect(adapter.requests.single.data['token'], 'fixture-device-token');
    await XharePushService.instance.detachUser();
    expect(adapter.requests.last.method, 'DELETE');
    expect(nativeCalls.where((call) => call.method == 'setPushSignedIn').last.arguments, {'signedIn': false});
  });

  test('Permission denial creates no device registration', () async {
    allowed = false;
    await XharePushService.instance.attachUser('user-two', requestPermission: true);
    expect(adapter.requests, isEmpty);
    expect(nativeCalls.any((call) => call.method == 'requestPushPermission'), isTrue);
  });

  test('Missing Firebase configuration leaves sign-in usable without registering a token', () async {
    configured = false;
    await XharePushService.instance.attachUser('user-three');
    expect(adapter.requests, isEmpty);
    expect(nativeCalls.any((call) => call.method == 'getPushToken'), isFalse);
  });
}
