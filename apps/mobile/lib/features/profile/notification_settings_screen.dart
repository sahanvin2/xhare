import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_push_service.dart';
import '../../widgets/xhare_widgets.dart';

class NotificationSettingsScreen extends StatefulWidget {
  final bool embedded;

  const NotificationSettingsScreen({super.key, this.embedded = false});

  @override
  State<NotificationSettingsScreen> createState() =>
      _NotificationSettingsScreenState();
}

class _NotificationSettingsScreenState
    extends State<NotificationSettingsScreen> {
  static const _defaults = <String, bool>{
    'likes': true,
    'comments': true,
    'mentions': true,
    'newFollowers': true,
    'messages': true,
    'live': true,
    'promotions': true,
    'system': true,
    'emailDigest': true,
  };

  static const _interactionRows = <(String, String, String)>[
    ('likes', 'Likes', 'When someone likes your videos or comments.'),
    (
      'comments',
      'Comments',
      'When someone comments on your videos or replies to you.',
    ),
    (
      'mentions',
      'Mentions & tags',
      'When someone mentions you in a caption or comment.',
    ),
    (
      'newFollowers',
      'New followers',
      'When someone starts following your profile.',
    ),
    ('messages', 'Direct messages', 'When someone sends you a message.'),
    (
      'live',
      'LIVE notifications',
      'When creators you follow start a live stream.',
    ),
  ];

  static const _systemRows = <(String, String, String)>[
    (
      'system',
      'Account & security alerts',
      'Important alerts about your login, password, or security.',
    ),
    (
      'promotions',
      'Product announcements',
      'New features, creator updates, and tips.',
    ),
    ('emailDigest', 'Email digest', 'Receive activity digests via Xhare Mail.'),
  ];

  final _repo = XhareRepository.instance;
  final Map<String, bool> _prefs = {..._defaults};
  bool _loading = true;
  bool _saving = false;
  String? _error;
  Map<String, dynamic> _pushStatus = {};

  @override
  void initState() {
    super.initState();
    _load();
    _loadPushStatus();
  }

  Future<void> _loadPushStatus() async {
    final status = await XharePushService.instance.status();
    if (mounted) setState(() => _pushStatus = status);
  }

  Future<void> _enablePush() async {
    await XharePushService.instance.sync(requestPermission: true);
    await _loadPushStatus();
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final res = await _repo.fetchNotificationPreferences();
      if (!mounted) return;
      setState(() {
        for (final key in _defaults.keys) {
          final value = res[key];
          _prefs[key] = value is bool ? value : _defaults[key]!;
        }
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  Future<void> _save() async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    final payload = <String, dynamic>{
      for (final key in _defaults.keys) key: _prefs[key] == true,
    };
    try {
      await _repo.updateNotificationPreferences(payload);
      if (mounted) showXhareToast(context, 'Notification preferences saved');
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
        showXhareToast(context, e.toString(), isError: true);
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final body = _loading
        ? const Center(child: CircularProgressIndicator())
        : RefreshIndicator(
            onRefresh: _load,
            child: ListView(
              padding: EdgeInsets.fromLTRB(
                14,
                12,
                14,
                widget.embedded ? 48 : 24,
              ),
              children: [
                if (_error != null) ...[
                  _ErrorBanner(message: _error!, onRetry: _load),
                  const SizedBox(height: 12),
                ],
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: context.palette.surface1,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: context.palette.border),
                    boxShadow: [
                      BoxShadow(
                        color: context.palette.shadow,
                        blurRadius: 10,
                        offset: const Offset(0, 4),
                      ),
                    ],
                  ),
                  child: Text(
                    'Choose which activities alert you across XHARE. You can change your preferences at any time.',
                    style: TextStyle(
                      fontSize: 12.5,
                      color: context.palette.textMuted,
                      height: 1.4,
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                const _SectionLabel('PHONE NOTIFICATIONS'),
                _PrefCard(
                  children: [
                    ListTile(
                      leading: Icon(
                        XhareIcons.bell,
                        size: 18,
                        color: context.palette.textMuted,
                      ),
                      title: Text(
                        _pushStatus['configured'] == true && _pushStatus['permissionGranted'] == true ? 'Phone notifications enabled' : 'Enable phone notifications',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                      subtitle: Text(
                        _pushStatus['configured'] != true
                          ? 'Phone notifications are not available in this build. Your in-app notifications still work.'
                          : 'Receive messages and creator updates. If permission is blocked, allow notifications in Android Settings.',
                        style: TextStyle(
                          fontSize: 11.5,
                          color: context.palette.textMuted,
                        ),
                      ),
                      enabled: _pushStatus['configured'] == true,
                      onTap: _enablePush,
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                const _SectionLabel('SOCIAL INTERACTIONS'),
                _PrefCard(children: _rows(_interactionRows)),
                const SizedBox(height: 16),
                const _SectionLabel('SYSTEM & EMAIL'),
                _PrefCard(children: _rows(_systemRows)),
                const SizedBox(height: 18),
                FilledButton.icon(
                  onPressed: _saving ? null : _save,
                  style: FilledButton.styleFrom(
                    shape: const StadiumBorder(),
                    padding: const EdgeInsets.symmetric(vertical: 13),
                  ),
                  icon: _saving
                      ? const SizedBox(
                          width: 15,
                          height: 15,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(XhareIcons.check, size: 15),
                  label: Text(
                    _saving ? 'Saving...' : 'Save notification preferences',
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                ),
              ],
            ),
          );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text(
          'Notification Preferences',
          style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17),
        ),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(XhareIcons.refresh, size: 17),
            onPressed: _load,
          ),
        ],
      ),
      body: body,
    );
  }

  List<Widget> _rows(List<(String, String, String)> rows) {
    final children = <Widget>[];
    for (var i = 0; i < rows.length; i++) {
      final row = rows[i];
      children.add(
        SwitchListTile(
          value: _prefs[row.$1] == true,
          title: Text(
            row.$2,
            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
          ),
          subtitle: Text(
            row.$3,
            style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
          ),
          onChanged: (v) => setState(() => _prefs[row.$1] = v),
        ),
      );
      if (i < rows.length - 1) {
        children.add(Divider(height: 1, color: context.palette.border));
      }
    }
    return children;
  }
}

class _SectionLabel extends StatelessWidget {
  final String text;
  const _SectionLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w900,
          color: context.palette.textMuted,
          letterSpacing: 0.6,
        ),
      ),
    );
  }
}

class _PrefCard extends StatelessWidget {
  final List<Widget> children;
  const _PrefCard({required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: context.palette.surface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.palette.border),
        boxShadow: [
          BoxShadow(
            color: context.palette.shadow,
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(children: children),
    );
  }
}

class _ErrorBanner extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;
  const _ErrorBanner({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: XhareColors.danger.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: XhareColors.danger.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          const Icon(
            XhareIcons.exclamation,
            size: 16,
            color: XhareColors.danger,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12, color: context.palette.text),
            ),
          ),
          TextButton(
            onPressed: onRetry,
            child: const Text('Retry', style: TextStyle(fontSize: 12)),
          ),
        ],
      ),
    );
  }
}
