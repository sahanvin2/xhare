import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../core/socket/socket_service.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../live/live_streams_screen.dart';
import '../messages/messages_screen.dart';
import '../posts/post_detail_screen.dart';
import '../studio/studio_screen.dart';
import '../videos/video_watch_screen.dart';
import 'help_wallet_screens.dart';
import 'public_profile_screen.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  static const int _pageSize = 40;

  static const List<(String, String)> _filters = [
    ('all', 'notifications.all'),
    ('likes', 'notifications.likes'),
    ('comments', 'notifications.comments'),
    ('mentions', 'notifications.mentions'),
    ('followers', 'notifications.followers'),
    ('system', 'notifications.system'),
  ];

  final _repo = XhareRepository.instance;
  final _scrollCtrl = ScrollController();

  List<XhareNotificationItem> _items = [];
  StreamSubscription<Map<String, dynamic>>? _notifSub;
  Timer? _socketDebounce;
  bool _loading = true;
  bool _loadingMore = false;
  bool _marking = false;
  bool _hasMore = false;
  String? _nextCursor;
  String _filter = 'all';

  @override
  void initState() {
    super.initState();
    _scrollCtrl.addListener(_onScroll);
    _notifSub = SocketService.instance.notificationEvents.listen((_) {
      _socketDebounce?.cancel();
      _socketDebounce = Timer(const Duration(milliseconds: 300), () {
        if (mounted) unawaited(_load(showSpinner: false));
      });
    });
    _load();
  }

  @override
  void dispose() {
    _socketDebounce?.cancel();
    _notifSub?.cancel();
    _scrollCtrl.dispose();
    super.dispose();
  }

  bool _matchesFilter(XhareNotificationItem item) {
    final type = item.type.toUpperCase();
    return switch (_filter) {
      'likes' => type == 'LIKE' || type == 'COMMENT_LIKE',
      'comments' => type == 'COMMENT',
      'mentions' => type == 'MENTION',
      'followers' => type == 'FOLLOW' || type == 'NEW_FOLLOWER',
      'system' => !const <String>{
        'LIKE',
        'COMMENT_LIKE',
        'COMMENT',
        'MENTION',
        'FOLLOW',
        'NEW_FOLLOWER',
      }.contains(type),
      _ => true,
    };
  }

  int get _localUnread => _items.where((item) => !item.read).length;

  Future<void> _load({bool showSpinner = true}) async {
    if (showSpinner && mounted) {
      setState(() {
        _loading = true;
        _loadingMore = false;
      });
    }
    try {
      final page = await _repo.fetchNotificationsPage(limit: _pageSize);
      if (!mounted) return;
      final deduped = <String, XhareNotificationItem>{};
      for (final item in page.items) {
        deduped[item.id] = item;
      }
      setState(() {
        _items = deduped.values.toList();
        _nextCursor = page.nextCursor;
        _hasMore = page.hasMore;
        _loading = false;
        _loadingMore = false;
      });
      unawaited(XhareStateScope.of(context).refreshUnreadCount());
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _loadMore() async {
    if (_loadingMore || !_hasMore) return;
    final cursor = _nextCursor;
    if (cursor == null || cursor.isEmpty) return;
    setState(() => _loadingMore = true);
    try {
      final page = await _repo.fetchNotificationsPage(
        cursor: cursor,
        limit: _pageSize,
      );
      if (!mounted) return;
      final seen = _items.map((item) => item.id).toSet();
      final merged = <XhareNotificationItem>[
        ..._items,
        ...page.items.where((item) => !seen.contains(item.id)),
      ];
      setState(() {
        _items = merged;
        _nextCursor = page.nextCursor;
        _hasMore = page.hasMore;
        _loadingMore = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadingMore = false);
      showXhareToast(context, e.toString(), isError: true);
    }
  }

  void _onScroll() {
    if (!_scrollCtrl.hasClients) return;
    if (_scrollCtrl.position.extentAfter < 280) {
      unawaited(_loadMore());
    }
  }

  String? _text(dynamic value) {
    final text = value?.toString().trim() ?? '';
    return text.isEmpty ? null : text;
  }

  void _applyRead(String id, bool read) {
    setState(() {
      _items = _items
          .map((item) => item.id == id ? item.copyWith(read: read) : item)
          .toList();
    });
  }

  Future<void> _openItem(XhareNotificationItem item) async {
    final state = XhareStateScope.of(context);
    if (!item.read) {
      _applyRead(item.id, true);
      state.decrementUnreadNotifications();
      try {
        await _repo.markNotificationRead(item.id);
        if (mounted) _applyRead(item.id, true);
      } catch (_) {
        if (!mounted) return;
        _applyRead(item.id, false);
        state.incrementUnreadNotifications();
        showXhareToast(
          context,
          'Could not mark notification as read.',
          isError: true,
        );
      }
    }
    if (!mounted) return;
    await _navigate(item);
  }

  Future<void> _navigate(XhareNotificationItem item) async {
    final data = item.data;
    final type = item.type.toUpperCase();
    final targetType = (item.targetType ?? '').toUpperCase();
    final targetId = _text(item.targetId);
    final videoId = _text(data['videoId']);
    final postId = _text(data['postId']);
    final conversationId = _text(data['conversationId']);
    final followerId = _text(data['followerId']);
    final targetVideoId = videoId ?? (targetType == 'VIDEO' ? targetId : null);

    switch (targetType) {
      case 'VIDEO':
        if (targetId != null) {
          await _openVideo(targetId);
          return;
        }
        break;
      case 'COMMENT':
        if (targetVideoId != null) {
          await _openVideo(targetVideoId);
          return;
        }
        break;
      case 'WALLET':
      case 'ORDER':
      case 'GIFT':
        _pushScreen(const WalletScreen());
        return;
      case 'CONVERSATION':
      case 'MESSAGE':
        await _openConversation(conversationId ?? targetId);
        return;
      case 'LIVE':
      case 'STREAM':
        _pushScreen(const LiveStreamsScreen());
        return;
      case 'STUDIO':
        _pushScreen(const CreatorStudioScreen());
        return;
      case 'POST':
        {
          final id = postId ?? targetId;
          if (id != null) {
            await _openPost(id);
            return;
          }
          break;
        }
      case 'USER':
      case 'FOLLOWER':
        {
          final id = followerId ?? targetId;
          if (id != null) {
            await _openProfile(id, item.actor);
            return;
          }
          break;
        }
    }

    if (type == 'COMMENT' || type == 'COMMENT_LIKE') {
      if (targetVideoId != null) {
        await _openVideo(targetVideoId);
        return;
      }
    }
    if (targetVideoId != null) {
      await _openVideo(targetVideoId);
      return;
    }
    if (conversationId != null) {
      await _openConversation(conversationId);
      return;
    }
    if (postId != null) {
      await _openPost(postId);
      return;
    }
    if (type == 'FOLLOW' || type == 'NEW_FOLLOWER') {
      final id = followerId ?? targetId;
      if (id != null) {
        await _openProfile(id, item.actor);
        return;
      }
    }
    if (item.actor != null) {
      await _openProfile(
        item.actor!.username.isNotEmpty ? item.actor!.username : item.actor!.id,
        item.actor,
      );
      return;
    }
    _showInfo(item);
  }

  Future<void> _openVideo(String id) async {
    final video = await _repo.fetchVideoById(id);
    if (!mounted) return;
    if (video == null) {
      showXhareToast(
        context,
        'This video is no longer available.',
        isError: true,
      );
      return;
    }
    await Navigator.of(
      context,
    ).push(MaterialPageRoute(builder: (_) => VideoWatchScreen(video: video)));
  }

  Future<void> _openPost(String id) async {
    final post = await _repo.fetchPostById(id);
    if (!mounted) return;
    if (post == null) {
      showXhareToast(
        context,
        'This post is no longer available.',
        isError: true,
      );
      return;
    }
    await Navigator.of(context)
        .push(MaterialPageRoute(builder: (_) => PostDetailScreen(post: post)));
  }

  Future<void> _openProfile(String usernameOrId, XhareAuthor? actor) async {
    if (!mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => PublicProfileScreen(
          usernameOrId: usernameOrId,
          initialAuthor: actor,
        ),
      ),
    );
  }

  Future<void> _openConversation(String? conversationId) async {
    if (conversationId != null && conversationId.isNotEmpty) {
      final me = XhareStateScope.of(context).me;
      if (me != null) {
        try {
          final conversations = await _repo.fetchConversations(me.id);
          if (!mounted) return;
          for (final conversation in conversations) {
            if (conversation.id == conversationId) {
              await Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => DirectChatScreen(conversation: conversation),
                ),
              );
              return;
            }
          }
        } catch (_) {}
      }
    }
    if (!mounted) return;
    _pushScreen(const MessagesScreen());
  }

  void _pushScreen(Widget screen) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => screen));
  }

  void _showInfo(XhareNotificationItem item) {
    showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(item.title),
        content: Text(
          item.body.isEmpty ? 'No further details available.' : item.body,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  Future<void> _markAllRead() async {
    final state = XhareStateScope.of(context);
    if (_marking || (state.unreadNotifications == 0 && _localUnread == 0)) {
      return;
    }
    setState(() => _marking = true);
    try {
      await _repo.markAllNotificationsRead();
      if (!mounted) return;
      state.clearUnreadNotifications();
      setState(() {
        _items = _items.map((item) => item.copyWith(read: true)).toList();
      });
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _marking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = XhareStateScope.of(context);
    final visible = _items.where(_matchesFilter).toList();
    final unreadTotal = state.unreadNotifications > 0
        ? state.unreadNotifications
        : _localUnread;
    final labelKey = _filters
        .firstWhere(
          (filter) => filter.$1 == _filter,
          orElse: () => ('all', 'notifications.all'),
        )
        .$2;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Row(
          children: [
            Text(
              context.l10n.t('notifications.title'),
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
            if (unreadTotal > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
                decoration: BoxDecoration(
                  color: XhareColors.primary,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  '$unreadTotal',
                  style: const TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                    color: Colors.white,
                  ),
                ),
              ),
            ],
          ],
        ),
        actions: [
          if (unreadTotal > 0)
            TextButton(
              onPressed: _marking ? null : _markAllRead,
              child: Text(
                context.l10n.t('notifications.markAllRead'),
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                SizedBox(
                  height: 50,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
                    children: [
                      for (final filter in _filters)
                        Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text(
                              context.l10n.t(filter.$2),
                              style: const TextStyle(fontSize: 12),
                            ),
                            selected: _filter == filter.$1,
                            selectedColor: XhareColors.primary.withValues(
                              alpha: 0.26,
                            ),
                            onSelected: (_) =>
                                setState(() => _filter = filter.$1),
                          ),
                        ),
                    ],
                  ),
                ),
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: () => _load(),
                    child: visible.isEmpty
                        ? ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            children: [
                              const SizedBox(height: 100),
                              Center(
                                child: Text(
                                  _items.isEmpty
                                      ? context.l10n.t('notifications.emptyAll')
                                      : context.l10n.t(
                                          'notifications.emptyFilter',
                                          args: {
                                            'filter': context.l10n
                                                .t(labelKey)
                                                .toLowerCase(),
                                          },
                                        ),
                                  style: TextStyle(
                                    color: context.palette.textMuted,
                                  ),
                                ),
                              ),
                            ],
                          )
                        : ListView.separated(
                            controller: _scrollCtrl,
                            physics: const AlwaysScrollableScrollPhysics(),
                            itemCount: visible.length + (_loadingMore ? 1 : 0),
                            separatorBuilder: (_, _) =>
                                const Divider(height: 1),
                            itemBuilder: (_, index) {
                              if (index >= visible.length) {
                                return const Padding(
                                  padding: EdgeInsets.symmetric(vertical: 16),
                                  child: Center(
                                    child: SizedBox(
                                      width: 20,
                                      height: 20,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                      ),
                                    ),
                                  ),
                                );
                              }
                              final item = visible[index];
                              return _NotificationTile(
                                item: item,
                                onTap: () => unawaited(_openItem(item)),
                              );
                            },
                          ),
                  ),
                ),
              ],
            ),
    );
  }
}

