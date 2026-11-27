import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../music/music_hub_screen.dart';
import '../posts/post_detail_screen.dart';
import '../studio/studio_screen.dart';
import '../videos/video_watch_screen.dart';
import 'help_wallet_screens.dart';
import 'notifications_screen.dart';

/// Complete Native Profile Settings & Personal Activity Hub:
/// - Watch History (synced PostgreSQL, tap to replay, remove item, Clear All)
/// - My Reports & Safety Status (live moderation status + submit new report)
/// - Liked Content (Videos, Posts, Songs)
/// - Saved & Bookmarks (Videos, Posts)
/// - My Comments (Video & Post comments)
/// - Game Records (Arcade wins & high scores)
/// - Blocked Users (with 1-tap Unblock) & Active Sessions (with Revoke)
/// - Native Privacy, Language, Content Preferences, Linked Accounts & Account Deletion
class SettingsActivityScreen extends StatefulWidget {
  final int initialTab;

  const SettingsActivityScreen({super.key, this.initialTab = 0});

  @override
  State<SettingsActivityScreen> createState() => _SettingsActivityScreenState();
}

class _SettingsActivityScreenState extends State<SettingsActivityScreen> with SingleTickerProviderStateMixin {
  final _repo = XhareRepository.instance;
  late final TabController _tabs;

