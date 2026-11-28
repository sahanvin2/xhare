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

double _asDouble(dynamic v, [double fallback = 0]) {
  if (v is double) return v;
  if (v is num) return v.toDouble();
  if (v is String) return double.tryParse(v) ?? fallback;
  return fallback;
}

class XhareAuthor {
  final String id;
  final String username;
  final String displayName;
  final String avatarUrl;
  final bool verified;
  final int followerCount;
  final bool following;

  const XhareAuthor({
    required this.id,
    required this.username,
    required this.displayName,
    this.avatarUrl = '',
    this.verified = false,
    this.followerCount = 0,
    this.following = false,
  });

  factory XhareAuthor.fromJson(Map<String, dynamic> json) {
    final counts = json['_count'] is Map
        ? Map<String, dynamic>.from(json['_count'] as Map)
        : null;
    final rawAvatar =
        (json['avatarUrl'] ?? json['avatarKey'] ?? json['avatar_url'])
            ?.toString();
    return XhareAuthor(
      id: (json['id'] ?? '').toString(),
      username: (json['username'] ?? 'creator').toString(),
      displayName:
          (json['displayName'] ??
                  json['display_name'] ??
                  json['username'] ??
                  'Xhare Creator')
              .toString(),
      avatarUrl: AppConfig.resolveMediaUrl(rawAvatar),
      verified: _asBool(json['verified'] ?? json['isVerified']),
      followerCount: _asInt(json['followerCount'] ?? counts?['followers']),
      following: _asBool(json['following'] ?? json['isFollowing']),
    );
  }
}

class XhareUser {
  final String id;
  final String username;
  final String displayName;
  final String? email;
  final String bio;
  final String websiteUrl;
  final String location;
  final String occupation;
  final String gender;
  final String birthday;
  final String avatarUrl;
  final String bannerUrl;
  final bool verified;
  final bool isFollowing;
  final int followerCount;
  final int followingCount;
  final int videoCount;
  final int likeCount;
  final String role;
  final bool isPrivate;
  final String createdAt;

  const XhareUser({
    required this.id,
    required this.username,
    required this.displayName,
    this.email,
    this.bio = '',
    this.websiteUrl = '',
    this.location = '',
    this.occupation = '',
    this.gender = '',
    this.birthday = '',
    this.avatarUrl = '',
    this.bannerUrl = '',
    this.verified = false,
    this.isFollowing = false,
    this.followerCount = 0,
    this.followingCount = 0,
    this.videoCount = 0,
    this.likeCount = 0,
    this.role = 'USER',
    this.isPrivate = false,
    this.createdAt = '',
  });

  factory XhareUser.fromJson(Map<String, dynamic> json) {
    final profile = json['profile'] is Map
        ? Map<String, dynamic>.from(json['profile'] as Map)
        : null;
    final counts = json['_count'] is Map
        ? Map<String, dynamic>.from(json['_count'] as Map)
        : null;
    final rawAvatar = (json['avatarUrl'] ?? json['avatarKey'])?.toString();
    final rawBanner = (json['bannerUrl'] ?? json['bannerKey'])?.toString();
    final rawDob = (profile?['birthday'] ?? json['birthday'] ?? '').toString();
    final cleanDob = rawDob.length >= 10 ? rawDob.substring(0, 10) : rawDob;
    return XhareUser(
      id: (json['id'] ?? '').toString(),
      username: (json['username'] ?? 'user').toString(),
      displayName: (json['displayName'] ?? json['username'] ?? 'Xhare User')
          .toString(),
      email: json['email']?.toString(),
      bio: (profile?['bio'] ?? json['bio'] ?? '').toString(),
      websiteUrl: (profile?['websiteUrl'] ?? json['websiteUrl'] ?? '')
          .toString(),
      location: (profile?['location'] ?? json['location'] ?? '').toString(),
      occupation: (profile?['occupation'] ?? json['occupation'] ?? '')
          .toString(),
      gender: (profile?['pronoun'] ?? json['gender'] ?? '').toString(),
      birthday: cleanDob,
      avatarUrl: AppConfig.resolveMediaUrl(rawAvatar),
      bannerUrl: AppConfig.resolveMediaUrl(rawBanner),
      verified: _asBool(json['verified'] ?? json['isVerified']),
      isFollowing: _asBool(json['isFollowing'] ?? json['following']),
      followerCount: _asInt(json['followerCount'] ?? counts?['followers']),
      followingCount: _asInt(json['followingCount'] ?? counts?['following']),
      videoCount: _asInt(json['videoCount'] ?? counts?['videos']),
      likeCount: _asInt(json['likeCount'] ?? counts?['likes']),
      role: (json['role'] ?? 'USER').toString(),
      isPrivate: _asBool(json['isPrivate']),
      createdAt: (json['createdAt'] ?? '').toString(),
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'username': username,
    'displayName': displayName,
    'email': email,
    'bio': bio,
    'websiteUrl': websiteUrl,
    'location': location,
    'occupation': occupation,
    'gender': gender,
    'birthday': birthday,
    'avatarUrl': avatarUrl,
    'bannerUrl': bannerUrl,
    'verified': verified,
    'isFollowing': isFollowing,
    'followerCount': followerCount,
    'followingCount': followingCount,
    'videoCount': videoCount,
    'likeCount': likeCount,
    'role': role,
    'isPrivate': isPrivate,
    'createdAt': createdAt,
  };
}

class XhareSubtitleTrack {
  final String id;
  final String videoId;
  final String lang;
  final String label;
  final String uploaderName;
  final String url;

