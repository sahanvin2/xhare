import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../config/app_config.dart';
import 'token_store.dart';

class ApiException implements Exception {
  final int statusCode;
  final String message;

  const ApiException(this.statusCode, this.message);

  @override
  String toString() => message;
}

/// Shared Dio HTTP client configured for XHARE REST API v1:
/// - Attaches `Authorization: Bearer <token>` automatically
/// - Adds `x-client-type: mobile` on auth routes so refresh tokens are returned in JSON
/// - Unwraps `{ success: true, data: ... }` envelopes cleanly
/// - Performs single-flight 401 token rotation using `POST /auth/refresh`
class ApiClient {
  ApiClient._() {
    _dio = Dio(
      BaseOptions(
        baseUrl: AppConfig.apiBaseUrl,
        connectTimeout: const Duration(seconds: 20),
        receiveTimeout: const Duration(seconds: 30),
        headers: {
          'Accept': 'application/json',
          if (!kIsWeb) 'User-Agent': 'XHARE-Mobile/2.0 (Android)',
        },
      ),
    );

    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await TokenStore.instance.getAccessToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          if (options.path.startsWith('/auth/')) {
            options.headers['x-client-type'] = 'mobile';
          }
          handler.next(options);
        },
        onError: (err, handler) async {
          final status = err.response?.statusCode ?? 0;
          final path = err.requestOptions.path;
          final alreadyRetried = err.requestOptions.extra['_retried'] == true;
          if (status == 401 &&
              !alreadyRetried &&
              !path.contains('/auth/login') &&
              !path.contains('/auth/oauth/') &&
              !path.contains('/auth/refresh')) {
            final newToken = await _refreshSingleFlight();
            if (newToken != null && newToken.isNotEmpty) {
              final opts = err.requestOptions;
              opts.extra['_retried'] = true;
              opts.headers['Authorization'] = 'Bearer $newToken';
              try {
                final retryRes = await _dio.fetch<dynamic>(opts);
                return handler.resolve(retryRes);
              } on DioException catch (retryErr) {
                return handler.next(retryErr);
              }
            }
          }
          handler.next(err);
        },
      ),
    );
  }

  static final ApiClient instance = ApiClient._();
  late final Dio _dio;
  Completer<String?>? _refreshLock;
  VoidCallback? onSessionExpired;
  void Function(String accessToken)? onTokenRefreshed;

  Dio get raw => _dio;

  Future<String?> _refreshSingleFlight() async {
    if (_refreshLock != null) return _refreshLock!.future;
    final completer = Completer<String?>();
    _refreshLock = completer;
    try {
      final refresh = await TokenStore.instance.getRefreshToken();
      if (refresh == null || refresh.isEmpty) {
        await TokenStore.instance.clearSession();
        onSessionExpired?.call();
        completer.complete(null);
        return null;
      }
      final freshDio = Dio(
        BaseOptions(
          baseUrl: AppConfig.apiBaseUrl,
          headers: const {
            'Accept': 'application/json',
            'x-client-type': 'mobile',
          },
        ),
      );
      final res = await freshDio.post<dynamic>(
        '/auth/refresh',
        data: {'refreshToken': refresh},
      );
      final payload = unwrap(res.data);
      if (payload is Map) {
        final access = payload['accessToken']?.toString() ?? '';
        final nextRefresh = payload['refreshToken']?.toString() ?? refresh;
        if (access.isNotEmpty) {
          await TokenStore.instance.saveSession(
            accessToken: access,
            refreshToken: nextRefresh,
          );
          onTokenRefreshed?.call(access);
          completer.complete(access);
          return access;
        }
      }
      await TokenStore.instance.clearSession();
      onSessionExpired?.call();
      completer.complete(null);
      return null;
    } on DioException catch (e) {
      // Only an explicit auth rejection means the session is truly expired.
      // Offline / 5xx / timeout failures must NOT log the creator out.
      final status = e.response?.statusCode ?? 0;
      if (status == 400 || status == 401 || status == 403 || status == 422) {
        await TokenStore.instance.clearSession();
        onSessionExpired?.call();
      }
      completer.complete(null);
      return null;
    } catch (_) {
      // Transient error: keep the stored session so the next request can retry.
      completer.complete(null);
      return null;
    } finally {
      _refreshLock = null;
    }
  }

  static dynamic unwrap(dynamic raw) {
    if (raw is Map && raw['success'] == true && raw.containsKey('data')) {
      return raw['data'];
    }
    return raw;
  }

  static String extractError(Object err) {
    if (err is ApiException) return err.message;
    if (err is DioException) {
      final data = err.response?.data;
      if (data is Map) {
        final nested = data['error'];
        if (nested is Map && nested['detail'] != null) {
          return nested['detail'].toString();
        }
        if (data['detail'] != null) return data['detail'].toString();
        if (data['message'] is String) return data['message'] as String;
        if (data['message'] is List && (data['message'] as List).isNotEmpty) {
          return (data['message'] as List).first.toString();
        }
      }
      return err.message ?? 'Network request failed';
    }
    return err.toString();
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    try {
      final res = await _dio.get<dynamic>(path, queryParameters: query);
      return unwrap(res.data);
    } on DioException catch (e) {
      throw ApiException(e.response?.statusCode ?? 500, extractError(e));
    }
  }

  Future<dynamic> post(
    String path, {
    dynamic data,
    Map<String, dynamic>? query,
    Options? options,
  }) async {
    try {
      final res = await _dio.post<dynamic>(
        path,
        data: data,
        queryParameters: query,
        options: options,
      );
      return unwrap(res.data);
    } on DioException catch (e) {
      throw ApiException(e.response?.statusCode ?? 500, extractError(e));
    }
  }

  Future<dynamic> patch(String path, {dynamic data}) async {
    try {
      final res = await _dio.patch<dynamic>(path, data: data);
      return unwrap(res.data);
    } on DioException catch (e) {
      throw ApiException(e.response?.statusCode ?? 500, extractError(e));
    }
  }

  Future<dynamic> delete(String path, {dynamic data}) async {
    try {
      final res = await _dio.delete<dynamic>(path, data: data);
      return unwrap(res.data);
    } on DioException catch (e) {
      throw ApiException(e.response?.statusCode ?? 500, extractError(e));
    }
  }
}

typedef VoidCallback = void Function();
