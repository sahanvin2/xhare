import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_offline_downloads.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_dropdown.dart';
import '../../widgets/xhare_onboarding_tour.dart';
import '../../widgets/xhare_widgets.dart';
import '../admin/admin_console_screen.dart';
import '../posts/post_detail_screen.dart';
import '../studio/studio_screen.dart';
import '../videos/video_watch_screen.dart';
import 'content_preferences_screen.dart';
import 'help_wallet_screens.dart';
import 'notifications_screen.dart';
import 'offline_downloads_screen.dart';
import 'public_profile_screen.dart';
import 'settings_activity_screen.dart';

/// User Profile screen matching Web Image 11 & 12:
/// - Overlapping top banner card with gradient-ringed avatar
/// - Full tabs: Videos, Long videos, Posts, Playlists (+ Create Playlist), Saved, Liked
/// - Pure black duration + view badges on every video card, opening full VideoWatchScreen
/// - Signed-out Auth view with authentic Google Sign-In/Up + muted gray "New to XHARE?" link
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> with SingleTickerProviderStateMixin {
  final _repo = XhareRepository.instance;
  late final TabController _tabs;
  List<XhareVideo> _videos = [];
  String? _videosNextCursor;
  bool _videosHasMore = false;
  bool _loadingMoreVideos = false;
  int _videosTotal = 0;
  int _longVideosTotal = 0;
  List<XharePost> _posts = [];
  List<XharePlaylist> _playlists = [];
  List<XhareVideo> _saved = [];
  List<XhareVideo> _liked = [];
  String? _loadedId;
  final Map<String, bool> _pinOverrides = {};

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 8, vsync: this);
    unawaited(XhareOfflineDownloadManager.instance.ensureLoaded());
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final me = XhareStateScope.of(context).me;
    if (me != null && me.id != _loadedId) {
      _loadedId = me.id;
      _loadAll(me.id);
    } else if (me == null) {
      _loadedId = null;
      _videos = [];
      _videosNextCursor = null;
      _videosHasMore = false;
      _loadingMoreVideos = false;
      _videosTotal = 0;
      _longVideosTotal = 0;
      _posts = [];
      _playlists = [];
      _saved = [];
      _liked = [];
    }
  }

  Future<void> _loadAll(String userId) async {
    try {
      final results = await Future.wait([
        _repo.fetchUserVideosPage(userId, limit: 48).catchError(
              (_) => (
                items: <XhareVideo>[],
                nextCursor: null,
                hasMore: false,
                total: 0,
                longCount: 0,
              ),
            ),
        _repo.fetchPosts(authorId: userId).catchError((_) => <XharePost>[]),
        _repo.fetchMyPlaylists().catchError((_) => <XharePlaylist>[]),
        _repo.fetchSavedVideos().catchError((_) => <XhareVideo>[]),
        _repo.fetchLikedVideos().catchError((_) => <XhareVideo>[]),
      ]);
      final videoPage = results[0]
          as ({
            List<XhareVideo> items,
            String? nextCursor,
            bool hasMore,
            int total,
            int longCount,
          });
      if (mounted) {
        setState(() {
          _videos = videoPage.items;
          _videosNextCursor = videoPage.nextCursor;
          _videosHasMore = videoPage.hasMore;
          _videosTotal = videoPage.total > 0 ? videoPage.total : videoPage.items.length;
          _longVideosTotal = videoPage.longCount;
          _loadingMoreVideos = false;
          _posts = results[1] as List<XharePost>;
          _playlists = results[2] as List<XharePlaylist>;
          _saved = results[3] as List<XhareVideo>;
          _liked = results[4] as List<XhareVideo>;
        });
      }
    } catch (_) {}
  }

  Future<void> _loadMoreVideos() async {
    final userId = _loadedId;
    if (userId == null || userId.isEmpty) return;
    if (_loadingMoreVideos || !_videosHasMore || _videosNextCursor == null) return;
    setState(() => _loadingMoreVideos = true);
    try {
      final page = await _repo.fetchUserVideosPage(
        userId,
        cursor: _videosNextCursor,
        limit: 48,
      );
      if (!mounted) return;
      final existing = _videos.map((v) => v.id).toSet();
      setState(() {
        _videos = [..._videos, ...page.items.where((v) => existing.add(v.id))];
        _videosNextCursor = page.nextCursor;
        _videosHasMore = page.hasMore;
        if (page.total > _videosTotal) _videosTotal = page.total;
        if (page.longCount > _longVideosTotal) _longVideosTotal = page.longCount;
        _loadingMoreVideos = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingMoreVideos = false);
    }
  }

  Future<void> _showCreatePlaylistDialog() async {
    final titleCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    bool busy = false;
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          backgroundColor: context.palette.surface1,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(22),
            side: BorderSide(color: context.palette.border),
          ),
          title: Text(context.l10n.t('profile.createPlaylist'), style: const TextStyle(fontWeight: FontWeight.w800)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: titleCtrl, decoration: const InputDecoration(hintText: 'Playlist title *')),
              const SizedBox(height: 10),
              TextField(controller: descCtrl, maxLines: 2, decoration: const InputDecoration(hintText: 'Description (optional)')),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: Text(context.l10n.t('common.cancel'))),
            FilledButton(
              onPressed: busy
                  ? null
                  : () async {
                      final t = titleCtrl.text.trim();
                      if (t.isEmpty) return;
                      setDlg(() => busy = true);
                      try {
                        final created = await _repo.createPlaylist(title: t, description: descCtrl.text.trim());
                        if (mounted) {
                          setState(() => _playlists = [created, ..._playlists]);
                        }
                        if (ctx.mounted) Navigator.of(ctx).pop();
                        if (mounted) showXhareToast(context, 'Playlist "$t" created!');
                      } catch (e) {
                        if (mounted) showXhareToast(context, e.toString(), isError: true);
                        setDlg(() => busy = false);
                      }
                    },
              child: Text(context.l10n.t('common.create')),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showProfileMenuSheet(BuildContext context, XhareUser me, XhareAppState state) async {
    const adminRoles = {'SUPER_ADMIN', 'ADMIN', 'SENIOR_MODERATOR', 'COMMUNITY_MODERATOR', 'COPYRIGHT_AGENT', 'SUPPORT_AGENT', 'LIVE_MODERATOR'};
    final canAdmin = adminRoles.contains(me.role.toUpperCase());
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.85),
        padding: const EdgeInsets.fromLTRB(18, 12, 18, 22),
        decoration: BoxDecoration(
          color: context.palette.surface1,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          border: Border.all(color: context.palette.border),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 12), decoration: BoxDecoration(color: context.palette.border, borderRadius: BorderRadius.circular(99))),
              Row(
                children: [
                  XhareAvatar(imageUrl: me.avatarUrl, name: me.displayName, radius: 18),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(me.displayName, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                        Text('@${me.username}', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                      ],
                    ),
                  ),
                  IconButton(icon: const Icon(XhareIcons.cross, size: 16), onPressed: () => Navigator.of(ctx).pop()),
                ],
              ),
              Divider(height: 20, color: context.palette.border),
              _MenuRow(
                icon: XhareIcons.user,
                title: context.l10n.t('menu.viewProfile'),
                subtitle: 'See how your profile looks to everyone else',
                onTap: () {
                  Navigator.of(ctx).pop();
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => PublicProfileScreen(
                        usernameOrId: me.username,
                        initialAuthor: XhareAuthor(
                          id: me.id,
                          username: me.username,
                          displayName: me.displayName,
                          avatarUrl: me.avatarUrl,
                          verified: me.verified,
                          followerCount: me.followerCount,
                          following: me.isFollowing,
                        ),
                      ),
                    ),
                  );
                },
              ),
              _MenuRow(
                icon: XhareIcons.chart,
                title: context.l10n.t('menu.creatorStudio'),
                subtitle: 'Analytics, Content & Schedule Planner',
                onTap: () {
                  Navigator.of(ctx).pop();
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CreatorStudioScreen()));
                },
              ),
              _MenuRow(
                icon: XhareIcons.wallet,
                title: context.l10n.t('menu.wallet'),
                subtitle: 'Coin balance & transaction history',
                onTap: () {
                  Navigator.of(ctx).pop();
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const WalletScreen()));
                },
              ),
              AnimatedBuilder(
                animation: XhareOfflineDownloadManager.instance,
                builder: (_, _) {
                  final mgr = XhareOfflineDownloadManager.instance;
                  final activeCount = mgr.activeDownloads.where((d) => d.status != 'failed').length;
                  final savedCount = mgr.savedCount;
                  final subtitle = activeCount > 0
                      ? 'Downloading $activeCount · $savedCount saved (${formatBytesCompact(mgr.totalBytes)})'
                      : savedCount > 0
                          ? '$savedCount ${savedCount == 1 ? 'video' : 'videos'} saved · ${formatBytesCompact(mgr.totalBytes)} (offline ready)'
                          : 'Watch saved HD videos without internet';
                  return _MenuRow(
                    icon: XhareIcons.download,
                    iconColor: XhareColors.primary,
                    title: savedCount > 0 || activeCount > 0
                        ? 'Offline Downloads ($savedCount)'
                        : 'Offline Downloads',
                    subtitle: subtitle,
                    onTap: () {
                      Navigator.of(ctx).pop();
                      Navigator.of(context).push(MaterialPageRoute(builder: (_) => const OfflineDownloadsScreen()));
                    },
                  );
                },
              ),
              if (canAdmin)
                _MenuRow(
                  icon: XhareIcons.shieldCheck,
                  iconColor: XhareColors.warning,
                  title: context.l10n.t('menu.adminConsole'),
                  subtitle: 'Platform Trust & Safety operations',
                  onTap: () {
                    Navigator.of(ctx).pop();
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AdminConsoleScreen()));
                  },
                ),
              Divider(height: 16, color: context.palette.border),
              _MenuRow(
                icon: XhareIcons.settings,
                title: context.l10n.t('menu.settingsPrivacy'),
                subtitle: 'Account details, 2FA, security & activity',
                onTap: () {
                  Navigator.of(ctx).pop();
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SettingsActivityScreen(initialTab: 1)));
                },
              ),
              _MenuRow(
                icon: XhareIcons.globe,
                title: context.l10n.t('menu.language'),
                subtitle: "${state.strings.t('settings.appLanguage')} · ${appLanguages.firstWhere((language) => language.code == state.languageCode).nativeLabel}",
                onTap: () {
                  Navigator.of(ctx).pop();
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ContentPreferencesScreen()));
                },
              ),
              _MenuRow(
                icon: XhareIcons.bell,
                title: state.unreadNotifications > 0
                    ? context.l10n.t('menu.notificationsWithCount', args: {'count': state.unreadNotifications})
                    : context.l10n.t('menu.notificationsInbox'),
                subtitle: 'Likes, comments, follows & alerts',
                onTap: () {
                  Navigator.of(ctx).pop();
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsScreen()));
                },
              ),
              _MenuRow(
                icon: state.isDark ? XhareIcons.sun : XhareIcons.moon,
                title: context.l10n.t(state.isDark ? 'menu.lightMode' : 'menu.darkMode'),
                subtitle: 'Switch appearance',
                onTap: () {
                  Navigator.of(ctx).pop();
                  state.toggleTheme();
                },
              ),
              _MenuRow(
                icon: XhareIcons.sparkles,
                title: 'Replay App Guide',
                subtitle: 'Interactive quick spotlight tour',
                onTap: () {
                  Navigator.of(ctx).pop();
                  triggerXhareOnboardingTour();
                },
              ),
              _MenuRow(
                icon: Icons.help_outline_rounded,
                title: context.l10n.t('menu.helpSupport'),
                subtitle: 'Community Guidelines & FAQs',
                onTap: () {
                  Navigator.of(ctx).pop();
                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => const HelpCenterScreen()));
                },
              ),
              Divider(height: 16, color: context.palette.border),
              _MenuRow(
                icon: XhareIcons.logout,
                iconColor: XhareColors.danger,
                titleColor: XhareColors.danger,
                title: context.l10n.t('menu.logout'),
                subtitle: context.l10n.t('menu.logoutSub', args: {'username': me.username}),
                onTap: () {
                  Navigator.of(ctx).pop();
                  state.logout();
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _showEditProfileSheet(XhareUser me) async {
    final nameCtrl = TextEditingController(text: me.displayName);
    final bioCtrl = TextEditingController(text: me.bio);
    final usernameCtrl = TextEditingController(text: me.username);
    final websiteCtrl = TextEditingController(text: me.websiteUrl);
    final locationCtrl = TextEditingController(text: me.location);
    final occupationCtrl = TextEditingController(text: me.occupation);
    DateTime? dob = DateTime.tryParse(me.birthday);
    String gender = me.gender.toUpperCase().contains('FEMALE')
        ? 'FEMALE'
        : me.gender.toUpperCase().contains('MALE')
            ? 'MALE'
            : me.gender.toUpperCase().contains('OTHER')
                ? 'OTHER'
                : 'PREFER_NOT_TO_SAY';
    String fmtDob() => dob == null
        ? 'Select date of birth'
        : '${dob!.year.toString().padLeft(4, '0')}-${dob!.month.toString().padLeft(2, '0')}-${dob!.day.toString().padLeft(2, '0')}';
    String? newAvatarDataUri;
    String? newBannerDataUri;
    String selectedBannerPreset = me.bannerUrl;
    String selectedAvatarPreset = '';
    bool saving = false;

    const bannerPresets = [
      ('Xhare Brand', 'assets/images/og_image.jpg'),
      ('Crimson Pulse', 'https://xhare.cc/images/og-image.jpg'),
      ('Midnight Slate', ''),
    ];
    const avatarPresets = [
      'https://xhare.cc/icon.png',
      'https://xhare.cc/images/logo-dark.png',
      'https://xhare.cc/images/logo.png',
    ];

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) {
          final inset = MediaQuery.of(ctx).viewInsets.bottom;
          return Container(
            constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.90),
            padding: EdgeInsets.fromLTRB(18, 12, 18, 20 + inset),
            decoration: BoxDecoration(
              color: context.palette.surface1,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
              border: Border.all(color: context.palette.border),
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(child: Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 10), decoration: BoxDecoration(color: context.palette.border, borderRadius: BorderRadius.circular(99)))),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(context.l10n.t('profile.editProfile'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                            Text('Update your banner, photo, bio, links and demographics.', style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
                          ],
                        ),
                      ),
                      IconButton(
                        icon: const Icon(XhareIcons.cross, size: 17),
                        onPressed: () => Navigator.of(ctx).pop(),
                      ),
                    ],
                  ),
                  Divider(height: 18, color: context.palette.border),

                  // PROFILE BANNER
                  Text('PROFILE BANNER', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: context.palette.textMuted, letterSpacing: 0.5)),
                  const SizedBox(height: 8),
                  InkWell(
                    onTap: () async {
                      final picker = ImagePicker();
                      final file = await picker.pickImage(source: ImageSource.gallery, maxWidth: 1600, imageQuality: 85);
                      if (file != null) {
                        final bytes = await file.readAsBytes();
                        setSheet(() => newBannerDataUri = XhareRepository.encodeImageDataUri(bytes, file.name));
                      }
                    },
                    borderRadius: BorderRadius.circular(14),
                    child: Container(
                      height: 86,
                      width: double.infinity,
                      decoration: BoxDecoration(
                        color: context.palette.surface2,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: context.palette.border),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: newBannerDataUri != null || (selectedBannerPreset.isNotEmpty && !selectedBannerPreset.startsWith('assets/'))
                          ? XhareNetworkImage(imageUrl: newBannerDataUri ?? selectedBannerPreset, fit: BoxFit.contain)
                          : Center(child: Image.asset('assets/images/logo_dark.png', height: 52, fit: BoxFit.contain)),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      OutlinedButton(
                        onPressed: () async {
                          final picker = ImagePicker();
                          final file = await picker.pickImage(source: ImageSource.gallery, maxWidth: 1600, imageQuality: 85);
                          if (file != null) {
                            final bytes = await file.readAsBytes();
                            setSheet(() => newBannerDataUri = XhareRepository.encodeImageDataUri(bytes, file.name));
                          }
                        },
                        style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6), visualDensity: VisualDensity.compact),
                        child: const Text('Upload banner', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                      ),
                      for (final p in bannerPresets)
                        ChoiceChip(
                          label: Text(p.$1, style: const TextStyle(fontSize: 11)),
                          selected: newBannerDataUri == null && selectedBannerPreset == p.$2,
                          onSelected: (_) => setSheet(() {
                            newBannerDataUri = null;
                            selectedBannerPreset = p.$2;
                          }),
                        ),
                      TextButton.icon(
                        onPressed: () => setSheet(() {
                          newBannerDataUri = '';
                          selectedBannerPreset = '';
                        }),
                        icon: Icon(XhareIcons.refresh, size: 13, color: context.palette.textMuted),
                        label: Text('Reset banner', style: TextStyle(fontSize: 11, color: context.palette.textMuted)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // AVATAR
                  Center(
                    child: Column(
                      children: [
                        XhareAvatar(
                          imageUrl: newAvatarDataUri ?? (selectedAvatarPreset.isNotEmpty ? selectedAvatarPreset : me.avatarUrl),
                          name: me.displayName,
                          radius: 38,
                          ring: true,
                        ),
                        const SizedBox(height: 6),
                        TextButton(
                          onPressed: () async {
                            final picker = ImagePicker();
                            final file = await picker.pickImage(source: ImageSource.gallery, maxWidth: 640, maxHeight: 640, imageQuality: 85);
                            if (file != null) {
                              final bytes = await file.readAsBytes();
                              setSheet(() => newAvatarDataUri = XhareRepository.encodeImageDataUri(bytes, file.name));
                            }
                          },
                          child: Text('Change profile photo', style: TextStyle(color: context.palette.text, fontWeight: FontWeight.w800, fontSize: 12.5)),
                        ),
                        TextButton(
                          onPressed: () => setSheet(() {
                            newAvatarDataUri = '';
                            selectedAvatarPreset = '';
                          }),
                          child: Text('Reset photo', style: TextStyle(color: context.palette.textMuted, fontWeight: FontWeight.w700, fontSize: 12)),
                        ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text('Or pick preset: ', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                            for (final url in avatarPresets)
                              Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 4),
                                child: InkWell(
                                  onTap: () => setSheet(() {
                                    newAvatarDataUri = null;
                                    selectedAvatarPreset = url;
                                  }),
                                  borderRadius: BorderRadius.circular(18),
                                  child: Container(
                                    width: 28,
                                    height: 28,
                                    decoration: BoxDecoration(
                                      color: url.contains('logo-dark') ? context.palette.surface3 : Colors.white,
                                      shape: BoxShape.circle,
                                      border: Border.all(
                                        color: selectedAvatarPreset == url ? context.palette.primary : context.palette.border,
                                        width: 2,
                                      ),
                                    ),
                                    clipBehavior: Clip.antiAlias,
                                    child: XhareNetworkImage(imageUrl: url, fit: BoxFit.cover),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Display name')),
                  const SizedBox(height: 10),
                  TextField(
                    controller: usernameCtrl,
                    decoration: const InputDecoration(labelText: 'Username', prefixText: '@', hintText: 'sahan_official'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: websiteCtrl,
                    keyboardType: TextInputType.url,
                    decoration: const InputDecoration(labelText: 'Website', hintText: 'https://xhare.cc'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: locationCtrl,
                    decoration: const InputDecoration(labelText: 'Location', hintText: 'Sri Lanka'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: occupationCtrl,
                    decoration: const InputDecoration(labelText: 'Occupation / Role', hintText: 'Creator, Student, Engineer...'),
                  ),
                  const SizedBox(height: 10),
                  InkWell(
                    onTap: saving
                        ? null
                        : () async {
                            final now = DateTime.now();
                            final picked = await showDatePicker(
                              context: ctx,
                              initialDate: dob ?? DateTime(now.year - 18, 1, 1),
                              firstDate: DateTime(1900),
                              lastDate: DateTime(now.year - 13, now.month, now.day),
                            );
                            if (picked != null) setSheet(() => dob = picked);
                          },
                    borderRadius: BorderRadius.circular(8),
                    child: InputDecorator(
                      decoration: const InputDecoration(labelText: 'Date of birth', isDense: true),
                      child: Row(
                        children: [
                          Icon(XhareIcons.cake, size: 15, color: context.palette.accentInk),
                          const SizedBox(width: 8),
                          Text(fmtDob()),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Used for age safety & anonymous creator audience insights',
                    style: TextStyle(fontSize: 10.5, color: context.palette.textMuted),
                  ),
                  const SizedBox(height: 10),
                  XhareDropdownFormField<String>(
                    initialValue: gender,
                    label: 'Gender',
                    enabled: !saving,
                    items: const [
                      XhareDropdownItem(value: 'MALE', label: 'Male', icon: XhareIcons.mars),
                      XhareDropdownItem(value: 'FEMALE', label: 'Female', icon: XhareIcons.venus),
                      XhareDropdownItem(value: 'OTHER', label: 'Other', icon: XhareIcons.user),
                      XhareDropdownItem(value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say', icon: XhareIcons.user),
                    ],
                    onChanged: (v) => setSheet(() => gender = v ?? gender),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: bioCtrl,
                    maxLines: 3,
                    maxLength: 200,
                    onChanged: (_) => setSheet(() {}),
                    decoration: const InputDecoration(labelText: 'Bio', hintText: 'Tell viewers about yourself...'),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      TextButton.icon(
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          Navigator.of(context).push(MaterialPageRoute(builder: (_) => const SettingsActivityScreen(initialTab: 1)));
                        },
                        icon: Icon(XhareIcons.settings, size: 13, color: context.palette.textMuted),
                        label: Text('Advanced settings', style: TextStyle(fontSize: 12, color: context.palette.textMuted, decoration: TextDecoration.underline)),
                      ),
                      const Spacer(),
                      TextButton(onPressed: () => Navigator.of(ctx).pop(), child: Text(context.l10n.t('common.cancel'))),
                      const SizedBox(width: 6),
                      FilledButton(
                        onPressed: saving
                            ? null
                            : () async {
                                setSheet(() => saving = true);
                                try {
                                  await _repo.updateMe(
                                    displayName: nameCtrl.text.trim(),
                                    username: usernameCtrl.text.trim().replaceFirst('@', ''),
                                    bio: bioCtrl.text.trim(),
                                    websiteUrl: websiteCtrl.text.trim(),
                                    location: locationCtrl.text.trim(),
                                    occupation: occupationCtrl.text.trim(),
                                    birthday: dob == null ? null : fmtDob(),
                                    gender: gender,
                                    avatarDataUri: newAvatarDataUri ?? (selectedAvatarPreset.isNotEmpty ? selectedAvatarPreset : null),
                                    bannerDataUri: newBannerDataUri ?? (selectedBannerPreset.isNotEmpty && !selectedBannerPreset.startsWith('assets/') ? selectedBannerPreset : null),
                                  );
                                  if (mounted) {
                                    await XhareStateScope.of(context).refreshMe();
                                    if (ctx.mounted) Navigator.of(ctx).pop();
                                    if (mounted) showXhareToast(context, 'Profile updated successfully!');
                                  }
                                } catch (e) {
                                  if (mounted) showXhareToast(context, e.toString(), isError: true);
                                  setSheet(() => saving = false);
                                }
                              },
                        style: FilledButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                          shape: const StadiumBorder(),
                          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 11),
                        ),
                        child: saving
                            ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : Text(context.l10n.t('common.saveChanges'), style: const TextStyle(fontWeight: FontWeight.w800)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  int get _totalViews => _videos.fold<int>(0, (sum, v) => sum + v.viewCount);

  int get _totalLikes => _videos.fold<int>(0, (sum, v) => sum + v.likeCount);

  bool _isPinned(XhareVideo video) => _pinOverrides[video.id] ?? video.isPinned;

  String _formatJoined(String raw) {
    final date = DateTime.tryParse(raw);
    if (date == null) return raw;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${months[date.month - 1]} ${date.day}, ${date.year}';
  }

  Future<void> _showVideoActions(XhareVideo video, XhareUser me) async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
        decoration: BoxDecoration(
          color: context.palette.surface1,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          border: Border.all(color: context.palette.border),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(width: 40, height: 4, margin: const EdgeInsets.only(bottom: 12), decoration: BoxDecoration(color: context.palette.border, borderRadius: BorderRadius.circular(99))),
            _MenuRow(
              icon: XhareIcons.thumbtack,
              title: _isPinned(video) ? 'Unpin from profile' : 'Pin to profile',
              subtitle: _isPinned(video) ? 'Remove this video from your pinned tab' : 'Show this video first on your profile',
              onTap: () async {
                Navigator.of(ctx).pop();
                final next = !_isPinned(video);
                try {
                  await ApiClient.instance.patch('/videos/${video.id}', data: {'isPinned': next});
                  if (mounted) {
                    setState(() => _pinOverrides[video.id] = next);
                    showXhareToast(context, next ? 'Video pinned to profile' : 'Video unpinned');
                  }
                } catch (e) {
                  if (mounted) showXhareToast(context, e.toString(), isError: true);
                }
              },
            ),
            _MenuRow(
              icon: XhareIcons.share,
              title: 'Share video',
              subtitle: 'Send this video to friends or another app',
              onTap: () {
                Navigator.of(ctx).pop();
                showXhareShareSheet(
                  context,
                  title: video.title,
                  url: xhareWebLink('/watch/${video.id}'),
                  heading: 'Share video',
                  videoId: video.id,
                  thumbUrl: video.thumbUrl,
                  authorName: me.displayName,
                  durationMs: video.durationMs,
                );
              },
            ),
            _MenuRow(
              icon: XhareIcons.copy,
              title: 'Copy video link',
              subtitle: xhareWebLink('/watch/${video.id}'),
              onTap: () async {
                Navigator.of(ctx).pop();
                await Clipboard.setData(ClipboardData(text: xhareWebLink('/watch/${video.id}')));
                if (mounted) showXhareToast(context, 'Video link copied');
              },
            ),
            _MenuRow(
              icon: XhareIcons.link,
              title: 'Copy channel URL',
              subtitle: xhareWebLink('/@${me.username}'),
              onTap: () async {
                Navigator.of(ctx).pop();
                await Clipboard.setData(ClipboardData(text: xhareWebLink('/@${me.username}')));
                if (mounted) showXhareToast(context, 'Channel URL copied');
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildVideoGrid(
    List<XhareVideo> list,
    String emptyMsg, {
    bool manage = false,
    XhareUser? me,
    bool paginate = false,
  }) {
    if (list.isEmpty) {
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(24, 56, 24, 96),
        children: [
          Center(
            child: Text(emptyMsg, style: TextStyle(color: context.palette.textMuted)),
          ),
        ],
      );
    }
    final showFooter = paginate && (_videosHasMore || _loadingMoreVideos);
    final grid = CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        SliverPadding(
          padding: EdgeInsets.fromLTRB(12, 12, 12, showFooter ? 12 : 96),
          sliver: SliverGrid(
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 3,
              childAspectRatio: 0.72,
              crossAxisSpacing: 8,
              mainAxisSpacing: 8,
            ),
            delegate: SliverChildBuilderDelegate(
              (_, i) {
                final v = list[i];
                return Stack(
                  fit: StackFit.expand,
                  children: [
                    XhareVideoGridCard(
                      video: v,
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => VideoWatchScreen(video: v)),
                      ),
                    ),
                    if (manage && me != null)
                      Positioned(
                        top: 6,
                        right: 6,
                        child: InkWell(
                          onTap: () => _showVideoActions(v, me),
                          borderRadius: BorderRadius.circular(14),
                          child: Container(
                            width: 26,
                            height: 26,
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.72),
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white24),
                            ),
                            child: const Icon(XhareIcons.moreDotsVertical, size: 14, color: Colors.white),
                          ),
                        ),
                      ),
                  ],
                );
              },
              childCount: list.length,
            ),
          ),
        ),
        if (showFooter)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 96),
              child: Center(
                child: _loadingMoreVideos
                    ? const SizedBox(
                        width: 24,
                        height: 24,
                        child: CircularProgressIndicator(strokeWidth: 2.2),
                      )
                    : OutlinedButton(
                        onPressed: _loadMoreVideos,
                        style: OutlinedButton.styleFrom(
                          shape: const StadiumBorder(),
                          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                        ),
                        child: Text(
                          'Load more (${_videos.length} of ${_videosTotal > _videos.length ? _videosTotal : _videos.length})',
                          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800),
                        ),
                      ),
              ),
            ),
          ),
      ],
    );
    if (!paginate) return grid;
    return NotificationListener<ScrollNotification>(
      onNotification: (notif) {
        if (_videosHasMore &&
            !_loadingMoreVideos &&
            notif.metrics.axis == Axis.vertical &&
            notif.metrics.pixels >= notif.metrics.maxScrollExtent - 380) {
          _loadMoreVideos();
        }
        return false;
      },
      child: grid,
    );
  }

  Widget _buildAboutTab(XhareUser me) {
    Widget infoRow(IconData icon, String label, String value) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 15, color: context.palette.accentInk),
            const SizedBox(width: 10),
            SizedBox(
              width: 92,
              child: Text(label, style: TextStyle(fontSize: 12, color: context.palette.textMuted, fontWeight: FontWeight.w700)),
            ),
            Expanded(
              child: Text(value, style: const TextStyle(fontSize: 12.5, height: 1.35)),
            ),
          ],
        ),
      );
    }

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 96),
      children: [
        Container(
          padding: const EdgeInsets.symmetric(vertical: 6),
          decoration: BoxDecoration(
            color: context.palette.surface1,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: context.palette.border),
            boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
          ),
          child: Column(
            children: [
              if (me.createdAt.isNotEmpty) ...[
                infoRow(XhareIcons.cake, 'Joined', _formatJoined(me.createdAt)),
                Divider(height: 1, color: context.palette.border),
              ],
              if (me.bio.isNotEmpty) ...[
                infoRow(XhareIcons.info, 'Bio', me.bio),
                Divider(height: 1, color: context.palette.border),
              ],
              if (me.location.isNotEmpty) ...[
                infoRow(XhareIcons.globe, 'Location', me.location),
                Divider(height: 1, color: context.palette.border),
              ],
              if (me.websiteUrl.isNotEmpty) ...[
                infoRow(XhareIcons.link, 'Website', me.websiteUrl),
                Divider(height: 1, color: context.palette.border),
              ],
              if (me.occupation.isNotEmpty) ...[
                infoRow(XhareIcons.user, 'Occupation', me.occupation),
                Divider(height: 1, color: context.palette.border),
              ],
              infoRow(XhareIcons.badgeCheck, 'Account', me.verified ? 'Verified creator' : 'Standard account'),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Text('TOTALS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _MiniPill(count: formatCompactCount(me.followerCount), label: context.l10n.t('profile.followers')),
            _MiniPill(count: formatCompactCount(me.followingCount), label: context.l10n.t('profile.following')),
            _MiniPill(count: formatCompactCount(_totalViews), label: context.l10n.t('profile.views')),
            _MiniPill(count: formatCompactCount(me.likeCount > 0 ? me.likeCount : _totalLikes), label: context.l10n.t('profile.likes')),
            _MiniPill(count: formatCompactCount(me.videoCount > 0 ? me.videoCount : _videos.length), label: context.l10n.t('tab.videos')),
          ],
        ),
        const SizedBox(height: 16),
        Text('CONTENT', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6)),
        const SizedBox(height: 8),
        Container(
          padding: const EdgeInsets.symmetric(vertical: 6),
          decoration: BoxDecoration(
            color: context.palette.surface1,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: context.palette.border),
            boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
          ),
          child: Column(
            children: [
              infoRow(XhareIcons.videoCamera, 'Videos', '${_videos.length} published videos'),
              Divider(height: 1, color: context.palette.border),
              infoRow(XhareIcons.timePast, 'Long videos', '${_videos.where((v) => v.kind.toUpperCase() == 'LONG' || v.durationMs >= 60000).length} long-form videos'),
              Divider(height: 1, color: context.palette.border),
              infoRow(XhareIcons.article, 'Posts', '${_posts.length} articles and posts'),
              Divider(height: 1, color: context.palette.border),
              infoRow(XhareIcons.folder, 'Playlists', '${_playlists.length} playlists'),
              Divider(height: 1, color: context.palette.border),
              infoRow(XhareIcons.bookmark, 'Saved', '${_saved.length} saved videos'),
              Divider(height: 1, color: context.palette.border),
              infoRow(XhareIcons.heart, 'Liked', '${_liked.length} liked videos'),
            ],
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = XhareStateScope.of(context);
    if (!state.isLoggedIn || state.me == null) {
      return const _AuthFormView();
    }

    final me = state.me!;
    final longVideos = _videos.where((v) => v.kind.toUpperCase() == 'LONG' || v.durationMs >= 60000).toList();
    final pinnedVideos = _videos.where(_isPinned).toList();

    return RefreshIndicator(
      notificationPredicate: (notif) =>
          notif.metrics.axis == Axis.vertical && (notif.depth == 0 || notif.depth == 2),
      onRefresh: () async {
        await Future.wait([
          state.refreshMe().catchError((_) {}),
          _loadAll(me.id),
        ]);
      },
      child: NestedScrollView(
        headerSliverBuilder: (_, _) => [
          SliverToBoxAdapter(
            child: Column(
              children: [
                // Web Image 11 Overlapping Banner Profile Card
                Container(
                  margin: const EdgeInsets.fromLTRB(14, 6, 14, 10),
                  decoration: BoxDecoration(
                    color: context.palette.surface1,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(color: context.palette.border),
                    boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: Stack(
                    children: [
                      SizedBox(
                        height: 122,
                        width: double.infinity,
                        child: me.bannerUrl.isNotEmpty
                            ? XhareNetworkImage(imageUrl: me.bannerUrl, fit: BoxFit.cover)
                            : Container(
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: [Color(0xFF24101B), Color(0xFF0F2122), context.palette.surface1],
                                    begin: Alignment.topLeft,
                                    end: Alignment.bottomRight,
                                  ),
                                ),
                                alignment: Alignment.center,
                                child: Opacity(
                                  opacity: 0.78,
                                  child: Image.asset('assets/images/logo_dark.png', height: 74, fit: BoxFit.contain),
                                ),
                              ),
                      ),
                      Container(
                        height: 122,
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topCenter,
                            end: Alignment.bottomCenter,
                            colors: [Colors.transparent, context.palette.surface1.withValues(alpha: 0.82), context.palette.surface1],
                          ),
                        ),
                      ),
                      // Top-left Camera button (Banner & Photo Edit) matching Website Mobile View
                      Positioned(
                        left: 12,
                        top: 12,
                        child: InkWell(
                          onTap: () => _showEditProfileSheet(me),
                          borderRadius: BorderRadius.circular(20),
                          child: Container(
                            width: 34,
                            height: 34,
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.65),
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white24),
                            ),
                            child: const Icon(Icons.camera_alt_outlined, size: 16, color: Colors.white),
                          ),
                        ),
                      ),
                      // Top-right Notifications Inbox & Settings Menu buttons matching Website Mobile View
                      Positioned(
                        right: 12,
                        top: 12,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            InkWell(
                              onTap: () => Navigator.of(context).push(
                                MaterialPageRoute(builder: (_) => const NotificationsScreen()),
                              ),
                              borderRadius: BorderRadius.circular(20),
                              child: Container(
                                width: 34,
                                height: 34,
                                decoration: BoxDecoration(
                                  color: Colors.black.withValues(alpha: 0.65),
                                  shape: BoxShape.circle,
                                  border: Border.all(color: Colors.white24),
                                ),
                                child: Stack(
                                  alignment: Alignment.center,
                                  children: [
                                    const Icon(XhareIcons.bell, size: 15, color: Colors.white),
                                    if (state.unreadNotifications > 0)
                                      Positioned(
                                        right: 7,
                                        top: 7,
                                        child: Container(
                                          width: 8,
                                          height: 8,
                                          decoration: const BoxDecoration(color: XhareColors.primary, shape: BoxShape.circle),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            InkWell(
                              onTap: () => _showProfileMenuSheet(context, me, state),
                              borderRadius: BorderRadius.circular(20),
                              child: Container(
                                width: 34,
                                height: 34,
                                decoration: BoxDecoration(
                                  color: Colors.black.withValues(alpha: 0.65),
                                  shape: BoxShape.circle,
                                  border: Border.all(color: Colors.white24),
                                ),
                                child: const Icon(XhareIcons.settings, size: 15, color: Colors.white),
                              ),
                            ),
                          ],
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 72, 16, 16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                XhareAvatar(
                                  imageUrl: me.avatarUrl,
                                  name: me.displayName,
                                  verified: me.verified,
                                  ring: true,
                                  radius: 34,
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Padding(
                                    padding: const EdgeInsets.only(bottom: 4),
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Flexible(
                                              child: Text(
                                                me.displayName,
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(fontSize: 17.5, fontWeight: FontWeight.w900),
                                              ),
                                            ),
                                              if (me.verified) ...[
                                                const SizedBox(width: 5),
                                                const Icon(Icons.verified_rounded, size: 15, color: XhareColors.primary),
                                              ],
                                          ],
                                        ),
                                        Text(
                                          '@${me.username}',
                                          style: TextStyle(
                                            color: context.palette.accentInk,
                                            fontWeight: FontWeight.w800,
                                            fontSize: 12.5,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            if (me.bio.isNotEmpty) ...[
                              const SizedBox(height: 10),
                              Text(me.bio, style: const TextStyle(fontSize: 13.5, height: 1.4)),
                            ],
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                _MiniPill(count: formatCompactCount(me.followerCount), label: context.l10n.t('profile.followers')),
                                _MiniPill(count: formatCompactCount(me.followingCount), label: context.l10n.t('profile.following')),
                                _MiniPill(count: formatCompactCount(_totalViews), label: context.l10n.t('profile.views')),
                                _MiniPill(count: formatCompactCount(me.likeCount > 0 ? me.likeCount : _totalLikes), label: context.l10n.t('profile.likes')),
                                _MiniPill(count: formatCompactCount(me.videoCount > 0 ? me.videoCount : _videos.length), label: context.l10n.t('tab.videos')),
                              ],
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                FilledButton.icon(
                                  onPressed: () => _showEditProfileSheet(me),
                                  style: FilledButton.styleFrom(
                                    backgroundColor: XhareColors.primary,
                                    foregroundColor: Colors.white,
                                    shape: const StadiumBorder(),
                                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                                  ),
                                  icon: const Icon(XhareIcons.edit, size: 14),
                                  label: Text(context.l10n.t('profile.editProfile'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                                ),
                                if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android)
                                  AnimatedBuilder(
                                    animation: XhareOfflineDownloadManager.instance,
                                    builder: (ctx, _) {
                                      final count = XhareOfflineDownloadManager.instance.items.length;
                                      return OutlinedButton.icon(
                                        onPressed: () => Navigator.of(context).push(
                                          MaterialPageRoute(
                                            builder: (_) => const OfflineDownloadsScreen(),
                                          ),
                                        ),
                                        style: OutlinedButton.styleFrom(
                                          foregroundColor: context.palette.text,
                                          backgroundColor: context.palette.surface2,
                                          side: BorderSide(color: context.palette.border),
                                          shape: const StadiumBorder(),
                                          padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 10),
                                        ),
                                        icon: const Icon(
                                          XhareIcons.download,
                                          size: 14,
                                          color: XhareColors.primary,
                                        ),
                                        label: Text(
                                          count > 0 ? 'Downloads ($count)' : 'Downloads',
                                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                                        ),
                                      );
                                    },
                                  ),
                                InkWell(
                                  onTap: () => showXhareShareSheet(
                                    context,
                                    title: '${me.displayName} (@${me.username}) on XHARE',
                                    url: xhareWebLink('/@${me.username}'),
                                    heading: context.l10n.t('profile.shareProfile'),
                                  ),
                                  borderRadius: BorderRadius.circular(24),
                                  child: Container(
                                    width: 40,
                                    height: 40,
                                    decoration: BoxDecoration(
                                      color: context.palette.surface2,
                                      shape: BoxShape.circle,
                                      border: Border.all(color: context.palette.border),
                                    ),
                                    child: Icon(XhareIcons.share, size: 16, color: context.palette.text),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                TabBar(
                  controller: _tabs,
                  isScrollable: true,
                  tabAlignment: TabAlignment.start,
                  indicatorColor: XhareColors.primary,
                  labelColor: context.palette.text,
                  unselectedLabelColor: context.palette.textMuted,
                  labelStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                  tabs: [
                    Tab(text: "${context.l10n.t('tab.videos')} (${formatCompactCount(_videosTotal > _videos.length ? _videosTotal : _videos.length)})"),
                    Tab(text: "${context.l10n.t('tab.longVideos')} (${formatCompactCount(_longVideosTotal > longVideos.length ? _longVideosTotal : longVideos.length)})"),
                    Tab(text: "${context.l10n.t('tab.posts')} (${_posts.length})"),
                    Tab(text: "${context.l10n.t('tab.playlists')} (${_playlists.length})"),
                    Tab(text: "${context.l10n.t('tab.pinned')} (${pinnedVideos.length})"),
                    Tab(text: context.l10n.t('tab.about')),
                    Tab(text: "${context.l10n.t('tab.saved')} (${_saved.length})"),
                    Tab(text: "${context.l10n.t('tab.liked')} (${_liked.length})"),
                  ],
                ),
              ],
            ),
          ),
        ],
        body: TabBarView(
          controller: _tabs,
          children: [
            _buildVideoGrid(_videos, 'No published videos yet.', manage: true, me: me, paginate: true),
            _buildVideoGrid(longVideos, 'No long-form videos yet.', manage: true, me: me, paginate: true),
            ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 96),
              children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  margin: const EdgeInsets.only(bottom: 14),
                  decoration: BoxDecoration(
                    color: context.palette.surface1,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: context.palette.border),
                    boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Articles, video stories, and downloadable resources published by @${me.username}.',
                        style: TextStyle(fontSize: 12.5, color: context.palette.textMuted, height: 1.4),
                      ),
                      const SizedBox(height: 10),
                      FilledButton.icon(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => const CreatorStudioScreen()),
                        ),
                        style: FilledButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                          shape: const StadiumBorder(),
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        icon: const Icon(XhareIcons.article, size: 13),
                        label: const Text('Open Posts Hub',
                            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                      ),
                    ],
                  ),
                ),
                if (_posts.isEmpty)
                  Padding(
                    padding: EdgeInsets.symmetric(vertical: 36),
                    child: Center(
                      child: Text('No posts published yet.',
                          style: TextStyle(color: context.palette.textMuted)),
                    ),
                  )
                else
                  ..._posts.asMap().entries.map((entry) {
                    final idx = entry.key;
                    final p = entry.value;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 14),
                      child: XhareProfilePostCard(
                        post: p,
                        onOpen: () async {
                          final updated = await Navigator.of(context).push<dynamic>(
                            MaterialPageRoute(builder: (_) => PostDetailScreen(post: p)),
                          );
                          if (updated is XharePost && mounted) {
                            setState(() => _posts[idx] = updated);
                          }
                        },
                        onLike: () async {
                          final next = !p.liked;
                          setState(() {
                            _posts[idx] = p.copyWith(
                              liked: next,
                              likeCount: (p.likeCount + (next ? 1 : -1)).clamp(0, 999999),
                            );
                          });
                          try {
                            await _repo.togglePostLike(p.id);
                          } catch (_) {
                            if (mounted) setState(() => _posts[idx] = p);
                          }
                        },
                        onSave: () async {
                          final next = !p.saved;
                          setState(() {
                            _posts[idx] = p.copyWith(
                              saved: next,
                              saveCount: (p.saveCount + (next ? 1 : -1)).clamp(0, 999999),
                            );
                          });
                          try {
                            await _repo.togglePostSave(p.id);
                          } catch (_) {
                            if (mounted) setState(() => _posts[idx] = p);
                          }
                        },
                        onShare: () => showXhareShareSheet(
                          context,
                          title: p.title,
                          url: xhareWebLink('/posts/${p.id}'),
                          heading: 'Share post',
                          postId: p.id,
                        ),
                      ),
                    );
                  }),
              ],
            ),
            ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 96),
              children: [
                FilledButton.icon(
                  onPressed: _showCreatePlaylistDialog,
                  style: FilledButton.styleFrom(
                    backgroundColor: XhareColors.primary,
                    foregroundColor: Colors.white,
                    shape: const StadiumBorder(),
                  ),
                  icon: const Icon(XhareIcons.plus, size: 14),
                  label: const Text('Create Playlist', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
                const SizedBox(height: 12),
                if (_playlists.isEmpty)
                  Padding(
                    padding: EdgeInsets.symmetric(vertical: 32),
                    child: Center(
                      child: Text('No playlists yet. Create one to organize your videos!',
                          style: TextStyle(color: context.palette.textMuted)),
                    ),
                  )
                else
                  ..._playlists.map(
                    (pl) => Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: context.palette.surface1,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: context.palette.border),
                      ),
                      child: Row(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(10),
                            child: pl.coverUrl.isNotEmpty
                                ? XhareNetworkImage(imageUrl: pl.coverUrl, width: 72, height: 54)
                                : Container(
                                    width: 72,
                                    height: 54,
                                    color: context.palette.surface2,
                                    child: Icon(XhareIcons.folder, color: context.palette.accentInk),
                                  ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(pl.title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                                Text('${pl.itemCount} videos \u00b7 ${pl.visibility}',
                                    style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
            _buildVideoGrid(pinnedVideos, 'No pinned videos yet.', manage: true, me: me),
            _buildAboutTab(me),
            _buildVideoGrid(_saved, 'Videos you bookmark appear here.'),
            _buildVideoGrid(_liked, 'Videos you like appear here.'),
          ],
        ),
      ),
    );
  }
}

class _MiniPill extends StatelessWidget {
  final String count;
  final String label;
  const _MiniPill({required this.count, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: context.palette.surface1,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: context.palette.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(count, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13)),
          const SizedBox(width: 5),
          Text(label, style: TextStyle(color: context.palette.textMuted, fontSize: 12)),
        ],
      ),
    );
  }
}