  const XhareSubtitleTrack({
    required this.id,
    required this.videoId,
    required this.lang,
    required this.label,
    required this.uploaderName,
    required this.url,
  });

  factory XhareSubtitleTrack.fromJson(Map<String, dynamic> json) =>
      XhareSubtitleTrack(
        id: (json['id'] ?? '').toString(),
        videoId: (json['videoId'] ?? '').toString(),
        lang: (json['lang'] ?? 'en').toString(),
        label: (json['label'] ?? 'Subtitles').toString(),
        uploaderName: (json['uploaderName'] ?? 'Community').toString(),
        url: AppConfig.resolveMediaUrl((json['url'] ?? '').toString()),
      );
}

class XhareVideo {
  final String id;
  final String authorId;
  final String kind;
  final String status;
  final String visibility;
  final String? scheduledAt;
  final String? categoryName;
  final String title;
  final String caption;
  final String thumbUrl;
  final String videoUrl;
  final Map<String, String> qualityStreams;
  final int durationMs;
  final int viewCount;
  final int likeCount;
  final int commentCount;
  final int shareCount;
  final int saveCount;
  final bool liked;
  final bool saved;
  final bool isPinned;
  final XhareAuthor author;
  final String publishedAt;
  final List<String> hashtags;
  final int impressionCount;
  final int uniqueViewerCount;
  final int averageWatchDurationMs;
  final double completionRate;

  const XhareVideo({
    required this.id,
    required this.authorId,
    required this.kind,
    this.status = 'PUBLISHED',
    this.visibility = 'PUBLIC',
    this.scheduledAt,
    this.categoryName,
    required this.title,
    required this.caption,
    required this.thumbUrl,
    required this.videoUrl,
    this.qualityStreams = const {},
    required this.durationMs,
    required this.viewCount,
    required this.likeCount,
    required this.commentCount,
    required this.shareCount,
    required this.saveCount,
    required this.liked,
    required this.saved,
    this.isPinned = false,
    required this.author,
    required this.publishedAt,
    this.hashtags = const [],
    this.impressionCount = 0,
    this.uniqueViewerCount = 0,
    this.averageWatchDurationMs = 0,
    this.completionRate = 0,
  });

  XhareVideo copyWith({
    bool? liked,
    bool? saved,
    int? likeCount,
    int? saveCount,
    int? commentCount,
    int? shareCount,
    int? viewCount,
    String? title,
    String? caption,
    String? status,
    String? visibility,
    String? scheduledAt,
  }) => XhareVideo(
    id: id,
    authorId: authorId,
    kind: kind,
    status: status ?? this.status,
    visibility: visibility ?? this.visibility,
    scheduledAt: scheduledAt ?? this.scheduledAt,
    categoryName: categoryName,
    title: title ?? this.title,
    caption: caption ?? this.caption,
    thumbUrl: thumbUrl,
    videoUrl: videoUrl,
    qualityStreams: qualityStreams,
    durationMs: durationMs,
    viewCount: viewCount ?? this.viewCount,
    likeCount: likeCount ?? this.likeCount,
    commentCount: commentCount ?? this.commentCount,
    shareCount: shareCount ?? this.shareCount,
    saveCount: saveCount ?? this.saveCount,
    liked: liked ?? this.liked,
    saved: saved ?? this.saved,
    isPinned: isPinned,
    author: author,
    publishedAt: publishedAt,
    hashtags: hashtags,
    impressionCount: impressionCount,
    uniqueViewerCount: uniqueViewerCount,
    averageWatchDurationMs: averageWatchDurationMs,
    completionRate: completionRate,
  );

