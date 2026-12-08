import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../core/config/app_config.dart';
import '../core/network/api_client.dart';
import '../models/xhare_models.dart';
import 'xhare_audio_controller.dart';

class XhareRepository {
  XhareRepository._();
  static final XhareRepository instance = XhareRepository._();
  final ApiClient _api = ApiClient.instance;

  /// Bumped whenever the video feeds should reload (e.g. after an upload).
  final ValueNotifier<int> feedRefresh = ValueNotifier<int>(0);

  /// Bumped after a public video upload completes so the shell routes to Videos.
  final ValueNotifier<int> navigateToVideosTick = ValueNotifier<int>(0);

  /// The most recently uploaded video, shown first in the Videos feed until the
  /// server-ranked feed includes it.
  XhareVideo? recentUpload;

  void announceUploadedVideo(XhareVideo video, {bool openVideos = true}) {
    recentUpload = video;
    feedRefresh.value++;
    if (openVideos) {
      navigateToVideosTick.value++;
    }
  }

  void requestFeedRefresh() => feedRefresh.value++;

  // ---------------------------------------------------------------------------
  // AUTH & ACCOUNT
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>> login(String identifier, String password) async {
    final res = await _api.post(
      '/auth/login',
      data: {'email': identifier.trim(), 'password': password},
    );
    return Map<String, dynamic>.from(res as Map);
  }

  Future<Map<String, dynamic>> verifyLogin2fa({
    required String challengeToken,
    required String code,
  }) async {
    final res = await _api.post(
      '/auth/login/2fa',
      data: {'challengeToken': challengeToken, 'code': code.trim()},
    );
    return Map<String, dynamic>.from(res as Map);
  }

  Future<void> requestPasswordReset(String email) async {
    await _api.post(
      '/auth/forgot-password',
      data: {'email': email.trim().toLowerCase()},
    );
  }

  Future<void> resetPassword({
    required String token,
    required String password,
  }) async {
    await _api.post(
      '/auth/reset-password',
      data: {
        'token': token.trim(),
        'password': password,
        'confirmPassword': password,
      },
    );
  }

  Future<bool> fetchOnboardingStatus(String fingerprint) async {
    try {
      final res = await _api.get(
        '/telemetry/onboarding-status',
        query: {'fp': fingerprint},
      );
      if (res is Map) {
        return res['seen'] == true;
      }
    } catch (_) {}
    return false;
  }

  Future<void> markOnboardingSeen(String fingerprint) async {
    try {
      await _api.post('/telemetry/onboarding-seen', data: {'fp': fingerprint});
    } catch (_) {}
  }

  Future<Map<String, dynamic>> loginWithGoogle(String idToken) async {
    final res = await _api.post(
      '/auth/oauth/google/token',
      data: {'idToken': idToken},
    );
    return Map<String, dynamic>.from(res as Map);
  }

  Future<void> signup({
    required String email,
    required String password,
    required String username,
    required String dob,
    String? gender,
  }) async {
    await _api.post(
      '/auth/signup',
      data: {
        'email': email.trim(),
        'password': password,
        'username': username.trim().toLowerCase(),
        'dob': dob,
        if (gender != null && gender.isNotEmpty) 'gender': gender,
        'agreeTerms': true,
      },
    );
  }