class _AuthFormView extends StatefulWidget {
  const _AuthFormView();

  @override
  State<_AuthFormView> createState() => _AuthFormViewState();
}

class _AuthFormViewState extends State<_AuthFormView> {
  final _identifierCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _usernameCtrl = TextEditingController();
  DateTime? _selectedDob;
  String _gender = 'PREFER_NOT_TO_SAY';
  bool _agreeTerms = false;
  bool _isSignup = false;
  bool _busy = false;
  bool _obscure = true;

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _passwordCtrl.dispose();
    _usernameCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final maxDate = DateTime(now.year - 13, now.month, now.day);
    final initial = _selectedDob ?? DateTime(now.year - 20, now.month, now.day);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial.isAfter(maxDate) ? maxDate : initial,
      firstDate: DateTime(1925, 1, 1),
      lastDate: maxDate,
      helpText: 'Select Date of Birth (13+)',
    );
    if (picked != null && mounted) {
      setState(() => _selectedDob = picked);
    }
  }

  Future<void> _submit() async {
    final id = _identifierCtrl.text.trim();
    final pass = _passwordCtrl.text;
    if (id.isEmpty || pass.isEmpty) {
      showXhareToast(context, context.l10n.t('auth.enterCredentials'), isError: true);
      return;
    }
    if (_isSignup) {
      if (!id.contains('@')) {
        showXhareToast(context, 'Enter a valid email address.', isError: true);
        return;
      }
      if (_usernameCtrl.text.trim().length < 3) {
        showXhareToast(context, 'Username must be at least 3 characters.', isError: true);
        return;
      }
      if (_selectedDob == null) {
        showXhareToast(context, 'Please select your Date of Birth (13+ required).', isError: true);
        return;
      }
      if (xhareCalculateAge(_selectedDob!) < 13) {
        showXhareToast(context, 'You must be at least 13 years old to use XHARE.', isError: true);
        return;
      }
      if (pass.length < 10) {
        showXhareToast(context, 'Password must be at least 10 characters.', isError: true);
        return;
      }
      if (!_agreeTerms) {
        showXhareToast(context, 'Please agree to the Terms of Service & Privacy Policy.', isError: true);
        return;
      }
    }
    setState(() => _busy = true);
    try {
      final state = XhareStateScope.of(context);
      if (_isSignup) {
        await state.signup(
          email: id.toLowerCase(),
          password: pass,
          username: _usernameCtrl.text.trim().toLowerCase(),
          dob: xhareFormatDobIso(_selectedDob!),
          gender: _gender,
        );
      } else {
        await state.login(id, pass);
      }
      if (mounted) showXhareToast(context, context.l10n.t('auth.welcome'));
    } on TwoFactorRequiredException catch (challenge) {
      if (!mounted) return;
      setState(() => _busy = false);
      final verified = await showXhare2faChallengeDialog(context, challenge);
      if (verified && mounted) {
        showXhareToast(context, context.l10n.t('auth.welcome'));
      }
      return;
    } catch (e) {
      if (mounted) showXhareToast(context, ApiClient.extractError(e), isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(24, 24, 24, 100),
      children: [
        const SizedBox(height: 8),
        AnimatedBuilder(
          animation: XhareOfflineDownloadManager.instance,
          builder: (context, _) {
            final mgr = XhareOfflineDownloadManager.instance;
            if (!mgr.supportsInAppOffline && mgr.savedCount == 0) {
              return const SizedBox.shrink();
            }
            final active = mgr.activeDownloads.where((d) => d.status != 'failed').length;
            if (mgr.savedCount == 0 && active == 0) {
              return const SizedBox.shrink();
            }
            return Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: InkWell(
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const OfflineDownloadsScreen()),
                ),
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: [
                        XhareColors.primary.withValues(alpha: 0.16),
                        const Color(0xFF170B10),
                      ],
                      begin: Alignment.centerLeft,
                      end: Alignment.centerRight,
                    ),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: XhareColors.primary.withValues(alpha: 0.45)),
                  ),
                  child: Row(
                    children: [
                      const Icon(XhareIcons.download, size: 17, color: XhareColors.primary),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Offline Downloads (${mgr.savedCount})',
                              style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13),
                            ),
                            Text(
                              active > 0
                                  ? 'Downloading $active · ${formatBytesCompact(mgr.totalBytes)} saved'
                                  : '${formatBytesCompact(mgr.totalBytes)} · Watch without internet',
                              style: TextStyle(fontSize: 11, color: context.palette.textMuted),
                            ),
                          ],
                        ),
                      ),
                      const Icon(XhareIcons.arrowRight, size: 14, color: Color(0xFFFF4D6D)),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
        const Center(child: XhareBrandLogo(height: 32)),
        const SizedBox(height: 14),
        Center(
          child: Text(
            _isSignup ? context.l10n.t('auth.createYourAccount') : context.l10n.t('auth.loginToXhare'),
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900),
          ),
        ),
        const SizedBox(height: 6),
        Center(
          child: Text(
            context.l10n.t('auth.subtitle'),
            textAlign: TextAlign.center,
            style: TextStyle(color: context.palette.textMuted, fontSize: 13),
          ),
        ),
        const SizedBox(height: 20),
        XhareGoogleSignInButton(
          label: _isSignup
              ? context.l10n.t('auth.signupGoogle')
              : context.l10n.t('auth.continueGoogle'),
        ),
        const SizedBox(height: 14),
        Row(
          children: [
            Expanded(child: Divider()),
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 12),
              child: Text(context.l10n.t('auth.or'), style: TextStyle(color: context.palette.textMuted, fontSize: 12)),
            ),
            Expanded(child: Divider()),
          ],
        ),
        const SizedBox(height: 14),
        TextField(
          controller: _identifierCtrl,
          keyboardType: TextInputType.emailAddress,
          decoration: InputDecoration(
            hintText: _isSignup
                ? context.l10n.t('auth.emailAddress')
                : context.l10n.t('auth.emailOrUsername'),
            prefixIcon: const Icon(XhareIcons.user, size: 17),
          ),
        ),
        if (_isSignup) ...[
          const SizedBox(height: 12),
          TextField(
            controller: _usernameCtrl,
            decoration: InputDecoration(
              hintText: context.l10n.t('auth.usernameLowercase'),
              prefixIcon: const Icon(XhareIcons.atSign, size: 17),
            ),
          ),
          const SizedBox(height: 12),
          InkWell(
            onTap: _pickDob,
            borderRadius: BorderRadius.circular(24),
            child: InputDecorator(
              decoration: InputDecoration(
                labelText: context.l10n.t('auth.dateOfBirth'),
                prefixIcon: const Icon(XhareIcons.cake, size: 17),
                suffixIcon: const Icon(XhareIcons.angleDown, size: 15),
              ),
              child: _selectedDob == null
                  ? Text(
                      'Tap to select birth date (13+)',
                      style: TextStyle(color: context.palette.textMuted, fontWeight: FontWeight.w500),
                    )
                  : Text(
                      () {
                        final age = xhareCalculateAge(_selectedDob!);
                        final tier = age < 18 ? 'Teen 13–17' : '18+';
                        return '${xhareFormatDobIso(_selectedDob!)}  ·  Age $age ($tier)';
                      }(),
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
            ),
          ),
          const SizedBox(height: 12),
          XhareDropdownFormField<String>(
            initialValue: _gender,
            label: context.l10n.t('auth.genderOptional'),
            items: const [
              XhareDropdownItem(value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say', subtitle: 'Private', icon: XhareIcons.user),
              XhareDropdownItem(value: 'MALE', label: 'Male', subtitle: 'He / Him', icon: XhareIcons.mars),
              XhareDropdownItem(value: 'FEMALE', label: 'Female', subtitle: 'She / Her', icon: XhareIcons.venus),
              XhareDropdownItem(value: 'NON_BINARY', label: 'Non-binary', subtitle: 'They / Them', icon: XhareIcons.venusMars),
            ],
            onChanged: (v) => setState(() => _gender = v ?? 'PREFER_NOT_TO_SAY'),
          ),
        ],
        const SizedBox(height: 12),
        TextField(
          controller: _passwordCtrl,
          obscureText: _obscure,
          onSubmitted: (_) => _submit(),
          decoration: InputDecoration(
            hintText: _isSignup ? '${context.l10n.t('auth.password')} (10+ chars)' : context.l10n.t('auth.password'),
            prefixIcon: const Icon(XhareIcons.lock, size: 17),
            suffixIcon: IconButton(
              icon: Icon(_obscure ? XhareIcons.eye : XhareIcons.eyeCrossed, size: 17),
              onPressed: () => setState(() => _obscure = !_obscure),
            ),
          ),
        ),
        if (!_isSignup)
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: () => showXhareForgotPasswordSheet(
                context,
                initialEmail: _identifierCtrl.text.contains('@') ? _identifierCtrl.text.trim() : '',
              ),
              child: Text(
                'Forgot password?',
                style: TextStyle(
                  color: context.palette.primary,
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: InkWell(
              onTap: () => setState(() => _agreeTerms = !_agreeTerms),
              borderRadius: BorderRadius.circular(12),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Checkbox(
                    value: _agreeTerms,
                    activeColor: XhareColors.primary,
                    visualDensity: VisualDensity.compact,
                    onChanged: (v) => setState(() => _agreeTerms = v == true),
                  ),
                  Expanded(
                    child: Text(
                      'I am 13+ and agree to the Terms of Service & Privacy Policy.',
                      style: TextStyle(fontSize: 12, color: context.palette.textMuted),
                    ),
                  ),
                ],
              ),
            ),
          ),
        const SizedBox(height: 14),
        FilledButton(
          onPressed: _busy ? null : _submit,
          style: FilledButton.styleFrom(
            backgroundColor: XhareColors.primary,
            foregroundColor: Colors.white,
            padding: const EdgeInsets.symmetric(vertical: 14),
            shape: const StadiumBorder(),
          ),
          child: _busy
              ? const SizedBox(
                  height: 18,
                  width: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                )
              : Text(
                  _isSignup ? context.l10n.t('auth.signup') : context.l10n.t('auth.login'),
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                ),
        ),
        const SizedBox(height: 14),
        Center(
          child: InkWell(
            onTap: () => setState(() => _isSignup = !_isSignup),
            borderRadius: BorderRadius.circular(12),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              child: Text.rich(
                TextSpan(
                  text: _isSignup
                      ? '${context.l10n.t('auth.alreadyHaveAccount')} '
                      : '${context.l10n.t('auth.newToXhare')} ',
                  style: TextStyle(color: context.palette.textMuted, fontSize: 13.5, fontWeight: FontWeight.w600),
                  children: [
                    TextSpan(
                      text: _isSignup
                          ? context.l10n.t('auth.login')
                          : context.l10n.t('auth.createAccount'),
                      style: TextStyle(color: context.palette.primary, fontWeight: FontWeight.w800),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Center(
          child: TextButton.icon(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const HelpCenterScreen()),
            ),
            icon: Icon(Icons.help_outline_rounded, size: 15, color: context.palette.textMuted),
            label: Text(context.l10n.t('auth.helpCenterTerms'),
                style: TextStyle(color: context.palette.textMuted, fontSize: 12.5)),
          ),
        ),
      ],
    );
  }
}

class _MenuRow extends StatelessWidget {
  final IconData icon;
  final Color? iconColor;
  final String title;
  final Color? titleColor;
  final String subtitle;
  final VoidCallback onTap;

  const _MenuRow({
    required this.icon,
    this.iconColor,
    required this.title,
    this.titleColor,
    required this.subtitle,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      leading: CircleAvatar(
        radius: 18,
        backgroundColor: context.palette.surface2,
        child: Icon(icon, size: 16, color: iconColor ?? context.palette.text),
      ),
      title: Text(title, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: titleColor ?? context.palette.text)),
      subtitle: Text(subtitle, style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
      trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
      onTap: onTap,
    );
  }
}