  factory XhareVideo.fromJson(
    Map<String, dynamic> json, {
    bool? likedOverride,
    bool? savedOverride,
  }) {
    final stats = json['stats'] is Map
        ? Map<String, dynamic>.from(json['stats'] as Map)
        : null;
    final assets = (json['assets'] is List)
        ? (json['assets'] as List)
        : const [];
    String resolvedVideo = '';
    final qualityMap = <String, String>{};
    for (final rawAsset in assets) {
      if (rawAsset is Map) {
        final u = (rawAsset['url'] ?? '').toString();
        final t = (rawAsset['type'] ?? '').toString().toLowerCase();
        if (t.startsWith('hls_') && u.isNotEmpty) {
          final label = t.replaceFirst('hls_', '');
          qualityMap[label] = AppConfig.resolveMediaUrl(u);
        } else if ((t == 'hls' || u.contains('playlist.m3u8')) &&
            resolvedVideo.isEmpty) {
          resolvedVideo = u;
        }
      }
    }
    if (resolvedVideo.isEmpty) {
      for (final rawAsset in assets) {
        if (rawAsset is Map) {
          final u = (rawAsset['url'] ?? '').toString();
          if (u.contains('.m3u8') || u.endsWith('.mp4')) {
            resolvedVideo = u;
            break;
          }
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
          tags.add(
            (h['hashtag']['name'] ?? h['hashtag']['slug'] ?? '').toString(),
          );
        } else if (h is Map && h['name'] != null) {
          tags.add(h['name'].toString());
        }
      }
    }
    final catMap = json['category'] is Map
        ? Map<String, dynamic>.from(json['category'] as Map)
        : null;

    return XhareVideo(
      id: (json['id'] ?? '').toString(),
      authorId: (json['authorId'] ?? authorJson['id'] ?? '').toString(),
      kind: (json['kind'] ?? 'SHORT').toString(),
      status: (json['status'] ?? 'PUBLISHED').toString(),
      visibility: (json['visibility'] ?? 'PUBLIC').toString(),
      scheduledAt: json['scheduledAt']?.toString(),
      categoryName:
          catMap?['name']?.toString() ?? json['categoryName']?.toString(),
      title: (json['title'] ?? 'Untitled Video').toString(),
      caption: (json['caption'] ?? json['description'] ?? '').toString(),
      thumbUrl: AppConfig.resolveMediaUrl(thumbRaw),
      videoUrl: resolvedVideo,
      qualityStreams: qualityMap,
      durationMs: _asInt(json['durationMs']),
      viewCount: _asInt(
        json['viewCount'] ?? stats?['viewCount'] ?? json['views'],
      ),
      likeCount: _asInt(json['likeCount'] ?? stats?['likeCount']),
      commentCount: _asInt(json['commentCount'] ?? stats?['commentCount']),
      shareCount: _asInt(json['shareCount'] ?? stats?['shareCount']),
      saveCount: _asInt(json['saveCount'] ?? stats?['saveCount']),
      liked: likedOverride ?? _asBool(json['liked']),
      saved: savedOverride ?? _asBool(json['saved']),
      isPinned: _asBool(json['isPinned']),
      author: XhareAuthor.fromJson(authorJson),
      publishedAt:
          (json['publishedAt'] ??
                  json['createdAt'] ??
                  DateTime.now().toIso8601String())
              .toString(),
      hashtags: tags.where((e) => e.isNotEmpty).toList(),
      impressionCount: _asInt(
        json['impressionCount'] ?? stats?['impressionCount'],
      ),
      uniqueViewerCount: _asInt(
        json['uniqueViewerCount'] ?? stats?['uniqueViewerCount'],
      ),
      averageWatchDurationMs: _asInt(
        json['averageWatchDurationMs'] ?? stats?['averageWatchDurationMs'],
      ),
      completionRate: _asDouble(
        json['completionRate'] ?? stats?['completionRate'],
      ),
    );
  }
}

class XharePlaylist {
  final String id;
  final String title;
  final String description;
  final String visibility;
  final int itemCount;
  final String coverUrl;
  final List<XhareVideo> videos;

