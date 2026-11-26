import '../core/config/app_config.dart';

int _asInt(dynamic v, [int fallback = 0]) {
  if (v is int) return v;
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v) ?? fallback;
  return fallback;
}

bool _asBool(dynamic v, [bool fallback = false]) {
  if (v is bool) return v;
  if (v is num) return v != 0;
  if (v is String) return v.toLowerCase() == 'true' || v == '1';
  return fallback;
}

class XhareAuthor {
  final String id;
  final String username;
  final String displayName;
  final String avatarUrl;
  final bool verified;
  final int followerCount;

  const XhareAuthor({
    required this.id,
    required this.username,
    required this.displayName,
    this.avatarUrl = '',
    this.verified = false,
    this.followerCount = 0,
  });

  factory XhareAuthor.fromJson(Map<String, dynamic> json) {
    final rawAvatar = (json['avatarUrl'] ?? json['avatarKey'] ?? json['avatar_url'])?.toString();
    return XhareAuthor(
      id: (json['id'] ?? '').toString(),
      username: (json['username'] ?? 'creator').toString(),
      displayName: (json['displayName'] ?? json['display_name'] ?? json['username'] ?? 'Xhare Creator').toString(),
      avatarUrl: AppConfig.resolveMediaUrl(rawAvatar),
      verified: _asBool(json['verified'] ?? json['isVerified']),
      followerCount: _asInt(json['followerCount']),
    );
  }
}

class XhareUser {
  final String id;
  final String username;
  final String displayName;
  final String? email;
  final String bio;
  final String avatarUrl;
  final String bannerUrl;
  final bool verified;
  final int followerCount;
  final int followingCount;
  final int videoCount;
  final int likeCount;
  final String role;

  const XhareUser({
    required this.id,
    required this.username,
    required this.displayName,
    this.email,
    this.bio = '',
    this.avatarUrl = '',
    this.bannerUrl = '',
    this.verified = false,
    this.followerCount = 0,
    this.followingCount = 0,
    this.videoCount = 0,
    this.likeCount = 0,
    this.role = 'USER',
  });