class _NotificationTile extends StatelessWidget {
  final XhareNotificationItem item;
  final VoidCallback onTap;

  const _NotificationTile({required this.item, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return ListTile(
      onTap: onTap,
      leading: item.actor != null
          ? XhareAvatar(
              imageUrl: item.actor!.avatarUrl,
              name: item.actor!.displayName,
              radius: 20,
            )
          : const CircleAvatar(
              backgroundColor: XhareColors.primary,
              child: Icon(XhareIcons.bell, color: Colors.white, size: 17),
            ),
      title: Row(
        children: [
          Expanded(
            child: Text(
              item.title,
              style: TextStyle(
                fontWeight: item.read ? FontWeight.w600 : FontWeight.w800,
                fontSize: 13.5,
              ),
            ),
          ),
          if (!item.read)
            Container(
              width: 7,
              height: 7,
              margin: const EdgeInsets.only(left: 6),
              decoration: const BoxDecoration(
                color: XhareColors.primary,
                shape: BoxShape.circle,
              ),
            ),
        ],
      ),
      subtitle: Text(item.body, style: const TextStyle(fontSize: 13)),
      trailing: Text(
        formatRelativeTime(item.createdAt),
        style: TextStyle(fontSize: 11, color: context.palette.textMuted),
      ),
    );
  }
}
