import '../core/config/app_config.dart';

/// Smart Hybrid P2P Routing Policy for XHARE (Web, /mobile/, and Android APK).
///
/// Strategy:
/// - Instant-Start Short Reels (< 60s, low concurrency): stay on zero-latency
///   direct Bunny Volume CDN so vertical swiping never stalls for signaling.
/// - Long Engaging Videos (>= 60s, movies, 20-30 min episodes), Watch Theater,
///   LIVE broadcasts, and Viral High-Concurrency Shorts (>= 100 views or
///   >= 35s with >= 50 views): automatically join SwarmCloud P2P mesh while
///   fetching initial startup segments directly from Bunny CDN.
class XhareP2pRouter {
  XhareP2pRouter._();

  static const String swarmCloudToken = 's4M7sW3Dg';
  static const String trackerZone = 'hk';

  static bool isHlsStream(String url) {
    final lower = url.toLowerCase();
    return lower.contains('.m3u8');
  }

  static bool isLongForm({
    required int durationMs,
    bool isLive = false,
    bool watchMode = false,
  }) {
    if (isLive) return true;
    if (durationMs >= 60000) return true;
    if (watchMode && (durationMs <= 0 || durationMs >= 45000)) return true;
    return false;
  }

  static bool shouldUseP2p({
    required String url,
    required int durationMs,
    int viewCount = 0,
    bool isLive = false,
    bool watchMode = false,
  }) {
    if (!isHlsStream(url)) return false;
    if (isLongForm(durationMs: durationMs, isLive: isLive, watchMode: watchMode)) {
      return true;
    }
    // Viral / trending Short promotion: offload bandwidth when many viewers converge
    if (durationMs >= 35000 && viewCount >= 50) return true;
    if (viewCount >= 100) return true;
    return false;
  }

  /// Resolves `/api/v1/media/bunny?path=...` proxy URLs directly to the Bunny
  /// Volume CDN host so SwarmCloud fetches segments straight from edge PoPs
  /// with our `Referer: https://xhare.cc/` header.
  static String resolveDirectOriginUrl(String url) {
    final uri = Uri.tryParse(url);
    if (uri == null) return url;
    final bunnyPath = uri.queryParameters['path'];
    if (bunnyPath != null && bunnyPath.isNotEmpty) {
      final clean = bunnyPath.replaceFirst(RegExp(r'^/+'), '');
      return 'https://${AppConfig.bunnyCdnHost}/$clean';
    }
    return url;
  }

  /// Canonical channel ID shared across Android APK, /mobile/, and Desktop Web
  /// so viewers on every client join the exact same SwarmCloud P2P mesh.
  static String canonicalChannelId(String url) {
    final direct = resolveDirectOriginUrl(url);
    final uri = Uri.tryParse(direct);
    if (uri == null) return direct;
    final cleanPath = uri.path.replaceFirst(RegExp(r'^/+'), '');
    final idx = cleanPath.indexOf('/playlist.m3u8');
    final id = idx > 0 ? cleanPath.substring(0, idx) : cleanPath;
    return 'xhare-${id.isNotEmpty ? id : 'stream'}';
  }
}
