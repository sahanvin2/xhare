import 'package:flutter/foundation.dart';

/// Environment and media helpers for the XHARE mobile & web Flutter app.
class AppConfig {
  AppConfig._();

  // Public Web OAuth client ID used as the native ID-token audience.
  // The Android OAuth client is resolved by Google from package + signing SHA-1.
  static const String googleServerClientId = String.fromEnvironment(
    'XHARE_GOOGLE_SERVER_CLIENT_ID',
    defaultValue: '365738308798-6qpp6u24caiph6keih00dp5otn4u85qi.apps.googleusercontent.com',
  );

  static const String _envApiUrl = String.fromEnvironment(
    'XHARE_API_URL',
    defaultValue: 'https://xhare.cc/api/v1',
  );

  static const String bunnyCdnHost = String.fromEnvironment(
    'XHARE_BUNNY_HOST',
    defaultValue: 'vz-06af7a96-1ff.b-cdn.net',
  );

  static const bool proxyBunnyThroughApi = bool.fromEnvironment(
    'XHARE_PROXY_BUNNY',
    defaultValue: true,
  );

  /// Gate virtual gifting UI off until Google Play Billing (`in_app_purchase`)
  /// is enabled for Android Play Store builds.
  static const bool enableVirtualGifting = bool.fromEnvironment(
    'XHARE_ENABLE_GIFTING',
    defaultValue: false,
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

  /// Rewrites legacy `a.xhare.cc` links to canonical `https://xhare.cc`
  /// so old post PDFs, downloads, and shared URLs open cleanly without dead redirects.
  static String normalizeXhareUrl(String? raw) {
    final trimmed = (raw ?? '').trim();
    if (trimmed.isEmpty) return '';
    return trimmed.replaceFirst(
      RegExp(r'^https?://a\.xhare\.cc(?=/|$|\?|#)', caseSensitive: false),
      apiOrigin,
    );
  }

  /// Resolves relative storage keys, local dev origins, bundled assets, and
  /// hotlink-protected Bunny CDN / Backblaze B2 URLs through the server-side
  /// WebP auto-optimizer & disk cache so all thumbnails (including .avif and
  /// large raw PNGs/JPGs) load ultra-fast with zero quality drop and low bandwidth.
  static String resolveMediaUrl(String? raw, {String fallback = '', int maxWidth = 720}) {
    final val = normalizeXhareUrl(raw);
    if (val.isEmpty) return fallback;
    if (val.startsWith('asset:') || val.startsWith('data:')) {
      return val;
    }

    final lowerVal = val.toLowerCase();
    final isNonImageMedia = lowerVal.contains('.m3u8') ||
        lowerVal.contains('.mp4') ||
        lowerVal.contains('.webm') ||
        lowerVal.contains('.mov') ||
        lowerVal.contains('.mp3') ||
        lowerVal.contains('.wav') ||
        lowerVal.contains('.ogg') ||
        lowerVal.contains('.vtt') ||
        lowerVal.contains('.srt') ||
        lowerVal.contains('.pdf') ||
        lowerVal.contains('.zip') ||
        lowerVal.contains('.rar') ||
        lowerVal.contains('.7z') ||
        lowerVal.contains('.doc') ||
        lowerVal.contains('.docx') ||
        lowerVal.contains('.xls') ||
        lowerVal.contains('.xlsx') ||
        lowerVal.contains('.ppt') ||
        lowerVal.contains('.pptx') ||
        lowerVal.contains('.txt') ||
        lowerVal.contains('.csv') ||
        lowerVal.contains('.apk') ||
        lowerVal.contains('subtitles%2f') ||
        lowerVal.contains('subtitles/') ||
        lowerVal.contains('/audio');

    if (val.startsWith('http://') || val.startsWith('https://')) {
      final parsed = Uri.tryParse(val);
      if (parsed != null) {
        if ((parsed.host == 'localhost' || parsed.host == '127.0.0.1') &&
            parsed.port == 3001) {
          final tail = parsed.hasQuery ? '${parsed.path}?${parsed.query}' : parsed.path;
          return '$apiOrigin$tail';
        }
        if (proxyBunnyThroughApi &&
            (parsed.host == bunnyCdnHost || parsed.host.endsWith('.b-cdn.net'))) {
          if (!isNonImageMedia &&
              (lowerVal.endsWith('.jpg') ||
                  lowerVal.endsWith('.jpeg') ||
                  lowerVal.endsWith('.png') ||
                  lowerVal.endsWith('.webp') ||
                  lowerVal.endsWith('.avif'))) {
            return '$apiBaseUrl/media/image?url=${Uri.encodeComponent(val)}&w=$maxWidth';
          }
          final cleanPath = parsed.path.replaceFirst(RegExp(r'^/+'), '');
          if (cleanPath.isNotEmpty) {
            return '$apiBaseUrl/media/bunny?path=${Uri.encodeComponent(cleanPath)}';
          }
        }
        // Always proxy Backblaze B2 & Google images through our WebP disk-cached proxy
        // on BOTH Flutter Web and Native Android so .avif and multi-MB images become fast WebP!
        if (!isNonImageMedia &&
            (parsed.host.endsWith('.backblazeb2.com') ||
                parsed.host.endsWith('.googleusercontent.com'))) {
          return '$apiBaseUrl/media/image?url=${Uri.encodeComponent(val)}&w=$maxWidth';
        }
      }
      return val;
    }

    if (val.startsWith('/')) {
      if (val == '/icon.png') return 'asset:assets/images/icon.png';
      if (val == '/images/og-image.jpg') return 'asset:assets/images/og_image.jpg';
      if (val == '/images/logo.png') return 'asset:assets/images/logo.png';
      if (val == '/images/logo-dark.png') return 'asset:assets/images/logo-dark.png';
      if (val.startsWith('/api/')) {
        if (!isNonImageMedia && val.contains('/media/view?') && !val.contains('&w=')) {
          return '$apiOrigin$val&w=$maxWidth';
        }
        return '$apiOrigin$val';
      }
      if (val.endsWith('.mp4')) {
        return '$apiOrigin$val';
      }
      return fallback;
    }

    if (!isNonImageMedia) {
      return '$apiBaseUrl/media/view?key=${Uri.encodeComponent(val)}&w=$maxWidth';
    }
    return '$apiBaseUrl/media/view?key=${Uri.encodeComponent(val)}';
  }
}
