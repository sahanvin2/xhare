import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../core/config/app_config.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_audio_controller.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';
import '../profile/settings_activity_screen.dart';
import '../videos/video_watch_screen.dart';

/// Mirrors the Website Creator Studio navigation exactly.
enum StudioSection {
  dashboard,
  analytics,
  music,
  posts,
  traffic,
  content,
  planner,
  comments,
  monetization,
  copyright,
  settings,
}

typedef StudioNavItem = (StudioSection, String, IconData);

class StudioNavGroup {
  final String title;
  final List<StudioNavItem> items;
  const StudioNavGroup(this.title, this.items);
}

const List<StudioNavGroup> studioNav = [
  StudioNavGroup('Overview', [
    (StudioSection.dashboard, 'Home', XhareIcons.grid),
  ]),
  StudioNavGroup('Insights & Results', [
    (StudioSection.analytics, 'Video Results', XhareIcons.chart),
    (StudioSection.music, 'Music Analytics', XhareIcons.headphones),
    (StudioSection.posts, 'Post & Article Results', XhareIcons.article),
    (StudioSection.traffic, 'Traffic Heatmap', XhareIcons.globe),
  ]),
  StudioNavGroup('Content', [
    (StudioSection.content, 'Video Library', XhareIcons.videoCamera),
    (StudioSection.planner, 'Planner & Schedule', XhareIcons.timePast),
  ]),
  StudioNavGroup('Engagement', [
    (StudioSection.comments, 'Comments Manager', XhareIcons.comments),
  ]),
  StudioNavGroup('Monetization & Tools', [
    (StudioSection.monetization, 'Earnings', XhareIcons.wallet),
    (StudioSection.copyright, 'Copyright', XhareIcons.shieldCheck),
    (StudioSection.settings, 'Settings', XhareIcons.settings),
  ]),
];

String studioSectionLabel(StudioSection section) {
  for (final g in studioNav) {
    for (final item in g.items) {
      if (item.$1 == section) return item.$2;
    }
  }
  return 'Home';
}

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

int asInt(dynamic v) {
  if (v is num) return v.toInt();
  return int.tryParse(v?.toString() ?? '') ?? 0;
}

double asDouble(dynamic v) {
  if (v is num) return v.toDouble();
  return double.tryParse(v?.toString() ?? '') ?? 0.0;
}

String asStr(dynamic v) => v?.toString() ?? '';

List<Map<String, dynamic>> asMaps(dynamic v) {
  final list = v is List ? v : const [];
  return list.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
}

String fmtDuration(int ms) {
  final totalSec = (ms / 1000).round();
  final m = totalSec ~/ 60;
  final s = totalSec % 60;
  if (m >= 60) {
    final h = m ~/ 60;
    return '${h}h ${m % 60}m';
  }
  return '${m}m ${s}s';
}

// ---------------------------------------------------------------------------
// Shared widgets
// ---------------------------------------------------------------------------

class StudioMetricCard extends StatelessWidget {
  final String label;
  final String value;
  final Color accent;
  const StudioMetricCard({
    super.key,
    required this.label,
    required this.value,
    required this.accent,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 6),
        decoration: BoxDecoration(
          color: XhareColors.darkSurface1,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: XhareColors.darkBorder),
        ),
        child: Column(
          children: [
            Text(value, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: accent)),
            const SizedBox(height: 2),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10, color: XhareColors.darkTextMuted, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}

class StudioPanel extends StatelessWidget {
  final String? title;
  final String? trailingText;
  final Widget child;
  const StudioPanel({super.key, this.title, this.trailingText, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: XhareColors.darkSurface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (title != null) ...[
            Row(
              children: [
                Expanded(
                  child: Text(title!, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13.5)),
                ),
                if (trailingText != null)
                  Text(trailingText!, style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted)),
              ],
            ),
            const SizedBox(height: 10),
          ],
          child,
        ],
      ),
    );
  }
}

class StudioEmpty extends StatelessWidget {
  final String message;
  final IconData icon;
  const StudioEmpty({super.key, required this.message, this.icon = XhareIcons.info});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(24),
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: XhareColors.darkSurface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: Column(
        children: [
          Icon(icon, color: XhareColors.darkTextMuted, size: 26),
          const SizedBox(height: 8),
          Text(
            message,
            textAlign: TextAlign.center,
            style: const TextStyle(color: XhareColors.darkTextMuted, fontSize: 12.5),
          ),
        ],
      ),
    );
  }
}

class StudioBarChart extends StatelessWidget {
  final List<Map<String, dynamic>> data;
  final String valueKey;
  final String labelKey;
  final Color color;
  const StudioBarChart({
    super.key,
    required this.data,
    this.valueKey = 'views',
    this.labelKey = 'label',
    this.color = XhareColors.accent,
  });