  factory XhareUser.fromJson(Map<String, dynamic> json) {
    final profile = json['profile'] is Map ? Map<String, dynamic>.from(json['profile'] as Map) : null;
    final counts = json['_count'] is Map ? Map<String, dynamic>.from(json['_count'] as Map) : null;
    final rawAvatar = (json['avatarUrl'] ?? json['avatarKey'])?.toString();
    final rawBanner = (json['bannerUrl'] ?? json['bannerKey'])?.toString();
    return XhareUser(
      id: (json['id'] ?? '').toString(),
      username: (json['username'] ?? 'user').toString(),
      displayName: (json['displayName'] ?? json['username'] ?? 'Xhare User').toString(),
      email: json['email']?.toString(),
      bio: (profile?['bio'] ?? json['bio'] ?? '').toString(),
      avatarUrl: AppConfig.resolveMediaUrl(rawAvatar),
      bannerUrl: AppConfig.resolveMediaUrl(rawBanner),
      verified: _asBool(json['verified'] ?? json['isVerified']),
      followerCount: _asInt(json['followerCount'] ?? counts?['followers']),
      followingCount: _asInt(json['followingCount'] ?? counts?['following']),
      videoCount: _asInt(json['videoCount'] ?? counts?['videos']),
      likeCount: _asInt(json['likeCount'] ?? counts?['likes']),
      role: (json['role'] ?? 'USER').toString(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'username': username,
        'displayName': displayName,
        'email': email,
        'bio': bio,
        'avatarUrl': avatarUrl,
        'bannerUrl': bannerUrl,
        'verified': verified,
        'followerCount': followerCount,
        'followingCount': followingCount,
        'videoCount': videoCount,
        'likeCount': likeCount,
        'role': role,
      };
}

class XhareVideo {
  final String id;
  final String authorId;
  final String kind;
  final String title;
  final String caption;
  final String thumbUrl;
  final String videoUrl;
  final int durationMs;
  final int viewCount;
  final int likeCount;
  final int commentCount;
  final int shareCount;
  final int saveCount;
  final bool liked;
  final bool saved;
  final XhareAuthor author;
  final String publishedAt;
  final List<String> hashtags;

  const XhareVideo({
    required this.id,
    required this.authorId,
    required this.kind,
    required this.title,
    required this.caption,
    required this.thumbUrl,
    required this.videoUrl,
    required this.durationMs,
    required this.viewCount,
    required this.likeCount,
    required this.commentCount,
    required this.shareCount,
    required this.saveCount,
    required this.liked,
    required this.saved,
    required this.author,
    required this.publishedAt,
    this.hashtags = const [],
  });

  XhareVideo copyWith({
    bool? liked,
    bool? saved,
    int? likeCount,
    int? saveCount,
    int? commentCount,
  }) =>
      XhareVideo(
        id: id,
        authorId: authorId,
        kind: kind,
        title: title,
        caption: caption,
        thumbUrl: thumbUrl,
        videoUrl: videoUrl,
        durationMs: durationMs,
        viewCount: viewCount,
        likeCount: likeCount ?? this.likeCount,
        commentCount: commentCount ?? this.commentCount,
        shareCount: shareCount,
        saveCount: saveCount ?? this.saveCount,
        liked: liked ?? this.liked,
        saved: saved ?? this.saved,
        author: author,
        publishedAt: publishedAt,
        hashtags: hashtags,
      );

  factory XhareVideo.fromJson(
    Map<String, dynamic> json, {
    bool? likedOverride,
    bool? savedOverride,
  }) {
    final stats = json['stats'] is Map ? Map<String, dynamic>.from(json['stats'] as Map) : null;
    final assets = (json['assets'] is List) ? (json['assets'] as List) : const [];
    String resolvedVideo = '';
    for (final rawAsset in assets) {
      if (rawAsset is Map) {
        final u = (rawAsset['url'] ?? '').toString();
        final t = (rawAsset['type'] ?? '').toString().toLowerCase();
        if (u.contains('.m3u8') || t == 'hls') {
          resolvedVideo = u;
          break;
        }
      }
    }
    if (resolvedVideo.isEmpty) {
      resolvedVideo = (json['videoUrl'] ?? json['hlsKey'] ?? '').toString();
    }
    resolvedVideo = AppConfig.resolveMediaUrl(resolvedVideo);

    final thumbRaw = (json['thumbUrl'] ?? json['thumbKey'] ?? '').toString();
    final authorJson = json['author'] is Map
        ? Map<String, dynamic>.from(json['author'] as Map)
        : <String, dynamic>{
            'id': json['authorId'] ?? '',
            'username': 'creator',
            'displayName': 'Xhare Creator',
          };

    final tags = <String>[];
    if (json['hashtags'] is List) {
      for (final h in (json['hashtags'] as List)) {
        if (h is String) {
          tags.add(h);
        } else if (h is Map && h['hashtag'] is Map) {
          tags.add((h['hashtag']['name'] ?? h['hashtag']['slug'] ?? '').toString());
        } else if (h is Map && h['name'] != null) {
          tags.add(h['name'].toString());
        }
      }
    }

    return XhareVideo(
      id: (json['id'] ?? '').toString(),
      authorId: (json['authorId'] ?? authorJson['id'] ?? '').toString(),
      kind: (json['kind'] ?? 'SHORT').toString(),
      title: (json['title'] ?? 'Untitled Video').toString(),
      caption: (json['caption'] ?? json['description'] ?? '').toString(),
      thumbUrl: AppConfig.resolveMediaUrl(thumbRaw),
      videoUrl: resolvedVideo,
      durationMs: _asInt(json['durationMs']),
      viewCount: _asInt(json['viewCount'] ?? stats?['viewCount'] ?? json['views']),
      likeCount: _asInt(json['likeCount'] ?? stats?['likeCount']),
      commentCount: _asInt(json['commentCount'] ?? stats?['commentCount']),
      shareCount: _asInt(json['shareCount'] ?? stats?['shareCount']),
      saveCount: _asInt(json['saveCount'] ?? stats?['saveCount']),
      liked: likedOverride ?? _asBool(json['liked']),
      saved: savedOverride ?? _asBool(json['saved']),
      author: XhareAuthor.fromJson(authorJson),
      publishedAt: (json['publishedAt'] ?? json['createdAt'] ?? DateTime.now().toIso8601String()).toString(),
      hashtags: tags.where((e) => e.isNotEmpty).toList(),
    );
  }
}

class XharePostAttachment {
  final String id;
  final String label;
  final String url;
  final String provider;
  final String? fileSize;

  const XharePostAttachment({
    required this.id,
    required this.label,
    required this.url,
    required this.provider,
    this.fileSize,
  });

  factory XharePostAttachment.fromJson(Map<String, dynamic> json) => XharePostAttachment(
        id: (json['id'] ?? '').toString(),
        label: (json['label'] ?? 'Resource').toString(),
        url: (json['url'] ?? '').toString(),
        provider: (json['provider'] ?? 'DIRECT').toString(),
        fileSize: json['fileSize']?.toString(),
      );
}

class XharePost {
  final String id;
  final String authorId;
  final XhareAuthor author;
  final String? communityId;
  final String? communityName;
  final String? communitySlug;
  final String kind;
  final String title;
  final String subtitle;
  final String body;
  final String category;
  final String? coverUrl;
  final String? videoId;
  final String? videoUrl;
  final String? videoTitle;
  final String? videoPosterUrl;
  final int readTimeMin;
  final int viewCount;
  final int likeCount;
  final int commentCount;
  final int shareCount;
  final int saveCount;
  final bool liked;
  final bool saved;
  final bool commentsDisabled;
  final List<XharePostAttachment> attachments;
  final String createdAt;

  const XharePost({
    required this.id,
    required this.authorId,
    required this.author,
    this.communityId,
    this.communityName,
    this.communitySlug,
    required this.kind,
    required this.title,
    required this.subtitle,
    required this.body,
    required this.category,
    this.coverUrl,
    this.videoId,
    this.videoUrl,
    this.videoTitle,
    this.videoPosterUrl,
    required this.readTimeMin,
    required this.viewCount,
    required this.likeCount,
    required this.commentCount,
    required this.shareCount,
    required this.saveCount,
    required this.liked,
    required this.saved,
    required this.commentsDisabled,
    this.attachments = const [],
    required this.createdAt,
  });

  XharePost copyWith({
    bool? liked,
    bool? saved,
    int? likeCount,
    int? saveCount,
    int? commentCount,
    String? title,
    String? subtitle,
    String? body,
  }) =>
      XharePost(
        id: id,
        authorId: authorId,
        author: author,
        communityId: communityId,
        communityName: communityName,
        communitySlug: communitySlug,
        kind: kind,
        title: title ?? this.title,
        subtitle: subtitle ?? this.subtitle,
        body: body ?? this.body,
        category: category,
        coverUrl: coverUrl,
        videoId: videoId,
        videoUrl: videoUrl,
        videoTitle: videoTitle,
        videoPosterUrl: videoPosterUrl,
        readTimeMin: readTimeMin,
        viewCount: viewCount,
        likeCount: likeCount ?? this.likeCount,
        commentCount: commentCount ?? this.commentCount,
        shareCount: shareCount,
        saveCount: saveCount ?? this.saveCount,
        liked: liked ?? this.liked,
        saved: saved ?? this.saved,
        commentsDisabled: commentsDisabled,
        attachments: attachments,
        createdAt: createdAt,
      );

  factory XharePost.fromJson(Map<String, dynamic> json) {
    final authorMap = json['author'] is Map
        ? Map<String, dynamic>.from(json['author'] as Map)
        : <String, dynamic>{
            'id': json['authorId'] ?? '',
            'username': 'creator',
            'displayName': 'Xhare Creator',
          };
    final atts = (json['attachments'] is List)
        ? (json['attachments'] as List)
            .whereType<Map>()
            .map((e) => XharePostAttachment.fromJson(Map<String, dynamic>.from(e)))
            .toList()
        : <XharePostAttachment>[];

    return XharePost(
      id: (json['id'] ?? '').toString(),
      authorId: (json['authorId'] ?? authorMap['id'] ?? '').toString(),
      author: XhareAuthor.fromJson(authorMap),
      communityId: json['communityId']?.toString(),
      communityName: json['communityName']?.toString(),
      communitySlug: json['communitySlug']?.toString(),
      kind: (json['kind'] ?? 'POST').toString(),
      title: (json['title'] ?? 'Untitled Post').toString(),
      subtitle: (json['subtitle'] ?? '').toString(),
      body: (json['body'] ?? '').toString(),
      category: (json['category'] ?? 'General').toString(),
      coverUrl: json['coverUrl'] != null ? AppConfig.resolveMediaUrl(json['coverUrl'].toString()) : null,
      videoId: json['videoId']?.toString(),
      videoUrl: json['videoUrl'] != null ? AppConfig.resolveMediaUrl(json['videoUrl'].toString()) : null,
      videoTitle: json['videoTitle']?.toString(),
      videoPosterUrl: json['videoPosterUrl'] != null
          ? AppConfig.resolveMediaUrl(json['videoPosterUrl'].toString())
          : null,
      readTimeMin: _asInt(json['readTimeMin'], 1),
      viewCount: _asInt(json['viewCount']),
      likeCount: _asInt(json['likeCount']),
      commentCount: _asInt(json['commentCount']),
      shareCount: _asInt(json['shareCount']),
      saveCount: _asInt(json['saveCount']),
      liked: _asBool(json['liked']),
      saved: _asBool(json['saved']),
      commentsDisabled: _asBool(json['commentsDisabled']),
      attachments: atts,
      createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String()).toString(),
    );
  }
}

class XhareLiveStream {
  final String id;
  final String userId;
  final String title;
  final String status;
  final int viewerCount;
  final String? thumbUrl;
  final XhareAuthor author;

