import 'dart:async';
import 'dart:math';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../models/xhare_models.dart';
import 'xhare_native_bridge.dart';
import 'xhare_repository.dart';

/// Unified Mobile Visitor Telemetry & Watch-Time Recommendation Engine Client:
/// 1. Sends live heartbeats (`POST /api/v1/telemetry/heartbeat`) with real client
///    IP/location (`ipwho.is` cached), Android/iOS/Web device model, OS, CPU/RAM/Battery,
///    and active screen trail so Admin Dashboard & Live Visitors Map display Mobile App
///    users in real time.
/// 2. Batches watch-time, completion, replay, quick-skip, post-read-time, and engagement
///    signals (`POST /api/v1/recommendations/events/batch`) so XHARE's Discovery Engine
///    personalizes For You & Up Next recommendations for every mobile user.
class XhareTelemetryService {
  XhareTelemetryService._();
  static final XhareTelemetryService instance = XhareTelemetryService._();

  final XhareRepository _repo = XhareRepository.instance;
  final String _sessionId = _generateSessionId();
  final DateTime _startedAt = DateTime.now();

  XhareUser? _user;
  String _activePage = '/mobile/home';
  bool _started = false;
  Timer? _heartbeatTimer;
  Timer? _flushTimer;

  Map<String, dynamic>? _cachedDevice;
  Map<String, dynamic>? _cachedGeo;
  bool _geoRequested = false;

  final List<Map<String, dynamic>> _eventQueue = [];

  static String _generateSessionId() {
    final rng = Random();
    final randHex = List.generate(12, (_) => rng.nextInt(16).toRadixString(16)).join();
    final prefix = kIsWeb ? 'xhmw' : 'xhma';
    return '$prefix-${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}-$randHex';
  }

  String get sessionId => _sessionId;