  const XharePlaylist({
    required this.id,
    required this.title,
    this.description = '',
    this.visibility = 'PUBLIC',
    this.itemCount = 0,
    this.coverUrl = '',
    this.videos = const [],
  });

  factory XharePlaylist.fromJson(Map<String, dynamic> json) {
    final rawItems = (json['items'] is List) ? json['items'] as List : const [];
    final vids = <XhareVideo>[];
    for (final item in rawItems) {
      if (item is Map) {
        final vMap = item['video'] is Map
            ? Map<String, dynamic>.from(item['video'] as Map)
            : Map<String, dynamic>.from(item);
        if ((vMap['id'] ?? '').toString().isNotEmpty) {
          vids.add(XhareVideo.fromJson(vMap));
        }
      }
    }
    final counts = json['_count'] is Map
        ? Map<String, dynamic>.from(json['_count'] as Map)
        : null;
    final cover =
        (json['coverUrl'] ??
                json['thumbKey'] ??
                (vids.isNotEmpty ? vids.first.thumbUrl : ''))
            .toString();
    return XharePlaylist(
      id: (json['id'] ?? '').toString(),
      title: (json['title'] ?? 'Playlist').toString(),
      description: (json['description'] ?? '').toString(),
      visibility: (json['visibility'] ?? 'PUBLIC').toString(),
      itemCount: _asInt(json['itemCount'] ?? counts?['items'], vids.length),
      coverUrl: cover.startsWith('http') || cover.startsWith('asset:')
          ? cover
          : AppConfig.resolveMediaUrl(cover),
      videos: vids,
    );
  }
}

class XhareGift {
  final String id;
  final String name;
  final String iconKey;
  final int priceCoins;
  final int creatorCoins;

  const XhareGift({
    required this.id,
    required this.name,
    required this.iconKey,
    required this.priceCoins,
    required this.creatorCoins,
  });

  factory XhareGift.fromJson(Map<String, dynamic> json) => XhareGift(
    id: (json['id'] ?? '').toString(),
    name: (json['name'] ?? 'Gift').toString(),
    iconKey: (json['iconKey'] ?? json['emoji'] ?? '🎁').toString(),
    priceCoins: _asInt(json['priceCoins'], 10),
    creatorCoins: _asInt(json['creatorCoins'], 6),
  );
}

class XhareWallet {
  final int balanceCoins;
  final int totalEarnedCoins;
  final int withdrawableEarnedCoins;
  final String currency;

  const XhareWallet({
    this.balanceCoins = 0,
    this.totalEarnedCoins = 0,
    this.withdrawableEarnedCoins = 0,
    this.currency = 'USD',
  });

  factory XhareWallet.fromJson(Map<String, dynamic> json) => XhareWallet(
    balanceCoins: _asInt(json['balanceCoins']),
    totalEarnedCoins: _asInt(json['totalEarnedCoins']),
    withdrawableEarnedCoins: _asInt(json['withdrawableEarnedCoins']),
    currency: (json['currency'] ?? 'USD').toString(),
  );
}

class XharePostAttachment {
  final String id;
  final String label;
  final String url;
  final String provider;
  final String? fileSize;
  final int downloads;

  const XharePostAttachment({
    required this.id,
    required this.label,
    required this.url,
    required this.provider,
    this.fileSize,
    this.downloads = 0,
  });