  @override
  Widget build(BuildContext context) {
    if (data.isEmpty) {
      return const SizedBox(height: 40);
    }
    final maxValue = data.fold<int>(1, (acc, d) {
      final v = asInt(d[valueKey]);
      return v > acc ? v : acc;
    });
    return SizedBox(
      height: 100,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: data.map((d) {
          final v = asInt(d[valueKey]);
          final h = (v / maxValue * 78).clamp(3.0, 78.0);
          return Expanded(
            child: Tooltip(
              message: '${asStr(d[labelKey])}: $v',
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 1.5),
                child: Container(
                  height: h,
                  decoration: BoxDecoration(
                    color: v > 0 ? color : Colors.white12,
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }
}

class StudioBreakdownRow extends StatelessWidget {
  final String label;
  final int value;
  final int max;
  final Color color;
  const StudioBreakdownRow({
    super.key,
    required this.label,
    required this.value,
    required this.max,
    this.color = XhareColors.primary,
  });

  @override
  Widget build(BuildContext context) {
    final pct = max <= 0 ? 0.0 : (value / max).clamp(0.0, 1.0);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
              ),
              Text(formatCompactCount(value), style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
            ],
          ),
          const SizedBox(height: 4),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: pct,
              minHeight: 6,
              backgroundColor: Colors.white12,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Overview / Home
// ---------------------------------------------------------------------------

class StudioOverviewSection extends StatelessWidget {
  final Map<String, dynamic> dash;
  final List<XhareVideo> videos;
  final int days;
  final Future<void> Function() onRefresh;
  final ValueChanged<StudioSection> onOpen;
  const StudioOverviewSection({
    super.key,
    required this.dash,
    required this.videos,
    required this.days,
    required this.onRefresh,
    required this.onOpen,
  });

  @override
  Widget build(BuildContext context) {
    final totalViews = asInt(dash['totalViews']);
    final totalLikes = asInt(dash['totalLikes']);
    final followers = asInt(dash['followers']);
    final coins = asInt(dash['totalEarnedCoins']);
    final growth = asDouble(dash['viewsGrowthPct']);
    final daily = asMaps(dash['dailySeries']);
    final topVideos = asMaps(dash['topVideos']);
    final recentComments = asMaps(dash['recentComments']);

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          Row(
            children: [
              const Expanded(
                child: Text('Channel Overview', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: (growth >= 0 ? XhareColors.success : XhareColors.danger).withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  '${growth >= 0 ? '+' : ''}${growth.toStringAsFixed(1)}% vs prev',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: growth >= 0 ? XhareColors.success : XhareColors.danger,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              StudioMetricCard(label: 'Views ($days d)', value: formatCompactCount(totalViews), accent: XhareColors.accent),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Likes', value: formatCompactCount(totalLikes), accent: XhareColors.primary),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Followers', value: formatCompactCount(followers), accent: XhareColors.success),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Coins', value: formatCompactCount(coins), accent: XhareColors.warning),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              StudioMetricCard(label: 'Impressions', value: formatCompactCount(asInt(dash['totalImpressions'])), accent: XhareColors.accent),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'CTR', value: '${asDouble(dash['ctrPercent']).toStringAsFixed(1)}%', accent: XhareColors.primary),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Watch time', value: fmtDuration(asInt(dash['totalWatchTimeMs'])), accent: XhareColors.success),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Completion', value: '${asDouble(dash['avgCompletionRate']).toStringAsFixed(1)}%', accent: XhareColors.warning),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Views · last $days days',
            trailingText: '${daily.length} days',
            child: StudioBarChart(data: daily),
          ),
          const SizedBox(height: 2),
          Row(
            children: [
              Expanded(child: _QuickAction(icon: XhareIcons.videoCamera, label: 'Video Library', onTap: () => onOpen(StudioSection.content))),
              const SizedBox(width: 8),
              Expanded(child: _QuickAction(icon: XhareIcons.chart, label: 'Video Results', onTap: () => onOpen(StudioSection.analytics))),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(child: _QuickAction(icon: XhareIcons.comments, label: 'Comments', onTap: () => onOpen(StudioSection.comments))),
              const SizedBox(width: 8),
              Expanded(child: _QuickAction(icon: XhareIcons.timePast, label: 'Planner', onTap: () => onOpen(StudioSection.planner))),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Top Performing Videos',
            child: topVideos.isEmpty
                ? const StudioEmpty(message: 'Publish videos to unlock performance insights.', icon: XhareIcons.chart)
                : Column(
                    children: topVideos.map((v) {
                      final id = asStr(v['id']);
                      final match = videos.where((x) => x.id == id).toList();
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: XhareNetworkImage(
                            imageUrl: AppConfig.resolveMediaUrl(asStr(v['thumbKey'])),
                            width: 52,
                            height: 34,
                          ),
                        ),
                        title: Text(
                          asStr(v['title']).isEmpty ? 'Untitled' : asStr(v['title']),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
                        ),
                        subtitle: Text(
                          '${formatCompactCount(asInt(v['views']))} views · ${formatCompactCount(asInt(v['likes']))} likes · '
                          '${formatCompactCount(asInt(v['comments']))} comments',
                          style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                        ),
                        trailing: const Icon(XhareIcons.angleRight, size: 15, color: XhareColors.darkTextMuted),
                        onTap: match.isEmpty
                            ? null
                            : () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => VideoWatchScreen(video: match.first)),
                                ),
                      );
                    }).toList(),
                  ),
          ),
          StudioPanel(
            title: 'Recent Audience Comments',
            child: recentComments.isEmpty
                ? const StudioEmpty(message: 'No comments on your videos yet.', icon: XhareIcons.comments)
                : Column(
                    children: recentComments.take(5).map((c) {
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Text('@${asStr(c['authorUsername'])}',
                                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: XhareColors.accent)),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    asStr(c['videoTitle']),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text(asStr(c['body']), style: const TextStyle(fontSize: 12.5)),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
          ),
        ],
      ),
    );
  }
}

class _QuickAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  const _QuickAction({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
        decoration: BoxDecoration(
          color: XhareColors.darkSurface2,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: XhareColors.darkBorder),
        ),
        child: Row(
          children: [
            Icon(icon, size: 17, color: XhareColors.accent),
            const SizedBox(width: 8),
            Expanded(
              child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
            ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Insights & Results — Video Results
// ---------------------------------------------------------------------------

class StudioVideoResultsSection extends StatefulWidget {
  final List<XhareVideo> videos;
  final int days;
  const StudioVideoResultsSection({super.key, required this.videos, required this.days});

  @override
  State<StudioVideoResultsSection> createState() => _StudioVideoResultsSectionState();
}

class _StudioVideoResultsSectionState extends State<StudioVideoResultsSection> {
  final _repo = XhareRepository.instance;
  String? _selectedId;
  Map<String, dynamic> _data = {};
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _selectedId = widget.videos.isNotEmpty ? widget.videos.first.id : null;
    if (_selectedId != null) _load();
  }

  @override
  void didUpdateWidget(covariant StudioVideoResultsSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.days != widget.days && _selectedId != null) _load();
    if (widget.videos.isNotEmpty && (_selectedId == null || !widget.videos.any((v) => v.id == _selectedId))) {
      _selectedId = widget.videos.first.id;
      _load();
    }
  }

  Future<void> _load() async {
    final id = _selectedId;
    if (id == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await _repo.fetchStudioVideoAnalytics(id, days: widget.days);
      if (mounted) setState(() {
        _data = data;
        _loading = false;
      });
    } catch (e) {
      if (mounted) setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.videos.isEmpty) {
      return const StudioEmpty(message: 'Upload a video to unlock Video Results.', icon: XhareIcons.chart);
    }
    final retention = asMaps(_data['retention']);
    final daily = asMaps(_data['dailySeries']);
    final hourly = asMaps(_data['hourlyActivity']);
    final devices = asMaps(_data['devices']);
    final countries = asMaps(_data['geoCountries']);
    final cities = asMaps(_data['geoCities']);
    final sources = asMaps(_data['trafficSources']);

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          DropdownButtonFormField<String>(
            initialValue: _selectedId,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Select video', isDense: true),
            items: widget.videos.map((v) => DropdownMenuItem(
              value: v.id,
              child: Text(v.title.isEmpty ? 'Untitled' : v.title, overflow: TextOverflow.ellipsis),
            )).toList(),
            onChanged: (v) {
              if (v == null) return;
              setState(() => _selectedId = v);
              _load();
            },
          ),
          const SizedBox(height: 12),
          if (_loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 40),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_error != null)
            StudioEmpty(message: _error!, icon: XhareIcons.exclamation)
          else ...[
            Row(
              children: [
                StudioMetricCard(label: 'Views', value: formatCompactCount(asInt(_data['views'])), accent: XhareColors.accent),
                const SizedBox(width: 8),
                StudioMetricCard(label: 'Impressions', value: formatCompactCount(asInt(_data['impressions'])), accent: XhareColors.primary),
                const SizedBox(width: 8),
                StudioMetricCard(label: 'CTR', value: '${asDouble(_data['ctrPercent']).toStringAsFixed(1)}%', accent: XhareColors.success),
                const SizedBox(width: 8),
                StudioMetricCard(label: 'Engage', value: '${asDouble(_data['engagementRate']).toStringAsFixed(1)}%', accent: XhareColors.warning),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                StudioMetricCard(label: 'Watch time', value: fmtDuration(asInt(_data['watchTimeMs'])), accent: XhareColors.accent),
                const SizedBox(width: 8),
                StudioMetricCard(label: 'Avg watch', value: fmtDuration(asInt(_data['avgWatchDurationMs'])), accent: XhareColors.primary),
                const SizedBox(width: 8),
                StudioMetricCard(label: 'Completion', value: '${asDouble(_data['completionRate']).toStringAsFixed(1)}%', accent: XhareColors.success),
                const SizedBox(width: 8),
                StudioMetricCard(label: 'Rating', value: asDouble(_data['ratingAverage']) > 0 ? asDouble(_data['ratingAverage']).toStringAsFixed(2) : '—', accent: XhareColors.warning),
              ],
            ),
            const SizedBox(height: 12),
            StudioPanel(title: 'Views · last ${widget.days} days', child: StudioBarChart(data: daily)),
            StudioPanel(
              title: 'Audience Retention',
              child: retention.isEmpty
                  ? const StudioEmpty(message: 'No retention data recorded yet.')
                  : Column(
                      children: retention.map((r) {
                        return StudioBreakdownRow(
                          label: asStr(r['bucket']),
                          value: asInt(r['count']),
                          max: retention.fold<int>(1, (a, e) => asInt(e['count']) > a ? asInt(e['count']) : a),
                          color: XhareColors.accent,
                        );
                      }).toList(),
                    ),
            ),
            StudioPanel(title: 'Peak Hours', child: StudioBarChart(data: hourly, color: XhareColors.primary)),
            if (devices.isNotEmpty)
              StudioPanel(
                title: 'Devices',
                child: _breakdown(devices, 'name', 'views', XhareColors.primary),
              ),
            if (countries.isNotEmpty)
              StudioPanel(
                title: 'Top Countries',
                child: _breakdown(countries, 'name', 'views', XhareColors.success),
              ),
            if (cities.isNotEmpty)
              StudioPanel(
                title: 'Top Cities',
                child: _breakdown(cities, 'name', 'views', XhareColors.accent),
              ),
            if (sources.isNotEmpty)
              StudioPanel(
                title: 'Traffic Sources',
                child: _breakdown(sources, 'source', 'views', XhareColors.warning),
              ),
            if (asStr(_data['viewFormula']).isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  asStr(_data['viewFormula']),
                  style: const TextStyle(fontSize: 10.5, color: XhareColors.darkTextMuted, height: 1.4),
                ),
              ),
          ],
        ],
      ),
    );
  }

