import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../create/create_sheet.dart';
import '../discover/discover_screen.dart';
import '../feed/home_hub_screen.dart';
import '../messages/messages_screen.dart';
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

  @override
  Widget build(BuildContext context) {
    final appState = XhareStateScope.of(context);
    return Scaffold(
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
                    tooltip: 'Notifications',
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
                  InkWell(
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const SearchOverlayScreen()),
                    ),
                    borderRadius: BorderRadius.circular(20),
                    child: Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: XhareColors.darkSurface2,
                        border: Border.all(color: XhareColors.darkBorder),
                      ),
                      child: const Icon(XhareIcons.search, size: 17),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: IndexedStack(
                index: _tabIndex,
                children: const [
                  HomeHubScreen(),
                  DiscoverScreen(),
                  MessagesScreen(),
                  ProfileScreen(),
                ],
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: _XhareBottomNav(
        currentIndex: _tabIndex,
        onSelect: (idx) => setState(() => _tabIndex = idx),
        onCreateTap: () => showCreateActionSheet(context),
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
    final bg = Theme.of(context).scaffoldBackgroundColor;

    return Container(
      height: 70 + MediaQuery.of(context).padding.bottom,
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).padding.bottom),
      decoration: BoxDecoration(
        color: bg.withValues(alpha: 0.96),
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: const Border(top: BorderSide(color: XhareColors.darkBorder)),
        boxShadow: const [
          BoxShadow(color: Colors.black54, blurRadius: 20, offset: Offset(0, -6)),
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
                label: 'Home',
                active: currentIndex == 0,
                onTap: () => onSelect(0),
              ),
              _NavItem(
                icon: XhareIcons.compass,
                maskAsset: 'assets/icons/navigation.png',
                label: 'Discover',
                active: currentIndex == 1,
                onTap: () => onSelect(1),
              ),
              const SizedBox(width: 72),
              _NavItem(
                icon: currentIndex == 2 ? XhareIcons.paperPlaneSolid : XhareIcons.paperPlane,
                label: 'Messages',
                active: currentIndex == 2,
                onTap: () => onSelect(2),
              ),
              _NavItem(
                icon: currentIndex == 3 ? XhareIcons.userSolid : XhareIcons.user,
                label: 'Profile',
                active: currentIndex == 3,
                avatarUrl: me?.avatarUrl,
                displayName: me?.displayName,
                onTap: () => onSelect(3),
              ),
            ],
          ),
          Positioned(
            top: -16,
            child: GestureDetector(
              onTap: onCreateTap,
              child: Container(
                width: 54,
                height: 54,
                decoration: BoxDecoration(
                  gradient: XhareColors.brandGradient,
                  shape: BoxShape.circle,
                  border: Border.all(color: bg, width: 3.5),
                  boxShadow: [
                    BoxShadow(
                      color: XhareColors.primary.withValues(alpha: 0.45),
                      blurRadius: 16,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: const Icon(XhareIcons.plus, color: Colors.white, size: 22),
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
    final color = active ? XhareColors.primary : XhareColors.darkTextMuted;
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              decoration: BoxDecoration(
                color: active ? XhareColors.primary.withValues(alpha: 0.14) : Colors.transparent,
                borderRadius: BorderRadius.circular(14),
              ),
              child: avatarUrl != null && avatarUrl!.isNotEmpty
                  ? XhareAvatar(
                      imageUrl: avatarUrl!,
                      name: displayName ?? 'U',
                      radius: 11,
                      ring: active,
                    )
                  : maskAsset != null
                      ? XhareMaskIcon(assetPath: maskAsset!, size: 20, color: color)
                      : Icon(icon, color: color, size: 20),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: color),
            ),
          ],
        ),
      ),
    );
  }
}