  const XhareLiveStream({
    required this.id,
    required this.userId,
    required this.title,
    required this.status,
    required this.viewerCount,
    this.thumbUrl,
    required this.author,
  });

  factory XhareLiveStream.fromJson(Map<String, dynamic> json) {
    final authorMap = json['author'] is Map
        ? Map<String, dynamic>.from(json['author'] as Map)
        : <String, dynamic>{'id': json['userId'] ?? '', 'username': 'creator', 'displayName': 'Creator'};
    return XhareLiveStream(
      id: (json['id'] ?? '').toString(),
      userId: (json['userId'] ?? '').toString(),
      title: (json['title'] ?? 'Live Stream').toString(),
      status: (json['status'] ?? 'LIVE').toString(),
      viewerCount: _asInt(json['viewerCount']),
      thumbUrl: json['thumbUrl'] != null ? AppConfig.resolveMediaUrl(json['thumbUrl'].toString()) : null,
      author: XhareAuthor.fromJson(authorMap),
    );
  }
}

class UnifiedFeedEntry {
  final String contentKey;
  final String itemType;
  final String? reasonText;
  final XhareVideo? video;
  final XharePost? post;
  final XhareLiveStream? liveStream;

  const UnifiedFeedEntry({
    required this.contentKey,
    required this.itemType,
    this.reasonText,
    this.video,
    this.post,
    this.liveStream,
  });

