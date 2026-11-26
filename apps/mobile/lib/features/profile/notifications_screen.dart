import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  final _repo = XhareRepository.instance;
  List<XhareNotificationItem> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await _repo.fetchNotifications();
      await _repo.markAllNotificationsRead();
      if (mounted) {
        XhareStateScope.of(context).clearUnreadNotifications();
        setState(() {
          _items = list;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text('Notifications', style: TextStyle(fontWeight: FontWeight.w800)),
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
                          title: Text(n.title,
                              style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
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
