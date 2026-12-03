import 'package:flutter_test/flutter_test.dart';
import 'package:xhare_mobile/core/config/app_config.dart';
import 'package:xhare_mobile/main.dart';
import 'package:xhare_mobile/models/xhare_models.dart';

void main() {
  testWidgets('XhareMobileApp renders top feed tabs and 5-slot bottom dock', (tester) async {
    await tester.pumpWidget(const XhareMobileApp(initializeAsync: false));
    await tester.pump();

    expect(find.text('Following'), findsOneWidget);
    expect(find.text('All'), findsOneWidget);
    expect(find.text('Videos'), findsOneWidget);
    expect(find.text('Posts'), findsOneWidget);
    expect(find.text('Community'), findsOneWidget);

    expect(find.byTooltip('Home'), findsOneWidget);
    expect(find.byTooltip('Discover'), findsOneWidget);
    expect(find.byTooltip('Messages'), findsOneWidget);
    expect(find.byTooltip('Profile'), findsOneWidget);
  });

  test('UnifiedFeedEntry parses API post and Bunny HLS video envelopes', () {
    final postEntry = UnifiedFeedEntry.fromJson({
      'contentKey': 'post:p1',
      'itemType': 'ARTICLE',
      'post': {
        'id': 'p1',
        'authorId': 'u1',
        'title': 'Hardened Xhare Post',
        'body': '<p>Hello Xhare</p>',
        'category': 'Technology',
        'likeCount': 12,
        'author': {
          'id': 'u1',
          'username': 'sahan',
          'displayName': 'Sahan Nawarathne',
          'verified': true,
        },
      },
    });
    expect(postEntry.post?.title, 'Hardened Xhare Post');
    expect(postEntry.post?.likeCount, 12);
    expect(postEntry.post?.author.verified, isTrue);

    final videoEntry = UnifiedFeedEntry.fromJson({
      'contentKey': 'video:v1',
      'itemType': 'VIDEO',
      'liked': true,
      'video': {
        'id': 'v1',
        'authorId': 'u1',
        'kind': 'SHORT',
        'title': 'Bunny HLS Reel',
        'assets': [
          {'type': 'hls', 'url': 'https://vz-06af7a96-1ff.b-cdn.net/abc/playlist.m3u8'},
        ],
        'stats': {'viewCount': 500, 'likeCount': 25},
        'author': {'id': 'u1', 'username': 'vindula', 'displayName': 'Vindula'},
      },
    });
    expect(
      videoEntry.video?.videoUrl,
      '${AppConfig.apiBaseUrl}/media/bunny?path=abc%2Fplaylist.m3u8',
    );
    expect(
      AppConfig.resolveMediaUrl('https://vz-06af7a96-1ff.b-cdn.net/abc/thumbnail.jpg'),
      '${AppConfig.apiBaseUrl}/media/image?url=${Uri.encodeComponent('https://vz-06af7a96-1ff.b-cdn.net/abc/thumbnail.jpg')}&w=720',
    );
    expect(
      AppConfig.resolveMediaUrl('/icon.png'),
      'asset:assets/images/icon.png',
    );
    expect(videoEntry.video?.liked, isTrue);
    expect(videoEntry.video?.viewCount, 500);

    final comm = XhareCommunity.fromJson({
      'id': 'c1',
      'slug': 'sinhala-cinema-club',
      'name': 'Sinhala Cinema',
      'memberCount': 42,
      'joined': true,
      'rules': ['Be kind', 'Credit creators'],
    });
    expect(comm.slug, 'sinhala-cinema-club');
    expect(comm.memberCount, 42);
    expect(comm.rules.length, 2);

    final conv = XhareConversation.fromJson({
      'id': 'conv1',
      'members': [
        {
          'user': {'id': 'u1', 'username': 'me', 'displayName': 'Me'}
        },
        {
          'user': {'id': 'u2', 'username': 'vindula', 'displayName': 'Vindula', 'verified': true}
        },
      ],
      'messages': [
        {'body': 'Hello!', 'createdAt': '2026-11-27T00:00:00Z'},
      ],
      'unreadCount': 1,
    }, 'u1');
    expect(conv.peer.username, 'vindula');
    expect(conv.unreadCount, 1);
  });

  test('XharePost parses long-form gate fields and legacy payloads', () {
    final gated = XharePost.fromJson({
      'id': 'p-long',
      'authorId': 'u1',
      'title': 'Gated Long Article',
      'body': '<p>Short teaser only.</p>',
      'category': 'Technology',
      'requiresAuth': true,
      'isLongForm': true,
      'teaser': 'Short teaser only.',
    });
    expect(gated.requiresAuth, isTrue);
    expect(gated.isLongForm, isTrue);
    expect(gated.teaser, 'Short teaser only.');
    expect(gated.attachments, isEmpty);

    final legacy = XharePost.fromJson({
      'id': 'p-short',
      'authorId': 'u1',
      'title': 'Legacy Post',
      'body': 'Public short post',
      'category': 'General',
    });
    expect(legacy.requiresAuth, isFalse);
    expect(legacy.isLongForm, isFalse);
    expect(legacy.teaser, isNull);

    final envelope = <String, dynamic>{
      'post': {
        'id': 'p-nested',
        'authorId': 'u1',
        'title': 'Nested Post',
        'body': 'Hello',
        'requiresAuth': false,
        'isLongForm': true,
      },
      'related': <dynamic>[],
    };
    final nested = XharePost.fromJson(
      Map<String, dynamic>.from(envelope['post'] as Map),
    );
    expect(nested.id, 'p-nested');
    expect(nested.isLongForm, isTrue);
    expect(nested.requiresAuth, isFalse);
  });
}