  void start(XhareUser? user) {
    _user = user;
    if (_started) {
      unawaited(_sendHeartbeat());
      return;
    }
    _started = true;
    unawaited(_sendHeartbeat());
    _heartbeatTimer?.cancel();
    _heartbeatTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      unawaited(_sendHeartbeat());
    });
    _flushTimer?.cancel();
    _flushTimer = Timer.periodic(const Duration(seconds: 6), (_) {
      unawaited(flushEvents());
    });
  }

  void updateUser(XhareUser? user) {
    _user = user;
    if (_started) {
      unawaited(_sendHeartbeat());
    }
  }

  void trackPage(String path) {
    if (path.isEmpty) return;
    _activePage = path;
    if (_started) {
      unawaited(_sendHeartbeat());
    }
  }

  Future<Map<String, dynamic>?> _resolveGeoOnce() async {
    if (_geoRequested) return _cachedGeo;
    _geoRequested = true;
    try {
      final dio = Dio(BaseOptions(
        connectTimeout: const Duration(milliseconds: 2500),
        receiveTimeout: const Duration(milliseconds: 2500),
      ));
      final res = await dio.get<dynamic>('https://ipwho.is/');
      if (res.data is Map) {
        final data = Map<String, dynamic>.from(res.data as Map);
        if (data['success'] == true && (data['city'] ?? '').toString().isNotEmpty) {
          final cc = (data['country_code'] ?? '').toString();
          final countryName = (data['country'] ?? 'Sri Lanka').toString();
          final conn = data['connection'] is Map
              ? Map<String, dynamic>.from(data['connection'] as Map)
              : null;
          _cachedGeo = {
            'ip': data['ip']?.toString(),
            'city': data['city']?.toString(),
            'region': (data['region'] ?? countryName).toString(),
            'country': cc.isNotEmpty ? '$countryName ($cc)' : countryName,
            'lat': (data['latitude'] is num) ? (data['latitude'] as num).toDouble() : null,
            'lng': (data['longitude'] is num) ? (data['longitude'] as num).toDouble() : null,
            'isp': (conn?['isp'] ?? conn?['org'])?.toString(),
            'timezone': (data['timezone'] is Map ? (data['timezone'] as Map)['id'] : null)?.toString(),
          };
        }
      }
    } catch (_) {}
    return _cachedGeo;
  }

  Future<void> _sendHeartbeat() async {
    try {
      _cachedDevice ??= await XhareNativeBridge.getDeviceTelemetry();
      final geo = await _resolveGeoOnce();
      final ip = geo?['ip']?.toString() ?? '';
      final isIpv6 = ip.contains(':');
      final durationSec = DateTime.now().difference(_startedAt).inSeconds;
      final dev = _cachedDevice ?? const <String, dynamic>{};

      await _repo.sendTelemetryHeartbeat({
        'sessionId': _sessionId,
        'userId': _user?.id,
        'userEmail': _user?.email,
        'userDisplayName': _user?.displayName,
        'userRole': _user?.role ?? 'GUEST',
        if (!isIpv6 && ip.isNotEmpty) 'ipv4Hint': ip,
        if (isIpv6 && ip.isNotEmpty) 'ipv6Hint': ip,
        if (geo?['city'] != null) 'cityHint': geo!['city'],
        if (geo?['region'] != null) 'regionHint': geo!['region'],
        if (geo?['country'] != null) 'countryHint': geo!['country'],
        if (geo?['lat'] != null) 'latHint': geo!['lat'],
        if (geo?['lng'] != null) 'lngHint': geo!['lng'],
        if (geo?['isp'] != null) 'ispHint': geo!['isp'],
        if (dev['deviceModel'] != null) 'deviceModel': dev['deviceModel'],
        if (dev['deviceCategory'] != null) 'deviceCategory': dev['deviceCategory'],
        if (dev['appPlatform'] != null) 'appPlatform': dev['appPlatform'],
        if (dev['appVersion'] != null) 'appVersion': dev['appVersion'],
        if (dev['osName'] != null) 'osName': dev['osName'],
        if (dev['browserName'] != null) 'browserName': dev['browserName'],
        if (dev['cpuCores'] is num) 'cpuCores': (dev['cpuCores'] as num).toInt(),
        if (dev['ramGb'] is num) 'ramGb': (dev['ramGb'] as num).toDouble(),
        if (dev['batteryLevel'] is num) 'batteryLevel': (dev['batteryLevel'] as num).toInt(),
        if (dev['batteryCharging'] is bool) 'batteryCharging': dev['batteryCharging'],
        if (dev['displayInfo'] != null) 'displayInfo': dev['displayInfo'],
        'referrerSource': kIsWeb ? 'XHARE Mobile Web' : 'XHARE Android App',
        'landingPage': kIsWeb ? '/mobile/' : '/app/home',
        'activePage': _activePage,
        'timezone': (dev['timezone'] ?? geo?['timezone'] ?? 'Asia/Colombo').toString(),
        'durationSec': durationSec < 0 ? 0 : durationSec,
      });
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // WATCH-TIME & ENGAGEMENT RECOMMENDATION SIGNALS
  // ---------------------------------------------------------------------------

  void trackEvent({
    required String eventType,
    String? contentKey,
    String? contentType,
    String? sourceId,
    String? creatorId,
    String surface = 'for_you',
    int? durationMs,
    double? progress,
    Map<String, dynamic>? metadata,
    bool flushNow = false,
  }) {
    final safeDuration = durationMs?.clamp(0, 14400000);
    final safeProgress = progress?.clamp(0.0, 1.0);
    _eventQueue.add({
      'schemaVersion': 1,
      'eventType': eventType,
      'sessionId': _sessionId,
      'anonSessionId': _sessionId,
      if (contentKey != null && contentKey.isNotEmpty) 'contentKey': contentKey,
      if (contentType != null && contentType.isNotEmpty) 'contentType': contentType,
      if (sourceId != null && sourceId.isNotEmpty) 'sourceId': sourceId,
      if (creatorId != null && creatorId.isNotEmpty) 'creatorId': creatorId,
      'surface': surface,
      'durationMs': ?safeDuration,
      'progress': ?safeProgress,
      'metadata': {
        'platform': kIsWeb ? 'mobile_web' : 'android_app',
        ...?metadata,
      },
      'eventTs': DateTime.now().toUtc().toIso8601String(),
    });

    if (flushNow || _eventQueue.length >= 8) {
      unawaited(flushEvents());
    }
  }

  /// Records a completed or exited video viewing session based on real time consumed,
  /// feeding both `/videos/:id/view` stats AND XHARE's Discovery Engine!
  void recordVideoWatchSession({
    required String videoId,
    required String creatorId,
    required int watchedMs,
    required int durationMs,
    required bool playbackStarted,
    bool replayed = false,
    String surface = 'for_you',
  }) {
    if (videoId.isEmpty) return;
    final safeDur = durationMs > 0 ? durationMs : 30000;
    final progress = (watchedMs / safeDur).clamp(0.0, 1.0);
    final completed = progress >= 0.85 || (durationMs > 0 && watchedMs >= durationMs - 2000);

    if (watchedMs >= 3000) {
      unawaited(_repo.recordVideoView(videoId, watchMs: watchedMs, completed: completed));
      trackEvent(
        eventType: completed ? 'VIDEO_COMPLETED' : 'MEANINGFUL_VIDEO_WATCH',
        contentKey: 'video:$videoId',
        contentType: safeDur >= 180000 ? 'LONG_VIDEO' : 'SHORT_VIDEO',
        sourceId: videoId,
        creatorId: creatorId,
        surface: surface,
        durationMs: watchedMs,
        progress: progress,
        metadata: {'completed': completed, 'durationMs': durationMs},
        flushNow: true,
      );
      if (replayed) {
        trackEvent(
          eventType: 'VIDEO_REPLAYED',
          contentKey: 'video:$videoId',
          contentType: safeDur >= 180000 ? 'LONG_VIDEO' : 'SHORT_VIDEO',
          sourceId: videoId,
          creatorId: creatorId,
          surface: surface,
          durationMs: watchedMs,
          progress: 1.0,
          flushNow: true,
        );
      }
    } else if (playbackStarted && watchedMs > 200 && watchedMs < 3000) {
      // Quick skip after playback started: genuine negative affinity signal
      trackEvent(
        eventType: 'VIDEO_SKIPPED',
        contentKey: 'video:$videoId',
        contentType: safeDur >= 180000 ? 'LONG_VIDEO' : 'SHORT_VIDEO',
        sourceId: videoId,
        creatorId: creatorId,
        surface: surface,
        durationMs: watchedMs,
        progress: progress,
        metadata: {'playbackStarted': true},
        flushNow: true,
      );
    }
  }

  /// Records active article reading duration & scroll depth so Posts recommendations adapt too.
  void recordArticleReadSession({
    required String postId,
    required String creatorId,
    required int readMs,
    required double scrollDepth,
  }) {
    if (postId.isEmpty || readMs < 4000) return;
    trackEvent(
      eventType: 'MEANINGFUL_ARTICLE_READ',
      contentKey: 'post:$postId',
      contentType: 'ARTICLE',
      sourceId: postId,
      creatorId: creatorId,
      surface: 'article_reader',
      durationMs: readMs,
      progress: scrollDepth.clamp(0.0, 1.0),
      flushNow: true,
    );
  }

  Future<void> flushEvents() async {
    if (_eventQueue.isEmpty) return;
    final batch = List<Map<String, dynamic>>.from(_eventQueue.take(40));
    _eventQueue.removeRange(0, batch.length);
    try {
      await _repo.sendRecommendationEvents(batch);
    } catch (_) {
      // Silently drop on offline to prevent memory growth
    }
  }
}