  bool _loading = true;
  Map<String, dynamic> _activity = {};
  Map<String, dynamic> _privacy = {};
  Map<String, dynamic> _content = {};
  Map<String, dynamic> _language = {};
  List<Map<String, dynamic>> _linked = [];
  int _activityFilter = 0; // 0 History, 1 Reports, 2 Liked, 3 Saved, 4 Comments, 5 Games, 6 Blocked

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 2, vsync: this, initialIndex: widget.initialTab.clamp(0, 1));
    XhareTelemetryService.instance.trackPage('/mobile/settings');
    _loadAll();
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _repo.fetchMyActivity().catchError((_) => <String, dynamic>{}),
        _repo.fetchPrivacySettings().catchError((_) => <String, dynamic>{}),
        _repo.fetchContentSettings().catchError((_) => <String, dynamic>{}),
        _repo.fetchLanguageSettings().catchError((_) => <String, dynamic>{}),
        _repo.fetchLinkedAccounts().catchError((_) => <Map<String, dynamic>>[]),
      ]);
      if (mounted) {
        setState(() {
          _activity = results[0] as Map<String, dynamic>;
          _privacy = results[1] as Map<String, dynamic>;
          _content = results[2] as Map<String, dynamic>;
          _language = results[3] as Map<String, dynamic>;
          _linked = results[4] as List<Map<String, dynamic>>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  List<Map<String, dynamic>> _listOf(String key) {
    final raw = _activity[key];
    if (raw is List) {
      return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
    }
    return const [];
  }

  Map<String, dynamic> get _stats {
    final raw = _activity['stats'];
    return raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
  }

  Future<void> _openVideoById(String id) async {
    try {
      final v = await _repo.fetchVideoById(id);
      if (mounted && v != null) {
        await Navigator.of(context).push(MaterialPageRoute(builder: (_) => VideoWatchScreen(video: v)));
      }
    } catch (_) {
      if (mounted) showXhareToast(context, 'Could not open video', isError: true);
    }
  }

  Future<void> _openPostById(String id) async {
    try {
      final p = await _repo.fetchPostById(id);
      if (mounted && p != null) {
        await Navigator.of(context).push(MaterialPageRoute(builder: (_) => PostDetailScreen(post: p)));
      }
    } catch (_) {
      if (mounted) showXhareToast(context, 'Could not open post', isError: true);
    }
  }

  Future<void> _savePrivacy(Map<String, dynamic> patch) async {
    final next = {..._privacy, ...patch};
    setState(() => _privacy = next);
    try {
      await _repo.updatePrivacySettings(next);
      if (mounted) showXhareToast(context, 'Privacy setting saved');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _saveContent(Map<String, dynamic> patch) async {
    final next = {..._content, ...patch};
    setState(() => _content = next);
    try {
      await _repo.updateContentSettings(next);
      if (mounted) showXhareToast(context, 'Preference saved');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _saveLanguage(Map<String, dynamic> patch) async {
    final next = {..._language, ...patch};
    setState(() => _language = next);
    try {
      await _repo.updateLanguageSettings(next);
      if (mounted) showXhareToast(context, 'Language preference saved');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _confirmDeleteAccount() async {
    final reasonCtrl = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF141418),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: XhareColors.darkBorder),
        ),
        title: const Text('Schedule Account Deletion', style: TextStyle(fontWeight: FontWeight.w900)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Your account will be deactivated immediately with a 30-day recovery grace period before permanent deletion.',
              style: TextStyle(fontSize: 13, color: XhareColors.darkTextMuted, height: 1.4),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: reasonCtrl,
              decoration: const InputDecoration(hintText: 'Reason (optional)'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: XhareColors.danger),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Delete Account'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      try {
        await _repo.requestDeleteAccount(reasonCtrl.text.trim());
        if (mounted) {
          showXhareToast(context, 'Account scheduled for deletion (30-day grace period).');
          await XhareStateScope.of(context).logout();
          if (mounted) Navigator.of(context).pop();
        }
      } catch (e) {
        if (mounted) showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Widget _buildActivityTab() {
    final watchHistory = _listOf('watchHistory');
    final reports = _listOf('reports');
    final likedVideos = _listOf('likedVideos');
    final likedPosts = _listOf('likedPosts');
    final likedSongs = _listOf('likedSongs');
    final savedVideos = _listOf('savedVideos');
    final savedPosts = _listOf('savedPosts');
    final comments = _listOf('comments');
    final games = _listOf('gameRecords');
    final blocked = _listOf('blockedUsers');

    final filters = [
      ('Watch History', XhareIcons.timePast, watchHistory.length),
      ('My Reports', XhareIcons.flag, reports.length),
      ('Liked', XhareIcons.heart, likedVideos.length + likedPosts.length + likedSongs.length),
      ('Saved', XhareIcons.bookmark, savedVideos.length + savedPosts.length),
      ('Comments', XhareIcons.comment, comments.length),
      ('Games', XhareIcons.gamepad, games.length),
      ('Blocked', XhareIcons.ban, blocked.length),
    ];

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 48),
        children: [
          // Compact Personal Summary Grid
          GridView.count(
            crossAxisCount: 4,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 8,
            mainAxisSpacing: 8,
            childAspectRatio: 1.08,
            children: [
              _StatChip(label: 'Watched', value: '${_stats['totalWatched'] ?? watchHistory.length}', icon: XhareIcons.timePast),
              _StatChip(label: 'Reports', value: '${_stats['totalReports'] ?? reports.length}', icon: XhareIcons.flag),
              _StatChip(label: 'Likes', value: '${_stats['totalLiked'] ?? (likedVideos.length + likedPosts.length + likedSongs.length)}', icon: XhareIcons.heart),
              _StatChip(label: 'Games', value: '${_stats['totalGames'] ?? games.length}', icon: XhareIcons.gamepad),
            ],
          ),
          const SizedBox(height: 12),

          // Activity Section Selector Pills
          SizedBox(
            height: 38,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: filters.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, idx) {
                final f = filters[idx];
                final active = _activityFilter == idx;
                return InkWell(
                  onTap: () => setState(() => _activityFilter = idx),
                  borderRadius: BorderRadius.circular(20),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 13),
                    decoration: BoxDecoration(
                      color: active ? XhareColors.primary : const Color(0xFF14141A),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: active ? XhareColors.primary : Colors.white.withValues(alpha: 0.08)),
                    ),
                    child: Row(
                      children: [
                        Icon(f.$2, size: 13, color: active ? Colors.white : XhareColors.darkTextMuted),
                        const SizedBox(width: 6),
                        Text(
                          '${f.$1} (${f.$3})',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: active ? Colors.white : Colors.white70,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 14),

          // 0: WATCH HISTORY
          if (_activityFilter == 0) ...[
            if (watchHistory.isNotEmpty)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(
                  onPressed: () async {
                    await _repo.clearWatchHistory();
                    if (mounted) {
                      setState(() => _activity['watchHistory'] = []);
                      showXhareToast(context, 'Watch history cleared');
                    }
                  },
                  icon: const Icon(XhareIcons.trash, size: 14, color: XhareColors.danger),
                  label: const Text('Clear All History', style: TextStyle(color: XhareColors.danger, fontSize: 12, fontWeight: FontWeight.w800)),
                ),
              ),
            if (watchHistory.isEmpty)
              const _EmptyRecordBox(
                icon: XhareIcons.timePast,
                title: 'No watch history yet',
                subtitle: 'Every video you watch on Mobile or Web syncs here automatically.',
              )
            else
              ...watchHistory.map((row) {
                final video = row['video'] is Map ? Map<String, dynamic>.from(row['video'] as Map) : <String, dynamic>{};
                final vid = (row['videoId'] ?? video['id'] ?? '').toString();
                final thumb = (video['thumbUrl'] ?? '').toString();
                final author = video['author'] is Map ? Map<String, dynamic>.from(video['author'] as Map) : null;
                final pct = (((row['progress'] as num?)?.toDouble() ?? 0.0) * 100).round();
                return _RecordTile(
                  thumbUrl: thumb,
                  title: (video['title'] ?? 'Video').toString(),
                  subtitle: '@${author?['username'] ?? 'creator'} · Watched ${formatRelativeTime((row['watchedAt'] ?? '').toString())} · $pct%',
                  onTap: () => _openVideoById(vid),
                  trailing: IconButton(
                    icon: const Icon(XhareIcons.cross, size: 13, color: XhareColors.darkTextMuted),
                    onPressed: () async {
                      await _repo.removeWatchHistoryItem(vid);
                      if (mounted) {
                        setState(() {
                          _activity['watchHistory'] = watchHistory.where((x) => (x['videoId'] ?? '') != vid).toList();
                        });
                      }
                    },
                  ),
                );
              }),
          ]

          // 1: MY REPORTS & SAFETY STATUS
          else if (_activityFilter == 1) ...[
            if (reports.isEmpty)
              const _EmptyRecordBox(
                icon: XhareIcons.shieldCheck,
                title: 'No reports submitted',
                subtitle: 'Reports you submit on videos, posts, or users appear here with live review status.',
              )
            else
              ...reports.map((r) {
                final status = (r['status'] ?? 'PENDING').toString().toUpperCase();
                final statusColor = status == 'RESOLVED'
                    ? XhareColors.success
                    : status == 'DISMISSED'
                        ? XhareColors.darkTextMuted
                        : XhareColors.warning;
                return Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(13),
                  decoration: BoxDecoration(
                    color: const Color(0xFF111116),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.07),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              (r['targetType'] ?? 'CONTENT').toString().toUpperCase(),
                              style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: XhareColors.accent),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              (r['category'] ?? r['reason'] ?? 'Report').toString().replaceAll('_', ' '),
                              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: statusColor.withValues(alpha: 0.16),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Text(status, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: statusColor)),
                          ),
                        ],
                      ),
                      if ((r['details'] ?? '').toString().isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Text((r['details'] ?? '').toString(),
                            style: const TextStyle(fontSize: 12.5, color: Colors.white70, height: 1.4)),
                      ],
                      const SizedBox(height: 6),
                      Text(
                        'Submitted ${formatRelativeTime((r['createdAt'] ?? '').toString())} · Ref ${(r['id'] ?? '').toString().substring(0, ((r['id'] ?? '').toString().length).clamp(0, 10))}',
                        style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                      ),
                    ],
                  ),
                );
              }),
          ]

          // 2: LIKED CONTENT
          else if (_activityFilter == 2) ...[
            if (likedVideos.isEmpty && likedPosts.isEmpty && likedSongs.isEmpty)
              const _EmptyRecordBox(
                icon: XhareIcons.heart,
                title: 'No liked items yet',
                subtitle: 'Videos, posts, and songs you like will appear here.',
              )
            else ...[
              ...likedVideos.map((lv) {
                final v = lv['video'] is Map ? Map<String, dynamic>.from(lv['video'] as Map) : <String, dynamic>{};
                return _RecordTile(
                  thumbUrl: (v['thumbUrl'] ?? '').toString(),
                  title: (v['title'] ?? 'Video').toString(),
                  subtitle: 'Video · Liked ${formatRelativeTime((lv['likedAt'] ?? '').toString())}',
                  onTap: () => _openVideoById((v['id'] ?? '').toString()),
                );
              }),
              ...likedPosts.map((lp) => _RecordTile(
                    thumbUrl: (lp['coverUrl'] ?? '').toString(),
                    title: (lp['title'] ?? 'Post').toString(),
                    subtitle: 'Post · @${lp['authorUsername'] ?? 'creator'} · Liked ${formatRelativeTime((lp['likedAt'] ?? '').toString())}',
                    onTap: () => _openPostById((lp['id'] ?? '').toString()),
                  )),
              ...likedSongs.map((ls) => _RecordTile(
                    thumbUrl: (ls['coverUrl'] ?? '').toString(),
                    title: (ls['title'] ?? 'Song').toString(),
                    subtitle: 'Music · ${ls['artistName'] ?? 'Artist'} · ${ls['genre'] ?? ''}',
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const MusicHubScreen())),
                  )),
            ],
          ]

          // 3: SAVED / BOOKMARKS
          else if (_activityFilter == 3) ...[
            if (savedVideos.isEmpty && savedPosts.isEmpty)
              const _EmptyRecordBox(
                icon: XhareIcons.bookmark,
                title: 'No saved items yet',
                subtitle: 'Bookmarked videos and articles appear here for quick access.',
              )
            else ...[
              ...savedVideos.map((sv) {
                final v = sv['video'] is Map ? Map<String, dynamic>.from(sv['video'] as Map) : <String, dynamic>{};
                return _RecordTile(
                  thumbUrl: (v['thumbUrl'] ?? '').toString(),
                  title: (v['title'] ?? 'Video').toString(),
                  subtitle: 'Video · Saved ${formatRelativeTime((sv['savedAt'] ?? '').toString())}',
                  onTap: () => _openVideoById((v['id'] ?? '').toString()),
                );
              }),
              ...savedPosts.map((sp) => _RecordTile(
                    thumbUrl: (sp['coverUrl'] ?? '').toString(),
                    title: (sp['title'] ?? 'Post').toString(),
                    subtitle: 'Post · @${sp['authorUsername'] ?? 'creator'} · Saved ${formatRelativeTime((sp['savedAt'] ?? '').toString())}',
                    onTap: () => _openPostById((sp['id'] ?? '').toString()),
                  )),
            ],
          ]

          // 4: MY COMMENTS
          else if (_activityFilter == 4) ...[
            if (comments.isEmpty)
              const _EmptyRecordBox(
                icon: XhareIcons.comment,
                title: 'No comments yet',
                subtitle: 'Comments you post across videos and articles appear here.',
              )
            else
              ...comments.map((c) {
                final isPost = (c['kind'] ?? '') == 'POST';
                final tid = (c['targetId'] ?? '').toString();
                return InkWell(
                  onTap: () => isPost ? _openPostById(tid) : _openVideoById(tid),
                  borderRadius: BorderRadius.circular(14),
                  child: Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFF111116),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${isPost ? 'Post' : 'Video'}: ${c['targetTitle'] ?? ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: XhareColors.accent),
                        ),
                        const SizedBox(height: 4),
                        Text((c['body'] ?? '').toString(), style: const TextStyle(fontSize: 13.5, height: 1.35)),
                        const SizedBox(height: 4),
                        Text(formatRelativeTime((c['createdAt'] ?? '').toString()),
                            style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted)),
                      ],
                    ),
                  ),
                );
              }),
          ]

          // 5: GAME RECORDS
          else if (_activityFilter == 5) ...[
            if (games.isEmpty)
              const _EmptyRecordBox(
                icon: XhareIcons.gamepad,
                title: 'No arcade matches yet',
                subtitle: 'Play any of the 9 games in XHARE Arcade to track your wins and scores.',
              )
            else
              ...games.map((g) {
                final won = g['won'] == true;
                return Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 11),
                  decoration: BoxDecoration(
                    color: const Color(0xFF111116),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                  ),
                  child: Row(
                    children: [
                      Icon(won ? XhareIcons.trophy : XhareIcons.gamepad,
                          size: 18, color: won ? XhareColors.warning : XhareColors.accent),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text((g['gameId'] ?? 'game').toString().toUpperCase(),
                                style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13.5)),
                            Text(
                              '${g['mode'] ?? 'solo'}${g['team'] != null ? ' · Team ${g['team']}' : ''} · ${formatRelativeTime((g['playedAt'] ?? '').toString())}',
                              style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                            ),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text('${g['score'] ?? 0} pts',
                              style: const TextStyle(fontWeight: FontWeight.w900, color: XhareColors.accent, fontSize: 13)),
                          Text(won ? 'Victory' : 'Played',
                              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: won ? XhareColors.success : XhareColors.darkTextMuted)),
                        ],
                      ),
                    ],
                  ),
                );
              }),
          ]

          // 6: BLOCKED USERS
          else ...[
            if (blocked.isEmpty)
              const _EmptyRecordBox(
                icon: XhareIcons.ban,
                title: 'No blocked accounts',
                subtitle: 'Accounts you block will appear here so you can unblock them anytime.',
              )
            else
              ...blocked.map((u) => Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    decoration: BoxDecoration(
                      color: const Color(0xFF111116),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
                    ),
                    child: Row(
                      children: [
                        XhareAvatar(imageUrl: (u['avatarUrl'] ?? '').toString(), name: (u['displayName'] ?? 'U').toString(), radius: 18),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text((u['displayName'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                              Text('@${u['username'] ?? ''}', style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                            ],
                          ),
                        ),
                        OutlinedButton(
                          onPressed: () async {
                            final uid = (u['id'] ?? '').toString();
                            await _repo.unblockUser(uid);
                            if (mounted) {
                              setState(() {
                                _activity['blockedUsers'] = blocked.where((x) => (x['id'] ?? '') != uid).toList();
                              });
                              showXhareToast(context, 'Unblocked @${u['username']}');
                            }
                          },
                          child: const Text('Unblock', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                        ),
                      ],
                    ),
                  )),
          ],
        ],
      ),
    );
  }

  Future<void> _showEditAccountSheet(XhareAppState state) async {
    final me = state.me!;
    final locCtrl = TextEditingController(text: me.location);
    final occCtrl = TextEditingController(text: me.occupation);
    final webCtrl = TextEditingController(text: me.websiteUrl);
    String dob = me.birthday;
    String gender = me.gender.isNotEmpty ? me.gender : 'Prefer not to say';
    bool saving = false;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) {
          final inset = MediaQuery.of(ctx).viewInsets.bottom;
          return Container(
            padding: EdgeInsets.fromLTRB(18, 14, 18, 22 + inset),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surface,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
              border: Border.all(color: XhareColors.darkBorder),
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('Account Information', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
                  const SizedBox(height: 10),
                  TextField(controller: webCtrl, decoration: const InputDecoration(labelText: 'Website URL', isDense: true)),
                  const SizedBox(height: 8),
                  TextField(controller: locCtrl, decoration: const InputDecoration(labelText: 'Location (City, Country)', isDense: true)),
                  const SizedBox(height: 8),
                  TextField(controller: occCtrl, decoration: const InputDecoration(labelText: 'Occupation / Role', isDense: true)),
                  const SizedBox(height: 8),
                  InkWell(
                    onTap: () async {
                      final now = DateTime.now();
                      final initial = DateTime.tryParse(dob) ?? DateTime(2002, 1, 1);
                      final maxDate = DateTime(now.year - 13, now.month, now.day);
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: initial.isAfter(maxDate) ? maxDate : initial,
                        firstDate: DateTime(1925, 1, 1),
                        lastDate: maxDate,
                      );
                      if (picked != null) {
                        setSheet(() => dob = '${picked.year.toString().padLeft(4, '0')}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}');
                      }
                    },
                    child: InputDecorator(
                      decoration: const InputDecoration(labelText: 'Date of Birth', suffixIcon: Icon(XhareIcons.cake, size: 15), isDense: true),
                      child: Text(dob.isNotEmpty ? dob : 'Select birthday'),
                    ),
                  ),
                  const SizedBox(height: 8),
                  XhareGenderSelectorField(value: gender, label: 'Gender', useDisplayValues: true, onChanged: (v) => setSheet(() => gender = v)),
                  const SizedBox(height: 14),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
                    onPressed: saving
                        ? null
                        : () async {
                            setSheet(() => saving = true);
                            try {
                              await _repo.updateMe(
                                websiteUrl: webCtrl.text.trim(),
                                location: locCtrl.text.trim(),
                                occupation: occCtrl.text.trim(),
                                birthday: dob.isNotEmpty ? dob : null,
                                gender: gender,
                              );
                              await state.refreshMe();
                              if (ctx.mounted) Navigator.of(ctx).pop();
                              if (mounted) showXhareToast(context, 'Account settings saved!');
                            } catch (e) {
                              if (mounted) showXhareToast(context, e.toString(), isError: true);
                              setSheet(() => saving = false);
                            }
                          },
                    child: Text(saving ? 'Saving...' : 'Save Changes', style: const TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
    locCtrl.dispose();
    occCtrl.dispose();
    webCtrl.dispose();
  }

  Widget _buildSettingsTab() {
    final state = XhareStateScope.of(context);
    final sessions = _listOf('sessions');
    final isPrivate = (_privacy['profileVisibility'] ?? 'PUBLIC').toString().toUpperCase() == 'PRIVATE';
    final allowComments = _privacy['allowComments'] != false;
    final allowDownload = _privacy['allowDownload'] != false;
    final showLiked = _privacy['showLikedVideos'] != false;
    final autoplay = _content['autoplay'] != false;
    final restricted = _content['restrictedMode'] == true;
    final quality = (_content['videoQuality'] ?? 'auto').toString();
    final autoTranslate = _language['autoTranslate'] == true;
    final bilingualSubs = _language['bilingualSubs'] != false;

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 48),
        children: [
          if (state.me != null) ...[
            const _SectionHeader('ACCOUNT DETAILS'),
            _SettingsCard(children: [
              ListTile(
                leading: const Icon(XhareIcons.user, size: 17, color: XhareColors.primary),
                title: Text('${state.me!.displayName} (@${state.me!.username})', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                subtitle: Text(
                  '${state.me!.location.isNotEmpty ? state.me!.location : "Location unset"} · ${state.me!.birthday.isNotEmpty ? state.me!.birthday : "DOB unset"} · ${state.me!.gender.isNotEmpty ? state.me!.gender : "Gender unset"}',
                  style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                ),
                trailing: const Text('Edit', style: TextStyle(color: XhareColors.accent, fontWeight: FontWeight.w800, fontSize: 12)),
                onTap: () => _showEditAccountSheet(state),
              ),
            ]),
            const SizedBox(height: 16),
          ],

          const _SectionHeader('QUICK SHORTCUTS'),
          _SettingsCard(children: [
            ListTile(
              leading: const Icon(XhareIcons.chart, size: 17, color: XhareColors.primary),
              title: const Text('Creator Studio & Analytics', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: const Icon(XhareIcons.angleRight, size: 14, color: XhareColors.darkTextMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CreatorStudioScreen())),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            ListTile(
              leading: const Icon(XhareIcons.wallet, size: 17, color: XhareColors.warning),
              title: const Text('Wallet & Coins', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: const Icon(XhareIcons.angleRight, size: 14, color: XhareColors.darkTextMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const WalletScreen())),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            ListTile(
              leading: const Icon(XhareIcons.bell, size: 17, color: XhareColors.accent),
              title: const Text('Notifications & Inbox', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: const Icon(XhareIcons.angleRight, size: 14, color: XhareColors.darkTextMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsScreen())),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            ListTile(
              leading: const Icon(XhareIcons.interrogation, size: 17, color: Colors.white70),
              title: const Text('Help Center, Support & Legal', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: const Icon(XhareIcons.angleRight, size: 14, color: XhareColors.darkTextMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const HelpCenterScreen())),
            ),
          ]),
          const SizedBox(height: 16),

          const _SectionHeader('PRIVACY & SAFETY'),
          _SettingsCard(children: [
            SwitchListTile(
              value: isPrivate,
              title: const Text('Private Account', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: const Text('Only approved followers can view your posts and videos', style: TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
              onChanged: (v) => _savePrivacy({'profileVisibility': v ? 'PRIVATE' : 'PUBLIC'}),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            SwitchListTile(
              value: allowComments,
              title: const Text('Allow Comments', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'allowComments': v}),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            SwitchListTile(
              value: allowDownload,
              title: const Text('Allow Video Downloads', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'allowDownload': v}),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            SwitchListTile(
              value: showLiked,
              title: const Text('Show Liked Videos on Profile', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'showLikedVideos': v}),
            ),
          ]),
          const SizedBox(height: 16),

          const _SectionHeader('PLAYBACK, QUALITY & LANGUAGE'),
          _SettingsCard(children: [
            SwitchListTile(
              value: autoplay,
              title: const Text('Autoplay Feed Videos', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _saveContent({'autoplay': v}),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            SwitchListTile(
              value: restricted,
              title: const Text('Restricted Mode', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: const Text('Filter mature or sensitive videos from feeds', style: TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
              onChanged: (v) => _saveContent({'restrictedMode': v}),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            ListTile(
              title: const Text('Preferred Streaming Quality', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: DropdownButton<String>(
                value: ['auto', 'high', 'data_saver'].contains(quality) ? quality : 'auto',
                underline: const SizedBox.shrink(),
                dropdownColor: const Color(0xFF16161E),
                items: const [
                  DropdownMenuItem(value: 'auto', child: Text('Auto')),
                  DropdownMenuItem(value: 'high', child: Text('HD (High)')),
                  DropdownMenuItem(value: 'data_saver', child: Text('Data Saver')),
                ],
                onChanged: (v) {
                  if (v != null) _saveContent({'videoQuality': v});
                },
              ),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            SwitchListTile(
              value: autoTranslate,
              title: const Text('Auto-Translate Captions', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _saveLanguage({'autoTranslate': v}),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            SwitchListTile(
              value: bilingualSubs,
              title: const Text('Bilingual Subtitles (CC)', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _saveLanguage({'bilingualSubs': v}),
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            SwitchListTile(
              value: state.isDark,
              title: const Text('Dark Appearance', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (_) => state.toggleTheme(),
            ),
          ]),
          const SizedBox(height: 16),

          const _SectionHeader('SECURITY & TWO-FACTOR AUTH (2FA)'),
          _SettingsCard(children: [
            ListTile(
              leading: const Icon(XhareIcons.lock, size: 17, color: XhareColors.accent),
              title: const Text('Two-Factor Authentication (2FA)', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
              subtitle: const Text('Protect your account with an Authenticator app code', style: TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
              trailing: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: XhareColors.primary, padding: const EdgeInsets.symmetric(horizontal: 12)),
                onPressed: () async {
                  try {
                    final setup = await _repo.setup2fa();
                    if (!context.mounted) return;
                    final secret = (setup['secret'] ?? setup['manualEntryKey'] ?? '').toString();
                    final codeCtrl = TextEditingController();
                    await showDialog<void>(
                      context: context,
                      builder: (ctx) => AlertDialog(
                        backgroundColor: const Color(0xFF14141D),
                        title: const Text('Enable 2FA', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                        content: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text('Add this secret key to Google Authenticator / Authy:', style: TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
                            const SizedBox(height: 8),
                            SelectableText(secret, style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w900, color: XhareColors.accent)),
                            const SizedBox(height: 12),
                            TextField(controller: codeCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: '6-digit verification code')),
                          ],
                        ),
                        actions: [
                          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
                          FilledButton(
                            onPressed: () async {
                              try {
                                await _repo.verify2fa(codeCtrl.text.trim());
                                if (ctx.mounted) Navigator.of(ctx).pop();
                                if (mounted) showXhareToast(context, '2FA enabled successfully!');
                              } catch (e) {
                                if (mounted) showXhareToast(context, e.toString(), isError: true);
                              }
                            },
                            child: const Text('Verify & Enable'),
                          ),
                        ],
                      ),
                    );
                    codeCtrl.dispose();
                  } catch (e) {
                    if (mounted) showXhareToast(context, e.toString(), isError: true);
                  }
                },
                child: const Text('Manage 2FA', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
              ),
            ),
          ]),
          const SizedBox(height: 16),

          if (_linked.isNotEmpty) ...[
            const _SectionHeader('LINKED ACCOUNTS'),
            _SettingsCard(
              children: _linked.asMap().entries.map((e) {
                final item = e.value;
                final connected = item['connected'] == true;
                return Column(
                  children: [
                    ListTile(
                      leading: CircleAvatar(
                        radius: 15,
                        backgroundColor: connected ? XhareColors.success.withValues(alpha: 0.16) : Colors.white10,
                        child: Text((item['iconLetter'] ?? 'X').toString(),
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: connected ? XhareColors.success : Colors.white70)),
                      ),
                      title: Text((item['label'] ?? '').toString(), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                      subtitle: Text(
                        connected ? (item['email'] ?? 'Connected').toString() : 'Not connected',
                        style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                      ),
                      trailing: Text(
                        connected ? 'Connected' : 'Off',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: connected ? XhareColors.success : XhareColors.darkTextMuted,
                        ),
                      ),
                    ),
                    if (e.key < _linked.length - 1) const Divider(height: 1, color: Color(0xFF1F1F28)),
                  ],
                );
              }).toList(),
            ),
            const SizedBox(height: 16),
          ],

          const _SectionHeader('ACTIVE DEVICES & SESSIONS'),
          _SettingsCard(children: [
            if (sessions.isEmpty)
              const ListTile(
                leading: Icon(XhareIcons.mobileNotch, size: 17, color: XhareColors.accent),
                title: Text('Current Device Active', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
              )
            else ...[
              ...sessions.take(6).map((s) {
                    final rawUa = (s['userAgent'] ?? 'XHARE Session').toString();
                    final lowerUa = rawUa.toLowerCase();
                    final deviceLabel = lowerUa.contains('xhare-mobile') || lowerUa.contains('android')
                        ? 'Android Device · XHARE'
                        : lowerUa.contains('iphone') || lowerUa.contains('ipad')
                            ? 'iPhone / iPad · Safari'
                            : lowerUa.contains('windows')
                                ? 'Windows PC · Browser'
                                : lowerUa.contains('mac os')
                                    ? 'Mac · Browser'
                                    : rawUa;
                    final rawIp = (s['ip'] ?? 'Hidden').toString().replaceFirst('::ffff:', '');
                    return ListTile(
                      leading: const Icon(XhareIcons.mobileNotch, size: 16, color: XhareColors.accent),
                      title: Text(
                        deviceLabel,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                      ),
                      subtitle: Text(
                        'IP $rawIp · Active ${formatRelativeTime((s['lastSeenAt'] ?? s['createdAt'] ?? '').toString())}',
                        style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                      ),
                    trailing: IconButton(
                      tooltip: 'Revoke session',
                      icon: const Icon(XhareIcons.cross, size: 13, color: XhareColors.danger),
                      onPressed: () async {
                        final sid = (s['id'] ?? '').toString();
                        await _repo.revokeSession(sid);
                        if (mounted) {
                          setState(() => _activity['sessions'] = sessions.where((x) => (x['id'] ?? '') != sid).toList());
                          showXhareToast(context, 'Session signed out');
                        }
                      },
                    ),
                  );
                }),
              if (sessions.length > 1)
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
                  child: OutlinedButton(
                    onPressed: () async {
                      await _repo.revokeOtherSessions();
                      if (mounted) {
                        showXhareToast(context, 'All other devices signed out');
                        _loadAll();
                      }
                    },
                    child: const Text('Sign Out All Other Devices', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                  ),
                ),
            ],
          ]),
          const SizedBox(height: 18),

          const _SectionHeader('ACCOUNT ACTIONS'),
          _SettingsCard(children: [
            ListTile(
              leading: const Icon(XhareIcons.logout, size: 17, color: XhareColors.warning),
              title: const Text('Log Out', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
              onTap: () async {
                await state.logout();
                if (mounted) Navigator.of(context).pop();
              },
            ),
            const Divider(height: 1, color: Color(0xFF1F1F28)),
            ListTile(
              leading: const Icon(XhareIcons.trash, size: 17, color: XhareColors.danger),
              title: const Text('Delete Account', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: XhareColors.danger)),
              onTap: _confirmDeleteAccount,
            ),
          ]),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: const Text('Settings & Activity', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(XhareIcons.refresh, size: 17),
            onPressed: _loadAll,
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          indicatorColor: XhareColors.primary,
          labelColor: Colors.white,
          unselectedLabelColor: XhareColors.darkTextMuted,
          labelStyle: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13),
          tabs: const [
            Tab(text: 'Your Activity & Records'),
            Tab(text: 'Account & Settings'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabs,
              children: [
                _buildActivityTab(),
                _buildSettingsTab(),
              ],
            ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String text;
  const _SectionHeader(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Text(
        text,
        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: XhareColors.darkTextMuted, letterSpacing: 0.6),
      ),
    );
  }
}

class _SettingsCard extends StatelessWidget {
  final List<Widget> children;
  const _SettingsCard({required this.children});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF111116),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
      ),
      child: Column(children: children),
    );
  }
}

class _StatChip extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  const _StatChip({required this.label, required this.value, required this.icon});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: const Color(0xFF111116),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 14, color: XhareColors.accent),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, color: XhareColors.darkTextMuted)),
        ],
      ),
    );
  }
}

class _RecordTile extends StatelessWidget {
  final String thumbUrl;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final Widget? trailing;

  const _RecordTile({
    required this.thumbUrl,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: const Color(0xFF111116),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
        ),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: SizedBox(
                width: 64,
                height: 44,
                child: thumbUrl.isNotEmpty
                    ? XhareNetworkImage(imageUrl: thumbUrl, fit: BoxFit.cover)
                    : Container(
                        color: const Color(0xFF1C1C24),
                        alignment: Alignment.center,
                        child: const Icon(XhareIcons.play, size: 16, color: Colors.white54),
                      ),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                  const SizedBox(height: 2),
                  Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                ],
              ),
            ),
            if (trailing != null) trailing! else const Icon(XhareIcons.angleRight, size: 14, color: XhareColors.darkTextMuted),
          ],
        ),
      ),
    );
  }
}

class _EmptyRecordBox extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;

  const _EmptyRecordBox({required this.icon, required this.title, required this.subtitle});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 34),
      decoration: BoxDecoration(
        color: const Color(0xFF111116),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: Colors.white.withValues(alpha: 0.08)),
      ),
      child: Column(
        children: [
          Icon(icon, size: 30, color: XhareColors.darkTextMuted),
          const SizedBox(height: 10),
          Text(title, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
          const SizedBox(height: 4),
          Text(subtitle, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12.5, color: XhareColors.darkTextMuted, height: 1.4)),
        ],
      ),
    );
  }
}
