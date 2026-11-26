import 'dart:typed_data';
import 'package:dio/dio.dart';
import '../core/network/api_client.dart';
import '../models/xhare_models.dart';

class XhareRepository {
  XhareRepository._();
  static final XhareRepository instance = XhareRepository._();
  final ApiClient _api = ApiClient.instance;

  // ---------------------------------------------------------------------------
  // AUTH & ACCOUNT
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>> login(String identifier, String password) async {
    final res = await _api.post('/auth/login', data: {
      'email': identifier.trim(),
      'password': password,
    });
    return Map<String, dynamic>.from(res as Map);
  }

  Future<void> signup({
    required String email,
    required String password,
    required String username,
    required String dob,
  }) async {
    await _api.post('/auth/signup', data: {
      'email': email.trim(),
      'password': password,
      'username': username.trim().toLowerCase(),
      'dob': dob,
      'agreeTerms': true,
    });
  }

  Future<XhareUser> getMe() async {
    final res = await _api.get('/users/me');
    return XhareUser.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<XhareUser> updateMe({
    String? displayName,
    String? bio,
    String? location,
    String? websiteUrl,
  }) async {
    final res = await _api.patch('/users/me', data: {
      'displayName': ?displayName,
      'bio': ?bio,
      'location': ?location,
      'websiteUrl': ?websiteUrl,
    });
    return XhareUser.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> logout(String? refreshToken) async {
    try {
      await _api.post('/auth/logout', data: {
        'refreshToken': ?refreshToken,
      });
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // FEEDS & DISCOVERY
  // ---------------------------------------------------------------------------

  Future<List<UnifiedFeedEntry>> fetchForYouFeed({
    String format = 'all',
    int limit = 16,
  }) async {
    final res = await _api.get('/feed/for-you', query: {
      'format': format,
      'limit': limit,
    });
    final map = res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
    final items = (map['items'] is List) ? map['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => UnifiedFeedEntry.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<({List<UnifiedFeedEntry> items, List<XhareAuthor> followedCreators, String? emptyReason})>
      fetchFollowingFeed({String? authorId}) async {
    final res = await _api.get('/feed/following-unified', query: {
      'format': 'all',
      if (authorId != null && authorId.isNotEmpty) 'authorId': authorId,
      'limit': 20,
    });
    final map = res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
    final rawItems = (map['items'] is List) ? map['items'] as List : const [];
    final rawCreators = (map['followedCreators'] is List) ? map['followedCreators'] as List : const [];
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
    );
  }

  Future<Map<String, dynamic>> fetchExploreSections() async {
    final res = await _api.get('/feed/explore-unified');
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  // ---------------------------------------------------------------------------
  // VIDEOS & ENGAGEMENT
  // ---------------------------------------------------------------------------

  Future<XhareVideo> fetchVideo(String id) async {
    final res = await _api.get('/videos/$id');
    return XhareVideo.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<List<XhareVideo>> fetchUserVideos(String userId) async {
    final res = await _api.get('/videos/user/$userId', query: {'limit': 30});
    final items = (res is Map && res['items'] is List)
        ? res['items'] as List
        : (res is List ? res : const []);
    return items
        .whereType<Map>()
        .map((e) => XhareVideo.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<bool> toggleVideoLike(String videoId) async {
    final res = await _api.post('/likes/$videoId');
    return res is Map && res['liked'] == true;
  }

  Future<bool> toggleVideoSave(String videoId) async {
    final res = await _api.post('/saves/$videoId', data: {});
    return res is Map && res['saved'] == true;
  }

  Future<void> recordVideoView(String videoId, {int watchMs = 3000, bool completed = false}) async {
    try {
      await _api.post('/videos/$videoId/view', data: {
        'watchDurationMs': watchMs,
        'completed': completed,
        'deviceType': 'MOBILE_APP',
      });
    } catch (_) {}
  }

  Future<List<XhareComment>> fetchVideoComments(String videoId) async {
    final res = await _api.get('/comments', query: {'videoId': videoId, 'limit': 40});
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareComment.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<XhareComment> addVideoComment(String videoId, String body, {String? parentId}) async {
    final res = await _api.post('/comments', data: {
      'videoId': videoId,
      'body': body,
      'parentId': ?parentId,
    });
    return XhareComment.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<XhareVideo> createAndUploadVideo({
    required String title,
    required String caption,
    required String kind,
    required String filename,
    required Uint8List bytes,
    String visibility = 'PUBLIC',
  }) async {
    final session = await _api.post('/videos/upload-session', data: {
      'kind': kind,
      'filename': filename,
      'contentType': 'video/mp4',
    });
    final sessionMap = Map<String, dynamic>.from(session as Map);
    final videoId = sessionMap['videoId'].toString();
    await _api.post(
      '/videos/$videoId/upload-binary',
      data: Stream.fromIterable([bytes]),
      options: Options(
        headers: {
          'Content-Type': 'video/mp4',
          'x-filename': filename,
          'Content-Length': bytes.length,
        },
      ),
    );
    final published = await _api.post('/videos/$videoId/publish', data: {
      'title': title,
      'caption': caption,
      'visibility': visibility,
    });
    return XhareVideo.fromJson(Map<String, dynamic>.from(published as Map));
  }

  // ---------------------------------------------------------------------------
  // POSTS & ARTICLES
  // ---------------------------------------------------------------------------

  Future<List<XharePost>> fetchPosts({String? filter, String? query}) async {
    final res = await _api.get('/posts', query: {
      if (filter != null && filter != 'foryou') 'filter': filter,
      if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
    });
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XharePost.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<XharePost> createPost({
    required String title,
    String subtitle = '',
    required String body,
    String category = 'General',
    String kind = 'POST',
  }) async {
    final res = await _api.post('/posts', data: {
      'title': title,
      'subtitle': subtitle,
      'body': body,
      'category': category,
      'kind': kind,
    });
    return XharePost.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> updatePost(
    String postId, {
    required String title,
    required String subtitle,
    required String body,
  }) async {
    await _api.patch('/posts/$postId', data: {
      'title': title,
      'subtitle': subtitle,
      'body': body,
    });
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

  Future<List<XhareComment>> fetchPostComments(String postId) async {
    final res = await _api.get('/posts/$postId/comments', query: {'limit': 30});
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareComment.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<XhareComment> addPostComment(String postId, String body) async {
    final res = await _api.post('/posts/$postId/comments', data: {'body': body});
    return XhareComment.fromJson(Map<String, dynamic>.from(res as Map));
  }

  // ---------------------------------------------------------------------------
  // COMMUNITIES
  // ---------------------------------------------------------------------------

  Future<List<XhareCommunity>> fetchCommunities({String? query}) async {
    final res = await _api.get('/communities', query: {
      if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
    });
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareCommunity.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<bool> toggleJoinCommunity(String id) async {
    final res = await _api.post('/communities/$id/join', data: {'rulesAccepted': true});
    return res is Map && res['joined'] == true;
  }

  Future<List<XharePost>> fetchCommunityPosts(String communityId) async {
    final res = await _api.get('/communities/$communityId/posts');
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XharePost.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<List<Map<String, dynamic>>> fetchCommunityChat(String communityId) async {
    final res = await _api.get('/communities/$communityId/chat');
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }

  Future<void> sendCommunityChat(String communityId, String body) async {
    await _api.post('/communities/$communityId/chat', data: {
      'body': body,
      'topicTag': 'General',
    });
  }

  // ---------------------------------------------------------------------------
  // SEARCH & PROFILES
  // ---------------------------------------------------------------------------

  Future<Map<String, dynamic>> searchAll(String query) async {
    if (query.trim().isEmpty) {
      final s = await _api.get('/search/suggest');
      return s is Map ? Map<String, dynamic>.from(s) : <String, dynamic>{};
    }
    final res = await _api.get('/search', query: {'q': query.trim(), 'limit': 15});
    return res is Map ? Map<String, dynamic>.from(res) : <String, dynamic>{};
  }

  Future<XhareUser> fetchPublicProfile(String usernameOrId) async {
    final res = await _api.get('/users/$usernameOrId');
    return XhareUser.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> followUser(String targetId, {required bool follow}) async {
    if (follow) {
      await _api.post('/follows/$targetId');
    } else {
      await _api.delete('/follows/$targetId');
    }
  }

  // ---------------------------------------------------------------------------
  // MESSAGES & NOTIFICATIONS
  // ---------------------------------------------------------------------------

  Future<List<XhareAuthor>> fetchContacts({String? q}) async {
    final res = await _api.get('/messages/contacts', query: {
      if (q != null && q.trim().isNotEmpty) 'q': q.trim(),
    });
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareAuthor.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<List<XhareConversation>> fetchConversations(String myUserId) async {
    final res = await _api.get('/messages/conversations', query: {'limit': 30});
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareConversation.fromJson(Map<String, dynamic>.from(e), myUserId))
        .toList();
  }

  Future<XhareConversation> createConversation(String otherUserId, String myUserId) async {
    final res = await _api.post('/messages/conversations', data: {'otherUserId': otherUserId});
    return XhareConversation.fromJson(Map<String, dynamic>.from(res as Map), myUserId);
  }

  Future<List<XhareMessage>> fetchMessages(String conversationId) async {
    final res = await _api.get('/messages/conversations/$conversationId/messages', query: {'limit': 50});
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareMessage.fromJson(Map<String, dynamic>.from(e)))
        .toList()
        .reversed
        .toList();
  }

  Future<XhareMessage> sendMessage(String conversationId, String body) async {
    final res = await _api.post('/messages/conversations/$conversationId/messages', data: {'body': body});
    return XhareMessage.fromJson(Map<String, dynamic>.from(res as Map));
  }

  Future<void> markConversationRead(String conversationId) async {
    try {
      await _api.post('/messages/conversations/$conversationId/read');
    } catch (_) {}
  }

  Future<List<XhareNotificationItem>> fetchNotifications() async {
    final res = await _api.get('/notifications', query: {'limit': 40});
    final items = (res is Map && res['items'] is List) ? res['items'] as List : const [];
    return items
        .whereType<Map>()
        .map((e) => XhareNotificationItem.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<void> markAllNotificationsRead() async {
    try {
      await _api.post('/notifications/read-all');
    } catch (_) {}
  }

  Future<void> registerDeviceToken(String token, String platform) async {
    try {
      await _api.post('/notifications/devices', data: {
        'token': token,
        'platform': platform,
      });
    } catch (_) {}
  }
}
