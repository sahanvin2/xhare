import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Persists access/refresh tokens securely on iOS/Android with a resilient
/// SharedPreferences/memory fallback on Web, Desktop, and headless widget tests.
class TokenStore {
  TokenStore._();
  static final TokenStore instance = TokenStore._();

  static const _kAccess = 'xhare_access_token';
  static const _kRefresh = 'xhare_refresh_token';
  static const _kUser = 'xhare_user_json';
  static const _kTheme = 'xhare_theme_mode';
  static const _kLanguage = 'xhare_language_code';

  final FlutterSecureStorage _secure = const FlutterSecureStorage();
  final Map<String, String> _memoryFallback = <String, String>{};

  Future<String?> _read(String key) async {
    try {
      if (!kIsWeb &&
          (defaultTargetPlatform == TargetPlatform.android ||
              defaultTargetPlatform == TargetPlatform.iOS)) {
        final v = await _secure.read(key: key);
        if (v != null) return v;
      }
      final prefs = await SharedPreferences.getInstance();
      return prefs.getString(key) ?? _memoryFallback[key];
    } catch (_) {
      return _memoryFallback[key];
    }
  }

  Future<void> _write(String key, String value) async {
    _memoryFallback[key] = value;
    try {
      if (!kIsWeb &&
          (defaultTargetPlatform == TargetPlatform.android ||
              defaultTargetPlatform == TargetPlatform.iOS)) {
        await _secure.write(key: key, value: value);
        return;
      }
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(key, value);
    } catch (_) {}
  }

  Future<void> _delete(String key) async {
    _memoryFallback.remove(key);
    try {
      if (!kIsWeb &&
          (defaultTargetPlatform == TargetPlatform.android ||
              defaultTargetPlatform == TargetPlatform.iOS)) {
        await _secure.delete(key: key);
      }
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(key);
    } catch (_) {}
  }

  Future<String?> getAccessToken() => _read(_kAccess);
  Future<String?> getRefreshToken() => _read(_kRefresh);
  Future<String?> getCachedUserJson() => _read(_kUser);
  Future<String?> getThemeMode() => _read(_kTheme);
  Future<String?> getLanguageCode() => _read(_kLanguage);

  Future<void> saveSession({
    required String accessToken,
    String? refreshToken,
    String? userJson,
  }) async {
    await _write(_kAccess, accessToken);
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _write(_kRefresh, refreshToken);
    }
    if (userJson != null) {
      await _write(_kUser, userJson);
    }
  }

  Future<void> saveThemeMode(String mode) => _write(_kTheme, mode);

  Future<void> saveLanguageCode(String code) => _write(_kLanguage, code);

  Future<void> clearSession() async {
    await _delete(_kAccess);
    await _delete(_kRefresh);
    await _delete(_kUser);
  }
}
