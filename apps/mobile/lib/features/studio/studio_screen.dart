import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_repository.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import '../create/create_sheet.dart';
import 'studio_sections.dart';

/// Mobile Creator Studio mirroring the Website Creator Studio navigation:
/// Overview · Insights & Results · Content · Engagement · Monetization & Tools.
class CreatorStudioScreen extends StatefulWidget {
  /// Legacy index kept for existing callers:
  /// 0 Home, 1 Video Library, 2 Planner, 3 Music Analytics, 4 Posts.
  final int initialTab;
  const CreatorStudioScreen({super.key, this.initialTab = 0});

  @override
  State<CreatorStudioScreen> createState() => _CreatorStudioScreenState();
}

class _CreatorStudioScreenState extends State<CreatorStudioScreen> {
  final _repo = XhareRepository.instance;
  final _scaffoldKey = GlobalKey<ScaffoldState>();

  late StudioSection _section;
  int _days = 28;
  bool _loading = true;
  Map<String, dynamic> _dash = {};
  Map<String, dynamic> _music = {};
  List<XhareVideo> _videos = [];
  List<XharePost> _posts = [];

  @override
  void initState() {
    super.initState();
    _section = _sectionForTab(widget.initialTab);
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  StudioSection _sectionForTab(int tab) {
    switch (tab) {
      case 1:
        return StudioSection.content;
      case 2:
        return StudioSection.planner;
      case 3:
        return StudioSection.music;
      case 4:
        return StudioSection.posts;
      default:
        return StudioSection.dashboard;
    }
  }

  Future<void> _load() async {
    final me = XhareStateScope.of(context).me;
    if (me == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    if (mounted) setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _repo.fetchStudioDashboard(days: _days).catchError((_) => <String, dynamic>{}),
        _repo.fetchUserVideos(me.id).catchError((_) => <XhareVideo>[]),
        _repo.fetchPosts(authorId: me.id).catchError((_) => <XharePost>[]),
        _repo.fetchStudioMusicAnalytics(days: _days).catchError((_) => <String, dynamic>{}),
      ]);
      if (mounted) {
        setState(() {
          _dash = results[0] as Map<String, dynamic>;
          _videos = results[1] as List<XhareVideo>;
          _posts = results[2] as List<XharePost>;
          _music = results[3] as Map<String, dynamic>;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  bool get _showRange =>
      _section == StudioSection.dashboard ||
      _section == StudioSection.analytics ||
      _section == StudioSection.music ||
      _section == StudioSection.traffic;

  @override
  Widget build(BuildContext context) {
    final me = XhareStateScope.of(context).me;
    return Scaffold(
      key: _scaffoldKey,
      drawer: _StudioDrawer(
        section: _section,
        me: me,
        onSelect: (section) {
          Navigator.of(context).pop();
          setState(() => _section = section);
        },
      ),
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(XhareIcons.arrowLeft, size: 18),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Creator Studio', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
            Text(
              studioSectionLabel(_section),
              style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted, fontWeight: FontWeight.w600),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Studio sections',
            icon: const Icon(XhareIcons.list, size: 20),
            onPressed: () => _scaffoldKey.currentState?.openDrawer(),
          ),
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: FilledButton.icon(
              onPressed: () async {
                await showCreateActionSheet(context);
                if (mounted) _load();
              },
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                visualDensity: VisualDensity.compact,
              ),
              icon: const Icon(XhareIcons.plus, size: 14),
              label: const Text('Upload', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12)),
            ),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : me == null
              ? const Center(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: Text('Sign in to open Creator Studio.',
                        style: TextStyle(color: XhareColors.darkTextMuted)),
                  ),
                )
              : Column(
                  children: [
                    if (_showRange)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
                        child: Row(
                          children: [
                            for (final d in const [7, 28, 90])
                              Padding(
                                padding: const EdgeInsets.only(right: 6),
                                child: ChoiceChip(
                                  label: Text('${d}d',
                                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
                                  selected: _days == d,
                                  selectedColor: XhareColors.primary,
                                  onSelected: (_) {
                                    if (_days == d) return;
                                    setState(() => _days = d);
                                    _load();
                                  },
                                ),
                              ),
                            const Spacer(),
                            TextButton.icon(
                              onPressed: _exportCsv,
                              icon: const Icon(XhareIcons.download, size: 14, color: XhareColors.accent),
                              label: const Text('Export CSV',
                                  style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
                            ),
                          ],
                        ),
                      ),
                    Expanded(child: _buildSection()),
                  ],
                ),
    );
  }

  void _exportCsv() {
    final totalViews = asInt(_dash['totalViews']);
    final totalLikes = asInt(_dash['totalLikes']);
    final followers = asInt(_dash['followers']);
    final coins = asInt(_dash['totalEarnedCoins']);
    final csv = 'metric,value\n'
        'views_${_days}d,$totalViews\n'
        'impressions,${asInt(_dash['totalImpressions'])}\n'
        'ctr_percent,${asDouble(_dash['ctrPercent'])}\n'
        'unique_viewers,${asInt(_dash['uniqueViewers'])}\n'
        'likes,$totalLikes\n'
        'comments,${asInt(_dash['totalComments'])}\n'
        'shares,${asInt(_dash['totalShares'])}\n'
        'saves,${asInt(_dash['totalSaves'])}\n'
        'followers,$followers\n'
        'earned_coins,$coins\n'
        'videos,${_videos.length}\n'
        'posts,${_posts.length}\n';
    Clipboard.setData(ClipboardData(text: csv));
    showXhareToast(context, 'Studio ${_days}d CSV copied to clipboard');
  }

  Widget _buildSection() {
    switch (_section) {
      case StudioSection.dashboard:
        return StudioOverviewSection(
          dash: _dash,
          videos: _videos,
          days: _days,
          onRefresh: _load,
          onOpen: (s) => setState(() => _section = s),
        );
      case StudioSection.analytics:
        return StudioVideoResultsSection(videos: _videos, days: _days);
      case StudioSection.music:
        return StudioMusicAnalyticsSection(music: _music, days: _days, onRefresh: _load);
      case StudioSection.posts:
        return StudioPostResultsSection(posts: _posts, onRefresh: _load);
      case StudioSection.traffic:
        return StudioTrafficHeatmapSection(dash: _dash, days: _days, onRefresh: _load);
      case StudioSection.content:
        return StudioVideoLibrarySection(videos: _videos, onRefresh: _load);
      case StudioSection.planner:
        return StudioPlannerSection(videos: _videos, dash: _dash, onRefresh: _load);
      case StudioSection.comments:
        return StudioCommentsManagerSection(videos: _videos);
      case StudioSection.monetization:
        return StudioEarningsSection(dash: _dash);
      case StudioSection.copyright:
        return const StudioCopyrightSection();
      case StudioSection.settings:
        return const StudioSettingsSection();
    }
  }
}

class _StudioDrawer extends StatelessWidget {
  final StudioSection section;
  final XhareUser? me;
  final ValueChanged<StudioSection> onSelect;
  const _StudioDrawer({required this.section, required this.me, required this.onSelect});

