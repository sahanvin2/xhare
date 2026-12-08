import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../services/xhare_native_bridge.dart';
import '../../services/xhare_offline_downloads.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_onboarding_tour.dart';
import '../../widgets/xhare_widgets.dart';
import '../create/create_sheet.dart';
import '../discover/discover_screen.dart';
import '../feed/home_hub_screen.dart';
import '../messages/messages_screen.dart';
import '../music/music_hub_screen.dart';
import '../profile/notifications_screen.dart';
import '../profile/offline_downloads_screen.dart';
import '../profile/profile_screen.dart';

/// Root XHARE mobile scaffold with compact TopBar (Logo + Notifications + Search)
/// and the signature rounded-top 5-slot dock featuring Flaticon UIcons and the gradient `+`.
class XhareShellScreen extends StatefulWidget {
  const XhareShellScreen({super.key});

  @override
  State<XhareShellScreen> createState() => _XhareShellScreenState();
}

class _XhareShellScreenState extends State<XhareShellScreen> {
  int _tabIndex = 0; // 0 Home, 1 Discover, 2 Messages, 3 Profile
  String? _promptedOnboardingForUserId;
  final ValueNotifier<HomeSection> _homeSectionCtrl = ValueNotifier<HomeSection>(HomeSection.all);
  final GlobalKey _tourHomeKey = GlobalKey(debugLabel: 'tour-home');
  final GlobalKey _tourDiscoverKey = GlobalKey(debugLabel: 'tour-discover');
  final GlobalKey _tourCreateKey = GlobalKey(debugLabel: 'tour-create');
  final GlobalKey _tourMessagesKey = GlobalKey(debugLabel: 'tour-messages');
  final GlobalKey _tourSearchKey = GlobalKey(debugLabel: 'tour-search');
  final GlobalKey _tourProfileKey = GlobalKey(debugLabel: 'tour-profile');
  bool _showTour = false;
  Timer? _tourTimer;

