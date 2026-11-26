import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import 'notifications_screen.dart';

/// User Profile screen + Auth Sign In / Sign Up view when signed out.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _repo = XhareRepository.instance;
  List<XhareVideo> _videos = [];
  String? _loadedId;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final me = XhareStateScope.of(context).me;
    if (me != null && me.id != _loadedId) {
      _loadedId = me.id;
      _loadVideos(me.id);
    } else if (me == null) {
      _loadedId = null;
      _videos = [];
    }
  }

  Future<void> _loadVideos(String userId) async {
    try {
      final list = await _repo.fetchUserVideos(userId);
      if (mounted) setState(() => _videos = list);
    } catch (_) {}
  }

  Future<void> _showEditProfileDialog(XhareUser me) async {
    final nameCtrl = TextEditingController(text: me.displayName);
    final bioCtrl = TextEditingController(text: me.bio);
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Edit Profile'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Display name')),
            const SizedBox(height: 10),
            TextField(
              controller: bioCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Bio'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              try {
                await _repo.updateMe(
                  displayName: nameCtrl.text.trim(),
                  bio: bioCtrl.text.trim(),
                );
                if (mounted) {
                  await XhareStateScope.of(context).refreshMe();
                  if (ctx.mounted) Navigator.of(ctx).pop();
                  if (mounted) showXhareToast(context, 'Profile updated');
                }
              } catch (e) {
                if (mounted) showXhareToast(context, e.toString(), isError: true);
              }
            },
            style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = XhareStateScope.of(context);
    if (!state.isLoggedIn || state.me == null) {
      return const _AuthFormView();
    }

    final me = state.me!;
    return RefreshIndicator(
      onRefresh: () async {
        await state.refreshMe();
        await _loadVideos(me.id);
      },
      child: ListView(
        padding: const EdgeInsets.only(bottom: 96),
        children: [
          SizedBox(
            height: 132,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (me.bannerUrl.isNotEmpty)
                  XhareNetworkImage(imageUrl: me.bannerUrl, fit: BoxFit.cover)
                else
                  Image.asset('assets/images/og_image.jpg', fit: BoxFit.cover),
                Container(
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.bottomCenter,
                      end: Alignment.topCenter,
                      colors: [Colors.black87, Colors.black26],
                    ),
                  ),
                ),
                Positioned(
                  left: 16,
                  right: 16,
                  bottom: 14,
                  child: Row(
                    children: [
                      XhareAvatar(
                        imageUrl: me.avatarUrl,
                        name: me.displayName,
                        verified: me.verified,
                        ring: true,
                        radius: 28,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              me.displayName,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 17,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                            Text(
                              '@${me.username}',
                              style: const TextStyle(color: Colors.white70, fontSize: 12.5),
                            ),
                          ],
                        ),
                      ),
                      OutlinedButton.icon(
                        onPressed: () => _showEditProfileDialog(me),
                        icon: const Icon(XhareIcons.edit, size: 14, color: Colors.white),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.white,
                          side: const BorderSide(color: Colors.white38),
                          shape: const StadiumBorder(),
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                        ),
                        label: const Text('Edit', style: TextStyle(fontSize: 12.5)),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),

          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    _StatChip(label: 'Following', count: me.followingCount),
                    const SizedBox(width: 12),
                    _StatChip(label: 'Followers', count: me.followerCount),
                    const SizedBox(width: 12),
                    _StatChip(label: 'Videos', count: me.videoCount),
                  ],
                ),
                if (me.bio.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Text(me.bio, style: const TextStyle(fontSize: 13.5)),
                ],
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => const NotificationsScreen()),
                        ),
                        icon: const Icon(XhareIcons.bell, size: 16),
                        label: Text(
                          state.unreadNotifications > 0
                              ? 'Inbox (${state.unreadNotifications})'
                              : 'Inbox',
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: state.toggleTheme,
                        icon: Icon(state.isDark ? XhareIcons.sun : XhareIcons.moon, size: 16),
                        label: Text(state.isDark ? 'Light Mode' : 'Dark Mode'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    IconButton.outlined(
                      tooltip: 'Log out',
                      onPressed: state.logout,
                      icon: const Icon(XhareIcons.logout, size: 17, color: XhareColors.danger),
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                const Text('My Videos', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800)),
                const SizedBox(height: 10),
                if (_videos.isEmpty)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 28),
                    child: Center(
                      child: Text('No published videos yet.',
                          style: TextStyle(color: XhareColors.darkTextMuted)),
                    ),
                  )
                else
                  GridView.builder(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 3,
                      childAspectRatio: 0.72,
                      crossAxisSpacing: 8,
                      mainAxisSpacing: 8,
                    ),
                    itemCount: _videos.length,
                    itemBuilder: (_, i) {
                      final v = _videos[i];
                      return GestureDetector(
                        onTap: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => XhareTheaterPlayerScreen(
                              videoUrl: v.videoUrl,
                              thumbUrl: v.thumbUrl,
                              title: v.title,
                            ),
                          ),
                        ),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              if (v.thumbUrl.isNotEmpty)
                                XhareNetworkImage(imageUrl: v.thumbUrl, fit: BoxFit.cover)
                              else
                                Container(color: XhareColors.darkSurface2),
                              Positioned(
                                left: 6,
                                bottom: 6,
                                child: Row(
                                  children: [
                                    const Icon(XhareIcons.play, color: Colors.white, size: 11),
                                    const SizedBox(width: 3),
                                    Text(
                                      formatCompactCount(v.viewCount),
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _StatChip extends StatelessWidget {
  final String label;
  final int count;

  const _StatChip({required this.label, required this.count});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: XhareColors.darkBorder),
        ),
        child: Column(
          children: [
            Text(formatCompactCount(count),
                style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
            Text(label,
                style: const TextStyle(color: XhareColors.darkTextMuted, fontSize: 11.5)),
          ],
        ),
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
  final _dobCtrl = TextEditingController(text: '2000-01-01');
  bool _isSignup = false;
  bool _busy = false;
  bool _obscure = true;

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _passwordCtrl.dispose();
    _usernameCtrl.dispose();
    _dobCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final id = _identifierCtrl.text.trim();
    final pass = _passwordCtrl.text;
    if (id.isEmpty || pass.isEmpty) {
      showXhareToast(context, 'Enter your credentials.', isError: true);
      return;
    }
    setState(() => _busy = true);
    try {
      final state = XhareStateScope.of(context);
      if (_isSignup) {
        await state.signup(
          email: id,
          password: pass,
          username: _usernameCtrl.text.trim(),
          dob: _dobCtrl.text.trim(),
        );
      } else {
        await state.login(id, pass);
      }
      if (mounted) showXhareToast(context, 'Welcome to XHARE!');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(24, 24, 24, 100),
      children: [
        const SizedBox(height: 12),
        const Center(child: XhareBrandLogo(height: 36)),
        const SizedBox(height: 14),
        Center(
          child: Text(
            _isSignup ? 'Create your XHARE account' : 'Log in to XHARE',
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900),
          ),
        ),
        const SizedBox(height: 6),
        const Center(
          child: Text(
            'Stream videos, join communities, and chat in real time.',
            style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 13),
          ),
        ),
        const SizedBox(height: 24),
        TextField(
          controller: _identifierCtrl,
          decoration: InputDecoration(
            hintText: _isSignup ? 'Email address' : 'Email or username',
            prefixIcon: const Icon(XhareIcons.user, size: 17),
          ),
        ),
        if (_isSignup) ...[
          const SizedBox(height: 12),
          TextField(
            controller: _usernameCtrl,
            decoration: const InputDecoration(
              hintText: 'Username (lowercase)',
              prefixIcon: Icon(XhareIcons.atSign, size: 17),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _dobCtrl,
            decoration: const InputDecoration(
              hintText: 'Date of birth (YYYY-MM-DD)',
              prefixIcon: Icon(XhareIcons.cake, size: 17),
            ),
          ),
        ],
        const SizedBox(height: 12),
        TextField(
          controller: _passwordCtrl,
          obscureText: _obscure,
          onSubmitted: (_) => _submit(),
          decoration: InputDecoration(
            hintText: 'Password',
            prefixIcon: const Icon(XhareIcons.lock, size: 17),
            suffixIcon: IconButton(
              icon: Icon(_obscure ? XhareIcons.eye : XhareIcons.eyeCrossed, size: 17),
              onPressed: () => setState(() => _obscure = !_obscure),
            ),
          ),
        ),
        const SizedBox(height: 18),
        FilledButton(
          onPressed: _busy ? null : _submit,
          style: FilledButton.styleFrom(
            backgroundColor: XhareColors.primary,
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
                  _isSignup ? 'Sign up' : 'Log in',
                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                ),
        ),
        const SizedBox(height: 12),
        TextButton(
          onPressed: () => setState(() => _isSignup = !_isSignup),
          child: Text(
            _isSignup ? 'Already have an account? Log in' : 'New to XHARE? Create an account',
            style: const TextStyle(color: XhareColors.accent, fontWeight: FontWeight.w700),
          ),
        ),
      ],
    );
  }
}
