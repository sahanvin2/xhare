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

class _Loaded<T> {
  final T value;
  final String? error;
  const _Loaded(this.value, this.error);
}

class _CreatorStudioScreenState extends State<CreatorStudioScreen> {
  final _repo = XhareRepository.instance;
  final _scaffoldKey = GlobalKey<ScaffoldState>();

  late StudioSection _section;
  int _days = 28;
  bool _loading = true;
  bool _refreshing = false;
  Map<String, dynamic> _dash = {};
  Map<String, dynamic> _link = {};
  Map<String, dynamic> _postsSummary = {};
  Map<String, dynamic> _discovery = {};
  Map<String, dynamic> _music = {};
  List<XhareVideo> _videos = [];
  List<XharePost> _posts = [];
  String? _dashError;
  String? _videosError;
  String? _musicError;
  String? _linkError;
  String? _postsSummaryError;
  String? _discoveryError;
  String? _selectedVideoId;
  int _contentEpoch = 0;

  @override
  void initState() {
    super.initState();
    _section = _sectionForTab(widget.initialTab);
    WidgetsBinding.instance.addPostFrameCallback((_) => _load(initial: true));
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

  String _errorText(Object e) {
    var text = e.toString().trim();
    if (text.startsWith('Exception: ')) text = text.substring(11);
    return text;
  }

  Future<_Loaded<T>> _loadOne<T>(Future<T> future, T fallback) async {
    try {
      return _Loaded<T>(await future, null);
    } catch (e) {
      return _Loaded<T>(fallback, _errorText(e));
    }
  }

  Future<void> _load({bool initial = false}) async {
    final me = XhareStateScope.of(context).me;
    if (me == null) {
      if (mounted) {
        setState(() {
          _loading = false;
          _refreshing = false;
        });
      }
      return;
    }
    if (mounted) {
      setState(() {
        if (initial) _loading = true;
        _refreshing = true;
      });
    }
    final results = await Future.wait<dynamic>([
      _loadOne<Map<String, dynamic>>(
        _repo.fetchStudioDashboard(days: _days),
        <String, dynamic>{},
      ),
      _loadOne<List<XhareVideo>>(_repo.fetchUserVideos(me.id), <XhareVideo>[]),
      _loadOne<List<XharePost>>(
        _repo.fetchPosts(authorId: me.id),
        <XharePost>[],
      ),
      _loadOne<Map<String, dynamic>>(
        _repo.fetchStudioMusicAnalytics(days: _days),
        <String, dynamic>{},
      ),
      _loadOne<Map<String, dynamic>>(
        _repo.fetchStudioLinkAnalytics(),
        <String, dynamic>{},
      ),
      _loadOne<Map<String, dynamic>>(
        _repo.fetchStudioPostsSummary(),
        <String, dynamic>{},
      ),
      _loadOne<Map<String, dynamic>>(
        _repo.fetchStudioDiscoveryAnalytics(),
        <String, dynamic>{},
      ),
    ]);
    if (!mounted) return;
    final dash = results[0] as _Loaded<Map<String, dynamic>>;
    final videos = results[1] as _Loaded<List<XhareVideo>>;
    final posts = results[2] as _Loaded<List<XharePost>>;
    final music = results[3] as _Loaded<Map<String, dynamic>>;
    final link = results[4] as _Loaded<Map<String, dynamic>>;
    final postsSummary = results[5] as _Loaded<Map<String, dynamic>>;
    final discovery = results[6] as _Loaded<Map<String, dynamic>>;
    setState(() {
      if (dash.error == null) _dash = dash.value;
      if (videos.error == null) _videos = videos.value;
      if (posts.error == null) _posts = posts.value;
      if (music.error == null) _music = music.value;
      if (link.error == null) _link = link.value;
      if (postsSummary.error == null) _postsSummary = postsSummary.value;
      if (discovery.error == null) _discovery = discovery.value;
      _dashError = dash.error;
      _videosError = videos.error;
      _musicError = music.error;
      _linkError = link.error;
      _postsSummaryError = postsSummary.error;
      _discoveryError = discovery.error;
      _loading = false;
      _refreshing = false;
    });
  }

  void _selectSection(StudioSection section) {
    setState(() {
      _section = section;
      if (section == StudioSection.analytics) _selectedVideoId = null;
    });
  }

  void _inspectVideo(String videoId) {
    setState(() {
      _selectedVideoId = videoId;
      _section = StudioSection.analytics;
    });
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
          _selectSection(section);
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
            const Text(
              'Creator Studio',
              style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17),
            ),
            Text(
              studioSectionLabel(_section),
              style: const TextStyle(
                fontSize: 11,
                color: XhareColors.darkTextMuted,
                fontWeight: FontWeight.w600,
              ),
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
                if (mounted) {
                  setState(() => _contentEpoch++);
                  _load();
                }
              },
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                visualDensity: VisualDensity.compact,
              ),
              icon: const Icon(XhareIcons.plus, size: 14),
              label: const Text(
                'Upload',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
              ),
            ),
          ),
        ],
      ),
      body: Column(
        children: [
          _StudioSectionStrip(section: _section, onSelect: _selectSection),
          if (_refreshing)
            const LinearProgressIndicator(
              minHeight: 2,
              color: XhareColors.primary,
            ),
          if (me == null)
            const Expanded(
              child: Center(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text(
                    'Sign in to open Creator Studio.',
                    style: TextStyle(color: XhareColors.darkTextMuted),
                  ),
                ),
              ),
            )
          else if (_loading)
            const Expanded(child: Center(child: CircularProgressIndicator()))
          else
            Expanded(
              child: Column(
                children: [
                  if (_showRange)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
                      child: Row(
                        children: [
                          Expanded(
                            child: SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              child: Row(
                                children: [
                                  for (final d in const [7, 28, 90])
                                    Padding(
                                      padding: const EdgeInsets.only(right: 6),
                                      child: ChoiceChip(
                                        label: Text(
                                          '${d}d',
                                          style: const TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w800,
                                          ),
                                        ),
                                        selected: _days == d,
                                        selectedColor: XhareColors.primary,
                                        onSelected: (_) {
                                          if (_days == d) return;
                                          setState(() => _days = d);
                                          _load();
                                        },
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          TextButton.icon(
                            onPressed: _exportCsv,
                            icon: const Icon(
                              XhareIcons.download,
                              size: 14,
                              color: XhareColors.accent,
                            ),
                            label: const Text(
                              'Export CSV',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  Expanded(child: _buildSection()),
                ],
              ),
            ),
        ],
      ),
    );
  }

  void _exportCsv() {
    final lines = <String>['metric,value'];
    if (_dashError == null) {
      lines.addAll([
        'views_${_days}d,${asInt(_dash['totalViews'])}',
        'impressions,${asInt(_dash['totalImpressions'])}',
        'ctr_percent,${asDouble(_dash['ctrPercent'])}',
        'unique_viewers,${asInt(_dash['uniqueViewers'])}',
        'likes,${asInt(_dash['totalLikes'])}',
        'comments,${asInt(_dash['totalComments'])}',
        'shares,${asInt(_dash['totalShares'])}',
        'saves,${asInt(_dash['totalSaves'])}',
        'followers,${asInt(_dash['followers'])}',
        'earned_coins,${asInt(_dash['totalEarnedCoins'])}',
      ]);
    }
    if (_linkError == null) {
      final videoSummary = asMap(_link['videoSummary']);
      final postSummary = asMap(_link['postSummary']);
      final monetization = asMap(_link['monetizationReal']);
      lines.addAll([
        'video_link_clicks,${asInt(videoSummary['totalLinkClicks'])}',
        'video_link_ctr_pct,${asDouble(videoSummary['overallLinkCtrPct'])}',
        'post_link_clicks,${asInt(postSummary['totalLinkClicks'])}',
        'post_link_ctr_pct,${asDouble(postSummary['overallLinkCtrPct'])}',
        'earned_usd,${asDouble(monetization['earnedUsd'])}',
        'effective_rpm_usd,${asDouble(monetization['effectiveRpmUsd'])}',
      ]);
    }
    if (_postsSummaryError == null) {
      lines.addAll([
        'posts,${asInt(_postsSummary['totalPosts'])}',
        'post_views,${asInt(_postsSummary['totalViews'])}',
        'post_reads,${asInt(_postsSummary['totalReads'])}',
        'read_completion_pct,${asDouble(_postsSummary['readCompletionPct'])}',
      ]);
    }
    if (_discoveryError == null) {
      final summary = asMap(_discovery['summary']);
      lines.addAll([
        'discovery_impressions,${asInt(summary['totalImpressions'])}',
        'discovery_meaningful_views,${asInt(summary['meaningfulVideoViews'])}',
        'discovery_save_rate_pct,${asDouble(summary['saveRatePct'])}',
      ]);
    }
    if (_videosError == null) {
      lines.add('videos,${_videos.length}');
    }
    Clipboard.setData(ClipboardData(text: lines.join('\n')));
    showXhareToast(context, 'Studio ${_days}d CSV copied to clipboard.');
  }

  Widget _buildSection() {
    switch (_section) {
      case StudioSection.dashboard:
        return StudioOverviewSection(
          dash: _dash,
          linkAnalytics: _link,
          videos: _videos,
          days: _days,
          onRefresh: _load,
          onOpen: _selectSection,
          onInspectVideo: _inspectVideo,
          dashError: _dashError,
          linkError: _linkError,
        );
      case StudioSection.analytics:
        return StudioVideoResultsSection(
          videos: _videos,
          days: _days,
          dash: _dash,
          linkAnalytics: _link,
          onRefresh: _load,
          initialVideoId: _selectedVideoId,
          dashError: _dashError,
          linkError: _linkError,
          videosError: _videosError,
        );
      case StudioSection.music:
        return StudioMusicAnalyticsSection(
          music: _music,
          days: _days,
          onRefresh: _load,
          error: _musicError,
        );
      case StudioSection.posts:
        return StudioPostResultsSection(
          posts: _posts,
          postsSummary: _postsSummary,
          linkAnalytics: _link,
          onRefresh: _load,
          summaryError: _postsSummaryError,
          linkError: _linkError,
        );
      case StudioSection.traffic:
        return StudioTrafficHeatmapSection(
          dash: _dash,
          discovery: _discovery,
          days: _days,
          onRefresh: _load,
          dashError: _dashError,
          discoveryError: _discoveryError,
        );
      case StudioSection.content:
        return StudioVideoLibrarySection(
          key: ValueKey('video-library-$_contentEpoch'),
          onRefresh: _load,
          onInspectVideo: _inspectVideo,
        );
      case StudioSection.planner:
        return StudioPlannerSection(
          videos: _videos,
          dash: _dash,
          onRefresh: _load,
          dashError: _dashError,
          videosError: _videosError,
        );
      case StudioSection.comments:
        return StudioCommentsManagerSection(videos: _videos);
      case StudioSection.monetization:
        return StudioEarningsSection(
          onRefresh: _load,
          dash: _dash,
          linkAnalytics: _link,
          linkError: _linkError,
        );
      case StudioSection.copyright:
        return const StudioCopyrightSection();
      case StudioSection.settings:
        return const StudioSettingsSection();
    }
  }
}

class _StudioSectionStrip extends StatelessWidget {
  static const _tabs = <StudioNavItem>[
    (StudioSection.dashboard, 'Home', XhareIcons.grid),
    (StudioSection.analytics, 'Video Results', XhareIcons.chart),
    (StudioSection.music, 'Music Analytics', XhareIcons.headphones),
    (StudioSection.posts, 'Posts', XhareIcons.article),
    (StudioSection.traffic, 'Traffic', XhareIcons.globe),
  ];

  final StudioSection section;
  final ValueChanged<StudioSection> onSelect;
  const _StudioSectionStrip({required this.section, required this.onSelect});

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 54,
      decoration: const BoxDecoration(
        color: XhareColors.darkBg,
        border: Border(bottom: BorderSide(color: XhareColors.darkBorder)),
      ),
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
        children: _tabs.map((tab) {
          final selected = tab.$1 == section;
          return Padding(
            padding: const EdgeInsets.only(right: 6),
            child: InkWell(
              onTap: () => onSelect(tab.$1),
              borderRadius: BorderRadius.circular(999),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 200),
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: selected
                      ? XhareColors.primary
                      : XhareColors.darkSurface1,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(
                    color: selected
                        ? XhareColors.primary
                        : XhareColors.darkBorder,
                    width: 1,
                  ),
                  boxShadow: selected
                      ? [
                          BoxShadow(
                            color: XhareColors.primary.withValues(alpha: 0.35),
                            blurRadius: 16,
                            spreadRadius: 1,
                          ),
                        ]
                      : null,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      tab.$3,
                      size: 14,
                      color: selected
                          ? Colors.white
                          : XhareColors.darkTextMuted,
                    ),
                    const SizedBox(width: 5),
                    Text(
                      tab.$2,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: selected
                            ? Colors.white
                            : XhareColors.darkTextMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }
}

class _StudioDrawer extends StatelessWidget {
  final StudioSection section;
  final XhareUser? me;
  final ValueChanged<StudioSection> onSelect;
  const _StudioDrawer({
    required this.section,
    required this.me,
    required this.onSelect,
  });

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
                border: Border(
                  bottom: BorderSide(color: XhareColors.darkBorder),
                ),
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
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: 15,
                          ),
                        ),
                        Text(
                          '@${me?.username ?? 'creator'} · Studio',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: XhareColors.darkTextMuted,
                          ),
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
                  selectedTileColor: XhareColors.primary.withValues(
                    alpha: 0.15,
                  ),
                  leading: Icon(
                    item.$3,
                    size: 19,
                    color: item.$1 == section
                        ? XhareColors.primary
                        : XhareColors.darkTextMuted,
                  ),
                  title: Text(
                    item.$2,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: item.$1 == section
                          ? FontWeight.w800
                          : FontWeight.w600,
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