  factory XharePostAttachment.fromJson(Map<String, dynamic> json) =>
      XharePostAttachment(
        id: (json['id'] ?? '').toString(),
        label: (json['label'] ?? 'Resource').toString(),
        url: (json['url'] ?? '').toString(),
        provider: (json['provider'] ?? 'DIRECT').toString(),
        fileSize: json['fileSize']?.toString(),
        downloads: _asInt(json['downloads']),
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
  final int readCount;
  final int totalReadSec;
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
    this.readCount = 0,
    this.totalReadSec = 0,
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
    int? shareCount,
    String? kind,
    String? title,
    String? subtitle,
    String? body,
    String? category,
    String? coverUrl,
    bool? commentsDisabled,
    List<XharePostAttachment>? attachments,
  }) => XharePost(
    id: id,
    authorId: authorId,
    author: author,
    communityId: communityId,
    communityName: communityName,
    communitySlug: communitySlug,
    kind: kind ?? this.kind,
    title: title ?? this.title,
    subtitle: subtitle ?? this.subtitle,
    body: body ?? this.body,
    category: category ?? this.category,
    coverUrl: coverUrl ?? this.coverUrl,
    videoId: videoId,
    videoUrl: videoUrl,
    videoTitle: videoTitle,
    videoPosterUrl: videoPosterUrl,
    readTimeMin: readTimeMin,
    readCount: readCount,
    totalReadSec: totalReadSec,
    viewCount: viewCount,
    likeCount: likeCount ?? this.likeCount,
    commentCount: commentCount ?? this.commentCount,
    shareCount: shareCount ?? this.shareCount,
    saveCount: saveCount ?? this.saveCount,
    liked: liked ?? this.liked,
    saved: saved ?? this.saved,
    commentsDisabled: commentsDisabled ?? this.commentsDisabled,
    attachments: attachments ?? this.attachments,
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
              .map(
                (e) =>
                    XharePostAttachment.fromJson(Map<String, dynamic>.from(e)),
              )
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
      coverUrl: json['coverUrl'] != null
          ? AppConfig.resolveMediaUrl(json['coverUrl'].toString())
          : null,
      videoId: json['videoId']?.toString(),
      videoUrl: json['videoUrl'] != null
          ? AppConfig.resolveMediaUrl(json['videoUrl'].toString())
          : null,
      videoTitle: json['videoTitle']?.toString(),
      videoPosterUrl: json['videoPosterUrl'] != null
          ? AppConfig.resolveMediaUrl(json['videoPosterUrl'].toString())
          : null,
      readTimeMin: _asInt(json['readTimeMin'], 1),
      readCount: _asInt(json['readCount']),
      totalReadSec: _asInt(json['totalReadSec']),
      viewCount: _asInt(json['viewCount']),
      likeCount: _asInt(json['likeCount']),
      commentCount: _asInt(json['commentCount']),
      shareCount: _asInt(json['shareCount']),
      saveCount: _asInt(json['saveCount']),
      liked: _asBool(json['liked']),
      saved: _asBool(json['saved']),
      commentsDisabled: _asBool(json['commentsDisabled']),
      attachments: atts,
      createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String())
          .toString(),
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
        : <String, dynamic>{
            'id': json['userId'] ?? '',
            'username': 'creator',
            'displayName': 'Creator',
          };
    return XhareLiveStream(
      id: (json['id'] ?? '').toString(),
      userId: (json['userId'] ?? '').toString(),
      title: (json['title'] ?? 'Live Stream').toString(),
      status: (json['status'] ?? 'LIVE').toString(),
      viewerCount: _asInt(json['viewerCount']),
      thumbUrl: json['thumbUrl'] != null
          ? AppConfig.resolveMediaUrl(json['thumbUrl'].toString())
          : null,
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
          ? XhareLiveStream.fromJson(
              Map<String, dynamic>.from(json['liveStream'] as Map),
            )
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
      bannerUrl: AppConfig.resolveMediaUrl(
        (json['bannerUrl'] ?? json['banner_url'])?.toString(),
      ),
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
        : <String, dynamic>{
            'id': '',
            'username': 'user',
            'displayName': 'Xhare User',
          };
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
      createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String())
          .toString(),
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