  Widget _breakdown(List<Map<String, dynamic>> rows, String labelKey, String valueKey, Color color) {
    final max = rows.fold<int>(1, (a, e) => asInt(e[valueKey]) > a ? asInt(e[valueKey]) : a);
    return Column(
      children: rows.map((r) {
        return StudioBreakdownRow(
          label: asStr(r[labelKey]).isEmpty ? 'Unknown' : asStr(r[labelKey]),
          value: asInt(r[valueKey]),
          max: max,
          color: color,
        );
      }).toList(),
    );
  }
}

// ---------------------------------------------------------------------------
// Insights & Results — Music Analytics
// ---------------------------------------------------------------------------

class StudioMusicAnalyticsSection extends StatelessWidget {
  final Map<String, dynamic> music;
  final int days;
  final Future<void> Function() onRefresh;
  const StudioMusicAnalyticsSection({
    super.key,
    required this.music,
    required this.days,
    required this.onRefresh,
  });

  @override
  Widget build(BuildContext context) {
    final summary = asMaps(music['summary']).isNotEmpty
        ? asMaps(music['summary']).first
        : (music['summary'] is Map ? Map<String, dynamic>.from(music['summary'] as Map) : <String, dynamic>{});
    final tracks = asMaps(music['tracks']);
    final daily = asMaps(music['dailyStreams']);
    final streams = asInt(summary['totalPlays']);
    final listenMin = asDouble(summary['totalListenSec']) / 60.0;
    final completion = asInt(summary['avgCompletionPct']);
    final likesShares = asInt(summary['totalLikes']) + asInt(summary['totalShares']);
    final maxDay = daily.fold<int>(1, (acc, d) => asInt(d['streams']) > acc ? asInt(d['streams']) : acc);

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          Row(
            children: [
              StudioMetricCard(label: 'Streams', value: formatCompactCount(streams), accent: XhareColors.primary),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Listen min', value: listenMin.toStringAsFixed(1), accent: XhareColors.accent),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Completion', value: '$completion%', accent: XhareColors.success),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Likes/shares', value: formatCompactCount(likesShares), accent: XhareColors.warning),
            ],
          ),
          const SizedBox(height: 12),
          if (daily.isNotEmpty)
            StudioPanel(
              title: 'Streaming trend · last $days days',
              child: SizedBox(
                height: 80,
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: daily.map((d) {
                    final count = asInt(d['streams']);
                    final h = (count / maxDay * 60).clamp(4.0, 60.0);
                    return Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 2),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Container(
                              height: h,
                              decoration: BoxDecoration(
                                color: count > 0 ? XhareColors.accent : Colors.white12,
                                borderRadius: BorderRadius.circular(4),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
            ),
          StudioPanel(
            title: 'Your Published Songs',
            trailingText: '${tracks.length} tracks',
            child: tracks.isEmpty
                ? const StudioEmpty(
                    message: 'No songs uploaded yet. Upload free tracks from the Music Hub to see live analytics here.',
                    icon: XhareIcons.headphones,
                  )
                : Column(
                    children: tracks.map((t) {
                      final model = XhareMusicTrack.fromJson(t);
                      final avgListen = asDouble(t['listenSec']) / 60.0;
                      final comp = asInt(t['completionPct']);
                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: XhareColors.darkSurface2,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        child: Row(
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(10),
                              child: XhareNetworkImage(imageUrl: model.coverUrl, width: 46, height: 46),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(model.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                                  Text(
                                    '${formatCompactCount(model.playCount)} plays · ${avgListen.toStringAsFixed(1)} min · $comp% finish',
                                    style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              icon: const Icon(XhareIcons.playCircle, color: XhareColors.primary, size: 22),
                              onPressed: () => XhareAudioController.instance.playTrack(model),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Insights & Results — Post & Article Results
// ---------------------------------------------------------------------------

class StudioPostResultsSection extends StatelessWidget {
  final List<XharePost> posts;
  final Future<void> Function() onRefresh;
  const StudioPostResultsSection({super.key, required this.posts, required this.onRefresh});

  @override
  Widget build(BuildContext context) {
    final views = posts.fold<int>(0, (a, p) => a + p.viewCount);
    final likes = posts.fold<int>(0, (a, p) => a + p.likeCount);
    final comments = posts.fold<int>(0, (a, p) => a + p.commentCount);
    final shares = posts.fold<int>(0, (a, p) => a + p.shareCount);
    final saves = posts.fold<int>(0, (a, p) => a + p.saveCount);

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          Row(
            children: [
              StudioMetricCard(label: 'Posts', value: '${posts.length}', accent: XhareColors.accent),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Views', value: formatCompactCount(views), accent: XhareColors.primary),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Likes', value: formatCompactCount(likes), accent: XhareColors.success),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Comments', value: formatCompactCount(comments), accent: XhareColors.warning),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              StudioMetricCard(label: 'Shares', value: formatCompactCount(shares), accent: XhareColors.accent),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Saves', value: formatCompactCount(saves), accent: XhareColors.primary),
              const SizedBox(width: 8),
              const Spacer(),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Published Posts & Articles',
            child: posts.isEmpty
                ? const StudioEmpty(message: 'Publish a post or article to see results here.', icon: XhareIcons.article)
                : Column(
                    children: posts.map((p) {
                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: XhareColors.darkSurface2,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(p.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                            const SizedBox(height: 2),
                            Text(
                              '${p.category} · ${formatCompactCount(p.viewCount)} views · '
                              '${formatCompactCount(p.likeCount)} likes · ${formatCompactCount(p.commentCount)} comments',
                              style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Insights & Results — Traffic Heatmap
// ---------------------------------------------------------------------------

class StudioTrafficHeatmapSection extends StatelessWidget {
  final Map<String, dynamic> dash;
  final int days;
  final Future<void> Function() onRefresh;
  const StudioTrafficHeatmapSection({
    super.key,
    required this.dash,
    required this.days,
    required this.onRefresh,
  });

  @override
  Widget build(BuildContext context) {
    final cities = asMaps(dash['geoCities']);
    final countries = asMaps(dash['geoCountries']);
    final devices = asMaps(dash['devices']);
    final sources = asMaps(dash['trafficSources']);
    final videoTraffic = asMaps(dash['videoTrafficSummary']);
    final recentEvents = asMaps(dash['recentViewEvents']);

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          StudioPanel(
            title: 'Top Cities · $days days',
            trailingText: '${cities.length} regions',
            child: cities.isEmpty
                ? const StudioEmpty(message: 'No regional traffic recorded yet.', icon: XhareIcons.globe)
                : _heatGrid(cities, 'name', 'views'),
          ),
          if (countries.isNotEmpty)
            StudioPanel(title: 'Countries', child: _bars(countries, 'name', 'views', XhareColors.success)),
          if (devices.isNotEmpty)
            StudioPanel(title: 'Devices', child: _bars(devices, 'name', 'views', XhareColors.primary)),
          if (sources.isNotEmpty)
            StudioPanel(title: 'Traffic Sources', child: _bars(sources, 'source', 'views', XhareColors.accent)),
          StudioPanel(
            title: 'Per-Video Traffic',
            child: videoTraffic.isEmpty
                ? const StudioEmpty(message: 'No per-video traffic yet.', icon: XhareIcons.chart)
                : Column(
                    children: videoTraffic.map((t) {
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        title: Text(asStr(t['videoTitle']), maxLines: 1, overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                        subtitle: Text(
                          '${formatCompactCount(asInt(t['views']))} views · ${asStr(t['topCity'])} · ${asStr(t['topDevice'])}',
                          style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                        ),
                      );
                    }).toList(),
                  ),
          ),
          StudioPanel(
            title: 'Recent Activity (anonymised)',
            child: recentEvents.isEmpty
                ? const StudioEmpty(message: 'No recent activity recorded.')
                : Column(
                    children: recentEvents.take(12).map((e) {
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: const Icon(XhareIcons.eye, size: 16, color: XhareColors.darkTextMuted),
                        title: Text(asStr(e['videoTitle']), maxLines: 1, overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12)),
                        subtitle: Text(
                          '${asStr(e['city'])} · ${asStr(e['deviceType'])} · ${asStr(e['source'])}',
                          style: const TextStyle(fontSize: 10.5, color: XhareColors.darkTextMuted),
                        ),
                        trailing: Text(formatRelativeTime(asStr(e['createdAt'])),
                            style: const TextStyle(fontSize: 10, color: XhareColors.darkTextMuted)),
                      );
                    }).toList(),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _bars(List<Map<String, dynamic>> rows, String labelKey, String valueKey, Color color) {
    final max = rows.fold<int>(1, (a, e) => asInt(e[valueKey]) > a ? asInt(e[valueKey]) : a);
    return Column(
      children: rows.map((r) => StudioBreakdownRow(
        label: asStr(r[labelKey]).isEmpty ? 'Unknown' : asStr(r[labelKey]),
        value: asInt(r[valueKey]),
        max: max,
        color: color,
      )).toList(),
    );
  }

  Widget _heatGrid(List<Map<String, dynamic>> rows, String labelKey, String valueKey) {
    final max = rows.fold<int>(1, (a, e) => asInt(e[valueKey]) > a ? asInt(e[valueKey]) : a);
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: rows.map((r) {
        final v = asInt(r[valueKey]);
        final intensity = max <= 0 ? 0.0 : (0.15 + (v / max) * 0.85).clamp(0.15, 1.0);
        return Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          decoration: BoxDecoration(
            color: XhareColors.primary.withValues(alpha: intensity * 0.55),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: XhareColors.primary.withValues(alpha: 0.5)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(asStr(r[labelKey]), style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800)),
              Text(formatCompactCount(v), style: const TextStyle(fontSize: 10.5, color: Colors.white70)),
            ],
          ),
        );
      }).toList(),
    );
  }
}

// ---------------------------------------------------------------------------
// Content — Video Library
// ---------------------------------------------------------------------------

class StudioVideoLibrarySection extends StatefulWidget {
  final List<XhareVideo> videos;
  final Future<void> Function() onRefresh;
  const StudioVideoLibrarySection({super.key, required this.videos, required this.onRefresh});

  @override
  State<StudioVideoLibrarySection> createState() => _StudioVideoLibrarySectionState();
}

class _StudioVideoLibrarySectionState extends State<StudioVideoLibrarySection> {
  final _repo = XhareRepository.instance;
  final _searchCtrl = TextEditingController();
  String _status = 'ALL';
  String _query = '';

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  List<XhareVideo> get _filtered {
    return widget.videos.where((v) {
      if (_status != 'ALL' && v.status.toUpperCase() != _status) return false;
      if (_query.isNotEmpty &&
          !v.title.toLowerCase().contains(_query) &&
          !v.caption.toLowerCase().contains(_query)) {
        return false;
      }
      return true;
    }).toList();
  }

  Future<void> _act(Future<void> Function() action, String success) async {
    try {
      await action();
      await widget.onRefresh();
      if (mounted) showXhareToast(context, success);
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = _filtered;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
          child: TextField(
            controller: _searchCtrl,
            onChanged: (v) => setState(() => _query = v.trim().toLowerCase()),
            decoration: InputDecoration(
              isDense: true,
              hintText: 'Search your videos',
              prefixIcon: const Icon(XhareIcons.search, size: 16),
              suffixIcon: _query.isEmpty
                  ? null
                  : IconButton(
                      icon: const Icon(XhareIcons.cross, size: 14),
                      onPressed: () {
                        _searchCtrl.clear();
                        setState(() => _query = '');
                      },
                    ),
            ),
          ),
        ),
        SizedBox(
          height: 46,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            children: ['ALL', 'PUBLISHED', 'SCHEDULED', 'PROCESSING', 'DRAFT', 'REMOVED'].map((s) {
              return Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ChoiceChip(
                  label: Text(
                    s == 'ALL' ? 'All (${widget.videos.length})' : s.toLowerCase(),
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                  ),
                  selected: _status == s,
                  selectedColor: XhareColors.primary,
                  onSelected: (_) => setState(() => _status = s),
                ),
              );
            }).toList(),
          ),
        ),
        Expanded(
          child: list.isEmpty
              ? const Padding(
                  padding: EdgeInsets.all(20),
                  child: StudioEmpty(message: 'No videos match this filter.', icon: XhareIcons.videoCamera),
                )
              : RefreshIndicator(
                  onRefresh: widget.onRefresh,
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(12, 4, 12, 24),
                    itemCount: list.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 10),
                    itemBuilder: (_, i) {
                      final v = list[i];
                      final scheduled = v.status.toUpperCase() == 'SCHEDULED';
                      final published = v.visibility.toUpperCase() == 'PUBLIC';
                      return Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: XhareColors.darkSurface1,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        child: Column(
                          children: [
                            Row(
                              children: [
                                GestureDetector(
                                  onTap: () => Navigator.of(context).push(
                                    MaterialPageRoute(builder: (_) => VideoWatchScreen(video: v)),
                                  ),
                                  child: ClipRRect(
                                    borderRadius: BorderRadius.circular(10),
                                    child: XhareNetworkImage(imageUrl: v.thumbUrl, width: 88, height: 58),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(v.title.isEmpty ? 'Untitled' : v.title,
                                          maxLines: 1, overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
                                      const SizedBox(height: 3),
                                      Row(
                                        children: [
                                          Container(
                                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                                            decoration: BoxDecoration(
                                              color: (scheduled ? XhareColors.warning : XhareColors.success).withValues(alpha: 0.18),
                                              borderRadius: BorderRadius.circular(7),
                                            ),
                                            child: Text(v.status,
                                                style: TextStyle(
                                                  fontSize: 9.5,
                                                  fontWeight: FontWeight.w800,
                                                  color: scheduled ? XhareColors.warning : XhareColors.success,
                                                )),
                                          ),
                                          const SizedBox(width: 6),
                                          Flexible(
                                            child: Text(
                                              '${formatCompactCount(v.viewCount)} views · ${formatCompactCount(v.likeCount)} likes',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Row(
                              children: [
                                if (scheduled)
                                  TextButton.icon(
                                    onPressed: () => _act(() => _repo.publishVideoNow(v.id), 'Published live!'),
                                    icon: const Icon(XhareIcons.play, size: 13, color: XhareColors.success),
                                    label: const Text('Publish', style: TextStyle(color: XhareColors.success, fontSize: 11.5)),
                                  ),
                                TextButton.icon(
                                  onPressed: () => _act(
                                    () => _repo.updateVideo(v.id, visibility: published ? 'PRIVATE' : 'PUBLIC'),
                                    published ? 'Moved to private' : 'Now public',
                                  ),
                                  icon: Icon(published ? XhareIcons.lock : XhareIcons.globe, size: 13),
                                  label: Text(published ? 'Private' : 'Public', style: const TextStyle(fontSize: 11.5)),
                                ),
                                const Spacer(),
                                IconButton(
                                  tooltip: 'Delete',
                                  icon: const Icon(XhareIcons.trash, size: 15, color: XhareColors.danger),
                                  onPressed: () => _act(() => _repo.deleteVideo(v.id), 'Video removed'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Content — Planner & Schedule
// ---------------------------------------------------------------------------

class StudioPlannerSection extends StatefulWidget {
  final List<XhareVideo> videos;
  final Map<String, dynamic> dash;
  final Future<void> Function() onRefresh;
  const StudioPlannerSection({
    super.key,
    required this.videos,
    required this.dash,
    required this.onRefresh,
  });

  @override
  State<StudioPlannerSection> createState() => _StudioPlannerSectionState();
}

class _StudioPlannerSectionState extends State<StudioPlannerSection> {
  final _repo = XhareRepository.instance;

  Future<void> _reschedule(XhareVideo video) async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: now.add(const Duration(days: 1)),
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(now.add(const Duration(hours: 2))),
    );
    if (time == null || !mounted) return;
    final scheduled = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    try {
      await _repo.updateVideo(video.id, status: 'SCHEDULED', scheduledAt: scheduled);
      await widget.onRefresh();
      if (mounted) showXhareToast(context, 'Scheduled for ${scheduled.toLocal().toString().substring(0, 16)}');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  Future<void> _run(Future<void> Function() action, String ok) async {
    try {
      await action();
      await widget.onRefresh();
      if (mounted) showXhareToast(context, ok);
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheduled = widget.videos.where((v) => v.status.toUpperCase() == 'SCHEDULED').toList()
      ..sort((a, b) => (a.scheduledAt ?? '').compareTo(b.scheduledAt ?? ''));
    final processing = asMaps(widget.dash['processingVideos']);
    final statusCounts = widget.dash['statusCounts'] is Map
        ? Map<String, dynamic>.from(widget.dash['statusCounts'] as Map)
        : <String, dynamic>{};

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          Row(
            children: [
              StudioMetricCard(label: 'Total', value: '${asInt(statusCounts['total'])}', accent: XhareColors.accent),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Published', value: '${asInt(statusCounts['published'])}', accent: XhareColors.success),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Scheduled', value: '${asInt(statusCounts['scheduled'])}', accent: XhareColors.warning),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Processing', value: '${asInt(statusCounts['processing'])}', accent: XhareColors.primary),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Scheduled Queue',
            trailingText: '${scheduled.length} videos',
            child: scheduled.isEmpty
                ? const StudioEmpty(
                    message: 'Nothing scheduled. Use Upload & Schedule to queue a release.',
                    icon: XhareIcons.timePast,
                  )
                : Column(
                    children: scheduled.map((v) {
                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: XhareColors.darkSurface2,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(v.title.isEmpty ? 'Untitled' : v.title,
                                maxLines: 1, overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
                            const SizedBox(height: 2),
                            Text(
                              v.scheduledAt == null || v.scheduledAt!.isEmpty
                                  ? 'No date set'
                                  : 'Goes live ${v.scheduledAt!.replaceFirst('T', ' ').substring(0, v.scheduledAt!.length.clamp(0, 16))}',
                              style: const TextStyle(fontSize: 11, color: XhareColors.warning),
                            ),
                            Row(
                              children: [
                                TextButton.icon(
                                  onPressed: () => _run(() => _repo.publishVideoNow(v.id), 'Published live!'),
                                  icon: const Icon(XhareIcons.play, size: 13, color: XhareColors.success),
                                  label: const Text('Publish now', style: TextStyle(color: XhareColors.success, fontSize: 11.5)),
                                ),
                                TextButton.icon(
                                  onPressed: () => _reschedule(v),
                                  icon: const Icon(XhareIcons.timePast, size: 13),
                                  label: const Text('Reschedule', style: TextStyle(fontSize: 11.5)),
                                ),
                                const Spacer(),
                                IconButton(
                                  icon: const Icon(XhareIcons.trash, size: 15, color: XhareColors.danger),
                                  onPressed: () => _run(() => _repo.deleteVideo(v.id), 'Video removed'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
          ),
          StudioPanel(
            title: 'Processing on Bunny Stream',
            child: processing.isEmpty
                ? const StudioEmpty(message: 'No videos are currently processing.')
                : Column(
                    children: processing.map((p) {
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2, color: XhareColors.accent),
                        ),
                        title: Text(asStr(p['title']), maxLines: 1, overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                        subtitle: Text('${asStr(p['status'])} · ${fmtDuration(asInt(p['durationMs']))}',
                            style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted)),
                      );
                    }).toList(),
                  ),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Engagement — Comments Manager
// ---------------------------------------------------------------------------

class StudioCommentsManagerSection extends StatefulWidget {
  final List<XhareVideo> videos;
  const StudioCommentsManagerSection({super.key, required this.videos});

  @override
  State<StudioCommentsManagerSection> createState() => _StudioCommentsManagerSectionState();
}

class _StudioCommentsManagerSectionState extends State<StudioCommentsManagerSection> {
  final _repo = XhareRepository.instance;
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _error;
  String _videoFilter = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await _repo.fetchStudioComments(videoId: _videoFilter.isEmpty ? null : _videoFilter);
      if (mounted) setState(() {
        _items = asMaps(res['items']);
        _loading = false;
      });
    } catch (e) {
      if (mounted) setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _delete(String id) async {
    try {
      await _repo.deleteComment(id);
      if (mounted) setState(() => _items.removeWhere((c) => asStr(c['id']) == id));
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
          child: DropdownButtonFormField<String>(
            initialValue: _videoFilter,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Filter by video', isDense: true),
            items: [
              const DropdownMenuItem(value: '', child: Text('All videos')),
              ...widget.videos.map((v) => DropdownMenuItem(
                    value: v.id,
                    child: Text(v.title.isEmpty ? 'Untitled' : v.title, overflow: TextOverflow.ellipsis),
                  )),
            ],
            onChanged: (v) {
              setState(() => _videoFilter = v ?? '');
              _load();
            },
          ),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null
                  ? Padding(
                      padding: const EdgeInsets.all(20),
                      child: StudioEmpty(message: _error!, icon: XhareIcons.exclamation),
                    )
                  : _items.isEmpty
                      ? const Padding(
                          padding: EdgeInsets.all(20),
                          child: StudioEmpty(message: 'No comments yet on your videos.', icon: XhareIcons.comments),
                        )
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: ListView.separated(
                            padding: const EdgeInsets.fromLTRB(12, 4, 12, 24),
                            itemCount: _items.length,
                            separatorBuilder: (_, _) => const Divider(height: 1),
                            itemBuilder: (_, i) {
                              final c = _items[i];
                              final author = c['author'] is Map
                                  ? Map<String, dynamic>.from(c['author'] as Map)
                                  : <String, dynamic>{};
                              final video = c['video'] is Map
                                  ? Map<String, dynamic>.from(c['video'] as Map)
                                  : <String, dynamic>{};
                              final videoId = asStr(video['id']);
                              final match = widget.videos.where((v) => v.id == videoId).toList();
                              return ListTile(
                                contentPadding: const EdgeInsets.symmetric(horizontal: 2, vertical: 4),
                                leading: XhareAvatar(
                                  imageUrl: AppConfig.resolveMediaUrl(asStr(author['avatarKey'])),
                                  name: asStr(author['displayName']).isEmpty ? 'User' : asStr(author['displayName']),
                                  radius: 18,
                                ),
                                title: Text('@${asStr(author['username'])}',
                                    style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800)),
                                subtitle: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(asStr(c['body']), style: const TextStyle(fontSize: 12.5)),
                                    Text(
                                      'on ${asStr(video['caption']).isEmpty ? videoId : asStr(video['caption'])}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontSize: 10.5, color: XhareColors.accent),
                                    ),
                                  ],
                                ),
                                trailing: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    if (match.isNotEmpty)
                                      IconButton(
                                        tooltip: 'Open video',
                                        icon: const Icon(XhareIcons.play, size: 16),
                                        onPressed: () => Navigator.of(context).push(
                                          MaterialPageRoute(builder: (_) => VideoWatchScreen(video: match.first)),
                                        ),
                                      ),
                                    IconButton(
                                      tooltip: 'Delete comment',
                                      icon: const Icon(XhareIcons.trash, size: 15, color: XhareColors.danger),
                                      onPressed: () => _delete(asStr(c['id'])),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Monetization — Earnings
// ---------------------------------------------------------------------------

class StudioEarningsSection extends StatefulWidget {
  final Map<String, dynamic> dash;
  const StudioEarningsSection({super.key, required this.dash});

  @override
  State<StudioEarningsSection> createState() => _StudioEarningsSectionState();
}

class _StudioEarningsSectionState extends State<StudioEarningsSection> {
  final _repo = XhareRepository.instance;
  XhareWallet? _wallet;
  List<Map<String, dynamic>> _payouts = [];
  Map<String, dynamic> _policy = {};
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        _repo.fetchWallet().catchError((_) => const XhareWallet()),
        _repo.fetchPayouts().catchError((_) => <Map<String, dynamic>>[]),
        _repo.fetchPayoutPolicy().catchError((_) => <String, dynamic>{}),
      ]);
      if (mounted) setState(() {
        _wallet = results[0] as XhareWallet;
        _payouts = results[1] as List<Map<String, dynamic>>;
        _policy = results[2] as Map<String, dynamic>;
        _loading = false;
      });
    } catch (e) {
      if (mounted) setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _requestPayout() async {
    final coinsCtrl = TextEditingController(text: '${_wallet?.withdrawableEarnedCoins ?? 0}');
    final bankCtrl = TextEditingController();
    final accNoCtrl = TextEditingController();
    final accNameCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request payout'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: coinsCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Coins to withdraw'),
              ),
              TextField(controller: bankCtrl, decoration: const InputDecoration(labelText: 'Bank name')),
              TextField(controller: accNoCtrl, decoration: const InputDecoration(labelText: 'Account number')),
              TextField(controller: accNameCtrl, decoration: const InputDecoration(labelText: 'Account holder name')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Submit')),
        ],
      ),
    );
    if (ok != true) return;
    final coins = int.tryParse(coinsCtrl.text.trim()) ?? 0;
    if (coins <= 0 || bankCtrl.text.trim().isEmpty || accNoCtrl.text.trim().isEmpty || accNameCtrl.text.trim().isEmpty) {
      if (mounted) showXhareToast(context, 'Fill all payout fields with a valid coin amount.', isError: true);
      return;
    }
    try {
      await _repo.requestPayout(
        coins: coins,
        bankName: bankCtrl.text.trim(),
        accountNumber: accNoCtrl.text.trim(),
        accountName: accNameCtrl.text.trim(),
      );
      await _load();
      if (mounted) showXhareToast(context, 'Payout request submitted.');
    } catch (e) {
      if (mounted) showXhareToast(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Padding(padding: const EdgeInsets.all(20), child: StudioEmpty(message: _error!, icon: XhareIcons.exclamation));
    }
    final wallet = _wallet ?? const XhareWallet();
    final earnedUsd = ((wallet.totalEarnedCoins) * 0.01);
    final minCoins = asInt(_policy['minCoins']);

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          Row(
            children: [
              StudioMetricCard(label: 'Balance', value: formatCompactCount(wallet.balanceCoins), accent: XhareColors.warning),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Earned', value: formatCompactCount(wallet.totalEarnedCoins), accent: XhareColors.success),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Withdrawable', value: formatCompactCount(wallet.withdrawableEarnedCoins), accent: XhareColors.accent),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'USD est.', value: '\$${earnedUsd.toStringAsFixed(2)}', accent: XhareColors.primary),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Payout Policy',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  minCoins > 0 ? 'Minimum payout: $minCoins coins' : 'Payout terms are managed by XHARE finance.',
                  style: const TextStyle(fontSize: 12.5, color: XhareColors.darkTextMuted),
                ),
                const SizedBox(height: 10),
                FilledButton.icon(
                  onPressed: wallet.withdrawableEarnedCoins > 0 ? _requestPayout : null,
                  style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
                  icon: const Icon(XhareIcons.wallet, size: 15),
                  label: const Text('Request payout', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ),
          StudioPanel(
            title: 'Payout History',
            child: _payouts.isEmpty
                ? const StudioEmpty(message: 'No payout requests yet.', icon: XhareIcons.wallet)
                : Column(
                    children: _payouts.map((p) {
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: const Icon(XhareIcons.wallet, size: 17, color: XhareColors.accent),
                        title: Text('${asInt(p['coins'])} coins', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                        subtitle: Text(asStr(p['status']).isEmpty ? 'Pending' : asStr(p['status']),
                            style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted)),
                        trailing: Text(formatRelativeTime(asStr(p['createdAt'])),
                            style: const TextStyle(fontSize: 10.5, color: XhareColors.darkTextMuted)),
                      );
                    }).toList(),
                  ),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Monetization — Copyright
// ---------------------------------------------------------------------------

class StudioCopyrightSection extends StatefulWidget {
  const StudioCopyrightSection({super.key});

  @override
  State<StudioCopyrightSection> createState() => _StudioCopyrightSectionState();
}

class _StudioCopyrightSectionState extends State<StudioCopyrightSection> {
  final _repo = XhareRepository.instance;
  List<Map<String, dynamic>> _claims = [];
  List<Map<String, dynamic>> _strikes = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await _repo.fetchStudioCopyright();
      if (mounted) setState(() {
        _claims = asMaps(res['claims']);
        _strikes = asMaps(res['strikes']);
        _loading = false;
      });
    } catch (e) {
      if (mounted) setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Padding(padding: const EdgeInsets.all(20), child: StudioEmpty(message: _error!, icon: XhareIcons.exclamation));
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          Row(
            children: [
              StudioMetricCard(label: 'Claims', value: '${_claims.length}', accent: XhareColors.warning),
              const SizedBox(width: 8),
              StudioMetricCard(label: 'Active strikes', value: '${_strikes.length}', accent: XhareColors.danger),
              const SizedBox(width: 8),
              const Spacer(),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Copyright Claims',
            child: _claims.isEmpty
                ? const StudioEmpty(message: 'No copyright claims against your content.', icon: XhareIcons.shieldCheck)
                : Column(
                    children: _claims.map((c) {
                      final video = c['video'] is Map
                          ? Map<String, dynamic>.from(c['video'] as Map)
                          : <String, dynamic>{};
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: const Icon(XhareIcons.shieldCheck, size: 17, color: XhareColors.warning),
                        title: Text(asStr(c['claimantName']).isEmpty ? 'Claimant' : asStr(c['claimantName']),
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                        subtitle: Text(
                          '${asStr(c['status'])} · ${asStr(video['caption']).isEmpty ? asStr(video['id']) : asStr(video['caption'])}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted),
                        ),
                      );
                    }).toList(),
                  ),
          ),
          StudioPanel(
            title: 'Account Strikes',
            child: _strikes.isEmpty
                ? const StudioEmpty(message: 'Your account has no active strikes.', icon: XhareIcons.badgeCheck)
                : Column(
                    children: _strikes.map((s) {
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: const Icon(XhareIcons.exclamation, size: 17, color: XhareColors.danger),
                        title: Text(asStr(s['severity']), style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                        subtitle: Text(asStr(s['reason']), style: const TextStyle(fontSize: 11)),
                        trailing: Text(formatRelativeTime(asStr(s['createdAt'])),
                            style: const TextStyle(fontSize: 10.5, color: XhareColors.darkTextMuted)),
                      );
                    }).toList(),
                  ),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Monetization — Settings
// ---------------------------------------------------------------------------

class StudioSettingsSection extends StatelessWidget {
  const StudioSettingsSection({super.key});

  @override
  Widget build(BuildContext context) {
    Widget tile(IconData icon, String title, String subtitle, int tab) {
      return Card(
        margin: const EdgeInsets.only(bottom: 8),
        color: XhareColors.darkSurface1,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: const BorderSide(color: XhareColors.darkBorder),
        ),
        child: ListTile(
          leading: Icon(icon, color: XhareColors.accent, size: 20),
          title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5)),
          subtitle: Text(subtitle, style: const TextStyle(fontSize: 11.5)),
          trailing: const Icon(XhareIcons.angleRight, size: 15),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => SettingsActivityScreen(initialTab: tab)),
          ),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
      children: [
        tile(XhareIcons.user, 'Account', 'Profile, username, email and sign-in', 0),
        tile(XhareIcons.lock, 'Privacy', 'Account privacy, comments, downloads and blocked users', 1),
        tile(XhareIcons.globe, 'Content preferences', 'Language, region and theme', 2),
        tile(XhareIcons.bell, 'Notifications', 'Push and email preferences', 3),
        tile(XhareIcons.wallet, 'Monetization', 'Payouts and creator earnings', 4),
        tile(XhareIcons.shieldCheck, 'Safety', 'Restricted mode, filters and reports', 5),
      ],
    );
  }
}