  factory UnifiedFeedEntry.fromJson(Map<String, dynamic> json) {
    final liked = json['liked'] is bool ? json['liked'] as bool : null;
    final saved = json['saved'] is bool ? json['saved'] as bool : null;
    return UnifiedFeedEntry(
      contentKey: (json['contentKey'] ?? '').toString(),
      itemType: (json['itemType'] ?? 'VIDEO').toString(),
      reasonText: json['reasonText']?.toString(),
      video: json['video'] is Map
          ? XhareVideo.fromJson(
              Map<String, dynamic>.from(json['video'] as Map),
              likedOverride: liked,
              savedOverride: saved,
            )
          : null,
      post: json['post'] is Map
          ? XharePost.fromJson(Map<String, dynamic>.from(json['post'] as Map))
          : null,
      liveStream: json['liveStream'] is Map
          ? XhareLiveStream.fromJson(Map<String, dynamic>.from(json['liveStream'] as Map))
          : null,
    );
  }
}

class XhareCommunity {
  final String id;
  final String slug;
  final String name;
  final String tagline;
  final String description;
  final String category;
  final String privacy;
  final String bannerUrl;
  final String? avatarUrl;
  final List<String> rules;
  final String creatorId;
  final String creatorUsername;
  final int memberCount;
  final int postCount;
  final bool joined;
  final String? myRole;

  String get displayAvatarUrl =>
      (avatarUrl != null && avatarUrl!.isNotEmpty) ? avatarUrl! : bannerUrl;

  const XhareCommunity({
    required this.id,
    required this.slug,
    required this.name,
    this.tagline = '',
    this.description = '',
    this.category = 'General',
    this.privacy = 'PUBLIC',
    this.bannerUrl = '',
    this.avatarUrl,
    this.rules = const [],
    this.creatorId = '',
    this.creatorUsername = '',
    this.memberCount = 1,
    this.postCount = 0,
    this.joined = false,
    this.myRole,
  });

