import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../create/create_sheet.dart';
import '../discover/discover_screen.dart';
import '../feed/home_hub_screen.dart';
import '../messages/messages_screen.dart';
import '../music/music_hub_screen.dart';
import '../profile/notifications_screen.dart';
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

  @override
  void initState() {
    super.initState();
    XhareRepository.instance.navigateToVideosTick.addListener(_onNavigateToVideos);
  }

  void _onNavigateToVideos() {
    if (!mounted) return;
    Navigator.of(context).popUntil((route) => route.isFirst);
    _homeSectionCtrl.value = HomeSection.videos;
    setState(() => _tabIndex = 0);
    XhareTelemetryService.instance.trackPage('/mobile/home');
  }

  @override
  void dispose() {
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
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              Container(
                height: 54,
                padding: const EdgeInsets.symmetric(horizontal: 14),
                child: Row(
                  children: [
                    const XhareBrandLogo(height: 24),
                    const Spacer(),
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
        bottomNavigationBar: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const XhareMiniMusicPlayer(),
            _XhareBottomNav(
              currentIndex: _tabIndex,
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
    );
  }
}

class _XhareBottomNav extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onSelect;
  final VoidCallback onCreateTap;

  const _XhareBottomNav({
    required this.currentIndex,
    required this.onSelect,
    required this.onCreateTap,
  });

  @override
  Widget build(BuildContext context) {
    final me = XhareStateScope.of(context).me;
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
                icon: currentIndex == 0 ? XhareIcons.homeSolid : XhareIcons.home,
                label: context.l10n.t('dock.home'),
                active: currentIndex == 0,
                onTap: () => onSelect(0),
              ),
              _NavItem(
                icon: XhareIcons.compass,
                maskAsset: 'assets/icons/navigation.png',
                label: context.l10n.t('dock.discover'),
                active: currentIndex == 1,
                onTap: () => onSelect(1),
              ),
              const SizedBox(width: 74),
              _NavItem(
                icon: currentIndex == 2 ? XhareIcons.commentSolid : XhareIcons.comments,
                label: context.l10n.t('dock.messages'),
                active: currentIndex == 2,
                onTap: () => onSelect(2),
              ),
              _NavItem(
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
  final IconData icon;
  final String? maskAsset;
  final String label;
  final bool active;
  final String? avatarUrl;
  final String? displayName;
  final VoidCallback onTap;

  const _NavItem({
    required this.icon,
    this.maskAsset,
    required this.label,
    required this.active,
    this.avatarUrl,
    this.displayName,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final color = active ? XhareColors.primary : palette.textMuted;
    return Expanded(
      child: Tooltip(
        message: label,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(16),
          child: SizedBox(
            height: 54,
            child: Center(
              child: avatarUrl != null && avatarUrl!.isNotEmpty
                  ? XhareAvatar(
                      imageUrl: avatarUrl!,
                      name: displayName ?? 'U',
                      radius: 13,
                      ring: active,
                    )
                  : maskAsset != null
                      ? XhareMaskIcon(assetPath: maskAsset!, size: 23, color: color)
                      : Icon(icon, color: color, size: 23),
            ),
          ),
        ),
      ),
    );
  }
}
