import 'package:flutter/foundation.dart';

/// Environment and media helpers for the XHARE mobile & web Flutter app.
class AppConfig {
  AppConfig._();

  static const String _envApiUrl = String.fromEnvironment(
    'XHARE_API_URL',
    defaultValue: '',
  );

  static const String bunnyCdnHost = String.fromEnvironment(
    'XHARE_BUNNY_HOST',
    defaultValue: 'vz-06af7a96-1ff.b-cdn.net',
  );

  static const bool proxyBunnyThroughApi = bool.fromEnvironment(
    'XHARE_PROXY_BUNNY',
    defaultValue: true,
  );

  /// Base URL including `/api/v1`. Uses Android emulator loopback `10.0.2.2`
  /// when running natively on Android, or `localhost` on Web / iOS / Desktop.
  static String get apiBaseUrl {
    if (_envApiUrl.isNotEmpty) {
      final clean = _envApiUrl.replaceAll(RegExp(r'/+$'), '');
      return clean.endsWith('/api/v1') ? clean : '$clean/api/v1';
    }
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3001/api/v1';
    }
    return 'http://localhost:3001/api/v1';
  }

  static String get apiOrigin =>
      apiBaseUrl.replaceFirst(RegExp(r'/api/v1/?$'), '');

  /// Resolves relative storage keys, local dev origins, bundled assets, and
  /// hotlink-protected Bunny CDN URLs so images and HLS streams work on Web, Android, and iOS.
  static String resolveMediaUrl(String? raw, {String fallback = ''}) {
    final val = (raw ?? '').trim();
    if (val.isEmpty) return fallback;
    if (val.startsWith('asset:') || val.startsWith('data:')) {
      return val;
    }

    if (val.startsWith('http://') || val.startsWith('https://')) {
      final parsed = Uri.tryParse(val);
      if (parsed != null) {
        // Rewrite DB-stored localhost URLs to active API origin (e.g. 10.0.2.2 on Android or xhare.cc in prod)
        if ((parsed.host == 'localhost' || parsed.host == '127.0.0.1') &&
            parsed.port == 3001) {
          final tail = parsed.hasQuery ? '${parsed.path}?${parsed.query}' : parsed.path;
          return '$apiOrigin$tail';
        }
        // Proxy Bunny CDN assets via `/api/v1/media/bunny` so hotlink Referer & CORS headers work everywhere
        if (proxyBunnyThroughApi &&
            (parsed.host == bunnyCdnHost || parsed.host.endsWith('.b-cdn.net'))) {
          final cleanPath = parsed.path.replaceFirst(RegExp(r'^/+'), '');
          if (cleanPath.isNotEmpty) {
            return '$apiBaseUrl/media/bunny?path=${Uri.encodeComponent(cleanPath)}';
          }
        }
      }
      return val;
    }

    if (val.startsWith('/')) {
      if (val == '/icon.png') return 'asset:assets/images/icon.png';
      if (val == '/images/og-image.jpg') return 'asset:assets/images/og_image.jpg';
      if (val == '/images/logo.png') return 'asset:assets/images/logo.png';
      if (val == '/images/logo-dark.png') return 'asset:assets/images/logo_dark.png';
      if (val.startsWith('/api/')) {
        return '$apiOrigin$val';
      }
      if (val.endsWith('.mp4')) {
        return '$apiOrigin$val';
      }
      return fallback;
    }

    return '$apiBaseUrl/media/view?key=${Uri.encodeComponent(val)}';
  }
}
