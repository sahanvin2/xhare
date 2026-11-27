import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../l10n/app_strings.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../music/music_hub_screen.dart';
import '../posts/post_detail_screen.dart';
import '../studio/studio_screen.dart';
import '../videos/video_watch_screen.dart';
import 'help_wallet_screens.dart';
import 'content_preferences_screen.dart';
import 'data_export_screen.dart';
import 'notification_settings_screen.dart';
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
  final int? initialSection;

  const SettingsActivityScreen({super.key, this.initialTab = -1, this.initialSection});

  @override
  State<SettingsActivityScreen> createState() => _SettingsActivityScreenState();
}

class _SettingsActivityScreenState extends State<SettingsActivityScreen> with SingleTickerProviderStateMixin {
  final _repo = XhareRepository.instance;
  late final TabController _tabs;

  bool _loading = true;
  Map<String, dynamic> _activity = {};
  Map<String, dynamic> _privacy = {};
  List<Map<String, dynamic>> _linked = [];
  String _deleteReason = 'break';
  int _activityFilter = 0; // 0 History, 1 Reports, 2 Liked, 3 Saved, 4 Comments, 5 Games, 6 Blocked

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 9, vsync: this, initialIndex: _resolveInitialTab());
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
        _repo.fetchLinkedAccounts().catchError((_) => <Map<String, dynamic>>[]),
      ]);
      if (mounted) {
        setState(() {
          _activity = results[0] as Map<String, dynamic>;
          _privacy = results[1] as Map<String, dynamic>;
          _linked = results[2] as List<Map<String, dynamic>>;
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
                      color: active ? context.palette.primary : context.palette.surface1,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: active ? context.palette.primary : context.palette.border),
                    ),
                    child: Row(
                      children: [
                        Icon(f.$2, size: 13, color: active ? XhareColors.onMedia : context.palette.textMuted),
                        const SizedBox(width: 6),
                        Text(
                          '${f.$1} (${f.$3})',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: active ? XhareColors.onMedia : context.palette.textMuted,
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
                    icon: Icon(XhareIcons.cross, size: 13, color: context.palette.textMuted),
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
                        ? context.palette.textMuted
                        : XhareColors.warning;
                return Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(13),
                  decoration: BoxDecoration(
                    color: context.palette.surface1,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: context.palette.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: context.palette.surface2,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              (r['targetType'] ?? 'CONTENT').toString().toUpperCase(),
                              style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: context.palette.accentInk),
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
                            style: TextStyle(fontSize: 12.5, color: context.palette.textMuted, height: 1.4)),
                      ],
                      const SizedBox(height: 6),
                      Text(
                        'Submitted ${formatRelativeTime((r['createdAt'] ?? '').toString())} · Ref ${(r['id'] ?? '').toString().substring(0, ((r['id'] ?? '').toString().length).clamp(0, 10))}',
                        style: TextStyle(fontSize: 11, color: context.palette.textMuted),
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
                      color: context.palette.surface1,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: context.palette.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${isPost ? 'Post' : 'Video'}: ${c['targetTitle'] ?? ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: context.palette.accentInk),
                        ),
                        const SizedBox(height: 4),
                        Text((c['body'] ?? '').toString(), style: const TextStyle(fontSize: 13.5, height: 1.35)),
                        const SizedBox(height: 4),
                        Text(formatRelativeTime((c['createdAt'] ?? '').toString()),
                            style: TextStyle(fontSize: 11, color: context.palette.textMuted)),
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
                    color: context.palette.surface1,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: context.palette.border),
                  ),
                  child: Row(
                    children: [
                      Icon(won ? XhareIcons.trophy : XhareIcons.gamepad,
                          size: 18, color: won ? XhareColors.warning : context.palette.accentInk),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text((g['gameId'] ?? 'game').toString().toUpperCase(),
                                style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13.5)),
                            Text(
                              '${g['mode'] ?? 'solo'}${g['team'] != null ? ' · Team ${g['team']}' : ''} · ${formatRelativeTime((g['playedAt'] ?? '').toString())}',
                              style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                            ),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text('${g['score'] ?? 0} pts',
                              style: TextStyle(fontWeight: FontWeight.w900, color: context.palette.accentInk, fontSize: 13)),
                          Text(won ? 'Victory' : 'Played',
                              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: won ? XhareColors.success : context.palette.textMuted)),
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
                      color: context.palette.surface1,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: context.palette.border),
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
                              Text('@${u['username'] ?? ''}', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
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
                          child: Text(context.l10n.t('common.unblock'), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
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
              border: Border.all(color: context.palette.border),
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

  static const int _tabActivity = 0;
  static const int _tabAccount = 1;
  static const int _tabPrivacy = 2;
  static const int _tabSecurity = 3;
  static const int _tabNotifications = 4;
  static const int _tabContent = 5;
  static const int _tabLinked = 6;
  static const int _tabData = 7;
  static const int _tabDelete = 8;

  static const List<(String, String, String)> _deleteReasons = [
    ('break', 'Taking a break', 'I need time away from XHARE'),
    ('privacy', 'Privacy concerns', 'I am uncomfortable with how my data is used'),
    ('distracting', 'Too distracting', 'It takes too much of my time'),
    ('second_account', 'Second account', 'I have another account I use instead'),
    ('content', 'Content I do not want to see', 'The content on my feed is not for me'),
    ('other', 'Other', 'Another reason'),
  ];

  int _resolveInitialTab() {
    final section = widget.initialSection;
    if (section != null) {
      if (section >= _tabActivity && section <= _tabDelete) return section;
      return _tabActivity;
    }
    return switch (widget.initialTab) {
      0 => _tabAccount,
      1 => _tabPrivacy,
      2 => _tabContent,
      3 => _tabNotifications,
      4 => _tabAccount,
      5 => _tabSecurity,
      6 => _tabLinked,
      7 => _tabData,
      8 => _tabDelete,
      _ => _tabActivity,
    };
  }

  bool _pBool(String key, bool fallback) {
    final raw = _privacy[key];
    return raw is bool ? raw : fallback;
  }

  String _pChoice(String key, List<String> allowed, String fallback) {
    final raw = (_privacy[key] ?? '').toString().toUpperCase();
    return allowed.contains(raw) ? raw : fallback;
  }

  Future<void> _savePrivacy(Map<String, dynamic> patch) async {
    final previous = _privacy;
    final next = <String, dynamic>{
      'profileVisibility': _pChoice('profileVisibility', const ['PUBLIC', 'FRIENDS', 'PRIVATE'], 'PUBLIC'),
      'allowComments': _pBool('allowComments', true),
      'commentPermission': _pChoice('commentPermission', const ['EVERYONE', 'FOLLOWERS', 'NO_ONE'], 'EVERYONE'),
      'allowDuet': _pBool('allowDuet', true),
      'allowStitch': _pBool('allowStitch', true),
      'allowDownload': _pBool('allowDownload', true),
      'allowFindByPhone': _pBool('allowFindByPhone', false),
      'allowFindByEmail': _pBool('allowFindByEmail', false),
      'showLikedVideos': _pBool('showLikedVideos', true),
      'showFollowing': _pBool('showFollowing', true),
      'directMessages': _pChoice('directMessages', const ['EVERYONE', 'FOLLOWERS', 'NO_ONE'], 'EVERYONE'),
      ...patch,
    };
    if (patch.containsKey('commentPermission')) {
      next['allowComments'] = patch['commentPermission'] != 'NO_ONE';
    }
    if (patch['allowComments'] == true && next['commentPermission'] == 'NO_ONE') {
      next['commentPermission'] = 'EVERYONE';
    }
    setState(() => _privacy = next);
    try {
      final saved = await _repo.updatePrivacySettings(next);
      if (mounted) setState(() => _privacy = {...next, ...saved});
    } catch (e) {
      if (mounted) {
        setState(() => _privacy = previous);
        showXhareToast(context, e.toString(), isError: true);
      }
    }
  }

  Widget _buildAccountTab() {
    final state = XhareStateScope.of(context);
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 48),
        children: [
          if (state.me != null) ...[
            _SectionHeader(context.l10n.t('section.accountDetails')),
            _SettingsCard(children: [
              ListTile(
                leading: const Icon(XhareIcons.user, size: 17, color: XhareColors.primary),
                title: Text('${state.me!.displayName} (@${state.me!.username})',
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                subtitle: Text(
                  '${state.me!.location.isNotEmpty ? state.me!.location : "Location unset"} · ${state.me!.occupation.isNotEmpty ? state.me!.occupation : "Occupation unset"}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                ),
                trailing: Text(context.l10n.t('common.edit'), style: TextStyle(color: context.palette.accentInk, fontWeight: FontWeight.w800, fontSize: 12)),
                onTap: () => _showEditAccountSheet(state),
              ),
            ]),
            const SizedBox(height: 16),
          ],
          _SectionHeader(context.l10n.t('section.creatorWalletNotifications')),
          _SettingsCard(children: [
            ListTile(
              leading: const Icon(XhareIcons.wallet, size: 17, color: XhareColors.warning),
              title: Text(context.l10n.t('wallet.title'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('Balance, payouts, gifts and creator earnings', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const WalletScreen())),
            ),
            Divider(height: 1, color: context.palette.border),
            ListTile(
              leading: const Icon(XhareIcons.chart, size: 17, color: XhareColors.primary),
              title: const Text('Creator Studio & Analytics', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CreatorStudioScreen())),
            ),
            Divider(height: 1, color: context.palette.border),
            ListTile(
              leading: Icon(XhareIcons.bell, size: 17, color: context.palette.accentInk),
              title: const Text('Notification preferences', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('Likes, comments, followers, messages and email', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationSettingsScreen())),
            ),
            Divider(height: 1, color: context.palette.border),
            ListTile(
              leading: Icon(XhareIcons.envelope, size: 17, color: context.palette.accentInk),
              title: const Text('Notifications & Inbox', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsScreen())),
            ),
          ]),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.appearance')),
          _SettingsCard(children: [
            SwitchListTile(
              value: state.isDark,
              title: const Text('Dark appearance', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('AMOLED black theme tuned for XHARE', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              onChanged: (_) => state.toggleTheme(),
            ),
          ]),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.helpLegal')),
          _SettingsCard(children: [
            ListTile(
              leading: Icon(XhareIcons.interrogation, size: 17, color: context.palette.textMuted),
              title: const Text('Help Center, Support & Legal', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
              onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const HelpCenterScreen())),
            ),
          ]),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.accountActions')),
          _SettingsCard(children: [
            ListTile(
              leading: const Icon(XhareIcons.logout, size: 17, color: XhareColors.warning),
              title: Text(context.l10n.t('menu.logout'), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
              onTap: () async {
                await state.logout();
                if (mounted) Navigator.of(context).pop();
              },
            ),
          ]),
        ],
      ),
    );
  }
  Widget _buildPrivacyTab() {
    final visibility = _pChoice('profileVisibility', const ['PUBLIC', 'FRIENDS', 'PRIVATE'], 'PUBLIC');
    final commentPermission = _pChoice('commentPermission', const ['EVERYONE', 'FOLLOWERS', 'NO_ONE'], 'EVERYONE');
    final directMessages = _pChoice('directMessages', const ['EVERYONE', 'FOLLOWERS', 'NO_ONE'], 'EVERYONE');

    Widget choice(String value, String label, IconData icon) {
      final active = visibility == value;
      return ChoiceChip(
        label: Text(label),
        avatar: Icon(icon, size: 14, color: active ? Colors.white : context.palette.textMuted),
        selected: active,
        selectedColor: XhareColors.primary.withValues(alpha: 0.26),
        onSelected: (_) => _savePrivacy({'profileVisibility': value}),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 48),
        children: [
          _SectionHeader(context.l10n.t('section.profileVisibility')),
          _SettingsCard(children: [
            ListTile(
              leading: Icon(XhareIcons.lock, size: 17, color: context.palette.accentInk),
              title: Text('Who can see your profile', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
              subtitle: Text('Public, mutual friends, or approved followers only', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  choice('PUBLIC', 'Public', XhareIcons.globe),
                  choice('FRIENDS', 'Friends', XhareIcons.users),
                  choice('PRIVATE', 'Private', XhareIcons.lock),
                ],
              ),
            ),
          ]),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.profileContent')),
          _SettingsCard(children: [
            SwitchListTile(
              value: _pBool('showLikedVideos', true),
              title: const Text('Show liked videos', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('Display your liked videos on your profile', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              onChanged: (v) => _savePrivacy({'showLikedVideos': v}),
            ),
            Divider(height: 1, color: context.palette.border),
            SwitchListTile(
              value: _pBool('showFollowing', true),
              title: const Text('Show following list', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('Let others see the creators you follow', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              onChanged: (v) => _savePrivacy({'showFollowing': v}),
            ),
          ]),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.commentsInteractions')),
          _SettingsCard(children: [
            SwitchListTile(
              value: _pBool('allowComments', true),
              title: const Text('Allow comments', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'allowComments': v}),
            ),
            Divider(height: 1, color: context.palette.border),
            ListTile(
              title: const Text('Comment permission', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('Who can comment on your videos', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              trailing: DropdownButton<String>(
                value: commentPermission,
                underline: const SizedBox.shrink(),
                borderRadius: BorderRadius.circular(16),
                dropdownColor: context.palette.menuBg,
                style: TextStyle(color: context.palette.menuText, fontSize: 13.5, fontWeight: FontWeight.w600),
                iconEnabledColor: context.palette.textMuted,
                items: const [
                  DropdownMenuItem(value: 'EVERYONE', child: Text('Everyone')),
                  DropdownMenuItem(value: 'FOLLOWERS', child: Text('Followers')),
                  DropdownMenuItem(value: 'NO_ONE', child: Text('No one')),
                ],
                onChanged: (v) {
                  if (v != null) _savePrivacy({'commentPermission': v, 'allowComments': v != 'NO_ONE'});
                },
              ),
            ),
            Divider(height: 1, color: context.palette.border),
            SwitchListTile(
              value: _pBool('allowDuet', true),
              title: const Text('Allow Duet', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'allowDuet': v}),
            ),
            Divider(height: 1, color: context.palette.border),
            SwitchListTile(
              value: _pBool('allowStitch', true),
              title: const Text('Allow Stitch', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'allowStitch': v}),
            ),
            Divider(height: 1, color: context.palette.border),
            SwitchListTile(
              value: _pBool('allowDownload', true),
              title: const Text('Allow video downloads', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'allowDownload': v}),
            ),
          ]),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.directMessages')),
          _SettingsCard(children: [
            ListTile(
              leading: const Icon(XhareIcons.paperPlane, size: 17, color: XhareColors.primary),
              title: const Text('Who can message you', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              trailing: DropdownButton<String>(
                value: directMessages,
                underline: const SizedBox.shrink(),
                borderRadius: BorderRadius.circular(16),
                dropdownColor: context.palette.menuBg,
                style: TextStyle(color: context.palette.menuText, fontSize: 13.5, fontWeight: FontWeight.w600),
                iconEnabledColor: context.palette.textMuted,
                items: const [
                  DropdownMenuItem(value: 'EVERYONE', child: Text('Everyone')),
                  DropdownMenuItem(value: 'FOLLOWERS', child: Text('Followers')),
                  DropdownMenuItem(value: 'NO_ONE', child: Text('No one')),
                ],
                onChanged: (v) {
                  if (v != null) _savePrivacy({'directMessages': v});
                },
              ),
            ),
          ]),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.discoverability')),
          _SettingsCard(children: [
            SwitchListTile(
              value: _pBool('allowFindByPhone', false),
              title: const Text('Find me by phone number', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'allowFindByPhone': v}),
            ),
            Divider(height: 1, color: context.palette.border),
            SwitchListTile(
              value: _pBool('allowFindByEmail', false),
              title: const Text('Find me by email', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              onChanged: (v) => _savePrivacy({'allowFindByEmail': v}),
            ),
            Divider(height: 1, color: context.palette.border),
            ListTile(
              leading: const Icon(XhareIcons.ban, size: 17, color: XhareColors.danger),
              title: const Text('Blocked accounts', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('${_listOf('blockedUsers').length} blocked accounts managed in Activity',
                  style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
              onTap: () {
                setState(() => _activityFilter = 6);
                _tabs.animateTo(_tabActivity);
              },
            ),
          ]),
        ],
      ),
    );
  }
  Widget _buildSecurityTab() {
    final sessions = _listOf('sessions');
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 48),
        children: [
          _SectionHeader(context.l10n.t('section.security2fa')),
          _SettingsCard(children: [
            ListTile(
              leading: Icon(XhareIcons.lock, size: 17, color: context.palette.accentInk),
              title: const Text('Two-Factor Authentication (2FA)', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
              subtitle: Text('Protect your account with an Authenticator app code', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              trailing: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: XhareColors.primary, padding: const EdgeInsets.symmetric(horizontal: 12)),
                onPressed: () async {
                  try {
                    final setup = await _repo.setup2fa();
                    if (!mounted) return;
                    final secret = (setup['secret'] ?? setup['manualEntryKey'] ?? '').toString();
                    final codeCtrl = TextEditingController();
                    await showDialog<void>(
                      context: context,
                      builder: (ctx) => AlertDialog(
                        title: const Text('Enable 2FA', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
                        content: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Add this secret key to Google Authenticator / Authy:',
                                style: TextStyle(fontSize: 12, color: context.palette.textMuted)),
                            const SizedBox(height: 8),
                            SelectableText(secret, style: TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w900, color: context.palette.accentInk)),
                            const SizedBox(height: 12),
                            TextField(controller: codeCtrl, keyboardType: TextInputType.number,
                                decoration: const InputDecoration(labelText: '6-digit verification code')),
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
          _SectionHeader(context.l10n.t('section.safetyControls')),
          _SettingsCard(children: [
            ListTile(
              leading: const Icon(XhareIcons.shieldCheck, size: 17, color: XhareColors.primary),
              title: const Text('Privacy & safety controls', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('Comments, downloads, visibility and discoverability', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
              onTap: () => _tabs.animateTo(_tabPrivacy),
            ),
            Divider(height: 1, color: context.palette.border),
            ListTile(
              leading: const Icon(XhareIcons.ban, size: 17, color: XhareColors.danger),
              title: const Text('Blocked accounts', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              subtitle: Text('${_listOf('blockedUsers').length} blocked accounts', style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
              trailing: Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
              onTap: () {
                setState(() => _activityFilter = 6);
                _tabs.animateTo(_tabActivity);
              },
            ),
          ]),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.activeDevices')),
          _SettingsCard(children: [
            if (sessions.isEmpty)
              ListTile(
                leading: Icon(XhareIcons.mobileNotch, size: 17, color: context.palette.accentInk),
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
                  leading: Icon(XhareIcons.mobileNotch, size: 16, color: context.palette.accentInk),
                  title: Text(deviceLabel, maxLines: 1, overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                  subtitle: Text('IP $rawIp · Active ${formatRelativeTime((s['lastSeenAt'] ?? s['createdAt'] ?? '').toString())}',
                      style: TextStyle(fontSize: 11, color: context.palette.textMuted)),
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
        ],
      ),
    );
  }
  List<Map<String, dynamic>> _providerRows() {
    if (_linked.isNotEmpty) return _linked;
    return const [
      {'id': 'google', 'label': 'Google', 'iconLetter': 'G', 'connected': false},
      {'id': 'apple', 'label': 'Apple', 'iconLetter': 'A', 'connected': false},
      {'id': 'facebook', 'label': 'Facebook', 'iconLetter': 'f', 'connected': false},
      {'id': 'twitter', 'label': 'X / Twitter', 'iconLetter': 'X', 'connected': false},
      {'id': 'tiktok', 'label': 'TikTok', 'iconLetter': 'TT', 'connected': false},
    ];
  }

  Future<void> _refreshLinked() async {
    try {
      final linked = await _repo.fetchLinkedAccounts();
      if (mounted) setState(() => _linked = linked);
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _showConnectLinkedDialog({String initialProvider = 'google', String initialLabel = 'Google'}) async {
    final providers = _providerRows();
    String provider = initialProvider;
    final accountCtrl = TextEditingController();
    bool saving = false;
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialog) {
          var label = initialLabel;
          for (final p in providers) {
            if ((p['id'] ?? '').toString() == provider) {
              label = (p['label'] ?? provider).toString();
              break;
            }
          }
          return AlertDialog(
            title: const Text('Connect linked account', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Link your $label account to XHARE for faster sign-in and cross-posting.',
                    style: TextStyle(fontSize: 12, color: context.palette.textMuted, height: 1.4)),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: provider,
                  borderRadius: BorderRadius.circular(16),
                  dropdownColor: context.palette.menuBg,
                  style: TextStyle(color: context.palette.menuText, fontSize: 13.5, fontWeight: FontWeight.w600),
                  iconEnabledColor: context.palette.textMuted,
                  decoration: const InputDecoration(labelText: 'Provider', isDense: true),
                  items: [
                    for (final p in providers)
                      DropdownMenuItem(value: (p['id'] ?? '').toString(), child: Text((p['label'] ?? p['id'] ?? '').toString())),
                  ],
                  onChanged: saving ? null : (v) {
                    if (v != null) setDialog(() => provider = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: accountCtrl,
                  decoration: const InputDecoration(labelText: 'Email or @handle', hintText: 'you@example.com or @yourhandle'),
                ),
              ],
            ),
            actions: [
              TextButton(onPressed: saving ? null : () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
                onPressed: saving
                    ? null
                    : () async {
                        final account = accountCtrl.text.trim();
                        if (account.length < 3) {
                          showXhareToast(ctx, 'Enter the email or handle to link', isError: true);
                          return;
                        }
                        setDialog(() => saving = true);
                        try {
                          await _repo.connectLinkedAccount(provider: provider, account: account);
                          await _refreshLinked();
                          if (ctx.mounted) Navigator.of(ctx).pop();
                          if (mounted) showXhareToast(context, 'Linked account connected');
                        } catch (e) {
                          if (ctx.mounted) {
                            setDialog(() => saving = false);
                            showXhareToast(ctx, e.toString(), isError: true);
                          }
                        }
                      },
                child: Text(saving ? 'Connecting...' : 'Connect', style: const TextStyle(fontWeight: FontWeight.w800)),
              ),
            ],
          );
        },
      ),
    );
    accountCtrl.dispose();
  }

  Future<void> _disconnectLinkedAccount(String provider, String label) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Disconnect $label?', style: const TextStyle(fontWeight: FontWeight.w900)),
        content: Text('You will no longer be able to sign in with this provider or cross-post from XHARE.',
            style: TextStyle(fontSize: 13, color: context.palette.textMuted, height: 1.4)),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: Text(context.l10n.t('common.cancel'))),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: XhareColors.danger),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Disconnect'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await _repo.unlinkSocialAccount(provider);
      await _refreshLinked();
      if (mounted) showXhareToast(context, '$label disconnected');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Widget _buildLinkedAccountsTab() {
    final providers = _providerRows();
    return RefreshIndicator(
      onRefresh: _refreshLinked,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 48),
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: context.palette.surface1,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: context.palette.border),
            ),
            child: Text(
              'Connect social providers to sign in faster and share new uploads automatically. Disconnecting never deletes your XHARE account.',
              style: TextStyle(fontSize: 12.5, color: context.palette.textMuted, height: 1.4),
            ),
          ),
          const SizedBox(height: 16),
          _SectionHeader(context.l10n.t('section.linkedAccounts')),
          _SettingsCard(
            children: providers.asMap().entries.map((entry) {
              final item = entry.value;
              final provider = (item['id'] ?? '').toString();
              final label = (item['label'] ?? provider).toString();
              final connected = item['connected'] == true;
              final account = (item['email'] ?? item['account'] ?? '').toString();
              final letter = (item['iconLetter'] ?? (label.isNotEmpty ? label.substring(0, 1) : 'X')).toString();
              return Column(
                children: [
                  ListTile(
                    leading: CircleAvatar(
                      radius: 16,
                      backgroundColor: connected ? context.palette.success.withValues(alpha: 0.16) : context.palette.surface3,
                      child: Text(
                        letter,
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900,
                            color: connected ? context.palette.success : context.palette.textMuted),
                      ),
                    ),
                    title: Text(label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                    subtitle: Text(
                      connected ? (account.isNotEmpty ? account : 'Connected') : 'Not connected',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11.5, color: context.palette.textMuted),
                    ),
                    trailing: connected
                        ? OutlinedButton(
                            onPressed: () => _disconnectLinkedAccount(provider, label),
                            child: const Text('Disconnect', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                          )
                        : FilledButton(
                            style: FilledButton.styleFrom(backgroundColor: XhareColors.primary, padding: const EdgeInsets.symmetric(horizontal: 12)),
                            onPressed: () => _showConnectLinkedDialog(initialProvider: provider, initialLabel: label),
                            child: const Text('Connect', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                          ),
                  ),
                  if (entry.key < providers.length - 1) Divider(height: 1, color: context.palette.border),
                ],
              );
            }).toList(),
          ),
          const SizedBox(height: 14),
          OutlinedButton.icon(
            onPressed: () => _showConnectLinkedDialog(),
            icon: const Icon(XhareIcons.plus, size: 15),
            label: const Text('Connect another account', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
          ),
        ],
      ),
    );
  }
  Widget _buildDeleteTab() {
    const consequences = [
      'Your profile, videos and posts are hidden immediately.',
      'A 30-day recovery grace period begins before permanent deletion.',
      'After 30 days your account, content and personal data are erased.',
      'Active sessions are signed out and linked sign-in providers are removed.',
    ];
    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 48),
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: XhareColors.danger.withValues(alpha: 0.10),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: XhareColors.danger.withValues(alpha: 0.35)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Row(
                children: [
                  Icon(XhareIcons.exclamation, size: 17, color: XhareColors.danger),
                  SizedBox(width: 8),
                  Text('Deleting your account is permanent', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 14)),
                ],
              ),
              const SizedBox(height: 10),
              for (final line in consequences)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Padding(
                        padding: EdgeInsets.only(top: 4),
                        child: Icon(XhareIcons.angleRight, size: 12, color: XhareColors.danger),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(line, style: TextStyle(fontSize: 12.5, color: context.palette.textMuted, height: 1.35)),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 18),
        _SectionHeader(context.l10n.t('section.whyLeaving')),
        _SettingsCard(
          children: [
            for (var i = 0; i < _deleteReasons.length; i++) ...[
              InkWell(
                onTap: () => setState(() => _deleteReason = _deleteReasons[i].$1),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  child: Row(
                    children: [
                      Container(
                        width: 18,
                        height: 18,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: _deleteReason == _deleteReasons[i].$1 ? context.palette.primary : context.palette.border,
                            width: 2,
                          ),
                        ),
                        alignment: Alignment.center,
                        child: _deleteReason == _deleteReasons[i].$1
                            ? const CircleAvatar(radius: 4.5, backgroundColor: XhareColors.primary)
                            : null,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(_deleteReasons[i].$2, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                            Text(_deleteReasons[i].$3, style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              if (i < _deleteReasons.length - 1) Divider(height: 1, color: context.palette.border),
            ],
          ],
        ),
        const SizedBox(height: 18),
        FilledButton.icon(
          onPressed: () => _confirmDeleteAccount(_deleteReason),
          style: FilledButton.styleFrom(backgroundColor: XhareColors.danger, shape: const StadiumBorder(), padding: const EdgeInsets.symmetric(vertical: 13)),
          icon: const Icon(XhareIcons.trash, size: 16),
          label: Text(context.l10n.t('settings.deleteAccount'), style: const TextStyle(fontWeight: FontWeight.w900)),
        ),
      ],
    );
  }

  Future<void> _confirmDeleteAccount(String reason) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(context.l10n.t('settings.deleteAccount'), style: const TextStyle(fontWeight: FontWeight.w900)),
        content: Text(
          'Your account will be deactivated immediately with a 30-day recovery grace period before permanent deletion. This action cannot be undone after the grace period.',
          style: TextStyle(fontSize: 13, color: context.palette.textMuted, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: Text(context.l10n.t('common.cancel'))),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: XhareColors.danger),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(context.l10n.t('settings.deleteAccount')),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await _repo.requestDeleteAccount(reason);
      if (mounted) showXhareToast(context, 'Account scheduled for deletion (30-day grace period).');
      if (mounted) await XhareStateScope.of(context).logout();
      if (mounted) Navigator.of(context).pop();
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(context.l10n.t('settings.title'), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
        actions: [
          IconButton(
            tooltip: context.l10n.t('common.refresh'),
            icon: const Icon(XhareIcons.refresh, size: 17),
            onPressed: _loadAll,
          ),
        ],
        bottom: TabBar(
          controller: _tabs,
          isScrollable: true,
          tabAlignment: TabAlignment.start,
          indicatorColor: XhareColors.primary,
          labelColor: context.palette.text,
          unselectedLabelColor: context.palette.textMuted,
          labelStyle: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12.5),
          tabs: [
            Tab(text: context.l10n.t('settings.activity')),
            Tab(text: context.l10n.t('settings.account')),
            Tab(text: context.l10n.t('settings.privacy')),
            Tab(text: context.l10n.t('settings.security')),
            Tab(text: context.l10n.t('settings.alerts')),
            Tab(text: context.l10n.t('settings.content')),
            Tab(text: context.l10n.t('settings.linked')),
            Tab(text: context.l10n.t('settings.data')),
            Tab(text: context.l10n.t('settings.delete')),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabs,
              children: [
                _buildActivityTab(),
                _buildAccountTab(),
                _buildPrivacyTab(),
                _buildSecurityTab(),
                const NotificationSettingsScreen(embedded: true),
                const ContentPreferencesScreen(embedded: true),
                _buildLinkedAccountsTab(),
                const DataExportScreen(embedded: true),
                _buildDeleteTab(),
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
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: context.palette.textMuted, letterSpacing: 0.6),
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
        color: context.palette.surface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.palette.border),
        boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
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
        color: context.palette.surface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.palette.border),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 14, color: context.palette.accentInk),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 10, color: context.palette.textMuted)),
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
          color: context.palette.surface1,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: context.palette.border),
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
                        color: context.palette.surface2,
                        alignment: Alignment.center,
                        child: Icon(XhareIcons.play, size: 16, color: context.palette.textMuted),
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
                  Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, color: context.palette.textMuted)),
                ],
              ),
            ),
            if (trailing != null) trailing! else Icon(XhareIcons.angleRight, size: 14, color: context.palette.textMuted),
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
        color: context.palette.surface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: context.palette.border),
        boxShadow: [BoxShadow(color: context.palette.shadow, blurRadius: 10, offset: const Offset(0, 4))],
      ),
      child: Column(
        children: [
          Icon(icon, size: 30, color: context.palette.textMuted),
          const SizedBox(height: 10),
          Text(title, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
          const SizedBox(height: 4),
          Text(subtitle, textAlign: TextAlign.center, style: TextStyle(fontSize: 12.5, color: context.palette.textMuted, height: 1.4)),
        ],
      ),
    );
  }
}
