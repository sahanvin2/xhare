import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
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
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Row(
          children: [
            const Text('Notifications', style: TextStyle(fontWeight: FontWeight.w800)),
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
              child: const Text('Mark all read', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
            ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: _items.isEmpty
                  ? ListView(
                      children: const [
                        SizedBox(height: 120),
                        Center(
                          child: Text('You are all caught up.',
                              style: TextStyle(color: XhareColors.darkTextMuted)),
                        ),
                      ],
                    )
                  : ListView.separated(
                      itemCount: _items.length,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (_, i) {
                        final n = _items[i];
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
                              style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted)),
                        );
                      },
                    ),
            ),
    );
  }
}