  factory XhareConversation.fromJson(
    Map<String, dynamic> json,
    String myUserId,
  ) {
    final members = (json['members'] is List)
        ? (json['members'] as List)
        : const [];
    XhareAuthor peerAuthor = const XhareAuthor(
      id: '',
      username: 'user',
      displayName: 'Conversation',
    );
    for (final m in members) {
      if (m is Map && m['user'] is Map) {
        final u = Map<String, dynamic>.from(m['user'] as Map);
        if ((u['id'] ?? '').toString() != myUserId) {
          peerAuthor = XhareAuthor.fromJson(u);
          break;
        }
      }
    }
    final msgs = (json['messages'] is List)
        ? (json['messages'] as List)
        : const [];
    final last = msgs.isNotEmpty && msgs.first is Map
        ? msgs.first as Map
        : null;
    return XhareConversation(
      id: (json['id'] ?? '').toString(),
      peer: peerAuthor,
      lastMessageBody: (last?['body'] ?? 'Start a conversation').toString(),
      lastMessageAt:
          (json['lastMessageAt'] ??
                  last?['createdAt'] ??
                  json['updatedAt'] ??
                  DateTime.now().toIso8601String())
              .toString(),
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
    createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String())
        .toString(),
    sender: json['sender'] is Map
        ? XhareAuthor.fromJson(Map<String, dynamic>.from(json['sender'] as Map))
        : null,
  );
}

const Set<String> _systemNotificationTypes = <String>{
  'SYSTEM',
  'SECURITY',
  'MODERATION',
  'COPYRIGHT',
  'STRIKE_RECEIVED',
  'VIDEO_APPROVED',
  'VIDEO_REJECTED',
};

const Map<String, String> _notificationTargetKeyTypes = <String, String>{
  'commentId': 'comment',
  'videoId': 'video',
  'followerId': 'user',
  'orderId': 'wallet',
  'conversationId': 'conversation',
  'streamId': 'live',
  'postId': 'post',
  'giftId': 'wallet',
};

class XhareNotificationItem {
  final String id;
  final String type;
  final String title;
  final String body;
  final bool read;
  final String createdAt;
  final XhareAuthor? actor;
  final Map<String, dynamic> data;
  final String? targetType;
  final String? targetId;
  final String? targetUrl;

  const XhareNotificationItem({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.read,
    required this.createdAt,
    this.actor,
    this.data = const <String, dynamic>{},
    this.targetType,
    this.targetId,
    this.targetUrl,
  });

  bool get isSystem => _systemNotificationTypes.contains(type.toUpperCase());

  XhareNotificationItem copyWith({bool? read}) => XhareNotificationItem(
    id: id,
    type: type,
    title: title,
    body: body,
    read: read ?? this.read,
    createdAt: createdAt,
    actor: actor,
    data: data,
    targetType: targetType,
    targetId: targetId,
    targetUrl: targetUrl,
  );

  factory XhareNotificationItem.fromJson(Map<String, dynamic> json) {
    final rawData = json['data'];
    final data = rawData is Map
        ? Map<String, dynamic>.from(rawData)
        : <String, dynamic>{};
    final type = (json['type'] ?? 'SYSTEM').toString();
    final upperType = type.toUpperCase();

    String? nonEmpty(dynamic value) {
      final text = value?.toString().trim() ?? '';
      return text.isEmpty ? null : text;
    }

    final candidateKeys = <String>[
      if (upperType == 'COMMENT' || upperType == 'COMMENT_LIKE') 'commentId',
      'videoId',
      if (upperType != 'COMMENT' && upperType != 'COMMENT_LIKE') 'commentId',
      'followerId',
      'orderId',
      'conversationId',
      'streamId',
      'postId',
      'giftId',
    ];
    String? inferredType;
    String? inferredId;
    for (final key in candidateKeys) {
      final value = nonEmpty(data[key]);
      if (value == null) continue;
      inferredType = _notificationTargetKeyTypes[key];
      inferredId = value;
      break;
    }

    final explicitType = nonEmpty(json['targetType']);
    final explicitId = nonEmpty(json['targetId']);
    final explicitUrl =
        nonEmpty(json['targetUrl']) ??
        nonEmpty(data['targetUrl']) ??
        nonEmpty(data['url']) ??
        nonEmpty(data['videoUrl']);

    return XhareNotificationItem(
      id: (json['id'] ?? '').toString(),
      type: type,
      title: (json['title'] ?? 'XHARE Update').toString(),
      body: (json['body'] ?? '').toString(),
      read: _asBool(json['read']),
      createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String())
          .toString(),
      actor: json['actor'] is Map
          ? XhareAuthor.fromJson(
              Map<String, dynamic>.from(json['actor'] as Map),
            )
          : null,
      data: data,
      targetType: explicitType ?? inferredType,
      targetId: explicitId ?? inferredId,
      targetUrl: explicitUrl,
    );
  }
}
