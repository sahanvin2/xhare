import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'core/config/app_config.dart';
import 'core/socket/socket_service.dart';
import 'core/theme/xhare_theme.dart';
import 'features/messages/messages_screen.dart';
import 'features/shell/xhare_shell.dart';
import 'l10n/app_strings.dart';
import 'models/xhare_models.dart';
import 'services/xhare_repository.dart';
import 'state/app_state.dart';
import 'services/xhare_push_service.dart';
import 'features/profile/notifications_screen.dart';
import 'widgets/xhare_logo_splash.dart';
import 'widgets/xhare_widgets.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // Keep decoded WebP thumbnails hot in memory for instant scroll-back without re-fetching.
  PaintingBinding.instance.imageCache.maximumSize = 350;
  PaintingBinding.instance.imageCache.maximumSizeBytes = 128 << 20;
  runApp(const XhareMobileApp());
}

class XhareMobileApp extends StatefulWidget {
  const XhareMobileApp({super.key, this.initializeAsync = true});

  final bool initializeAsync;

  @override
  State<XhareMobileApp> createState() => _XhareMobileAppState();
}

class _XhareMobileAppState extends State<XhareMobileApp> {
  final _navigatorKey = GlobalKey<NavigatorState>();
  late final XhareAppState _state = XhareAppState(autoFetch: widget.initializeAsync);

  Future<void> _handlePushOpened(Map<String, String> payload) async {
    if (!mounted || !_state.isLoggedIn || _state.me == null) return;
    final nav = _navigatorKey.currentState;
    if (nav == null) return;

    final type = (payload['type'] ?? '').toUpperCase();
    final convId = (payload['conversationId'] ??
            (payload['targetType'] == 'conversation' ? payload['targetId'] : null) ??
            '')
        .trim();

    if (convId.isNotEmpty || type == 'MESSAGE') {
      if (convId.isNotEmpty) {
        // Already viewing this exact conversation? Nothing to push.
        if (SocketService.instance.activeConversationId == convId) return;
        XhareConversation? target;
        try {
          final all = await XhareRepository.instance.fetchConversations(_state.me!.id);
          for (final c in all) {
            if (c.id == convId) {
              target = c;
              break;
            }
          }
        } catch (_) {}
        target ??= XhareConversation(
          id: convId,
          peer: XhareAuthor(
            id: payload['senderId'] ?? '',
            username: payload['senderUsername'] ?? 'user',
            displayName: payload['senderName'] ?? payload['senderUsername'] ?? 'Chat',
            avatarUrl: payload['senderAvatar'] != null && payload['senderAvatar']!.isNotEmpty
                ? AppConfig.resolveMediaUrl(payload['senderAvatar']!)
                : '',
          ),
          lastMessageBody: '',
          lastMessageAt: DateTime.now().toIso8601String(),
          unreadCount: 0,
        );
        if (!mounted) return;
        nav.push(MaterialPageRoute(builder: (_) => DirectChatScreen(conversation: target!)));
        return;
      }
      nav.push(MaterialPageRoute(builder: (_) => const MessagesScreen()));
      return;
    }

    nav.push(MaterialPageRoute(builder: (_) => const NotificationsScreen()));
  }

  @override
  void initState() {
    super.initState();
    XharePushService.instance.onNotificationOpened = (payload) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        unawaited(_handlePushOpened(payload));
      });
    };
    if (widget.initializeAsync) {
      _state.init();
    }
  }

  @override
  void dispose() {
    XharePushService.instance.onNotificationOpened = null;
    _state.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return XhareStateScope(
      notifier: _state,
      child: AnimatedBuilder(
        animation: _state,
        builder: (context, _) {
          return MaterialApp(
            navigatorKey: _navigatorKey,
            navigatorObservers: [xhareRouteObserver],
            title: 'XHARE',
            debugShowCheckedModeBanner: false,
            locale: _state.locale,
            supportedLocales: AppStrings.supportedLocales,
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            localeResolutionCallback: (locale, supported) {
              if (locale == null) return const Locale('en');
              final code = AppStrings.normalize(locale.languageCode);
              for (final candidate in supported) {
                if (candidate.languageCode == code) return candidate;
              }
              return const Locale('en');
            },
            theme: XhareTheme.light(),
            darkTheme: XhareTheme.dark(),
            themeMode: _state.themeMode,
            home: const XhareSplashOverlay(child: XhareShellScreen()),
          );
        },
      ),
    );
  }
}
