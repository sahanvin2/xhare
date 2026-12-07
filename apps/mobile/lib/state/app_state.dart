import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import '../core/network/api_client.dart';
import '../core/network/token_store.dart';
import '../core/socket/socket_service.dart';
import '../l10n/app_strings.dart';
import '../models/xhare_models.dart';
import '../services/xhare_native_bridge.dart';
import '../services/xhare_google_auth.dart';
import '../services/xhare_push_service.dart';
import '../services/xhare_repository.dart';
import '../services/xhare_telemetry_service.dart';

/// Typed exception thrown when `POST /auth/login` returns `{ requires2fa: true }`.
class TwoFactorRequiredException implements Exception {
  final String method; // 'totp' | 'sms'
  final String challengeToken;
  final String? maskedPhone;

  const TwoFactorRequiredException({
    required this.method,
    required this.challengeToken,
    this.maskedPhone,
  });

  @override
  String toString() => method == 'sms'
      ? 'Enter the 6-digit SMS code sent to ${maskedPhone ?? 'your phone'}.'
      : 'Enter the 6-digit code from your authenticator app.';
}

/// Root reactive state for Auth session, Dark/Light theme, and Notifications badge.
class XhareAppState extends ChangeNotifier with WidgetsBindingObserver {
  XhareAppState({this.autoFetch = true}) {
    AppStrings.setActive(_languageCode);
    ApiClient.instance.onSessionExpired = _handleExpiredSession;
    ApiClient.instance.onTokenRefreshed = (token) {
      SocketService.instance.updateToken(token);
    };
    _notifSub = SocketService.instance.notificationEvents.listen((event) {
      final type = (event['type'] ?? '').toString().toUpperCase();
      if (type == 'MESSAGE') {
        final data = event['data'] is Map ? event['data'] as Map : const {};
        final cid = (data['conversationId'] ?? '').toString();
        if (cid.isNotEmpty && cid == SocketService.instance.activeConversationId) {
          return;
        }
      }
      incrementUnreadNotifications();
    });
    _msgSub = SocketService.instance.messageEvents.listen((event) {
      final meId = _me?.id;
      if (meId == null) return;
      final senderId = (event['senderId'] ?? '').toString();
      final convId = (event['conversationId'] ?? '').toString();
      if (senderId.isNotEmpty &&
          senderId != meId &&
          convId != SocketService.instance.activeConversationId) {
        incrementUnreadMessages();
      }
    });
    _readSub = SocketService.instance.readEvents.listen((event) {
      final meId = _me?.id;
      if (meId == null) return;
      if ((event['userId'] ?? '').toString() == meId) {
        unawaited(refreshUnreadMessageCount());
      }
    });
    XharePushService.instance.onNotificationReceived = (_) {
      if (_me != null) unawaited(refreshUnreadCount());
    };
  }

  final bool autoFetch;

  final XhareRepository _repo = XhareRepository.instance;
  StreamSubscription<Map<String, dynamic>>? _notifSub;
  StreamSubscription<Map<String, dynamic>>? _msgSub;
  StreamSubscription<Map<String, dynamic>>? _readSub;
  bool _observingLifecycle = false;

  XhareUser? _me;
  ThemeMode _themeMode = ThemeMode.dark;
  bool _ready = false;
  int _unreadNotifications = 0;
  int _unreadMessages = 0;
  String _languageCode = 'en';
  int _languageMutation = 0;
  Map<String, dynamic> _languagePrefs = <String, dynamic>{
    'region': 'LK',
    'translateLanguage': 'en',
    'autoTranslate': false,
    'bilingualSubs': true,
  };

  XhareUser? get me => _me;
  bool get isLoggedIn => _me != null;
  ThemeMode get themeMode => _themeMode;
  bool get isDark => _themeMode == ThemeMode.dark;
  bool get isReady => _ready;
  int get unreadNotifications => _unreadNotifications;
  int get unreadMessages => _unreadMessages;
  bool get needsProfileOnboarding =>
      _me != null &&
      (_me!.birthday.trim().isEmpty || _me!.gender.trim().isEmpty);
  Locale get locale => Locale(_languageCode);
  AppStrings get strings => AppStrings.forLanguage(_languageCode);
  String get languageCode => _languageCode;
  Map<String, dynamic> get languagePrefs =>
      Map<String, dynamic>.unmodifiable(_languagePrefs);