  Future<XhareUser> getMe() async {
    final res = await _api.get('/users/me');
    return XhareUser.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<XhareUser> updateMe({
    String? displayName,
    String? username,
    String? bio,
    String? location,
    String? occupation,
    String? websiteUrl,
    String? birthday,
    String? gender,
    String? avatarDataUri,
    String? bannerDataUri,
  }) async {
    final payload = <String, dynamic>{};
    if (displayName != null) payload['displayName'] = displayName;
    if (username != null && username.isNotEmpty) payload['username'] = username;
    if (bio != null) payload['bio'] = bio;
    if (location != null) payload['location'] = location;
    if (occupation != null) payload['occupation'] = occupation;
    if (websiteUrl != null) payload['websiteUrl'] = websiteUrl;
    if (birthday != null) payload['birthday'] = birthday;
    if (gender != null) payload['gender'] = gender;
    if (avatarDataUri != null) payload['avatarKey'] = avatarDataUri;
    if (bannerDataUri != null) payload['bannerKey'] = bannerDataUri;
    final res = await _api.patch('/users/me', data: payload);
    return XhareUser.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> logout(String? refreshToken) async {
    try {
      await _api.post('/auth/logout', data: {'refreshToken': ?refreshToken});
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // FEEDS & DISCOVERY
  // ---------------------------------------------------------------------------

  Future<
    ({
      List<UnifiedFeedEntry> items,
      String? nextCursor,
      bool hasMore,
      String? requestId,
    })
  >
  fetchForYouFeedPage({
    String format = 'all',
    int limit = 24,
    String? cursor,
    String? requestId,
  }) async {
    final res = await _api.get(
      '/feed/for-you',
      query: {
        'format': format,
        'limit': limit,
        if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
        if (requestId != null && requestId.isNotEmpty) 'requestId': requestId,
      },
    );
    final map = res is Map
        ? Map<String, dynamic>.from(res)
        : <String, dynamic>{};
    final items = (map['items'] is List) ? map['items'] as List : const [];
    final rawCursor = map['nextCursor']?.toString().trim();
    final nextCursor = (rawCursor != null && rawCursor.isNotEmpty) ? rawCursor : null;
    final rawReqId = map['requestId']?.toString().trim();
    final nextReqId = (rawReqId != null && rawReqId.isNotEmpty) ? rawReqId : requestId;
    final hasMore = map['hasMore'] == true || nextCursor != null;
    return (
      items: items
          .whereType<Map>()
          .map((e) => UnifiedFeedEntry.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      nextCursor: nextCursor,
      hasMore: hasMore,
      requestId: nextReqId,
    );
  }

  Future<List<UnifiedFeedEntry>> fetchForYouFeed({
    String format = 'all',
    int limit = 24,
  }) async {
    final page = await fetchForYouFeedPage(format: format, limit: limit);
    return page.items;
  }

  Future<
    ({
      List<UnifiedFeedEntry> items,
      List<XhareAuthor> followedCreators,
      String? emptyReason,
      String? nextCursor,
      bool hasMore,
    })
  >
  fetchFollowingFeed({
    String? authorId,
    String? cursor,
    int limit = 24,
  }) async {
    final res = await _api.get(
      '/feed/following-unified',
      query: {
        'format': 'all',
        if (authorId != null && authorId.isNotEmpty) 'authorId': authorId,
        if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
        'limit': limit,
      },
    );
    final map = res is Map
        ? Map<String, dynamic>.from(res)
        : <String, dynamic>{};
    final rawItems = (map['items'] is List) ? map['items'] as List : const [];
    final rawCreators = (map['followedCreators'] is List)
        ? map['followedCreators'] as List
        : const [];
    final rawCursor = map['nextCursor']?.toString().trim();
    final nextCursor = (rawCursor != null && rawCursor.isNotEmpty) ? rawCursor : null;
    final hasMore = map['hasMore'] == true || nextCursor != null;
    return (
      items: rawItems
          .whereType<Map>()
          .map((e) => UnifiedFeedEntry.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      followedCreators: rawCreators
          .whereType<Map>()
          .map((e) => XhareAuthor.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      emptyReason: map['emptyReason']?.toString(),
      nextCursor: nextCursor,
      hasMore: hasMore,
    );
  }

  Future<Map<String, dynamic>> fetchExploreSections() async {
    final res = await _api.get('/feed/explore-unified');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchRecommendationExplanation(
    String contentKey,
  ) async {
    final res = await _api.get(
      '/recommendations/explanation',
      query: {'contentKey': contentKey},
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<void> submitRecommendationFeedback({
    required String feedbackType,
    String? contentKey,
    String? targetCreatorId,
    String? reason,
  }) async {
    await _api.post(
      '/recommendations/feedback',
      data: {
        'feedbackType': feedbackType,
        if (contentKey != null && contentKey.isNotEmpty)
          'contentKey': contentKey,
        if (targetCreatorId != null && targetCreatorId.isNotEmpty)
          'targetCreatorId': targetCreatorId,
        if (reason != null && reason.isNotEmpty) 'reason': reason,
      },
    );
  }

  Future<void> muteUser(String targetId) async {
    await _api.post('/users/mute/$targetId');
  }

  Future<void> blockUser(String targetId, {String? reason}) async {
    await _api.post(
      '/users/block/$targetId',
      data: {if (reason != null && reason.isNotEmpty) 'reason': reason},
    );
  }

  Future<void> submitReport({
    required String targetType,
    required String targetId,
    required String reasonCategory,
    String? details,
  }) async {
    await _api.post(
      '/reports',
      data: {
        'targetType': targetType,
        'targetId': targetId,
        'reasonCategory': reasonCategory,
        if (details != null && details.isNotEmpty) 'details': details,
      },
    );
  }

  // ---------------------------------------------------------------------------
  // VIDEOS, SUBTITLES & ENGAGEMENT
  // ---------------------------------------------------------------------------

  Future<List<XharePlaylist>> fetchUserPlaylists(String userId) async {
    try {
      final res = await _api.get('/playlists/user/$userId');
      final list = res is List
          ? res
          : (res is Map && res['items'] is List
                ? res['items'] as List
                : const []);
      return list
          .whereType<Map>()
          .map((e) => XharePlaylist.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<List<XharePlaylist>> fetchMyPlaylists() async {
    try {
      final res = await _api.get('/playlists');
      final list = res is List
          ? res
          : (res is Map && res['items'] is List
                ? res['items'] as List
                : const []);
      return list
          .whereType<Map>()
          .map((e) => XharePlaylist.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<XharePlaylist> createPlaylist({
    required String title,
    String description = '',
  }) async {
    final res = await _api.post(
      '/playlists',
      data: {
        'title': title,
        'description': description,
        'visibility': 'PUBLIC',
      },
    );
    return XharePlaylist.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<XhareVideo> fetchVideo(String id) async {
    final res = await _api.get('/videos/$id');
    return XhareVideo.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<
    ({
      List<XhareVideo> items,
      String? nextCursor,
      bool hasMore,
      int total,
      int longCount,
    })
  >
  fetchUserVideosPage(
    String userId, {
    String? cursor,
    int limit = 48,
    String? status,
  }) async {
    final res = await _api.get(
      '/videos/user/$userId',
      query: {
        'limit': limit,
        if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
        if (status != null && status.isNotEmpty) 'status': status,
      },
    );
    final map = res is Map ? Map<String, dynamic>.from(res) : null;
    final rawItems = (map != null && map['items'] is List)
        ? map['items'] as List
        : (res is List ? res : const []);
    final items = rawItems
        .whereType<Map>()
        .map((e) => XhareVideo.fromJson(Map<String, dynamic>.from(e)))
        .toList();
    final nextCursor = map?['nextCursor']?.toString();
    final cleanCursor =
        (nextCursor != null && nextCursor.isNotEmpty) ? nextCursor : null;
    final hasMore = map?['hasMore'] == true && cleanCursor != null;
    final total =
        (map?['total'] is num) ? (map!['total'] as num).toInt() : items.length;
    final longCount = (map?['longCount'] is num)
        ? (map!['longCount'] as num).toInt()
        : items
            .where((v) => v.kind.toUpperCase() == 'LONG' || v.durationMs >= 60000)
            .length;
    return (
      items: items,
      nextCursor: cleanCursor,
      hasMore: hasMore,
      total: total,
      longCount: longCount,
    );
  }

  Future<List<XhareVideo>> fetchUserVideos(
    String userId, {
    String? status,
  }) async {
    final page = await fetchUserVideosPage(userId, limit: 48, status: status);
    return page.items;
  }

  Future<List<XhareVideo>> fetchSavedVideos() async {
    final res = await _api.get('/saves', query: {'limit': 40});
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    final videos = <XhareVideo>[];
    for (final raw in items) {
      if (raw is Map) {
        final v = raw['video'] is Map
            ? Map<String, dynamic>.from(raw['video'] as Map)
            : Map<String, dynamic>.from(raw);
        if ((v['id'] ?? '').toString().isNotEmpty) {
          videos.add(XhareVideo.fromJson(v, savedOverride: true));
        }
      }
    }
    return videos;
  }

  Future<List<XhareVideo>> fetchLikedVideos() async {
    final res = await _api.get('/likes', query: {'limit': 40});
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    final videos = <XhareVideo>[];
    for (final raw in items) {
      if (raw is Map) {
        final v = raw['video'] is Map
            ? Map<String, dynamic>.from(raw['video'] as Map)
            : Map<String, dynamic>.from(raw);
        if ((v['id'] ?? '').toString().isNotEmpty) {
          videos.add(XhareVideo.fromJson(v, likedOverride: true));
        }
      }
    }
    return videos;
  }

  Future<bool> toggleVideoLike(String videoId) async {
    final res = await _api.post('/likes/$videoId');
    return res is Map && res['liked'] == true;
  }

  Future<bool> toggleVideoSave(String videoId) async {
    final res = await _api.post('/saves/$videoId', data: {});
    return res is Map && res['saved'] == true;
  }

  Future<void> recordVideoShare(
    String videoId, {
    String platform = 'mobile',
  }) async {
    try {
      await _api.post(
        '/shares',
        data: {'videoId': videoId, 'platform': platform},
      );
    } catch (_) {}
  }

  Future<void> recordVideoView(
    String videoId, {
    int watchMs = 3000,
    bool completed = false,
  }) async {
    try {
      await _api.post(
        '/videos/$videoId/view',
        data: {
          'watchDurationMs': watchMs,
          'completed': completed,
          'deviceType': kIsWeb ? 'Mobile Web' : 'Android App',
        },
      );
    } catch (_) {}
  }

  Future<void> sendTelemetryHeartbeat(Map<String, dynamic> payload) async {
    try {
      await _api.post('/telemetry/heartbeat', data: payload);
    } catch (_) {}
  }

  Future<void> sendRecommendationEvents(
    List<Map<String, dynamic>> events,
  ) async {
    if (events.isEmpty) return;
    try {
      await _api.post(
        '/recommendations/events/batch',
        data: {'events': events},
      );
    } catch (_) {}
  }

  Future<List<XhareSubtitleTrack>> fetchVideoSubtitles(String videoId) async {
    try {
      final res = await _api.get('/videos/$videoId/subtitles');
      final list = res is List
          ? res
          : (res is Map && res['items'] is List
                ? res['items'] as List
                : const []);
      return list
          .whereType<Map>()
          .map((e) => XhareSubtitleTrack.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<XhareSubtitleTrack> uploadVideoSubtitle({
    required String videoId,
    required String lang,
    required String label,
    required String filename,
    required String content,
  }) async {
    final res = await _api.post(
      '/videos/$videoId/subtitles',
      data: {
        'lang': lang,
        'label': label,
        'filename': filename,
        'content': content,
      },
    );
    return XhareSubtitleTrack.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<List<XhareComment>> fetchVideoComments(String videoId) async {
    final res = await _api.get(
      '/comments',
      query: {'videoId': videoId, 'limit': 40},
    );
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareComment.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<XhareComment> addVideoComment(
    String videoId,
    String body, {
    String? parentId,
  }) async {
    final res = await _api.post(
      '/comments',
      data: {'videoId': videoId, 'body': body, 'parentId': ?parentId},
    );
    return XhareComment.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<XhareVideo> createAndUploadVideo({
    required String title,
    required String caption,
    required String kind,
    required String filename,
    required Uint8List bytes,
    Uint8List? thumbnailBytes,
    String? thumbnailFilename,
    String visibility = 'PUBLIC',
    String? category,
    List<String> hashtags = const [],
    List<String> mentions = const [],
    DateTime? scheduledAt,
    bool allowComments = true,
    bool allowDuet = true,
    bool allowStitch = true,
    bool allowDownload = true,
    bool aiGenerated = false,
    bool brandedContent = false,
    bool ageRestricted = false,
    String? seoTitle,
    String? seoDescription,
    List<String> seoKeywords = const [],
    String? location,
    int? durationMs,
    String? soundId,
    String? thumbKey,
    bool? isPinned,
    void Function(double progress, String stage)? onProgress,
  }) async {
    onProgress?.call(0.05, 'Creating upload session...');
    final session = await _api.post(
      '/videos/upload-session',
      data: {'kind': kind, 'filename': filename, 'contentType': 'video/mp4'},
    );
    final sessionMap = Map<String, dynamic>.from(session as Map);
    final videoId = sessionMap['videoId'].toString();

    // Preferred path: direct resumable TUS upload to Bunny Stream (4 MB chunks).
    var uploaded = false;
    final tusRaw = sessionMap['tus'];
    if (tusRaw is Map) {
      try {
        onProgress?.call(0.12, 'Uploading resumable video to Bunny Stream...');
        await _uploadViaTus(
          Map<String, dynamic>.from(tusRaw),
          bytes,
          filename,
          onChunkProgress: (sent) {
            final pct = bytes.isEmpty
                ? 1.0
                : (sent / bytes.length).clamp(0.0, 1.0);
            onProgress?.call(
              0.12 + pct * 0.68,
              'Uploading video ${(pct * 100).round()}%...',
            );
          },
        );
        uploaded = true;
      } catch (_) {
        uploaded = false;
      }
    }

    if (!uploaded) {
      onProgress?.call(0.15, 'Uploading video to Bunny Stream...');
      // IMPORTANT: Never set manual Content-Length on Web (browsers reject forbidden XHR headers),
      // and send raw Uint8List bytes directly so both Web XHR & Android Dio stream reliably.
      await _api.raw.post<dynamic>(
        '/videos/$videoId/upload-binary',
        data: kIsWeb ? bytes : Stream.fromIterable([bytes]),
        options: Options(
          headers: {
            'Content-Type': 'video/mp4',
            'x-filename': filename,
            if (!kIsWeb) 'Content-Length': bytes.length,
          },
          sendTimeout: const Duration(minutes: 10),
          receiveTimeout: const Duration(minutes: 10),
        ),
        onSendProgress: (sent, total) {
          final denom = total > 0 ? total : bytes.length;
          if (denom > 0) {
            final pct = 0.15 + (sent / denom).clamp(0.0, 1.0) * 0.65;
            onProgress?.call(pct, 'Uploading ${(pct * 100).round()}%...');
          }
        },
      );
    }

    String? uploadedThumbKey = thumbKey;
    if (thumbnailBytes != null && thumbnailBytes.isNotEmpty) {
      onProgress?.call(0.84, 'Uploading custom thumbnail...');
      final thumbName = thumbnailFilename ?? 'thumb.jpg';
      final isPng = thumbName.toLowerCase().endsWith('.png');
      try {
        final thumbRes = await _api.raw.post<dynamic>(
          '/videos/$videoId/thumbnail-binary',
          data: kIsWeb ? thumbnailBytes : Stream.fromIterable([thumbnailBytes]),
          options: Options(
            headers: {
              'Content-Type': isPng ? 'image/png' : 'image/jpeg',
              'x-filename': thumbName,
              if (!kIsWeb) 'Content-Length': thumbnailBytes.length,
            },
          ),
        );
        final thumbData = ApiClient.unwrap(thumbRes.data);
        if (thumbData is Map) {
          final resolved = (thumbData['thumbKey'] ?? thumbData['key'] ?? '')
              .toString();
          if (resolved.isNotEmpty) uploadedThumbKey = resolved;
        }
      } catch (_) {}
    }

    onProgress?.call(
      0.90,
      scheduledAt != null ? 'Scheduling release...' : 'Publishing video...',
    );
    final cleanCaption = caption.trim().isNotEmpty
        ? caption.trim()
        : 'Untitled Video';
    final effectiveVisibility = scheduledAt != null ? 'SCHEDULED' : visibility;

    // Publish with the full required publishVideoSchema contract. The server
    // derives SHORT/LONG kind from durationMs, so kind is deliberately omitted.
    await _api.post(
      '/videos/$videoId/publish',
      data: {
        'caption': cleanCaption,
        'visibility': effectiveVisibility,
        'allowComments': allowComments,
        'allowDuet': allowDuet,
        'allowStitch': allowStitch,
        'allowDownload': allowDownload,
        'aiGenerated': aiGenerated,
        'brandedContent': brandedContent,
        'ageRestricted': ageRestricted,
        'hashtags': hashtags,
        'mentions': mentions,
        if (category != null && category.isNotEmpty) 'category': category,
        if (location != null && location.trim().isNotEmpty)
          'location': location.trim(),
        if (durationMs != null && durationMs > 0) 'durationMs': durationMs,
        if (seoKeywords.isNotEmpty) 'seoKeywords': seoKeywords,
        'thumbKey': ?(uploadedThumbKey?.isNotEmpty == true
            ? uploadedThumbKey
            : null),
        if (soundId != null && soundId.isNotEmpty) 'soundId': soundId,
        'seoTitle': (seoTitle != null && seoTitle.trim().isNotEmpty)
            ? seoTitle.trim()
            : title.trim(),
        if (seoDescription != null && seoDescription.trim().isNotEmpty)
          'seoDescription': seoDescription.trim(),
        if (scheduledAt != null)
          'scheduledAt': scheduledAt.toUtc().toIso8601String(),
      },
    );

    // Publish derives the title from seoTitle; the compatibility PATCH keeps the
    // creator-facing title exact and forwards save/download + pin flags.
    final updated = await _api.patch(
      '/videos/$videoId',
      data: {
        'title': title.trim(),
        'allowSave': allowDownload,
        'isPinned': ?isPinned,
      },
    );
    onProgress?.call(0.98, 'Upload complete! Finalizing...');
    return XhareVideo.fromJson(Map<String, dynamic>.from(updated as Map));
  }

  /// Uploads a video directly to Bunny Stream via TUS with 4 MB resumable
  /// chunks. [createAndUploadVideo] falls back to the relay endpoint on error.
  Future<void> _uploadViaTus(
    Map<String, dynamic> tus,
    Uint8List bytes,
    String filename, {
    void Function(int uploadedBytes)? onChunkProgress,
  }) async {
    final endpoint = (tus['endpoint'] ?? '').toString();
    final signature = (tus['signature'] ?? '').toString();
    final libraryId = (tus['libraryId'] ?? '').toString();
    final videoGuid = (tus['videoId'] ?? '').toString();
    final expire = (tus['expire'] ?? '').toString();
    if (endpoint.isEmpty ||
        signature.isEmpty ||
        libraryId.isEmpty ||
        videoGuid.isEmpty ||
        expire.isEmpty) {
      throw StateError('TUS credentials missing from upload session.');
    }

    final dio = Dio(
      BaseOptions(
        connectTimeout: const Duration(seconds: 30),
        sendTimeout: const Duration(minutes: 10),
        receiveTimeout: const Duration(minutes: 10),
      ),
    );
    final tusHeaders = <String, dynamic>{
      'Tus-Resumable': '1.0.0',
      'AuthorizationSignature': signature,
      'AuthorizationExpire': expire,
      'VideoId': videoGuid,
      'LibraryId': libraryId,
    };
    try {
      final metadata =
          'filename ${base64Encode(utf8.encode(filename))},filetype ${base64Encode(utf8.encode('video/mp4'))}';
      final createRes = await dio.post<dynamic>(
        endpoint,
        options: Options(
          headers: {
            ...tusHeaders,
            'Upload-Length': '${bytes.length}',
            'Upload-Metadata': metadata,
          },
          responseType: ResponseType.plain,
        ),
      );
      final location = createRes.headers.value('location');
      if (location == null || location.trim().isEmpty) {
        throw StateError('Upload endpoint did not return a session URL.');
      }
      final patchUrl = location.startsWith('http')
          ? location
          : Uri.parse(endpoint).resolve(location).toString();

      const chunkSize = 4 * 1024 * 1024;
      var offset = 0;
      while (offset < bytes.length) {
        final end = offset + chunkSize < bytes.length
            ? offset + chunkSize
            : bytes.length;
        final chunk = Uint8List.sublistView(bytes, offset, end);
        final res = await dio.patch<dynamic>(
          patchUrl,
          data: kIsWeb ? chunk : Stream.fromIterable(<Uint8List>[chunk]),
          options: Options(
            headers: {
              ...tusHeaders,
              'Upload-Offset': '$offset',
              'Content-Type': 'application/offset+octet-stream',
              if (!kIsWeb) 'Content-Length': '${chunk.length}',
            },
            responseType: ResponseType.plain,
          ),
        );
        final nextOffset = int.tryParse(
          res.headers.value('upload-offset') ?? '',
        );
        offset = nextOffset ?? end;
        onChunkProgress?.call(offset > bytes.length ? bytes.length : offset);
      }
    } finally {
      dio.close(force: true);
    }
  }

  Future<XhareVideo> updateVideo(
    String videoId, {
    String? title,
    String? caption,
    String? visibility,
    String? status,
    DateTime? scheduledAt,
    bool clearSchedule = false,
  }) async {
    final payload = <String, dynamic>{};
    if (title != null) payload['title'] = title;
    if (caption != null) payload['caption'] = caption;
    if (visibility != null) payload['visibility'] = visibility;
    if (status != null) payload['status'] = status;
    if (clearSchedule) {
      payload['scheduledAt'] = null;
    } else if (scheduledAt != null) {
      payload['scheduledAt'] = scheduledAt.toUtc().toIso8601String();
    }
    final res = await _api.patch('/videos/$videoId', data: payload);
    return XhareVideo.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> publishVideoNow(String videoId) async {
    await _api.post('/videos/$videoId/publish-now');
  }

  Future<void> deleteVideo(String videoId) async {
    await _api.delete('/videos/$videoId');
  }

  // ---------------------------------------------------------------------------
  // CREATOR STUDIO & WALLET / GIFTS
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>> fetchStudioDashboard({int days = 28}) async {
    final res = await _api.get('/studio/dashboard', query: {'days': days});
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchStudioVideoAnalytics(
    String videoId, {
    int days = 28,
  }) async {
    final res = await _api.get(
      '/studio/analytics/${Uri.encodeComponent(videoId)}',
      query: {'days': '$days'},
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchStudioContent({
    int limit = 60,
    String? cursor,
  }) async {
    final res = await _api.get(
      '/studio/content',
      query: {
        'limit': '$limit',
        if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchStudioComments({
    String? videoId,
    int limit = 60,
  }) async {
    final res = await _api.get(
      '/studio/comments',
      query: {
        'limit': '$limit',
        if (videoId != null && videoId.isNotEmpty) 'videoId': videoId,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchStudioCopyright() async {
    final res = await _api.get('/studio/copyright');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<int> bulkStudioContent({
    required String action,
    required List<String> videoIds,
  }) async {
    final res = await _api.post(
      '/studio/content/bulk',
      data: {'action': action, 'videoIds': videoIds},
    );
    return (res is Map ? (res['affected'] as num?)?.toInt() : 0) ?? 0;
  }

  Future<void> deleteComment(String commentId) async {
    await _api.delete('/comments/${Uri.encodeComponent(commentId)}');
  }

  Future<Map<String, dynamic>> fetchStudioPostsSummary() async {
    final res = await _api.get('/posts/studio-summary');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchStudioLinkAnalytics() async {
    final res = await _api.get('/studio/link-analytics');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchStudioDiscoveryAnalytics() async {
    final res = await _api.get('/studio/discovery-analytics');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> resetStudioTraffic({
    String videoId = 'all',
  }) async {
    final res = await _api.post(
      '/studio/analytics/reset',
      data: {'videoId': videoId},
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchVideoEncodingStatus(String videoId) async {
    final res = await _api.get(
      '/videos/${Uri.encodeComponent(videoId)}/encoding-status',
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  /// Polls `GET /videos/:id/encoding-status` until the adaptive stream is ready.
  /// Defaults to ~15 seconds of coverage (10 attempts x 1.5 s), matching the web.
  Future<Map<String, dynamic>> pollVideoEncoding(
    String videoId, {
    int attempts = 10,
    Duration interval = const Duration(milliseconds: 1500),
    void Function(int attempt, Map<String, dynamic> status)? onPoll,
  }) async {
    Map<String, dynamic> latest = <String, dynamic>{};
    for (var attempt = 0; attempt < attempts; attempt++) {
      try {
        latest = await fetchVideoEncodingStatus(videoId);
      } catch (_) {
        latest = <String, dynamic>{};
      }
      onPoll?.call(attempt, latest);
      if (latest['isReady'] == true) return latest;
      if (attempt < attempts - 1) {
        await Future<void>.delayed(interval);
      }
    }
    return latest;
  }

  Future<void> recordLinkClick({
    required String targetType,
    required String targetId,
    required String creatorId,
    required String url,
    String? label,
    String surface = 'mobile',
  }) async {
    try {
      await _api.post(
        '/analytics/link-click',
        data: {
          'targetType': targetType,
          'targetId': targetId,
          'creatorId': creatorId,
          'url': url,
          if (label != null && label.isNotEmpty) 'label': label,
          'surface': surface,
        },
      );
    } catch (_) {}
  }

  Future<Map<String, dynamic>> fetchStudioContentPage({
    String? cursor,
    int limit = 80,
  }) async {
    final res = await _api.get(
      '/studio/content',
      query: {
        'limit': '$limit',
        if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchStudioCommentPage({
    String? videoId,
    String? cursor,
    int limit = 80,
  }) async {
    final res = await _api.get(
      '/studio/comments',
      query: {
        'limit': '$limit',
        if (videoId != null && videoId.isNotEmpty) 'videoId': videoId,
        if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchNotificationPreferences() async {
    final res = await _api.get('/notifications/preferences');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateNotificationPreferences(
    Map<String, dynamic> prefs,
  ) async {
    final res = await _api.patch('/notifications/preferences', data: prefs);
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> requestDataExport() async {
    final res = await _api.post('/data-requests/export', data: {});
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchDataArchive() async {
    final res = await _api.get('/data-requests/download-archive');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchTopicTaxonomy({String lang = 'en'}) async {
    final res = await _api.get('/topics', query: {'lang': lang});
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> fetchDiscoveryPreferences() async {
    final res = await _api.get('/recommendations/preferences');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateDiscoveryPreferences(
    Map<String, dynamic> patch,
  ) async {
    final res = await _api.patch('/recommendations/preferences', data: patch);
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> resetRecommendations() async {
    final res = await _api.post('/recommendations/reset', data: {});
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> connectLinkedAccount({
    required String provider,
    required String account,
  }) async {
    final res = await _api.post(
      '/users/me/linked-accounts',
      data: {'provider': provider, 'account': account},
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<XhareWallet> fetchWallet() async {
    final res = await _api.get('/wallet');
    return XhareWallet.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<List<XhareGift>> fetchGifts() async {
    final res = await _api.get('/wallet/gifts');
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareGift.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<Map<String, dynamic>> sendGift({
    required String giftId,
    required String toUserId,
    String? videoId,
  }) async {
    final res = await _api.post(
      '/wallet/gifts',
      data: {
        'giftId': giftId,
        'toUserId': toUserId,
        if (videoId != null && videoId.isNotEmpty) 'videoId': videoId,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<List<Map<String, dynamic>>> fetchWalletLedger() async {
    final res = await _api.get('/wallet/ledger', query: {'limit': 30});
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  // ---------------------------------------------------------------------------
  // POSTS & ARTICLES
  // ---------------------------------------------------------------------------

  Future<List<XharePost>> fetchPosts({
    String? filter,
    String? query,
    String? authorId,
  }) async {
    final res = await _api.get(
      '/posts',
      query: {
        if (filter != null && filter != 'foryou') 'filter': filter,
        if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
        if (authorId != null && authorId.isNotEmpty) 'authorId': authorId,
      },
    );
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => XharePost.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<List<Map<String, dynamic>>> fetchPostVideoPicker({
    String scope = 'all',
    String? q,
  }) async {
    final res = await _api.get(
      '/posts/video-picker',
      query: {
        'scope': scope,
        if (q != null && q.trim().isNotEmpty) 'q': q.trim(),
      },
    );
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : (res is List ? res : const []);
    return items
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<String> uploadMediaImage(
    Uint8List bytes, {
    String filename = 'image.jpg',
  }) async {
    final form = FormData.fromMap({
      'file': MultipartFile.fromBytes(bytes, filename: filename),
    });
    final res = await _api.post('/media/upload', data: form);
    if (res is Map) {
      final url = (res['url'] ?? res['cdnUrl'] ?? '').toString().trim();
      if (url.isNotEmpty) return url;
      final key = (res['key'] ?? '').toString().trim();
      if (key.isNotEmpty) {
        return '${AppConfig.apiBaseUrl}/media/view?key=${Uri.encodeComponent(key)}';
      }
    }
    return '';
  }

  Future<Map<String, dynamic>> uploadMediaVideo(
    Uint8List bytes, {
    String filename = 'video.mp4',
  }) async {
    final form = FormData.fromMap({
      'file': MultipartFile.fromBytes(bytes, filename: filename),
    });
    final res = await _api.post('/media/upload', data: form);
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<XharePost> createPost({
    required String title,
    String subtitle = '',
    required String body,
    String category = 'General',
    String kind = 'ARTICLE',
    String? coverUrl,
    List<String> tags = const [],
    bool commentsDisabled = false,
    List<Map<String, dynamic>> attachments = const [],
    String mediaPosition = 'TOP',
    String? videoId,
    String? videoUrl,
    String? videoTitle,
    String? videoPosterUrl,
  }) async {
    final res = await _api.post(
      '/posts',
      data: {
        'title': title,
        'subtitle': subtitle,
        'body': body,
        'category': category,
        'kind': kind,
        if (coverUrl != null && coverUrl.isNotEmpty) 'coverUrl': coverUrl,
        if (tags.isNotEmpty) 'tags': tags,
        'commentsDisabled': commentsDisabled,
        if (attachments.isNotEmpty) 'attachments': attachments,
        'mediaPosition': mediaPosition,
        if (videoId != null && videoId.isNotEmpty) 'videoId': videoId,
        if (videoUrl != null && videoUrl.isNotEmpty) 'videoUrl': videoUrl,
        if (videoTitle != null && videoTitle.isNotEmpty)
          'videoTitle': videoTitle,
        if (videoPosterUrl != null && videoPosterUrl.isNotEmpty)
          'videoPosterUrl': videoPosterUrl,
      },
    );
    return XharePost.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<XharePost> updatePost(
    String postId, {
    required String title,
    required String subtitle,
    required String body,
    String? category,
    String? kind,
    String? coverUrl,
    List<String>? tags,
    bool? commentsDisabled,
    List<Map<String, dynamic>>? attachments,
    String? mediaPosition,
    String? videoId,
    String? videoUrl,
    String? videoTitle,
    String? videoPosterUrl,
  }) async {
    final res = await _api.patch(
      '/posts/$postId',
      data: {
        'title': title,
        'subtitle': subtitle,
        'body': body,
        'category': ?category,
        'kind': ?kind,
        if (coverUrl != null) 'coverUrl': coverUrl.isEmpty ? null : coverUrl,
        'tags': ?tags,
        'commentsDisabled': ?commentsDisabled,
        'attachments': ?attachments,
        'mediaPosition': ?mediaPosition,
        'videoId': videoId,
        'videoUrl': videoUrl,
        'videoTitle': videoTitle,
        'videoPosterUrl': videoPosterUrl,
      },
    );
    return XharePost.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> deletePost(String postId) async {
    await _api.delete('/posts/$postId');
  }

  Future<void> togglePostLike(String postId) async {
    await _api.post('/posts/$postId/like', data: {});
  }

  Future<void> togglePostSave(String postId) async {
    await _api.post('/posts/$postId/save', data: {});
  }

  Future<void> recordPostShare(String postId) async {
    try {
      await _api.post('/posts/$postId/share', data: {});
    } catch (_) {}
  }

  Future<void> recordAttachmentDownload(
    String postId,
    String attachmentId,
  ) async {
    try {
      await _api.post(
        '/posts/$postId/attachments/$attachmentId/download',
        data: {},
      );
    } catch (_) {}
  }

  Future<List<XhareComment>> fetchPostComments(String postId) async {
    final res = await _api.get('/posts/$postId/comments', query: {'limit': 30});
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareComment.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<XhareComment> addPostComment(String postId, String body) async {
    final res = await _api.post(
      '/posts/$postId/comments',
      data: {'body': body},
    );
    return XhareComment.fromJson(Map<String, dynamic>.from(res as Map));
  }

  // ---------------------------------------------------------------------------
  // COMMUNITIES
  // ---------------------------------------------------------------------------

  Future<List<XhareCommunity>> fetchCommunities({String? query}) async {
    final res = await _api.get(
      '/communities',
      query: {if (query != null && query.trim().isNotEmpty) 'q': query.trim()},
    );
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareCommunity.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<XhareCommunity> createCommunity({
    required String name,
    String? slug,
    String tagline = '',
    required String description,
    String category = 'Filmmaking & Creators',
    String privacy = 'PUBLIC',
    String? avatarUrl,
    String? bannerUrl,
    List<String> rules = const [],
    bool requireRuleAcceptance = false,
    bool requirePostApproval = false,
  }) async {
    final res = await _api.post(
      '/communities',
      data: {
        'name': name,
        if (slug != null && slug.trim().isNotEmpty) 'slug': slug.trim(),
        'tagline': tagline.trim().isNotEmpty ? tagline.trim() : name,
        'description': description,
        'category': category,
        'privacy': privacy,
        if (avatarUrl != null && avatarUrl.trim().isNotEmpty)
          'avatarUrl': avatarUrl.trim(),
        if (bannerUrl != null && bannerUrl.trim().isNotEmpty)
          'bannerUrl': bannerUrl.trim(),
        'rules': rules,
        'requireRuleAcceptance': requireRuleAcceptance,
        'requirePostApproval': requirePostApproval,
      },
    );
    return XhareCommunity.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> updateCommunity(
    String id, {
    required String name,
    required String category,
    required String description,
    required String privacy,
    String? avatarUrl,
    String? bannerUrl,
    List<String> rules = const [],
    bool requireRuleAcceptance = false,
    bool requirePostApproval = false,
  }) async {
    await _api.patch(
      '/communities/$id',
      data: {
        'name': name,
        'category': category,
        'description': description,
        'privacy': privacy,
        'avatarUrl': avatarUrl != null && avatarUrl.trim().isNotEmpty
            ? avatarUrl.trim()
            : null,
        'bannerUrl': bannerUrl != null && bannerUrl.trim().isNotEmpty
            ? bannerUrl.trim()
            : '/images/og-image.jpg',
        'rules': rules,
        'requireRuleAcceptance': requireRuleAcceptance,
        'requirePostApproval': requirePostApproval,
      },
    );
  }

  Future<void> deleteCommunity(String id) async {
    await _api.delete('/communities/$id');
  }

  Future<Map<String, dynamic>> toggleJoinCommunityDetailed(
    String id, {
    bool rulesAccepted = true,
  }) async {
    final res = await _api.post(
      '/communities/$id/join',
      data: {'rulesAccepted': rulesAccepted},
    );
    return res is Map
        ? Map<String, dynamic>.from(res)
        : const {'joined': false};
  }

  Future<bool> toggleJoinCommunity(String id) async {
    final res = await toggleJoinCommunityDetailed(id);
    return res['joined'] == true;
  }

  Future<({List<XharePost> items, List<XharePost> pendingItems, bool privateLocked})>
      fetchCommunityPostsWorkspace(
    String communityId, {
    String sort = 'latest',
  }) async {
    final res = await _api.get(
      '/communities/$communityId/posts',
      query: {'sort': sort},
    );
    final rawItems = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    final rawPending = (res is Map && res['pendingItems'] is List)
        ? res['pendingItems'] as List
        : const [];
    final locked = res is Map && res['privateLocked'] == true;
    return (
      items: rawItems
          .whereType<Map>()
          .map((e) => XharePost.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      pendingItems: rawPending
          .whereType<Map>()
          .map((e) => XharePost.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      privateLocked: locked,
    );
  }

  Future<List<XharePost>> fetchCommunityPosts(String communityId) async {
    final res = await fetchCommunityPostsWorkspace(communityId);
    return res.items;
  }

  Future<XharePost> createCommunityPost(
    String communityId, {
    required String title,
    String subtitle = '',
    required String body,
    required String category,
    String kind = 'POST',
    List<String> tags = const [],
    bool commentsDisabled = false,
    List<Map<String, dynamic>> attachments = const [],
    String mediaPosition = 'TOP',
    bool isCollab = false,
    String collabType = 'VIDEO_COLLAB',
    String? videoId,
    String? videoUrl,
    String? videoTitle,
    String? videoPosterUrl,
    String? coverUrl,
  }) async {
    final resolvedKind = isCollab
        ? 'COLLAB'
        : (videoId != null && videoId.isNotEmpty) ||
                (videoUrl != null && videoUrl.isNotEmpty)
            ? 'VIDEO_POST'
            : kind;
    final res = await _api.post(
      '/communities/$communityId/posts',
      data: {
        'kind': resolvedKind,
        'title': title,
        'subtitle': subtitle,
        'body': body,
        'category': isCollab ? 'Collab Project' : category,
        if (tags.isNotEmpty) 'tags': tags,
        'commentsDisabled': commentsDisabled,
        if (attachments.isNotEmpty) 'attachments': attachments,
        'mediaPosition': mediaPosition,
        'isCollab': isCollab,
        if (isCollab) 'collabType': collabType,
        if (videoId != null && videoId.isNotEmpty) 'videoId': videoId,
        if (videoUrl != null && videoUrl.isNotEmpty) 'videoUrl': videoUrl,
        if (videoTitle != null && videoTitle.isNotEmpty)
          'videoTitle': videoTitle,
        if (videoPosterUrl != null && videoPosterUrl.isNotEmpty)
          'videoPosterUrl': videoPosterUrl,
        if (coverUrl != null && coverUrl.isNotEmpty) 'coverUrl': coverUrl,
      },
    );
    return XharePost.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> moderateCommunityPost(
    String communityId,
    String postId,
    String action,
  ) async {
    await _api.patch(
      '/communities/$communityId/posts/$postId/moderate',
      data: {'action': action},
    );
  }

  Future<XharePost> contributeToCollab(
    String communityId,
    String postId, {
    required String role,
    required String content,
    String? videoUrl,
  }) async {
    final res = await _api.post(
      '/communities/$communityId/posts/$postId/collab',
      data: {
        'role': role,
        'content': content,
        if (videoUrl != null && videoUrl.trim().isNotEmpty)
          'videoUrl': videoUrl.trim(),
      },
    );
    return XharePost.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<({
    List<Map<String, dynamic>> active,
    List<Map<String, dynamic>> pending,
    List<Map<String, dynamic>> banned,
  })> fetchCommunityMembers(String communityId) async {
    final res = await _api.get('/communities/$communityId/members');
    List<Map<String, dynamic>> parseList(dynamic v) => (v is List)
        ? v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
        : const [];
    if (res is Map) {
      return (
        active: parseList(res['active']),
        pending: parseList(res['pending']),
        banned: parseList(res['banned']),
      );
    }
    return (
      active: const <Map<String, dynamic>>[],
      pending: const <Map<String, dynamic>>[],
      banned: const <Map<String, dynamic>>[],
    );
  }

  Future<void> manageCommunityMember(
    String communityId,
    String targetUserId,
    String action,
  ) async {
    await _api.patch(
      '/communities/$communityId/members/$targetUserId',
      data: {'action': action},
    );
  }

  Future<Map<String, dynamic>> fetchCommunityAnalytics(
    String communityId,
  ) async {
    final res = await _api.get('/communities/$communityId/analytics');
    return res is Map ? Map<String, dynamic>.from(res) : const {};
  }

  Future<List<Map<String, dynamic>>> fetchCommunityChat(
    String communityId,
  ) async {
    final res = await _api.get('/communities/$communityId/chat');
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<void> sendCommunityChat(
    String communityId,
    String body, {
    String topicTag = 'General',
  }) async {
    await _api.post(
      '/communities/$communityId/chat',
      data: {'body': body, 'topicTag': topicTag},
    );
  }

  // ---------------------------------------------------------------------------
  // SEARCH & PROFILES
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>> searchAll(String query) async {
    if (query.trim().isEmpty) {
      final s = await _api.get('/search/suggest');
      return s is Map ? Map<String, dynamic>.from(s) : <String, dynamic>{};
    }
    final res = await _api.get(
      '/search',
      query: {'q': query.trim(), 'limit': 20},
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<XhareUser> fetchPublicProfile(String usernameOrId) async {
    final res = await _api.get('/users/$usernameOrId');
    return XhareUser.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> followUser(String targetId, {required bool follow}) async {
    if (follow) {
      await _api.post('/users/$targetId/follow');
    } else {
      await _api.delete('/users/$targetId/follow');
    }
  }

  // ---------------------------------------------------------------------------
  // MESSAGES & NOTIFICATIONS
  // ---------------------------------------------------------------------------

  Future<List<XhareAuthor>> fetchContacts({String? q}) async {
    final res = await _api.get(
      '/messages/contacts',
      query: {if (q != null && q.trim().isNotEmpty) 'q': q.trim()},
    );
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareAuthor.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<List<XhareConversation>> fetchConversations(String myUserId) async {
    final res = await _api.get('/messages/conversations', query: {'limit': 30});
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map(
          (e) => XhareConversation.fromJson(
            Map<String, dynamic>.from(e),
            myUserId,
          ),
        )
        .toList();
  }

  Future<XhareConversation> createConversation(
    String otherUserId,
    String myUserId,
  ) async {
    final res = await _api.post(
      '/messages/conversations',
      data: {'otherUserId': otherUserId},
    );
    return XhareConversation.fromJson(
      Map<String, dynamic>.from(res as Map),
      myUserId,
    );
  }

  Future<List<XhareMessage>> fetchMessages(String conversationId) async {
    final res = await _api.get(
      '/messages/conversations/$conversationId/messages',
      query: {'limit': 50},
    );
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareMessage.fromJson(Map<String, dynamic>.from(e)))
        .toList()
        .reversed
        .toList();
  }

  Future<int> fetchUnreadMessageCount() async {
    final res = await _api.get('/messages/unread-count');
    if (res is Map && res['count'] is num) {
      return (res['count'] as num).toInt().clamp(0, 999);
    }
    return 0;
  }

  Future<XhareChatAttachment> uploadChatMedia({
    required String kind, // image | audio
    required String dataUri,
    String? filename,
    String? mimeType,
    int? durationMs,
    int? width,
    int? height,
  }) async {
    final res = await _api.post(
      '/messages/media',
      data: {
        'kind': kind,
        'dataUri': dataUri,
        if (filename != null && filename.isNotEmpty) 'filename': filename,
        if (mimeType != null && mimeType.isNotEmpty) 'mimeType': mimeType,
        if (durationMs != null && durationMs > 0) 'durationMs': durationMs,
        if (width != null && width > 0) 'width': width,
        if (height != null && height > 0) 'height': height,
      },
    );
    return XhareChatAttachment.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<XhareMessage> sendMessage(
    String conversationId,
    String body, {
    String? replyToId,
    XhareChatSharedCard? sharedCard,
    XhareChatAttachment? attachment,
    String? type,
  }) async {
    final res = await _api.post(
      '/messages/conversations/$conversationId/messages',
      data: {
        'body': body,
        if (type != null && type.isNotEmpty) 'type': type,
        if (replyToId != null && replyToId.isNotEmpty) 'replyToId': replyToId,
        if (sharedCard != null) 'sharedCard': sharedCard.toJson(),
        if (attachment != null) 'attachment': attachment.toJson(),
      },
    );
    return XhareMessage.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<List<XhareMessageReaction>> toggleMessageReaction(
    String conversationId,
    String messageId,
    String emoji,
  ) async {
    final res = await _api.post(
      '/messages/conversations/$conversationId/messages/$messageId/reactions',
      data: {'emoji': emoji},
    );
    final raw = (res is Map && res['reactions'] is List) ? res['reactions'] as List : const [];
    return raw
        .whereType<Map>()
        .map((e) => XhareMessageReaction.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<void> deleteMessage(String conversationId, String messageId) async {
    await _api.delete('/messages/conversations/$conversationId/messages/$messageId');
  }

  Future<({List<XhareChatSharedCard> videos, List<XhareChatSharedCard> games})>
      fetchChatQuickShare({String? q}) async {
    final res = await _api.get(
      '/messages/quick-share',
      query: {if (q != null && q.trim().isNotEmpty) 'q': q.trim()},
    );
    final map = res is Map ? Map<String, dynamic>.from(res) : const <String, dynamic>{};
    final rawVideos = map['videos'] is List ? map['videos'] as List : const [];
    final rawGames = map['games'] is List ? map['games'] as List : const [];
    return (
      videos: rawVideos
          .whereType<Map>()
          .map((e) => XhareChatSharedCard.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      games: rawGames
          .whereType<Map>()
          .map((e) => XhareChatSharedCard.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }

  Future<void> markConversationRead(String conversationId) async {
    try {
      await _api.post('/messages/conversations/$conversationId/read');
    } catch (_) {}
  }

  Future<
    ({List<XhareNotificationItem> items, String? nextCursor, bool hasMore})
  >
  fetchNotificationsPage({String? cursor, int limit = 40}) async {
    final res = await _api.get(
      '/notifications',
      query: {
        'limit': limit,
        if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
      },
    );
    final map = res is Map
        ? Map<String, dynamic>.from(res)
        : <String, dynamic>{};
    final rawItems = (map['items'] is List) ? map['items'] as List : const [];
    final items = rawItems
        .whereType<Map>()
        .map(
          (e) => XhareNotificationItem.fromJson(Map<String, dynamic>.from(e)),
        )
        .toList();
    final nextCursor = map['nextCursor']?.toString();
    final normalizedCursor = (nextCursor != null && nextCursor.isNotEmpty)
        ? nextCursor
        : null;
    return (
      items: items,
      nextCursor: normalizedCursor,
      hasMore: map['hasMore'] == true && normalizedCursor != null,
    );
  }

  Future<List<XhareNotificationItem>> fetchNotifications() async {
    final page = await fetchNotificationsPage(limit: 40);
    return page.items;
  }

  Future<int> fetchUnreadNotificationCount() async {
    final res = await _api.get('/notifications/unread-count');
    final raw = res is Map ? res['count'] : res;
    if (raw is num) return raw.toInt();
    if (raw is String) return int.tryParse(raw) ?? 0;
    return 0;
  }

  Future<void> markNotificationRead(String id) async {
    await _api.post('/notifications/${Uri.encodeComponent(id)}/read');
  }

  Future<void> markAllNotificationsRead() async {
    await _api.post('/notifications/read-all');
  }

  Future<void> registerDeviceToken(String token, String platform) async {
    try {
      await _api.post(
        '/notifications/devices',
        data: {'token': token, 'platform': platform},
      );
    } catch (_) {}
  }

  static String encodeImageDataUri(Uint8List bytes, String filename) {
    final ext = filename.toLowerCase();
    final mime = ext.endsWith('.png')
        ? 'image/png'
        : ext.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    return 'data:$mime;base64,${base64Encode(bytes)}';
  }

  static List<dynamic> _asList(dynamic res) {
    if (res is List) return res;
    if (res is Map && res['items'] is List) return res['items'] as List;
    if (res is Map && res['data'] is List) return res['data'] as List;
    return const [];
  }

  // ---------------------------------------------------------------------------
  // MULTIPLAYER GAMES ARCADE
  // ---------------------------------------------------------------------------

  Future<List<Map<String, dynamic>>> fetchGamesCatalog() async {
    final res = await _api.get('/games/catalog');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<List<Map<String, dynamic>>> fetchOpenGameRooms({
    String? gameId,
  }) async {
    final res = await _api.get(
      '/games/rooms',
      query: {if (gameId != null && gameId.isNotEmpty) 'gameId': gameId},
    );
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<List<Map<String, dynamic>>> fetchGameLeaderboard(
    String gameId, {
    int limit = 20,
  }) async {
    final res = await _api.get(
      '/games/leaderboard',
      query: {'gameId': gameId, 'limit': limit},
    );
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<Map<String, dynamic>> fetchGameProfile({String? displayName}) async {
    try {
      final res = await _api.get(
        '/games/profile',
        query: {
          if (displayName != null && displayName.trim().isNotEmpty)
            'displayName': displayName.trim(),
        },
      );
      return res is Map ? Map<String, dynamic>.from(res) : {};
    } catch (_) {
      return {};
    }
  }

  Future<void> recordGameScore({
    required String gameId,
    required int score,
    bool won = false,
    String mode = 'solo',
    int level = 1,
    String? playerName,
  }) async {
    try {
      await _api.post(
        '/games/score',
        data: {
          'gameId': gameId,
          'score': score,
          'won': won,
          'mode': mode,
          'level': level,
          if (playerName != null && playerName.trim().isNotEmpty)
            'displayName': playerName.trim(),
        },
      );
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // FREE MUSIC STREAMING, PLAYLISTS & STUDIO ANALYTICS
  // ---------------------------------------------------------------------------

  Future<List<XhareMusicTrack>> fetchMusicTracks({
    String genre = 'All',
    String q = '',
    String? uploaderId,
    int limit = 40,
  }) async {
    final res = await _api.get(
      '/music/tracks',
      query: {
        if (genre.isNotEmpty && genre != 'All') 'genre': genre,
        if (q.trim().isNotEmpty) 'q': q.trim(),
        if (uploaderId != null && uploaderId.isNotEmpty)
          'uploaderId': uploaderId,
        'limit': limit,
      },
    );
    return _asList(res)
        .whereType<Map>()
        .map((e) => XhareMusicTrack.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<XhareMusicTrack> createMusicTrack({
    required String title,
    String? artistName,
    String? albumName,
    String? genre,
    String? audioUrl,
    String? audioDataUri,
    String? coverUrl,
    String? coverDataUri,
    String? lyrics,
    int? durationSec,
  }) async {
    final res = await _api.post(
      '/music/tracks',
      data: {
        'title': title,
        if (artistName != null && artistName.isNotEmpty)
          'artistName': artistName,
        if (albumName != null && albumName.isNotEmpty) 'albumName': albumName,
        if (genre != null && genre.isNotEmpty) 'genre': genre,
        if (audioUrl != null && audioUrl.isNotEmpty) 'audioUrl': audioUrl,
        if (audioDataUri != null && audioDataUri.isNotEmpty)
          'audioDataUri': audioDataUri,
        if (coverUrl != null && coverUrl.isNotEmpty) 'coverUrl': coverUrl,
        if (coverDataUri != null && coverDataUri.isNotEmpty)
          'coverDataUri': coverDataUri,
        if (lyrics != null && lyrics.isNotEmpty) 'lyrics': lyrics,
        if (durationSec != null && durationSec > 0) 'durationSec': durationSec,
      },
    );
    return XhareMusicTrack.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<XhareMusicTrack> updateMusicTrackCover(
    String trackId,
    String coverDataUri,
  ) async {
    final res = await _api.patch(
      '/music/tracks/$trackId',
      data: {'coverDataUri': coverDataUri},
    );
    return XhareMusicTrack.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<Map<String, dynamic>> toggleMusicLike(String trackId) async {
    final res = await _api.post('/music/tracks/$trackId/like');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<void> recordMusicPlay(
    String trackId, {
    int listenedSec = 0,
    bool completed = false,
  }) async {
    try {
      await _api.post(
        '/music/tracks/$trackId/play',
        data: {'listenedSec': listenedSec, 'completed': completed},
      );
    } catch (_) {}
  }

  Future<void> recordMusicShare(String trackId) async {
    try {
      await _api.post('/music/tracks/$trackId/share');
    } catch (_) {}
  }

  Future<List<Map<String, dynamic>>> fetchMusicPlaylists({
    String? ownerId,
  }) async {
    final res = await _api.get(
      '/music/playlists',
      query: {if (ownerId != null && ownerId.isNotEmpty) 'ownerId': ownerId},
    );
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<Map<String, dynamic>> createMusicPlaylist({
    required String title,
    String? description,
    String? coverDataUri,
  }) async {
    final res = await _api.post(
      '/music/playlists',
      data: {
        'title': title,
        if (description != null && description.isNotEmpty)
          'description': description,
        if (coverDataUri != null && coverDataUri.isNotEmpty)
          'coverDataUri': coverDataUri,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<void> addTrackToMusicPlaylist(
    String playlistId,
    String trackId,
  ) async {
    await _api.post(
      '/music/playlists/$playlistId/tracks',
      data: {'trackId': trackId},
    );
  }

  Future<Map<String, dynamic>?> fetchMusicPlaylistDetail(
    String playlistId,
  ) async {
    final res = await _api.get('/music/playlists/$playlistId');
    return res is Map ? Map<String, dynamic>.from(res) : null;
  }

  Future<Map<String, dynamic>> fetchStudioMusicAnalytics({
    int days = 14,
  }) async {
    final res = await _api.get(
      '/music/studio/analytics',
      query: {'days': days},
    );
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  // ---------------------------------------------------------------------------
  // GAME ROOM / TEAM CODE LOOKUP
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>?> lookupGameRoom(String code) async {
    try {
      final clean = code.trim().toUpperCase();
      if (clean.isEmpty) return null;
      final res = await _api.get('/games/rooms/$clean');
      return res is Map ? Map<String, dynamic>.from(res) : null;
    } catch (_) {
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // PERSONAL ACTIVITY, WATCH HISTORY, REPORTS & NATIVE SETTINGS APIS
  // ---------------------------------------------------------------------------

  Future<XhareVideo?> fetchVideoById(String id) async {
    try {
      final res = await _api.get('/videos/$id');
      if (res is Map) {
        return XhareVideo.fromJson(Map<String, dynamic>.from(res));
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<XharePost?> fetchPostById(String id) async {
    try {
      final res = await _api.get('/posts/$id');
      final envelope =
          res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
      final payload = ApiClient.unwrap(envelope);
      if (payload is! Map) return null;
      final map = Map<String, dynamic>.from(payload);
      final postRaw = map['post'];
      if (postRaw is Map) {
        return XharePost.fromJson(Map<String, dynamic>.from(postRaw));
      }
      if (map['id'] != null) return XharePost.fromJson(map);
      return null;
    } catch (_) {
      return null;
    }
  }

  Future<Map<String, dynamic>> fetchMyActivity() async {
    final res = await _api.get('/users/me/activity');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<void> recordWatchHistory(
    String videoId, {
    int watchDurationMs = 0,
    double progress = 0,
    bool completed = false,
  }) async {
    try {
      await _api.post(
        '/users/me/history',
        data: {
          'videoId': videoId,
          'watchDurationMs': watchDurationMs,
          'progress': progress,
          'completed': completed,
        },
      );
    } catch (_) {}
  }

  Future<void> removeWatchHistoryItem(String videoId) async {
    await _api.delete('/users/me/history/$videoId');
  }

  Future<void> clearWatchHistory() async {
    await _api.delete('/users/me/history');
  }

  Future<Map<String, dynamic>> fetchPrivacySettings() async {
    final res = await _api.get('/settings/privacy');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updatePrivacySettings(
    Map<String, dynamic> payload,
  ) async {
    final res = await _api.patch('/settings/privacy', data: payload);
    return res is Map ? Map<String, dynamic>.from(res) : payload;
  }

  Future<Map<String, dynamic>> fetchLanguageSettings() async {
    final res = await _api.get('/settings/language');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateLanguageSettings(
    Map<String, dynamic> payload,
  ) async {
    final res = await _api.patch('/settings/language', data: payload);
    return res is Map ? Map<String, dynamic>.from(res) : payload;
  }

  Future<Map<String, dynamic>> fetchContentSettings() async {
    final res = await _api.get('/settings/content');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> updateContentSettings(
    Map<String, dynamic> payload,
  ) async {
    final res = await _api.patch('/settings/content', data: payload);
    return res is Map ? Map<String, dynamic>.from(res) : payload;
  }

  Future<List<Map<String, dynamic>>> fetchActiveSessions() async {
    final res = await _api.get('/users/me/sessions');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<List<Map<String, dynamic>>> fetchUserSessions() async {
    final res = await _api.get('/users/me/sessions');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<void> revokeSession(String sessionId) async {
    await _api.delete('/users/me/sessions/$sessionId');
  }

  Future<void> revokeOtherSessions() async {
    await _api.delete('/users/me/sessions');
  }

  Future<List<Map<String, dynamic>>> fetchLinkedAccounts() async {
    final res = await _api.get('/users/me/linked-accounts');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<void> unblockUser(String targetId) async {
    await _api.delete('/users/block/$targetId');
  }

  Future<void> requestDeleteAccount(String reason) async {
    await _api.post('/users/me/delete-account', data: {'reason': reason});
  }

  // ---------------------------------------------------------------------------
  // LIVE STREAMS
  // ---------------------------------------------------------------------------

  Future<List<Map<String, dynamic>>> fetchLiveStreams({
    String? category,
  }) async {
    final res = await _api.get(
      '/live',
      query: {
        if (category != null && category.isNotEmpty && category != 'All')
          'category': category,
      },
    );
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<List<String>> fetchLiveCategories() async {
    final res = await _api.get('/live/categories');
    return _asList(res)
        .map(
          (e) => e is Map
              ? (e['name'] ?? e['slug'] ?? '').toString()
              : e.toString(),
        )
        .where((s) => s.isNotEmpty)
        .toList();
  }

  Future<Map<String, dynamic>> createAndStartLive({
    required String title,
    String category = 'Entertainment',
    String description = '',
    List<String> tags = const [],
  }) async {
    final created = await _api.post(
      '/live',
      data: {
        'title': title,
        'category': category,
        if (description.isNotEmpty) 'description': description,
        if (tags.isNotEmpty) 'tags': tags,
      },
    );
    final map = Map<String, dynamic>.from(created as Map);
    final id = (map['id'] ?? '').toString();
    if (id.isNotEmpty) {
      final started = await _api.post('/live/$id/go-live', data: {});
      if (started is Map) return Map<String, dynamic>.from(started);
    }
    return map;
  }

  Future<Map<String, dynamic>> scheduleLive({
    required String title,
    required DateTime scheduledFor,
    String category = 'Entertainment',
    String description = '',
    List<String> tags = const [],
  }) async {
    final res = await _api.post(
      '/live/schedule',
      data: {
        'title': title,
        'category': category,
        'scheduledFor': scheduledFor.toUtc().toIso8601String(),
        if (description.isNotEmpty) 'description': description,
        if (tags.isNotEmpty) 'tags': tags,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> fetchLiveStreamDetail(String id) async {
    final res = await _api.get('/live/$id');
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> goLiveScheduled(String id) async {
    final res = await _api.post('/live/$id/go-live', data: {});
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<void> deleteLiveStream(String id) async {
    await _api.delete('/live/$id');
  }

  Future<String?> uploadLiveThumbnail(
    String streamId,
    Uint8List bytes, {
    String contentType = 'image/jpeg',
    String filename = 'live-cover.jpg',
  }) async {
    final res = await _api.post(
      '/live/$streamId/thumbnail-binary',
      data: kIsWeb ? bytes : Stream.fromIterable([bytes]),
      options: Options(
        headers: {
          'Content-Type': contentType,
          'x-filename': filename,
          if (!kIsWeb) 'Content-Length': bytes.length,
        },
      ),
    );
    if (res is Map) {
      return (res['thumbUrl'] ?? res['thumbKey'])?.toString();
    }
    return null;
  }

  Future<Map<String, dynamic>> uploadLiveRecording(
    String streamId,
    Uint8List bytes, {
    String filename = 'live-replay.webm',
    bool publish = true,
  }) async {
    final form = FormData.fromMap({
      'file': MultipartFile.fromBytes(bytes, filename: filename),
    });
    final res = await _api.post(
      '/live/$streamId/recording?publish=$publish',
      data: form,
    );
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<void> endLiveStream(String id) async {
    await _api.post('/live/$id/end', data: {});
  }

  Future<List<Map<String, dynamic>>> fetchLiveChat(String id) async {
    final res = await _api.get('/live/$id/chat');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<Map<String, dynamic>> sendLiveChat(String id, String message) async {
    final res = await _api.post('/live/$id/chat', data: {'body': message});
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> likeLiveStream(String id) async {
    final res = await _api.post('/live/$id/like', data: {});
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<void> recordLiveView(String id) async {
    try {
      await _api.post('/live/$id/view', data: {});
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // WALLET PACKS, PAYOUTS & SECURITY (2FA)
  // ---------------------------------------------------------------------------

  Future<List<Map<String, dynamic>>> fetchWalletPacks() async {
    final res = await _api.get('/wallet/packs');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<Map<String, dynamic>> fetchPayoutPolicy() async {
    final res = await _api.get('/wallet/payout-policy');
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<List<Map<String, dynamic>>> fetchPayouts() async {
    final res = await _api.get('/wallet/payouts');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<Map<String, dynamic>> requestPayout({
    required int coins,
    required String bankName,
    required String accountNumber,
    required String accountName,
  }) async {
    final res = await _api.post(
      '/wallet/payouts',
      data: {
        'coins': coins,
        'bankName': bankName,
        'accountNumber': accountNumber,
        'accountName': accountName,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> purchaseCoinPack(String packId) async {
    final res = await _api.post('/wallet/purchase', data: {'packId': packId});
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> fetchAuthSecurity() async {
    final res = await _api.get('/auth/security');
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> setup2fa() async {
    final res = await _api.post('/auth/2fa/setup', data: {});
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<void> verify2fa(String code) async {
    await _api.post('/auth/2fa/verify', data: {'code': code});
  }

  Future<void> disable2fa(String code) async {
    await _api.post('/auth/2fa/disable', data: {'code': code});
  }

  Future<void> linkSocialAccount(String provider, String handle) async {
    await connectLinkedAccount(provider: provider, account: handle);
  }

  Future<void> unlinkSocialAccount(String provider) async {
    await _api.delete('/users/me/linked-accounts/$provider');
  }

  // ---------------------------------------------------------------------------
  // VIDEO RATINGS & DOWNLOAD OPTIONS
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>> rateVideo(String videoId, int stars) async {
    final res = await _api.post(
      '/videos/$videoId/rate',
      data: {'rating': stars},
    );
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> fetchVideoRating(String videoId) async {
    final res = await _api.get('/videos/$videoId/rating');
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> fetchDownloadOptions(String videoId) async {
    final res = await _api.get('/videos/${Uri.encodeComponent(videoId)}/download-options');
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> requestVideoDownload(
    String videoId,
    String quality, {
    String? audioLang,
  }) async {
    final res = await _api.post(
      '/videos/${Uri.encodeComponent(videoId)}/downloads',
      data: {
        'quality': quality,
        if (audioLang != null && audioLang.trim().isNotEmpty)
          'audioLang': audioLang.trim().toLowerCase(),
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  String buildHlsAudioUrl(
    String videoId,
    String lang, {
    String? quality,
  }) {
    final cleanQuality = (quality ?? '').trim();
    final qp = <String, String>{
      'lang': lang.trim().toLowerCase(),
      if (cleanQuality.isNotEmpty && cleanQuality.toLowerCase() != 'auto')
        'quality': cleanQuality,
    };
    return Uri.parse('${AppConfig.apiBaseUrl}/videos/${Uri.encodeComponent(videoId)}/hls-audio.m3u8')
        .replace(queryParameters: qp)
        .toString();
  }

  // ---------------------------------------------------------------------------
  // ADMIN CONSOLE
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>> fetchAdminComprehensiveAnalytics() async {
    final res = await _api.get('/admin/analytics/comprehensive');
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<Map<String, dynamic>> fetchAdminVisitors() async {
    final res = await _api.get('/admin/telemetry/visitors');
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<List<Map<String, dynamic>>> fetchAdminUsers({
    String query = '',
  }) async {
    final res = await _api.get(
      '/admin/users',
      query: {if (query.trim().isNotEmpty) 'q': query.trim(), 'limit': 50},
    );
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<void> suspendAdminUser(
    String userId, {
    required bool suspended,
    String reason = 'Admin action',
  }) async {
    await _api.patch(
      '/admin/users/$userId/suspend',
      data: {'suspended': suspended, 'reason': reason},
    );
  }

  Future<void> killAdminUserSessions(String userId) async {
    await _api.post('/admin/users/$userId/sessions/kill', data: {});
  }

  Future<void> issueAdminStrike(String userId, {required String reason}) async {
    await _api.post('/admin/users/$userId/strikes', data: {'reason': reason});
  }

  Future<List<Map<String, dynamic>>> fetchAdminVideos() async {
    final res = await _api.get('/admin/videos');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<Map<String, dynamic>> syncAdminVideosB2() async {
    final res = await _api.post('/admin/videos/sync-b2', data: {});
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<void> updateAdminVideoStatus(String videoId, String status) async {
    await _api.patch('/admin/videos/$videoId/status', data: {'status': status});
  }

  Future<Map<String, dynamic>> fetchAdminFinance() async {
    final res = await _api.get('/admin/finance');
    return res is Map ? Map<String, dynamic>.from(res) : {};
  }

  Future<List<Map<String, dynamic>>> fetchAdminReports() async {
    final res = await _api.get(
      '/admin/moderation/reports',
      query: {'limit': 50},
    );
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<void> resolveAdminReport(String reportId, String resolution) async {
    await _api.post(
      '/admin/moderation/reports/$reportId/resolve',
      data: {'resolution': resolution},
    );
  }

  Future<List<Map<String, dynamic>>> fetchAdminLiveStreams() async {
    final res = await _api.get('/admin/live');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<void> endAdminLiveStream(String id) async {
    await _api.post('/admin/live/$id/end', data: {});
  }

  Future<List<Map<String, dynamic>>> fetchAdminAnnouncements() async {
    final res = await _api.get('/admin/announcements');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<void> createAdminAnnouncement({
    required String title,
    required String message,
  }) async {
    await _api.post(
      '/admin/announcements',
      data: {'title': title, 'message': message, 'active': true},
    );
  }

  Future<List<Map<String, dynamic>>> fetchAdminFeatureFlags() async {
    final res = await _api.get('/admin/feature-flags');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }

  Future<void> toggleAdminFeatureFlag(String key, bool enabled) async {
    await _api.post(
      '/admin/feature-flags',
      data: {'key': key, 'enabled': enabled},
    );
  }

  Future<List<Map<String, dynamic>>> fetchAdminAuditLogs() async {
    final res = await _api.get('/admin/audit-logs');
    return _asList(res)
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }
}
