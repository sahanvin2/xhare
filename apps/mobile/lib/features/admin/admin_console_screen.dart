import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';

/// Native Mobile Admin Console wired to `/api/v1/admin/*`
/// Tabs: Overview & Sri Lanka Geo, Live Visitors, Users & Identity, Videos & B2 Sync,
/// Moderation & Live, Finance & Controls.
class AdminConsoleScreen extends StatefulWidget {
  const AdminConsoleScreen({super.key});

  @override
  State<AdminConsoleScreen> createState() => _AdminConsoleScreenState();
}

class _AdminConsoleScreenState extends State<AdminConsoleScreen> with SingleTickerProviderStateMixin {
  final _repo = XhareRepository.instance;
  final _userSearchCtrl = TextEditingController();
  late final TabController _tabs;

  bool _loading = true;
  Map<String, dynamic> _analytics = {};
  Map<String, dynamic> _visitors = {};
  List<Map<String, dynamic>> _users = [];
  List<Map<String, dynamic>> _videos = [];
  List<Map<String, dynamic>> _reports = [];
  List<Map<String, dynamic>> _live = [];
  Map<String, dynamic> _finance = {};
  List<Map<String, dynamic>> _flags = [];

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 6, vsync: this);
    _loadAll();
  }

  @override
  void dispose() {
    _tabs.dispose();
    _userSearchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    setState(() => _loading = true);
    try {
      final res = await Future.wait([
        _repo.fetchAdminComprehensiveAnalytics().catchError((_) => <String, dynamic>{}),
        _repo.fetchAdminVisitors().catchError((_) => <String, dynamic>{}),
        _repo.fetchAdminUsers(query: _userSearchCtrl.text).catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchAdminVideos().catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchAdminReports().catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchAdminLiveStreams().catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchAdminFinance().catchError((_) => <String, dynamic>{}),
        _repo.fetchAdminFeatureFlags().catchError((_) => <Map<String, dynamic>>[]),
      ]);
      if (mounted) {
        setState(() {
          _analytics = res[0] as Map<String, dynamic>;
          _visitors = res[1] as Map<String, dynamic>;
          _users = res[2] as List<Map<String, dynamic>>;
          _videos = res[3] as List<Map<String, dynamic>>;
          _reports = res[4] as List<Map<String, dynamic>>;
          _live = res[5] as List<Map<String, dynamic>>;
          _finance = res[6] as Map<String, dynamic>;
          _flags = res[7] as List<Map<String, dynamic>>;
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
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(icon: const Icon(XhareIcons.angleLeft, size: 19), onPressed: () => Navigator.of(context).pop()),
        title: const Row(
          children: [
            Icon(XhareIcons.shieldCheck, color: XhareColors.warning, size: 18),
            SizedBox(width: 8),
            Text('Admin Console', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
          ],
        ),
        actions: [
          IconButton(icon: const Icon(XhareIcons.refresh, size: 17), onPressed: _loadAll),
        ],
        bottom: TabBar(
          controller: _tabs,
          isScrollable: true,
          tabAlignment: TabAlignment.start,
          indicatorColor: XhareColors.primary,
          labelColor: context.palette.text,
          unselectedLabelColor: context.palette.textMuted,
          tabs: const [
            Tab(text: 'Overview & Geo'),
            Tab(text: 'Visitors'),
            Tab(text: 'Users'),
            Tab(text: 'Videos'),
            Tab(text: 'Moderation'),
            Tab(text: 'Finance & Ops'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : TabBarView(
              controller: _tabs,
              children: [
                _buildOverviewTab(),
                _buildVisitorsTab(),
                _buildUsersTab(),
                _buildVideosTab(),
                _buildModerationTab(),
                _buildFinanceOpsTab(),
              ],
            ),
    );
  }

  Widget _buildOverviewTab() {
    final kpis = _analytics['kpis'] is Map ? _analytics['kpis'] as Map : const {};
    final cities = (_analytics['cityTraffic'] is List) ? (_analytics['cityTraffic'] as List).whereType<Map>().toList() : const <Map>[];
    final topVideos = (_analytics['mostWatchedVideos'] is List) ? (_analytics['mostWatchedVideos'] as List).whereType<Map>().toList() : const <Map>[];
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _AdminKpi(label: 'Total Views', value: '${kpis['totalViews'] ?? 0}', color: XhareColors.accent),
              _AdminKpi(label: 'Watch Hours', value: '${kpis['totalWatchHours'] ?? 0}h', color: XhareColors.primary),
              _AdminKpi(label: 'Completion', value: '${kpis['avgCompletionRate'] ?? 0}%', color: XhareColors.success),
              _AdminKpi(label: 'Avg Rating', value: '${kpis['avgRating'] ?? 0}★', color: XhareColors.warning),
            ],
          ),
          const SizedBox(height: 16),
          const Text('SRI LANKA TRAFFIC BY DISTRICT', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: XhareColors.accent, letterSpacing: 0.6)),
          const SizedBox(height: 8),
          if (cities.isEmpty)
            const Text('No city traffic recorded yet.', style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 12))
          else
            ...cities.take(10).map((c) => Container(
                  margin: const EdgeInsets.only(bottom: 6),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                  decoration: BoxDecoration(color: XhareColors.darkSurface1, borderRadius: BorderRadius.circular(12), border: Border.all(color: XhareColors.darkBorder)),
                  child: Row(
                    children: [
                      const Icon(XhareIcons.globe, size: 14, color: XhareColors.primary),
                      const SizedBox(width: 8),
                      Expanded(child: Text((c['name'] ?? 'Unknown').toString(), style: const TextStyle(fontWeight: FontWeight.w700))),
                      Text('${c['views'] ?? 0} views', style: const TextStyle(fontWeight: FontWeight.w900, color: XhareColors.accent, fontSize: 12.5)),
                    ],
                  ),
                )),
          const SizedBox(height: 16),
          const Text('MOST WATCHED VIDEOS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: XhareColors.darkTextMuted, letterSpacing: 0.6)),
          const SizedBox(height: 8),
          ...topVideos.take(8).map((v) => ListTile(
                dense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                title: Text((v['title'] ?? 'Video').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                subtitle: Text('@${v['author'] is Map ? v['author']['username'] : 'creator'} · ${v['completionRate'] ?? 0}% completion', style: const TextStyle(fontSize: 11.5)),
                trailing: Text('${v['viewCount'] ?? 0}', style: const TextStyle(fontWeight: FontWeight.w900, color: XhareColors.accent)),
              )),
        ],
      ),
    );
  }

  Widget _buildVisitorsTab() {
    final summary = _visitors['summary'] is Map ? _visitors['summary'] as Map : const {};
    final items = (_visitors['items'] is List) ? (_visitors['items'] as List).whereType<Map>().toList() : const <Map>[];
    return RefreshIndicator(
      onRefresh: _loadAll,
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _AdminKpi(label: 'Online Now', value: '${summary['onlineNow'] ?? 0}', color: XhareColors.success),
              _AdminKpi(label: '24h Sessions', value: '${summary['totalSessions24h'] ?? 0}', color: XhareColors.accent),
              _AdminKpi(label: 'Mobile App', value: '${summary['mobileAppCount'] ?? 0}', color: XhareColors.primary),
              _AdminKpi(label: 'Desktop', value: '${summary['desktopCount'] ?? 0}', color: XhareColors.warning),
            ],
          ),
          const SizedBox(height: 14),
          ...items.take(30).map((s) {
            final online = s['online'] == true;
            return Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(
                color: XhareColors.darkSurface1,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: online ? XhareColors.success.withValues(alpha: 0.45) : XhareColors.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.circle, size: 9, color: online ? XhareColors.success : Colors.grey),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          '${s['userDisplayName'] ?? 'Guest'} · ${s['clientPlatform'] ?? s['deviceCategory'] ?? 'Unknown'}',
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                        ),
                      ),
                      Text((s['city'] ?? s['country'] ?? 'Unknown').toString(), style: const TextStyle(fontSize: 11.5, color: XhareColors.accent, fontWeight: FontWeight.w700)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${s['osName'] ?? ''} ${s['browserName'] ?? ''} · ${s['carrierIsp'] ?? s['ipAddress'] ?? ''} · Page: ${s['activePage'] ?? '/'}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildUsersTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _userSearchCtrl,
                  onSubmitted: (_) => _loadAll(),
                  decoration: const InputDecoration(hintText: 'Search users by username or email...', isDense: true, prefixIcon: Icon(XhareIcons.search, size: 16)),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(onPressed: _loadAll, child: const Text('Find')),
            ],
          ),
        ),
        Expanded(
          child: ListView.separated(
            padding: const EdgeInsets.all(14),
            itemCount: _users.length,
            separatorBuilder: (_, _) => const SizedBox(height: 8),
            itemBuilder: (_, i) {
              final u = _users[i];
              final uid = (u['id'] ?? '').toString();
              final suspended = u['suspended'] == true || u['status'] == 'SUSPENDED';
              return Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: XhareColors.darkSurface1, borderRadius: BorderRadius.circular(14), border: Border.all(color: XhareColors.darkBorder)),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${u['displayName'] ?? u['username']} (@${u['username']})', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                          Text('${u['email'] ?? ''} · Role: ${u['role'] ?? 'USER'}', style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                        ],
                      ),
                    ),
                    PopupMenuButton<String>(
                      onSelected: (act) async {
                        try {
                          if (act == 'suspend') {
                            await _repo.suspendAdminUser(uid, suspended: !suspended);
                          } else if (act == 'kill') {
                            await _repo.killAdminUserSessions(uid);
                          } else if (act == 'strike') {
                            await _repo.issueAdminStrike(uid, reason: 'Policy violation');
                          }
                          if (mounted) {
                            showXhareToast(context, 'Action "$act" applied');
                            _loadAll();
                          }
                        } catch (e) {
                          if (mounted) showXhareToast(context, e.toString(), isError: true);
                        }
                      },
                      itemBuilder: (_) => [
                        PopupMenuItem(value: 'suspend', child: Text(suspended ? 'Unsuspend User' : 'Suspend User')),
                        const PopupMenuItem(value: 'kill', child: Text('Revoke All Sessions')),
                        const PopupMenuItem(value: 'strike', child: Text('Issue Strike')),
                      ],
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildVideosTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
          child: Row(
            children: [
              Text('${_videos.length} Videos', style: const TextStyle(fontWeight: FontWeight.w900)),
              const Spacer(),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: XhareColors.accent, foregroundColor: Colors.black),
                onPressed: () async {
                  await _repo.syncAdminVideosB2();
                  if (mounted) {
                    showXhareToast(context, 'Backblaze B2 sync triggered!');
                    _loadAll();
                  }
                },
                icon: const Icon(XhareIcons.refresh, size: 14),
                label: const Text('Sync B2', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 12)),
              ),
            ],
          ),
        ),
        Expanded(
          child: ListView.separated(
            padding: const EdgeInsets.all(14),
            itemCount: _videos.length,
            separatorBuilder: (_, _) => const SizedBox(height: 8),
            itemBuilder: (_, i) {
              final v = _videos[i];
              final vid = (v['id'] ?? '').toString();
              return Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: XhareColors.darkSurface1, borderRadius: BorderRadius.circular(14), border: Border.all(color: XhareColors.darkBorder)),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text((v['title'] ?? 'Video').toString(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                          Text('Status: ${v['status'] ?? 'PUBLISHED'} · Views: ${v['viewCount'] ?? 0}', style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                        ],
                      ),
                    ),
                    PopupMenuButton<String>(
                      onSelected: (st) async {
                        await _repo.updateAdminVideoStatus(vid, st);
                        if (mounted) _loadAll();
                      },
                      itemBuilder: (_) => const [
                        PopupMenuItem(value: 'PUBLISHED', child: Text('Approve / Publish')),
                        PopupMenuItem(value: 'HIDDEN', child: Text('Hide Video')),
                        PopupMenuItem(value: 'REMOVED', child: Text('Remove Video')),
                      ],
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildModerationTab() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Text('ACTIVE LIVE STREAMS (${_live.length})', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: XhareColors.primary)),
        const SizedBox(height: 8),
        if (_live.isEmpty)
          const Text('No active live streams.', style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 12))
        else
          ..._live.map((l) => ListTile(
                title: Text((l['title'] ?? 'Stream').toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                trailing: TextButton(
                  onPressed: () async {
                    await _repo.endAdminLiveStream((l['id'] ?? '').toString());
                    if (mounted) _loadAll();
                  },
                  child: const Text('Force End', style: TextStyle(color: XhareColors.danger)),
                ),
              )),
        const SizedBox(height: 16),
        Text('MODERATION REPORTS (${_reports.length})', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: XhareColors.warning)),
        const SizedBox(height: 8),
        if (_reports.isEmpty)
          const Text('Queue is clear — zero pending reports.', style: TextStyle(color: XhareColors.darkTextMuted, fontSize: 12))
        else
          ..._reports.map((r) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: XhareColors.darkSurface1, borderRadius: BorderRadius.circular(14), border: Border.all(color: XhareColors.darkBorder)),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text((r['reason'] ?? 'Report').toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                          Text('Status: ${r['status'] ?? 'OPEN'}', style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                        ],
                      ),
                    ),
                    TextButton(
                      onPressed: () async {
                        await _repo.resolveAdminReport((r['id'] ?? '').toString(), 'RESOLVED');
                        if (mounted) _loadAll();
                      },
                      child: const Text('Resolve'),
                    ),
                  ],
                ),
              )),
      ],
    );
  }

  Widget _buildFinanceOpsTab() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _AdminKpi(label: 'Total Revenue', value: '${_finance['totalRevenueLkr'] ?? 0} LKR', color: XhareColors.success),
            _AdminKpi(label: 'Orders', value: '${_finance['totalOrders'] ?? 0}', color: XhareColors.accent),
            _AdminKpi(label: 'Payouts', value: '${_finance['pendingPayouts'] ?? 0}', color: XhareColors.warning),
          ],
        ),
        const SizedBox(height: 16),
        const Text('FEATURE FLAGS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: XhareColors.accent)),
        const SizedBox(height: 8),
        ..._flags.map((f) {
          final key = (f['key'] ?? '').toString();
          final enabled = f['enabled'] == true;
          return SwitchListTile(
            title: Text(key, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
            value: enabled,
            activeThumbColor: XhareColors.primary,
            onChanged: (v) async {
              await _repo.toggleAdminFeatureFlag(key, v);
              if (mounted) _loadAll();
            },
          );
        }),
      ],
    );
  }
}

class _AdminKpi extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  const _AdminKpi({required this.label, required this.value, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 165,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: XhareColors.darkSurface1, borderRadius: BorderRadius.circular(14), border: Border.all(color: color.withValues(alpha: 0.35))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted, fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: color)),
        ],
      ),
    );
  }
}