  factory XhareCommunity.fromJson(Map<String, dynamic> json) {
    final rawRules = json['rules'] is List
        ? (json['rules'] as List).map((e) => e.toString()).toList()
        : <String>[];
    return XhareCommunity(
      id: (json['id'] ?? '').toString(),
      slug: (json['slug'] ?? '').toString(),
      name: (json['name'] ?? 'Community').toString(),
      tagline: (json['tagline'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      category: (json['category'] ?? 'General').toString(),
      privacy: (json['privacy'] ?? 'PUBLIC').toString(),
      bannerUrl: AppConfig.resolveMediaUrl((json['bannerUrl'] ?? json['banner_url'])?.toString()),
      avatarUrl: json['avatarUrl'] != null
          ? AppConfig.resolveMediaUrl(json['avatarUrl'].toString())
          : null,
      rules: rawRules,
      creatorId: (json['creatorId'] ?? '').toString(),
      creatorUsername: (json['creatorUsername'] ?? '').toString(),
      memberCount: _asInt(json['memberCount'], 1),
      postCount: _asInt(json['postCount']),
      joined: _asBool(json['joined']),
      myRole: json['myRole']?.toString(),
    );
  }
}

class XhareComment {
  final String id;
  final String body;
  final int likeCount;
  final int replyCount;
  final bool liked;
  final XhareAuthor author;
  final String createdAt;
  final List<XhareComment> replies;

  const XhareComment({
    required this.id,
    required this.body,
    required this.likeCount,
    required this.replyCount,
    required this.liked,
    required this.author,
    required this.createdAt,
    this.replies = const [],
  });

  factory XhareComment.fromJson(Map<String, dynamic> json) {
    final authorMap = json['author'] is Map
        ? Map<String, dynamic>.from(json['author'] as Map)
        : <String, dynamic>{'id': '', 'username': 'user', 'displayName': 'Xhare User'};
    final rawReplies = json['replies'] is List
        ? (json['replies'] as List)
            .whereType<Map>()
            .map((r) => XhareComment.fromJson(Map<String, dynamic>.from(r)))
            .toList()
        : <XhareComment>[];
    return XhareComment(
      id: (json['id'] ?? '').toString(),
      body: (json['body'] ?? json['text'] ?? '').toString(),
      likeCount: _asInt(json['likeCount']),
      replyCount: _asInt(json['replyCount'], rawReplies.length),
      liked: _asBool(json['liked']),
      author: XhareAuthor.fromJson(authorMap),
      createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String()).toString(),
      replies: rawReplies,
    );
  }
}

class XhareConversation {
  final String id;
  final XhareAuthor peer;
  final String lastMessageBody;
  final String lastMessageAt;
  final int unreadCount;

  const XhareConversation({
    required this.id,
    required this.peer,
    required this.lastMessageBody,
    required this.lastMessageAt,
    required this.unreadCount,
  });

  factory XhareConversation.fromJson(Map<String, dynamic> json, String myUserId) {
    final members = (json['members'] is List) ? (json['members'] as List) : const [];
    XhareAuthor peerAuthor = const XhareAuthor(id: '', username: 'user', displayName: 'Conversation');
    for (final m in members) {
      if (m is Map && m['user'] is Map) {
        final u = Map<String, dynamic>.from(m['user'] as Map);
        if ((u['id'] ?? '').toString() != myUserId) {
          peerAuthor = XhareAuthor.fromJson(u);
          break;
        }
      }
    }
    final msgs = (json['messages'] is List) ? (json['messages'] as List) : const [];
    final last = msgs.isNotEmpty && msgs.first is Map ? msgs.first as Map : null;
    return XhareConversation(
      id: (json['id'] ?? '').toString(),
      peer: peerAuthor,
      lastMessageBody: (last?['body'] ?? 'Start a conversation').toString(),
      lastMessageAt: (json['lastMessageAt'] ?? last?['createdAt'] ?? json['updatedAt'] ?? DateTime.now().toIso8601String()).toString(),
      unreadCount: _asInt(json['unreadCount']),
    );
  }
}

class XhareMessage {
  final String id;
  final String conversationId;
  final String senderId;
  final String body;
  final String createdAt;
  final XhareAuthor? sender;

  const XhareMessage({
    required this.id,
    required this.conversationId,
    required this.senderId,
    required this.body,
    required this.createdAt,
    this.sender,
  });

  factory XhareMessage.fromJson(Map<String, dynamic> json) => XhareMessage(
        id: (json['id'] ?? '').toString(),
        conversationId: (json['conversationId'] ?? '').toString(),
        senderId: (json['senderId'] ?? '').toString(),
        body: (json['body'] ?? '').toString(),
        createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String()).toString(),
        sender: json['sender'] is Map
            ? XhareAuthor.fromJson(Map<String, dynamic>.from(json['sender'] as Map))
            : null,
      );
}

class XhareNotificationItem {
  final String id;
  final String type;
  final String title;
  final String body;
  final bool read;
  final String createdAt;
  final XhareAuthor? actor;

  const XhareNotificationItem({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.read,
    required this.createdAt,
    this.actor,
  });

  factory XhareNotificationItem.fromJson(Map<String, dynamic> json) => XhareNotificationItem(
        id: (json['id'] ?? '').toString(),
        type: (json['type'] ?? 'SYSTEM').toString(),
        title: (json['title'] ?? 'XHARE Update').toString(),
        body: (json['body'] ?? '').toString(),
        read: _asBool(json['read']),
        createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String()).toString(),
        actor: json['actor'] is Map
            ? XhareAuthor.fromJson(Map<String, dynamic>.from(json['actor'] as Map))
            : null,
      );
}
