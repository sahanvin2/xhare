import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in_platform_interface/google_sign_in_platform_interface.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:xhare_mobile/core/config/app_config.dart';
import 'package:xhare_mobile/core/network/api_client.dart';
import 'package:xhare_mobile/core/network/token_store.dart';
import 'package:xhare_mobile/services/xhare_google_auth.dart';
import 'package:xhare_mobile/services/xhare_repository.dart';
import 'package:xhare_mobile/state/app_state.dart';

class FakeGooglePlatform extends GoogleSignInPlatform {
  InitParameters? initializedWith;
  int initializations = 0;
  bool failInitialization = false;
  String? idToken = 'signed-google-id-token';
  GoogleSignInExceptionCode? failure;
  int signOuts = 0;

  @override
  Future<void> init(InitParameters params) async {
    initializations += 1;
    initializedWith = params;
    if (failInitialization) throw StateError('temporarily unavailable');
  }

  @override
  Future<AuthenticationResults> authenticate(AuthenticateParameters params) async {
    if (failure != null) throw GoogleSignInException(code: failure!);
    return AuthenticationResults(
      user: const GoogleSignInUserData(email: 'person@gmail.com', id: 'google-user'),
      authenticationTokens: AuthenticationTokenData(idToken: idToken),
    );
  }

  @override
  bool supportsAuthenticate() => true;

  @override
  Future<void> signOut(SignOutParams params) async { signOuts += 1; }

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

class AuthApiAdapter implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  int statusCode = 200;
  dynamic payload = {'accessToken': 'access', 'refreshToken': 'refresh', 'user': {'id': 'web-user'}};

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? stream, Future<void>? cancel) async {
    requests.add(options);
    return ResponseBody.fromString(jsonEncode(payload), statusCode,
      headers: {Headers.contentTypeHeader: ['application/json']});
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late FakeGooglePlatform platform;
  late XhareGoogleAuth google;

  setUp(() {
    platform = FakeGooglePlatform();
    GoogleSignInPlatform.instance = platform;
    google = XhareGoogleAuth();
    SharedPreferences.setMockInitialValues({});
  });

  test('Native Google uses the Web client audience and initializes once', () async {
    expect(await google.authenticate(), 'signed-google-id-token');
    expect(await google.authenticate(), 'signed-google-id-token');
    expect(platform.initializedWith?.serverClientId, AppConfig.googleServerClientId);
    expect(platform.initializedWith?.clientId, isNull);
    expect(platform.initializations, 1);
  });

  test('Cancelling the account picker does not create a login result', () async {
    platform.failure = GoogleSignInExceptionCode.canceled;
    expect(await google.authenticate(), isNull);
  });

  test('Configuration errors stay visible and are not treated as cancellation', () async {
    platform.failure = GoogleSignInExceptionCode.clientConfigurationError;
    await expectLater(google.authenticate(), throwsA(isA<GoogleSignInException>()));
  });

  test('Missing Google ID token cannot be used to authenticate', () async {
    platform.idToken = null;
    await expectLater(google.authenticate(), throwsA(isA<GoogleSignInException>()));
  });

  test('A failed initialization can be retried', () async {
    platform.failInitialization = true;
    await expectLater(google.authenticate(), throwsStateError);
    platform.failInitialization = false;
    expect(await google.authenticate(), 'signed-google-id-token');
    expect(platform.initializations, 2);
    await google.signOut();
    expect(platform.signOuts, 1);
  });

  test('Native login exchanges only the signed token with the shared API', () async {
    final adapter = AuthApiAdapter();
    ApiClient.instance.raw.httpClientAdapter = adapter;
    final session = await XhareRepository.instance.loginWithGoogle('signed-google-id-token');
    expect(adapter.requests.single.path, '/auth/oauth/google/token');
    expect(adapter.requests.single.data, {'idToken': 'signed-google-id-token'});
    expect(adapter.requests.single.headers['x-client-type'], 'mobile');
    expect(session['user']['id'], 'web-user');
  });

  test('Rejected Google login does not refresh or erase the existing session', () async {
    final adapter = AuthApiAdapter()..statusCode = 401..payload = {'detail': 'Invalid Google token'};
    ApiClient.instance.raw.httpClientAdapter = adapter;
    await TokenStore.instance.saveSession(accessToken: 'existing-access', refreshToken: 'existing-refresh');
    await expectLater(XhareRepository.instance.loginWithGoogle('bad-token'), throwsA(isA<ApiException>()));
    expect(adapter.requests.length, 1);
    expect(await TokenStore.instance.getAccessToken(), 'existing-access');
    expect(await TokenStore.instance.getRefreshToken(), 'existing-refresh');
    await TokenStore.instance.clearSession();
  });

  test('Incomplete backend session is rejected before storing credentials', () async {
    final adapter = AuthApiAdapter()..payload = {'accessToken': 'access', 'user': {'id': 'web-user'}};
    ApiClient.instance.raw.httpClientAdapter = adapter;
    final state = XhareAppState(autoFetch: false);
    await expectLater(state.loginWithGoogle('signed-token'), throwsA(isA<ApiException>()));
    expect(state.isLoggedIn, isFalse);
    expect(await TokenStore.instance.getAccessToken(), isNull);
    state.dispose();
  });
}
