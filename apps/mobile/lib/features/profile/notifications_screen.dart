import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import 'public_profile_screen.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  final _repo = XhareRepository.instance;
  List<XhareNotificationItem> _items = [];
  bool _loading = true;
  bool _marking = false;
  String _filter = 'all';

  static const List<(String, String)> _filters = [
    ('all', 'notifications.all'),
    ('likes', 'notifications.likes'),
    ('comments', 'notifications.comments'),
    ('mentions', 'notifications.mentions'),
    ('followers', 'notifications.followers'),
    ('system', 'notifications.system'),
  ];

  bool _matchesFilter(XhareNotificationItem item) {
    final type = item.type.toUpperCase();
    return switch (_filter) {
      'likes' => type.contains('LIKE'),
      'comments' => type.contains('COMMENT') || type.contains('REPLY'),
      'mentions' => type.contains('MENTION') || type.contains('TAG'),
      'followers' => type.contains('FOLLOW'),
      'system' => type.contains('SYSTEM') || type.contains('SECURITY') || type.contains('ANNOUNCE'),
      _ => true,
    };
  }

  int get _unread => _items.where((n) => !n.read).length;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (mounted) setState(() => _loading = true);
    try {
      final list = await _repo.fetchNotifications();
      if (mounted) {
        setState(() {
          _items = list;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _markAllRead() async {
    if (_marking || _unread == 0) return;
    setState(() => _marking = true);
    try {
      await _repo.markAllNotificationsRead();
      if (mounted) {
        XhareStateScope.of(context).clearUnreadNotifications();
        setState(() {
          _items = _items
              .map((n) => XhareNotificationItem(
                    id: n.id,
                    type: n.type,
                    title: n.title,
                    body: n.body,
                    read: true,
                    createdAt: n.createdAt,
                    actor: n.actor,
                  ))
              .toList();
        });
      }
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _marking = false);
    }
  }

  void _openItem(XhareNotificationItem n) {
    final actor = n.actor;
    if (actor == null) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => PublicProfileScreen(
          usernameOrId: actor.username.isNotEmpty ? actor.username : actor.id,
          initialAuthor: actor,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final visible = _items.where(_matchesFilter).toList();
    final labelKey = _filters
        .firstWhere((f) => f.$1 == _filter, orElse: () => ('all', 'notifications.all'))
        .$2;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Row(
          children: [
            Text(context.l10n.t('notifications.title'), style: const TextStyle(fontWeight: FontWeight.w800)),
            if (_unread > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
                decoration: BoxDecoration(
                  color: XhareColors.primary,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text('$_unread',
                    style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: Colors.white)),
              ),
            ],
          ],
        ),
        actions: [
          if (_unread > 0)
            TextButton(
              onPressed: _marking ? null : _markAllRead,
              child: Text(context.l10n.t('notifications.markAllRead'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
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
                            label: Text(context.l10n.t(filter.$2), style: const TextStyle(fontSize: 12)),
                            selected: _filter == filter.$1,
                            selectedColor: XhareColors.primary.withValues(alpha: 0.26),
                            onSelected: (_) => setState(() => _filter = filter.$1),
                          ),
                        ),
                    ],
                  ),
                ),
                Expanded(
                  child: RefreshIndicator(
                    onRefresh: _load,
                    child: visible.isEmpty
                        ? ListView(
                            children: [
                              const SizedBox(height: 100),
                              Center(
                                child: Text(
                                  _items.isEmpty
                                      ? context.l10n.t('notifications.emptyAll')
                                      : context.l10n.t('notifications.emptyFilter', args: {
                                          'filter': context.l10n.t(labelKey).toLowerCase(),
                                        }),
                                  style: TextStyle(color: context.palette.textMuted),
                                ),
                              ),
                            ],
                          )
                        : ListView.separated(
                            itemCount: visible.length,
                            separatorBuilder: (_, _) => const Divider(height: 1),
                            itemBuilder: (_, i) {
                              final n = visible[i];
                              return ListTile(
                                onTap: n.actor == null ? null : () => _openItem(n),
                                leading: n.actor != null
                                    ? XhareAvatar(
                                        imageUrl: n.actor!.avatarUrl,
                                        name: n.actor!.displayName,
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
                                        n.title,
                                        style: TextStyle(
                                          fontWeight: n.read ? FontWeight.w600 : FontWeight.w800,
                                          fontSize: 13.5,
                                        ),
                                      ),
                                    ),
                                    if (!n.read)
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
                                subtitle: Text(n.body, style: const TextStyle(fontSize: 13)),
                                trailing: Text(formatRelativeTime(n.createdAt),
                                    style: TextStyle(fontSize: 11, color: context.palette.textMuted)),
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