  @override
  Widget build(BuildContext context) {
    return Drawer(
      backgroundColor: const Color(0xFF0D0D13),
      child: SafeArea(
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(16, 18, 16, 16),
              decoration: const BoxDecoration(
                border: Border(bottom: BorderSide(color: XhareColors.darkBorder)),
              ),
              child: Row(
                children: [
                  XhareAvatar(
                    imageUrl: me?.avatarUrl ?? '',
                    name: me?.displayName ?? 'Creator',
                    radius: 24,
                    ring: true,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          me?.displayName ?? 'Creator',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15),
                        ),
                        Text(
                          '@${me?.username ?? 'creator'} · Studio',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 6),
            for (final group in studioNav) ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Text(
                  group.title.toUpperCase(),
                  style: const TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.8,
                    color: XhareColors.darkTextMuted,
                  ),
                ),
              ),
              for (final item in group.items)
                ListTile(
                  dense: true,
                  selected: item.$1 == section,
                  selectedTileColor: XhareColors.primary.withValues(alpha: 0.15),
                  leading: Icon(
                    item.$3,
                    size: 19,
                    color: item.$1 == section ? XhareColors.primary : XhareColors.darkTextMuted,
                  ),
                  title: Text(
                    item.$2,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: item.$1 == section ? FontWeight.w800 : FontWeight.w600,
                      color: item.$1 == section ? Colors.white : Colors.white70,
                    ),
                  ),
                  onTap: () => onSelect(item.$1),
                ),
            ],
          ],
        ),
      ),
    );
  }
}