  void _storeLanguagePrefs(Map<String, dynamic> settings) {
    final autoTranslate = settings['autoTranslate'];
    final bilingualSubs = settings['bilingualSubs'];
    _languagePrefs = <String, dynamic>{
      'region': (settings['region'] ?? _languagePrefs['region'] ?? 'LK')
          .toString(),
      'translateLanguage': AppStrings.normalize(
        (settings['translateLanguage'] ??
                _languagePrefs['translateLanguage'] ??
                'en')
            .toString(),
      ),
      'autoTranslate': autoTranslate is bool
          ? autoTranslate
          : _languagePrefs['autoTranslate'] == true,
      'bilingualSubs': bilingualSubs is bool
          ? bilingualSubs
          : _languagePrefs['bilingualSubs'] != false,
    };
  }

  void _applyLanguageSettings(Map<String, dynamic> settings) {
    if (settings.isEmpty) return;
    final rawCode = (settings['appLanguage'] ?? '').toString();
    final code = AppStrings.normalize(
      rawCode.isNotEmpty ? rawCode : _languageCode,
    );
    _storeLanguagePrefs(settings);
    if (AppStrings.isShipped(code)) {
      _languageCode = code;
      AppStrings.setActive(code);
      unawaited(TokenStore.instance.saveLanguageCode(code));
    }
  }

  /// Keeps the region/translation flags used by [setLanguage] in sync with the
  /// content preferences screen without changing the active UI language.
  void updateLanguagePreferences(Map<String, dynamic> preferences) {
    _storeLanguagePrefs(preferences);
    notifyListeners();
  }

  /// Pulls the server language settings without overwriting a newer local
  /// selection made while the request was in flight.
  Future<void> _syncLanguageFromServer() async {
    if (_me == null) return;
    final mutation = _languageMutation;
    try {
      final settings = await _repo.fetchLanguageSettings();
      if (_languageMutation != mutation || settings.isEmpty) return;
      _applyLanguageSettings(settings);
      notifyListeners();
    } catch (_) {}
  }