  @override
  void initState() {
    super.initState();
    XhareRepository.instance.navigateToVideosTick.addListener(_onNavigateToVideos);
    xhareOnboardingReplayTick.addListener(_onReplayTour);
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      unawaited(XhareOfflineDownloadManager.instance.ensureLoaded());
    }
    _tourTimer = Timer(const Duration(milliseconds: 1400), () async {
      if (!mounted) return;
      final show = await XhareOnboardingTourOverlay.shouldShow(context);
      if (mounted && show && (ModalRoute.of(context)?.isCurrent ?? true)) {
        setState(() => _showTour = true);
      }
    });
  }

  void _onReplayTour() {
    if (!mounted) return;
    Navigator.of(context).popUntil((route) => route.isFirst);
    setState(() {
      _tabIndex = 0;
      _showTour = true;
    });
  }

  List<XhareTourStep> _buildTourSteps() => [
        XhareTourStep(
          id: 'mobile-home',
          targetKey: _tourHomeKey,
          icon: XhareIcons.home,
          area: 'Home Feed',
          message:
              'Hey! Welcome to XHARE 👋 Watch short reels and full videos here with Sinhala/English audio switching, AI subtitles, and double-tap to like.',
          preferAbove: true,
        ),
        XhareTourStep(
          id: 'mobile-discover',
          targetKey: _tourDiscoverKey,
          icon: XhareIcons.compass,
          area: 'Discover Everything',
          message:
              'Tap Discover to explore 9 Arcade Mini-Games, Music, LIVE rooms, Communities, and Posts in one place.',
          preferAbove: true,
        ),
        XhareTourStep(
          id: 'mobile-create',
          targetKey: _tourCreateKey,
          icon: XhareIcons.plus,
          area: 'Create & Upload',
          message:
              'Tap this pink + button anytime to upload videos, publish posts/articles, or share music tracks!',
          preferAbove: true,
        ),
        XhareTourStep(
          id: 'mobile-messages',
          targetKey: _tourMessagesKey,
          icon: XhareIcons.comments,
          area: 'Direct Messages',
          message:
              'Chat 1-on-1 in real time with creators and friends right inside Messages.',
          preferAbove: true,
        ),
        XhareTourStep(
          id: 'mobile-search',
          targetKey: _tourSearchKey,
          icon: XhareIcons.search,
          area: 'Quick Search',
          message:
              'Use this button anytime to search creators, videos, communities, and songs.',
          preferAbove: false,
        ),
        XhareTourStep(
          id: 'mobile-profile',
          targetKey: _tourProfileKey,
          icon: XhareIcons.user,
          area: 'Profile & Settings',
          message:
              'Sign in, open Creator Studio, switch themes/languages, or replay this guide anytime from your Profile. Enjoy XHARE!',
          preferAbove: true,
        ),
      ];

  void _onNavigateToVideos() {
    if (!mounted) return;
    Navigator.of(context).popUntil((route) => route.isFirst);
    _homeSectionCtrl.value = HomeSection.videos;
    setState(() => _tabIndex = 0);
    XhareTelemetryService.instance.trackPage('/mobile/home');
  }

  @override
  void dispose() {
    _tourTimer?.cancel();
    xhareOnboardingReplayTick.removeListener(_onReplayTour);
    XhareRepository.instance.navigateToVideosTick.removeListener(_onNavigateToVideos);
    _homeSectionCtrl.dispose();
    super.dispose();
  }

  static const _tabPaths = [
    '/mobile/home',
    '/mobile/discover',
    '/mobile/messages',
    '/mobile/profile',
  ];

  void _maybePromptOnboarding(XhareAppState appState) {
    final me = appState.me;
    if (me == null) {
      _promptedOnboardingForUserId = null;
      return;
    }
    if (appState.needsProfileOnboarding && _promptedOnboardingForUserId != me.id) {
      _promptedOnboardingForUserId = me.id;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          showXhareCompleteProfileDialog(context);
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final appState = XhareStateScope.of(context);
    final palette = context.palette;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    _maybePromptOnboarding(appState);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: isDark ? Brightness.light : Brightness.dark,
        statusBarBrightness: isDark ? Brightness.dark : Brightness.light,
        systemNavigationBarColor: palette.bg,
        systemNavigationBarIconBrightness: isDark ? Brightness.light : Brightness.dark,
      ),
      child: ValueListenableBuilder<bool>(
        valueListenable: XhareNativeBridge.inPipMode,
        builder: (context, inPip, _) {
          final showDownloadsShortcut =
              !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
          return Stack(
        fit: StackFit.expand,
        children: [
          Scaffold(
        body: SafeArea(
          top: !inPip,
          bottom: false,
          child: Column(
            children: [
              if (!inPip)
                Container(
                  height: 54,
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  child: Row(
                    children: [
                      const XhareBrandLogo(height: 24),
                      const Spacer(),
                      if (showDownloadsShortcut)
                        AnimatedBuilder(
                          animation: XhareOfflineDownloadManager.instance,
                          builder: (ctx, _) {
                            final mgr = XhareOfflineDownloadManager.instance;
                            final savedCount = mgr.items.length;
                            final activeCount = mgr.activeDownloads.length;
                            final badgeCount = activeCount > 0 ? activeCount : savedCount;
                            return IconButton(
                              tooltip: 'Offline Downloads',
                              onPressed: () {
                                XhareVideoPlayerBox.pauseAllPlayers();
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => const OfflineDownloadsScreen(),
                                  ),
                                );
                              },
                              icon: Stack(
                                clipBehavior: Clip.none,
                                children: [
                                  Icon(
                                    XhareIcons.download,
                                    size: 20,
                                    color: activeCount > 0 ? XhareColors.primary : null,
                                  ),
                                  if (badgeCount > 0)
                                    Positioned(
                                      right: -6,
                                      top: -5,
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 4,
                                          vertical: 1,
                                        ),
                                        constraints: const BoxConstraints(minWidth: 15),
                                        decoration: BoxDecoration(
                                          color: XhareColors.primary,
                                          borderRadius: BorderRadius.circular(999),
                                        ),
                                        child: Text(
                                          badgeCount > 99 ? '99+' : '$badgeCount',
                                          textAlign: TextAlign.center,
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 8.5,
                                            fontWeight: FontWeight.w900,
                                          ),
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            );
                          },
                        ),
                      IconButton(
                        tooltip: context.l10n.t('top.notifications'),
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => const NotificationsScreen()),
                        ),
                        icon: Stack(
                          clipBehavior: Clip.none,
                          children: [
                            const Icon(XhareIcons.bell, size: 21),
                            if (appState.unreadNotifications > 0)
                              const Positioned(
                                right: -1,
                                top: -1,
                                child: CircleAvatar(
                                  radius: 4.5,
                                  backgroundColor: XhareColors.primary,
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 4),
                      Tooltip(
                        message: context.l10n.t('top.search'),
                        child: InkWell(
                          key: _tourSearchKey,
                          onTap: () => Navigator.of(context).push(
                            MaterialPageRoute(builder: (_) => const SearchOverlayScreen()),
                          ),
                          borderRadius: BorderRadius.circular(20),
                          child: Container(
                            width: 36,
                            height: 36,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: palette.surface2,
                              border: Border.all(color: palette.border),
                            ),
                            child: const Icon(XhareIcons.search, size: 17),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              Expanded(
                child: IndexedStack(
                  index: _tabIndex,
                  children: [
                    TickerMode(
                      enabled: _tabIndex == 0,
                      child: HomeHubScreen(
                        sectionController: _homeSectionCtrl,
                        isActiveTab: _tabIndex == 0,
                      ),
                    ),
                    DiscoverScreen(
                      onNavigateHomeSection: (sec) {
                        _homeSectionCtrl.value = sec;
                        setState(() => _tabIndex = 0);
                        XhareTelemetryService.instance.trackPage('/mobile/home');
                      },
                    ),
                    const MessagesScreen(),
                    const ProfileScreen(),
                  ],
                ),
              ),
            ],
          ),
        ),
        bottomNavigationBar: inPip
            ? null
            : Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const XhareMiniMusicPlayer(),
                  _XhareBottomNav(
                    currentIndex: _tabIndex,
                    homeKey: _tourHomeKey,
                    discoverKey: _tourDiscoverKey,
                    createKey: _tourCreateKey,
                    messagesKey: _tourMessagesKey,
                    profileKey: _tourProfileKey,
                    onSelect: (idx) {
                      if (idx != 0) {
                        XhareVideoPlayerBox.pauseAllPlayers();
                      }
                      setState(() => _tabIndex = idx);
                      if (idx >= 0 && idx < _tabPaths.length) {
                        XhareTelemetryService.instance.trackPage(_tabPaths[idx]);
                      }
                    },
                    onCreateTap: () {
                      XhareVideoPlayerBox.pauseAllPlayers();
                      showCreateActionSheet(context);
                    },
                  ),
                ],
              ),
      ),
          if (_showTour && !inPip)
            XhareOnboardingTourOverlay(
              steps: _buildTourSteps(),
              onDismiss: () {
                if (mounted) setState(() => _showTour = false);
              },
            ),
        ],
      );
        },
      ),
    );
  }
}

class _XhareBottomNav extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onSelect;
  final VoidCallback onCreateTap;
  final GlobalKey? homeKey;
  final GlobalKey? discoverKey;
  final GlobalKey? createKey;
  final GlobalKey? messagesKey;
  final GlobalKey? profileKey;

  const _XhareBottomNav({
    required this.currentIndex,
    required this.onSelect,
    required this.onCreateTap,
    this.homeKey,
    this.discoverKey,
    this.createKey,
    this.messagesKey,
    this.profileKey,
  });

  @override
  Widget build(BuildContext context) {
    final appState = XhareStateScope.of(context);
    final me = appState.me;
    final palette = context.palette;

    return Container(
      height: 62 + MediaQuery.of(context).padding.bottom,
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).padding.bottom),
      decoration: BoxDecoration(
        color: palette.bg.withValues(alpha: 0.95),
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border.all(color: palette.border),
        boxShadow: [
          BoxShadow(color: palette.shadow, blurRadius: 24, offset: const Offset(0, -6)),
        ],
      ),
      child: Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.center,
        children: [
          Row(
            children: [
              _NavItem(
                targetKey: homeKey,
                icon: currentIndex == 0 ? XhareIcons.homeSolid : XhareIcons.home,
                label: context.l10n.t('dock.home'),
                active: currentIndex == 0,
                onTap: () => onSelect(0),
              ),
              _NavItem(
                targetKey: discoverKey,
                icon: XhareIcons.compass,
                maskAsset: 'assets/icons/navigation.png',
                label: context.l10n.t('dock.discover'),
                active: currentIndex == 1,
                onTap: () => onSelect(1),
              ),
              const SizedBox(width: 74),
              _NavItem(
                targetKey: messagesKey,
                icon: currentIndex == 2 ? XhareIcons.commentSolid : XhareIcons.comments,
                label: context.l10n.t('dock.messages'),
                active: currentIndex == 2,
                badgeCount: appState.unreadMessages,
                onTap: () => onSelect(2),
              ),
              _NavItem(
                targetKey: profileKey,
                icon: currentIndex == 3 ? XhareIcons.userSolid : XhareIcons.user,
                label: context.l10n.t('dock.profile'),
                active: currentIndex == 3,
                avatarUrl: me?.avatarUrl,
                displayName: me?.displayName,
                onTap: () => onSelect(3),
              ),
            ],
          ),
          Positioned(
            top: -18,
            child: Tooltip(
              message: context.l10n.t('dock.create'),
              child: GestureDetector(
                key: createKey,
                onTap: onCreateTap,
                child: Container(
                  width: 56,
                  height: 56,
                  decoration: BoxDecoration(
                    color: XhareColors.primary,
                    shape: BoxShape.circle,
                    border: Border.all(color: palette.bg, width: 3.5),
                    boxShadow: [
                      BoxShadow(
                        color: XhareColors.primary.withValues(alpha: 0.50),
                        blurRadius: 18,
                        offset: const Offset(0, 4),
                      ),
                    ],
                  ),
                  child: const Icon(XhareIcons.plus, color: Colors.white, size: 24),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  final GlobalKey? targetKey;
  final IconData icon;
  final String? maskAsset;
  final String label;
  final bool active;
  final String? avatarUrl;
  final String? displayName;
  final int badgeCount;
  final VoidCallback onTap;

  const _NavItem({
    this.targetKey,
    required this.icon,
    this.maskAsset,
    required this.label,
    required this.active,
    this.avatarUrl,
    this.displayName,
    this.badgeCount = 0,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final color = active ? XhareColors.primary : palette.textMuted;
    final iconWidget = avatarUrl != null && avatarUrl!.isNotEmpty
        ? XhareAvatar(
            imageUrl: avatarUrl!,
            name: displayName ?? 'U',
            radius: 13,
            ring: active,
          )
        : maskAsset != null
            ? XhareMaskIcon(assetPath: maskAsset!, size: 23, color: color)
            : Icon(icon, color: color, size: 23);
    return Expanded(
      child: Tooltip(
        message: label,
        child: InkWell(
          key: targetKey,
          onTap: onTap,
          borderRadius: BorderRadius.circular(16),
          child: SizedBox(
            height: 54,
            child: Center(
              child: badgeCount > 0
                  ? Stack(
                      clipBehavior: Clip.none,
                      children: [
                        iconWidget,
                        Positioned(
                          right: -9,
                          top: -6,
                          child: Container(
                            constraints: const BoxConstraints(minWidth: 17, minHeight: 17),
                            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                            decoration: BoxDecoration(
                              color: XhareColors.primary,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(color: palette.bg, width: 1.5),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              badgeCount > 99 ? '99+' : '$badgeCount',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 9.5,
                                fontWeight: FontWeight.w900,
                                height: 1.0,
                              ),
                            ),
                          ),
                        ),
                      ],
                    )
                  : iconWidget,
            ),
          ),
        ),
      ),
    );
  }
}
