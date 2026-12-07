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
          final t = (rawAsset['type'] ?? '').toString().toLowerCase();
          if (u.isNotEmpty &&
              (t == 'raw' ||
                  t == 'mp4' ||
                  u.contains('.m3u8') ||
                  u.contains('.mp4') ||
                  u.contains('.webm') ||
                  u.contains('.mov'))) {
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

class XhareCollabEntry {
  final String id;
  final String authorUsername;
  final String authorName;
  final String role;
  final String content;
  final String? videoUrl;
  final String createdAt;

  const XhareCollabEntry({
    required this.id,
    required this.authorUsername,
    required this.authorName,
    required this.role,
    required this.content,
    this.videoUrl,
    required this.createdAt,
  });

  factory XhareCollabEntry.fromJson(Map<String, dynamic> json) =>
      XhareCollabEntry(
        id: (json['id'] ?? '').toString(),
        authorUsername: (json['authorUsername'] ?? 'creator').toString(),
        authorName: (json['authorName'] ?? json['authorUsername'] ?? 'Creator')
            .toString(),
        role: (json['role'] ?? 'Co-Creator').toString(),
        content: (json['content'] ?? '').toString(),
        videoUrl: json['videoUrl'] != null &&
                json['videoUrl'].toString().trim().isNotEmpty
            ? AppConfig.resolveMediaUrl(json['videoUrl'].toString())
            : null,
        createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String())
            .toString(),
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
  final List<String> tags;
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
  final bool isCollab;
  final String? collabType;
  final bool isPinned;
  final String? moderationStatus;
  final String? authorCommunityRole;
  final List<XhareCollabEntry> collabEntries;
  final List<XharePostAttachment> attachments;
  final bool requiresAuth;
  final bool isLongForm;
  final String? teaser;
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
    this.tags = const [],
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
    this.isCollab = false,
    this.collabType,
    this.isPinned = false,
    this.moderationStatus,
    this.authorCommunityRole,
    this.collabEntries = const [],
    this.attachments = const [],
    this.requiresAuth = false,
    this.isLongForm = false,
    this.teaser,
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
    List<String>? tags,
    String? coverUrl,
    bool? commentsDisabled,
    bool? isPinned,
    String? moderationStatus,
    List<XhareCollabEntry>? collabEntries,
    List<XharePostAttachment>? attachments,
    bool? requiresAuth,
    bool? isLongForm,
    String? teaser,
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
    tags: tags ?? this.tags,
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
    isCollab: isCollab,
    collabType: collabType,
    isPinned: isPinned ?? this.isPinned,
    moderationStatus: moderationStatus ?? this.moderationStatus,
    authorCommunityRole: authorCommunityRole,
    collabEntries: collabEntries ?? this.collabEntries,
    attachments: attachments ?? this.attachments,
    requiresAuth: requiresAuth ?? this.requiresAuth,
    isLongForm: isLongForm ?? this.isLongForm,
    teaser: teaser ?? this.teaser,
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
    final collabs = (json['collabEntries'] is List)
        ? (json['collabEntries'] as List)
              .whereType<Map>()
              .map(
                (e) => XhareCollabEntry.fromJson(Map<String, dynamic>.from(e)),
              )
              .toList()
        : <XhareCollabEntry>[];
    final rawTags = (json['tags'] is List)
        ? (json['tags'] as List).map((e) => e.toString()).toList()
        : <String>[];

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
      tags: rawTags,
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
      isCollab: _asBool(json['isCollab']),
      collabType: json['collabType']?.toString(),
      isPinned: _asBool(json['isPinned']),
      moderationStatus: json['moderationStatus']?.toString(),
      authorCommunityRole: json['authorCommunityRole']?.toString(),
      collabEntries: collabs,
      attachments: atts,
      requiresAuth: _asBool(json['requiresAuth']),
      isLongForm: _asBool(json['isLongForm']),
      teaser: json['teaser']?.toString(),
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

const Map<String, ({String avatar, String banner})> _kCommunityPresets = {
  'sl-creators': (
    avatar:
        'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=400&q=80',
    banner:
        'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=1200&q=80',
  ),
  'srilanka-creators': (
    avatar:
        'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=400&q=80',
    banner:
        'https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=1200&q=80',
  ),
  'sinhala-cinema-club': (
    avatar:
        'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=400&q=80',
    banner:
        'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80',
  ),
  'tech-builders-lk': (
    avatar:
        'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=400&q=80',
    banner:
        'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
  ),
};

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
  final int pendingMembersCount;
  final int postCount;
  final int pendingPostsCount;
  final int collabCount;
  final bool allowCollab;
  final String approvalStatus;
  final bool requireRuleAcceptance;
  final bool requirePostApproval;
  final bool joined;
  final String? myRole;
  final String? myMembershipStatus;
  final bool canManage;
  final bool canModerate;
  final String createdAt;

  static bool _isPlaceholder(String? url) {
    final s = (url ?? '').trim();
    return s.isEmpty || s.endsWith('/icon.png') || s.endsWith('/og-image.jpg');
  }

  ({String avatar, String banner}) _presetPair() {
    final direct = _kCommunityPresets[slug] ?? _kCommunityPresets[id];
    if (direct != null) return direct;
    final low = '${category.toLowerCase()} ${slug.toLowerCase()} ${name.toLowerCase()}';
    if (low.contains('film') || low.contains('video') || low.contains('creator')) {
      return _kCommunityPresets['sl-creators']!;
    }
    if (low.contains('movie') || low.contains('cinema')) {
      return _kCommunityPresets['sinhala-cinema-club']!;
    }
    if (low.contains('tech') || low.contains('ai') || low.contains('code')) {
      return _kCommunityPresets['tech-builders-lk']!;
    }
    if (low.contains('music') || low.contains('audio')) {
      return (
        avatar:
            'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=400&q=80',
        banner:
            'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1200&q=80',
      );
    }
    if (low.contains('gam') || low.contains('esport')) {
      return (
        avatar:
            'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=400&q=80',
        banner:
            'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1200&q=80',
      );
    }
    return _kCommunityPresets['sl-creators']!;
  }

  String get effectiveAvatarUrl {
    if (!_isPlaceholder(avatarUrl)) return avatarUrl!;
    return _presetPair().avatar;
  }

  String get effectiveBannerUrl {
    if (!_isPlaceholder(bannerUrl)) return bannerUrl;
    return _presetPair().banner;
  }

  String get displayAvatarUrl => effectiveAvatarUrl;

  bool get isModOrAdmin =>
      canModerate || myRole == 'ADMIN' || myRole == 'MODERATOR';

  bool get isAdmin => canManage || myRole == 'ADMIN';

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
    this.pendingMembersCount = 0,
    this.postCount = 0,
    this.pendingPostsCount = 0,
    this.collabCount = 0,
    this.allowCollab = true,
    this.approvalStatus = 'APPROVED',
    this.requireRuleAcceptance = false,
    this.requirePostApproval = false,
    this.joined = false,
    this.myRole,
    this.myMembershipStatus,
    this.canManage = false,
    this.canModerate = false,
    this.createdAt = '',
  });

  factory XhareCommunity.fromJson(Map<String, dynamic> json) {
    final rawRules = json['rules'] is List
        ? (json['rules'] as List).map((e) => e.toString()).toList()
        : <String>[];
    final bannerRaw = (json['bannerUrl'] ?? json['banner_url'])?.toString();
    final avatarRaw = (json['avatarUrl'] ?? json['avatar_url'])?.toString();
    return XhareCommunity(
      id: (json['id'] ?? '').toString(),
      slug: (json['slug'] ?? '').toString(),
      name: (json['name'] ?? 'Community').toString(),
      tagline: (json['tagline'] ?? '').toString(),
      description: (json['description'] ?? '').toString(),
      category: (json['category'] ?? 'General').toString(),
      privacy: (json['privacy'] ?? 'PUBLIC').toString(),
      bannerUrl: (bannerRaw != null && !bannerRaw.endsWith('/og-image.jpg'))
          ? AppConfig.resolveMediaUrl(bannerRaw)
          : '',
      avatarUrl: (avatarRaw != null &&
              avatarRaw.trim().isNotEmpty &&
              !avatarRaw.endsWith('/icon.png'))
          ? AppConfig.resolveMediaUrl(avatarRaw)
          : null,
      rules: rawRules,
      creatorId: (json['creatorId'] ?? '').toString(),
      creatorUsername: (json['creatorUsername'] ?? '').toString(),
      memberCount: _asInt(json['memberCount'], 1),
      pendingMembersCount: _asInt(json['pendingMembersCount']),
      postCount: _asInt(json['postCount']),
      pendingPostsCount: _asInt(json['pendingPostsCount']),
      collabCount: _asInt(json['collabCount']),
      allowCollab: json['allowCollab'] == null ? true : _asBool(json['allowCollab']),
      approvalStatus: (json['approvalStatus'] ?? 'APPROVED').toString(),
      requireRuleAcceptance: _asBool(json['requireRuleAcceptance']),
      requirePostApproval: _asBool(json['requirePostApproval']),
      joined: _asBool(json['joined']),
      myRole: json['myRole']?.toString(),
      myMembershipStatus: json['myMembershipStatus']?.toString(),
      canManage: _asBool(json['canManage']),
      canModerate: _asBool(json['canModerate']),
      createdAt: (json['createdAt'] ?? '').toString(),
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
    final preview = (json['lastMessagePreview'] ?? last?['previewText'] ?? last?['body'] ?? 'Start a conversation')
        .toString();
    return XhareConversation(
      id: (json['id'] ?? '').toString(),
      peer: peerAuthor,
      lastMessageBody: preview.isNotEmpty ? preview : 'Start a conversation',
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

class XhareChatSharedCard {
  final String kind; // video | post | game | music | live | community | profile
  final String id;
  final String url;
  final String title;
  final String subtitle;
  final String thumbUrl;
  final String avatarUrl;
  final int durationMs;
  final String badge;
  final Map<String, dynamic> meta;

  const XhareChatSharedCard({
    required this.kind,
    required this.id,
    required this.url,
    required this.title,
    this.subtitle = '',
    this.thumbUrl = '',
    this.avatarUrl = '',
    this.durationMs = 0,
    this.badge = '',
    this.meta = const {},
  });

  factory XhareChatSharedCard.fromJson(Map<String, dynamic> json) =>
      XhareChatSharedCard(
        kind: (json['kind'] ?? 'video').toString().toLowerCase(),
        id: (json['id'] ?? '').toString(),
        url: AppConfig.normalizeXhareUrl(json['url']?.toString()),
        title: (json['title'] ?? '').toString(),
        subtitle: (json['subtitle'] ?? '').toString(),
        thumbUrl: json['thumbUrl'] != null && json['thumbUrl'].toString().isNotEmpty
            ? AppConfig.resolveMediaUrl(json['thumbUrl'].toString())
            : '',
        avatarUrl: json['avatarUrl'] != null && json['avatarUrl'].toString().isNotEmpty
            ? AppConfig.resolveMediaUrl(json['avatarUrl'].toString())
            : '',
        durationMs: _asInt(json['durationMs']),
        badge: (json['badge'] ?? '').toString(),
        meta: json['meta'] is Map
            ? Map<String, dynamic>.from(json['meta'] as Map)
            : const {},
      );

  Map<String, dynamic> toJson() => {
        'kind': kind,
        'id': id,
        'url': url,
        'title': title,
        if (subtitle.isNotEmpty) 'subtitle': subtitle,
        if (thumbUrl.isNotEmpty) 'thumbUrl': thumbUrl,
        if (avatarUrl.isNotEmpty) 'avatarUrl': avatarUrl,
        if (durationMs > 0) 'durationMs': durationMs,
        if (badge.isNotEmpty) 'badge': badge,
        if (meta.isNotEmpty) 'meta': meta,
      };
}

class XhareMessageReaction {
  final String emoji;
  final int count;
  final List<String> userIds;

  const XhareMessageReaction({
    required this.emoji,
    required this.count,
    required this.userIds,
  });

  factory XhareMessageReaction.fromJson(Map<String, dynamic> json) {
    final ids = (json['userIds'] is List)
        ? (json['userIds'] as List).map((e) => e.toString()).toList()
        : const <String>[];
    final cnt = _asInt(json['count']);
    return XhareMessageReaction(
      emoji: (json['emoji'] ?? '❤️').toString(),
      count: cnt > 0 ? cnt : ids.length,
      userIds: ids,
    );
  }
}

class XhareReplyPreview {
  final String id;
  final String senderId;
  final String senderName;
  final String senderUsername;
  final String body;
  final String? sharedCardKind;
  final String? sharedCardTitle;

  const XhareReplyPreview({
    required this.id,
    required this.senderId,
    required this.senderName,
    required this.senderUsername,
    required this.body,
    this.sharedCardKind,
    this.sharedCardTitle,
  });

  factory XhareReplyPreview.fromJson(Map<String, dynamic> json) =>
      XhareReplyPreview(
        id: (json['id'] ?? '').toString(),
        senderId: (json['senderId'] ?? '').toString(),
        senderName: (json['senderName'] ?? json['senderUsername'] ?? 'User').toString(),
        senderUsername: (json['senderUsername'] ?? 'user').toString(),
        body: (json['body'] ?? '').toString(),
        sharedCardKind: json['sharedCardKind']?.toString(),
        sharedCardTitle: json['sharedCardTitle']?.toString(),
      );
}

class XhareChatAttachment {
  final String id;
  final String type; // image | audio
  final String url;
  final String key;
  final String mimeType;
  final int sizeBytes;
  final int width;
  final int height;
  final int durationMs;

  const XhareChatAttachment({
    this.id = '',
    required this.type,
    required this.url,
    this.key = '',
    this.mimeType = '',
    this.sizeBytes = 0,
    this.width = 0,
    this.height = 0,
    this.durationMs = 0,
  });

  bool get isImage => type.toLowerCase() == 'image';
  bool get isAudio => type.toLowerCase() == 'audio';

  factory XhareChatAttachment.fromJson(Map<String, dynamic> json) =>
      XhareChatAttachment(
        id: (json['id'] ?? '').toString(),
        type: (json['type'] ?? 'image').toString().toLowerCase() == 'audio'
            ? 'audio'
            : 'image',
        url: AppConfig.resolveMediaUrl((json['url'] ?? '').toString()),
        key: (json['key'] ?? '').toString(),
        mimeType: (json['mimeType'] ?? json['mime_type'] ?? '').toString(),
        sizeBytes: _asInt(json['sizeBytes'] ?? json['size_bytes']),
        width: _asInt(json['width']),
        height: _asInt(json['height']),
        durationMs: _asInt(json['durationMs'] ?? json['duration_ms']),
      );

  Map<String, dynamic> toJson() => {
        'type': type,
        'url': url,
        if (key.isNotEmpty) 'key': key,
        if (mimeType.isNotEmpty) 'mimeType': mimeType,
        if (sizeBytes > 0) 'sizeBytes': sizeBytes,
        if (width > 0) 'width': width,
        if (height > 0) 'height': height,
        if (durationMs > 0) 'durationMs': durationMs,
      };
}

class XhareMessage {
  final String id;
  final String conversationId;
  final String senderId;
  final String body;
  final String? cleanBody;
  final String type;
  final String createdAt;
  final XhareAuthor? sender;
  final String? replyToId;
  final XhareReplyPreview? replyTo;
  final XhareChatSharedCard? sharedCard;
  final List<XhareChatAttachment> attachments;
  final List<XhareMessageReaction> reactions;

  const XhareMessage({
    required this.id,
    required this.conversationId,
    required this.senderId,
    required this.body,
    this.cleanBody,
    this.type = 'TEXT',
    required this.createdAt,
    this.sender,
    this.replyToId,
    this.replyTo,
    this.sharedCard,
    this.attachments = const [],
    this.reactions = const [],
  });

  XhareChatAttachment? get imageAttachment {
    for (final a in attachments) {
      if (a.isImage && a.url.isNotEmpty) return a;
    }
    return null;
  }

  XhareChatAttachment? get audioAttachment {
    for (final a in attachments) {
      if (a.isAudio && a.url.isNotEmpty) return a;
    }
    return null;
  }

  XhareMessage copyWith({
    List<XhareMessageReaction>? reactions,
  }) =>
      XhareMessage(
        id: id,
        conversationId: conversationId,
        senderId: senderId,
        body: body,
        cleanBody: cleanBody,
        type: type,
        createdAt: createdAt,
        sender: sender,
        replyToId: replyToId,
        replyTo: replyTo,
        sharedCard: sharedCard,
        attachments: attachments,
        reactions: reactions ?? this.reactions,
      );

  factory XhareMessage.fromJson(Map<String, dynamic> json) {
    final rawCard = json['sharedCard'] ?? json['shared_card'];
    final rawReply = json['replyTo'];
    final rawAttachments = json['attachments'];
    final rawReactions = json['reactions'];
    return XhareMessage(
      id: (json['id'] ?? '').toString(),
      conversationId: (json['conversationId'] ?? '').toString(),
      senderId: (json['senderId'] ?? '').toString(),
      body: (json['body'] ?? '').toString(),
      cleanBody: json['cleanBody'] is String ? json['cleanBody'] as String : null,
      type: (json['type'] ?? 'TEXT').toString(),
      createdAt: (json['createdAt'] ?? DateTime.now().toIso8601String()).toString(),
      sender: json['sender'] is Map
          ? XhareAuthor.fromJson(Map<String, dynamic>.from(json['sender'] as Map))
          : null,
      replyToId: (json['replyToId'] ?? json['reply_to_id'])?.toString(),
      replyTo: rawReply is Map
          ? XhareReplyPreview.fromJson(Map<String, dynamic>.from(rawReply))
          : null,
      sharedCard: rawCard is Map && (rawCard['url'] ?? '').toString().isNotEmpty
          ? XhareChatSharedCard.fromJson(Map<String, dynamic>.from(rawCard))
          : null,
      attachments: rawAttachments is List
          ? rawAttachments
              .whereType<Map>()
              .map((e) => XhareChatAttachment.fromJson(Map<String, dynamic>.from(e)))
              .where((a) => a.url.isNotEmpty)
              .toList()
          : const [],
      reactions: rawReactions is List
          ? rawReactions
              .whereType<Map>()
              .map((e) => XhareMessageReaction.fromJson(Map<String, dynamic>.from(e)))
              .toList()
          : const [],
    );
  }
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