  /// Applies [code] instantly and persists it locally. When signed in the full
  /// five-field language payload is PATCHed so the API does not reset omitted
  /// fields. Returns false when the local change succeeded but server sync
  /// failed; the caller can surface a non-blocking toast.
  Future<bool> setLanguage(String code) async {
    final normalized = AppStrings.normalize(code);
    if (!AppStrings.isShipped(normalized)) return false;
    if (normalized == _languageCode) return true;

    _languageMutation += 1;
    final mutation = _languageMutation;
    _languageCode = normalized;
    AppStrings.setActive(normalized);
    notifyListeners();
    await TokenStore.instance.saveLanguageCode(normalized);

    if (!isLoggedIn) return true;
    try {
      final response = await _repo.updateLanguageSettings(<String, dynamic>{
        'appLanguage': normalized,
        'region': (_languagePrefs['region'] ?? 'LK').toString(),
        'translateLanguage': (_languagePrefs['translateLanguage'] ?? 'en')
            .toString(),
        'autoTranslate': _languagePrefs['autoTranslate'] == true,
        'bilingualSubs': _languagePrefs['bilingualSubs'] != false,
      });
      if (_languageMutation != mutation) return true;
      _applyLanguageSettings(response);
      notifyListeners();
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> _consumeAuthDeepLink(String rawLink) async {
    final uri = Uri.tryParse(rawLink);
    if (uri == null) return;
    final accessToken =
        uri.queryParameters['accessToken'] ??
        uri.queryParameters['oauth_token'] ??
        '';
    final refreshToken =
        uri.queryParameters['refreshToken'] ??
        uri.queryParameters['oauth_refresh'] ??
        '';
    if (accessToken.isEmpty) return;
    await TokenStore.instance.saveSession(
      accessToken: accessToken,
      refreshToken: refreshToken.isNotEmpty ? refreshToken : null,
    );
    try {
      final liveUser = await _repo.getMe();
      _me = liveUser;
      await TokenStore.instance.saveSession(
        accessToken: accessToken,
        refreshToken: refreshToken.isNotEmpty ? refreshToken : null,
        userJson: jsonEncode(liveUser.toJson()),
      );
      SocketService.instance.connect(accessToken);
      XhareTelemetryService.instance.updateUser(_me);
      await refreshUnreadCount();
      await _syncLanguageFromServer();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> init() async {
    if (!_observingLifecycle) {
      WidgetsBinding.instance.addObserver(this);
      _observingLifecycle = true;
    }
    final savedLanguage = await TokenStore.instance.getLanguageCode();
    if (savedLanguage != null && AppStrings.isShipped(savedLanguage)) {
      _languageCode = AppStrings.normalize(savedLanguage);
      AppStrings.setActive(_languageCode);
    }
    final savedTheme = await TokenStore.instance.getThemeMode();
    if (savedTheme == 'light') {
      _themeMode = ThemeMode.light;
    }

    // Capture Google OAuth redirect tokens cleanly on Flutter Web (`/mobile/?oauth_token=...`)
    // AND native Android deep link (`xhare://auth/callback?accessToken=...`)
    if (kIsWeb) {
      final oauthToken = Uri.base.queryParameters['oauth_token'] ?? '';
      final oauthRefresh = Uri.base.queryParameters['oauth_refresh'] ?? '';
      if (oauthToken.isNotEmpty) {
        await TokenStore.instance.saveSession(
          accessToken: oauthToken,
          refreshToken: oauthRefresh.isNotEmpty ? oauthRefresh : null,
        );
      }
    } else {
      final initialLink = await XhareNativeBridge.getInitialAuthLink();
      if (initialLink != null && initialLink.isNotEmpty) {
        final uri = Uri.tryParse(initialLink);
        final tok = uri?.queryParameters['accessToken'] ?? '';
        final ref = uri?.queryParameters['refreshToken'] ?? '';
        if (tok.isNotEmpty) {
          await TokenStore.instance.saveSession(
            accessToken: tok,
            refreshToken: ref.isNotEmpty ? ref : null,
          );
        }
      }
      XhareNativeBridge.listenAuthCallbacks((link) {
        unawaited(_consumeAuthDeepLink(link));
      });
    }

    final token = await TokenStore.instance.getAccessToken();
    final cached = await TokenStore.instance.getCachedUserJson();
    if (cached != null && cached.isNotEmpty) {
      try {
        _me = XhareUser.fromJson(
          Map<String, dynamic>.from(jsonDecode(cached) as Map),
        );
      } catch (_) {}
    }

    if (token != null && token.isNotEmpty) {
      try {
        final liveUser = await _repo.getMe();
        _me = liveUser;
        await TokenStore.instance.saveSession(
          accessToken: token,
          userJson: jsonEncode(liveUser.toJson()),
        );
        SocketService.instance.connect(token);
        await refreshUnreadCount();
        await _syncLanguageFromServer();
      } catch (_) {
        if (_me == null) {
          await TokenStore.instance.clearSession();
        } else {
          SocketService.instance.connect(token);
          await refreshUnreadCount();
          await _syncLanguageFromServer();
        }
      }
    }
    _ready = true;
    if (_me != null) unawaited(XharePushService.instance.attachUser(_me!.id));
    XhareTelemetryService.instance.start(_me);
    notifyListeners();
  }

  Future<void> refreshUnreadCount() async {
    if (_me == null) {
      final changed = _unreadNotifications != 0 || _unreadMessages != 0;
      _unreadNotifications = 0;
      _unreadMessages = 0;
      if (changed) notifyListeners();
      return;
    }
    try {
      final results = await Future.wait([
        _repo.fetchUnreadNotificationCount().catchError((_) => _unreadNotifications),
        _repo.fetchUnreadMessageCount().catchError((_) => _unreadMessages),
      ]);
      final notifCount = results[0];
      final msgCount = results[1];
      if (_unreadNotifications != notifCount || _unreadMessages != msgCount) {
        _unreadNotifications = notifCount;
        _unreadMessages = msgCount;
        notifyListeners();
      }
    } catch (_) {}
  }

  Future<void> refreshUnreadMessageCount() async {
    if (_me == null) {
      if (_unreadMessages != 0) {
        _unreadMessages = 0;
        notifyListeners();
      }
      return;
    }
    try {
      final count = await _repo.fetchUnreadMessageCount();
      if (_unreadMessages != count) {
        _unreadMessages = count;
        notifyListeners();
      }
    } catch (_) {}
  }

  void setUnreadMessages(int count) {
    final clamped = count.clamp(0, 999);
    if (_unreadMessages == clamped) return;
    _unreadMessages = clamped;
    notifyListeners();
  }

  void incrementUnreadMessages() {
    if (_unreadMessages >= 999) return;
    _unreadMessages += 1;
    notifyListeners();
  }

  void decrementUnreadMessages(int by) {
    if (by <= 0 || _unreadMessages <= 0) return;
    _unreadMessages = (_unreadMessages - by).clamp(0, 999);
    notifyListeners();
  }

  void clearUnreadNotifications() {
    if (_unreadNotifications == 0) return;
    _unreadNotifications = 0;
    notifyListeners();
  }

  void incrementUnreadNotifications() {
    _unreadNotifications += 1;
    notifyListeners();
  }

  void decrementUnreadNotifications() {
    if (_unreadNotifications <= 0) return;
    _unreadNotifications -= 1;
    notifyListeners();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    unawaited(SocketService.instance.ensureConnected());
    if (_me != null) {
      unawaited(refreshUnreadCount());
      unawaited(XharePushService.instance.sync());
    }
  }

  Future<void> login(String identifier, String password) async {
    final data = await _repo.login(identifier, password);
    if (data['requires2fa'] == true) {
      final token = (data['challengeToken'] ?? '').toString();
      if (token.isNotEmpty) {
        throw TwoFactorRequiredException(
          method: (data['method'] ?? 'totp').toString().toLowerCase(),
          challengeToken: token,
          maskedPhone: data['maskedPhone']?.toString(),
        );
      }
    }
    await _acceptLogin(data);
  }

  Future<void> verifyLogin2fa({
    required String challengeToken,
    required String code,
  }) async {
    final data = await _repo.verifyLogin2fa(
      challengeToken: challengeToken,
      code: code,
    );
    await _acceptLogin(data);
  }

  Future<void> loginWithGoogle(String idToken) async {
    final data = await _repo.loginWithGoogle(idToken);
    await _acceptLogin(data);
  }

  Future<void> _acceptLogin(Map<String, dynamic> data) async {
    final accessToken = (data['accessToken'] ?? '').toString();
    final refreshToken = data['refreshToken']?.toString();
    final rawUser = data['user'] is Map
        ? Map<String, dynamic>.from(data['user'] as Map)
        : <String, dynamic>{};

    if (accessToken.isEmpty || refreshToken == null || refreshToken.isEmpty ||
        (rawUser['id'] ?? '').toString().isEmpty) {
      throw const ApiException(502, 'Sign-in could not finish. Please try again.');
    }

    await TokenStore.instance.saveSession(
      accessToken: accessToken,
      refreshToken: refreshToken,
      userJson: jsonEncode(rawUser),
    );
    _me = XhareUser.fromJson(rawUser);
    try {
      final fresh = await _repo.getMe();
      _me = fresh;
      await TokenStore.instance.saveSession(
        accessToken: accessToken,
        refreshToken: refreshToken,
        userJson: jsonEncode(fresh.toJson()),
      );
    } catch (_) {}

    SocketService.instance.connect(accessToken);
    XhareTelemetryService.instance.updateUser(_me);
    await refreshUnreadCount();
    await _syncLanguageFromServer();
    notifyListeners();
    unawaited(XharePushService.instance.attachUser(_me!.id, requestPermission: true));
  }

  Future<void> signup({
    required String email,
    required String password,
    required String username,
    required String dob,
    String? gender,
  }) async {
    await _repo.signup(
      email: email,
      password: password,
      username: username,
      dob: dob,
      gender: gender,
    );
    await login(email, password);
  }

  Future<void> refreshMe() async {
    if (_me == null) return;
    _me = await _repo.getMe();
    final token = await TokenStore.instance.getAccessToken();
    if (token != null) {
      await TokenStore.instance.saveSession(
        accessToken: token,
        userJson: jsonEncode(_me!.toJson()),
      );
    }
    XhareTelemetryService.instance.updateUser(_me);
    notifyListeners();
  }

  Future<void> toggleTheme() async {
    _themeMode = _themeMode == ThemeMode.dark
        ? ThemeMode.light
        : ThemeMode.dark;
    await TokenStore.instance.saveThemeMode(
      _themeMode == ThemeMode.dark ? 'dark' : 'light',
    );
    notifyListeners();
  }

  Future<void> logout() async {
    await XharePushService.instance.detachUser();
    final refresh = await TokenStore.instance.getRefreshToken();
    await _repo.logout(refresh);
    await TokenStore.instance.clearSession();
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      unawaited(XhareGoogleAuth.instance.signOut());
    }
    SocketService.instance.disconnect();
    _me = null;
    _unreadNotifications = 0;
    _unreadMessages = 0;
    notifyListeners();
  }

  void _handleExpiredSession() {
    unawaited(XharePushService.instance.detachUser());
    SocketService.instance.disconnect();
    _me = null;
    _unreadNotifications = 0;
    _unreadMessages = 0;
    notifyListeners();
  }

  @override
  void dispose() {
    if (_observingLifecycle) {
      WidgetsBinding.instance.removeObserver(this);
      _observingLifecycle = false;
    }
    XharePushService.instance.onNotificationReceived = null;
    _notifSub?.cancel();
    _msgSub?.cancel();
    _readSub?.cancel();
    super.dispose();
  }
}

class XhareStateScope extends InheritedNotifier<XhareAppState> {
  const XhareStateScope({
    super.key,
    required XhareAppState notifier,
    required super.child,
  }) : super(notifier: notifier);

  static XhareAppState of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<XhareStateScope>();
    assert(scope != null, 'XhareStateScope not found in widget tree');
    return scope!.notifier!;
  }
}
