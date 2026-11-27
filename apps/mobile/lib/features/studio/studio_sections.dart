import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config/app_config.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../models/xhare_models.dart';
import '../../services/xhare_audio_controller.dart';
import '../../services/xhare_repository.dart';
import '../../widgets/xhare_widgets.dart';
import '../music/music_hub_screen.dart';
import '../posts/post_detail_screen.dart';
import '../profile/help_wallet_screens.dart';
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

Map<String, dynamic> asMap(dynamic v) {
  if (v is Map) return Map<String, dynamic>.from(v);
  return <String, dynamic>{};
}

List<Map<String, dynamic>> asMaps(dynamic v) {
  final list = v is List ? v : const [];
  return list
      .whereType<Map>()
      .map((e) => Map<String, dynamic>.from(e))
      .toList();
}

String _two(int n) => n.toString().padLeft(2, '0');

String fmtDateTime(dynamic raw) {
  final value = asStr(raw);
  if (value.isEmpty) return '—';
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return value;
  final local = parsed.toLocal();
  return '${local.year}-${_two(local.month)}-${_two(local.day)} ${_two(local.hour)}:${_two(local.minute)}';
}

String fmtShortDate(dynamic raw) {
  final value = asStr(raw);
  if (value.isEmpty) return '—';
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return value;
  final local = parsed.toLocal();
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return '${months[local.month - 1]} ${local.day}, ${_two(local.hour)}:${_two(local.minute)}';
}

String fmtClock(dynamic raw) {
  final parsed = DateTime.tryParse(asStr(raw));
  if (parsed == null) return '—';
  final local = parsed.toLocal();
  return '${_two(local.hour)}:${_two(local.minute)}';
}

String fmtTimeUntil(dynamic raw) {
  final parsed = DateTime.tryParse(asStr(raw));
  if (parsed == null) return '';
  final diff = parsed.difference(DateTime.now());
  if (diff.isNegative) return 'Launching soon';
  final days = diff.inDays;
  final hours = diff.inHours % 24;
  final minutes = diff.inMinutes % 60;
  if (days > 0) return 'In ${days}d ${hours}h';
  if (hours > 0) return 'In ${hours}h ${minutes}m';
  return 'In ${minutes < 1 ? 1 : minutes}m';
}

String dateKey(DateTime d) => '${d.year}-${_two(d.month)}-${_two(d.day)}';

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

String fmtDurationSec(int sec) {
  final m = sec ~/ 60;
  final s = sec % 60;
  if (m >= 60) return '${m ~/ 60}h ${m % 60}m';
  return '${m}m ${s.toString().padLeft(2, '0')}s';
}

String fmtUsd(dynamic v) => '\$${asDouble(v).toStringAsFixed(2)}';

String _cleanError(String message) {
  var text = message.trim();
  if (text.startsWith('Exception: ')) text = text.substring(11);
  if (text.length > 260) text = '${text.substring(0, 260)}…';
  return text;
}

/// Extracts real HLS renditions from the studio content payload.
List<Map<String, dynamic>> studioAssetsOf(Map<String, dynamic> item) =>
    asMaps(item['assets']);

List<String> studioResolutionsOf(Map<String, dynamic> item) {
  final out = <String>[];
  for (final asset in studioAssetsOf(item)) {
    final type = asStr(asset['type']);
    if (type.startsWith('hls_') && type.length > 4) out.add(type.substring(4));
  }
  out.sort((a, b) => (int.tryParse(b) ?? 0).compareTo(int.tryParse(a) ?? 0));
  return out;
}

bool studioHasHls(Map<String, dynamic> item) =>
    studioAssetsOf(item).any((a) => asStr(a['type']) == 'hls');

bool studioEncodingReady(Map<String, dynamic> item) =>
    !studioHasHls(item) || studioResolutionsOf(item).isNotEmpty;

String studioThumbUrl(Map<String, dynamic> item) {
  final raw = asStr(item['thumbKey']).isNotEmpty
      ? asStr(item['thumbKey'])
      : asStr(item['thumbUrl']);
  return AppConfig.resolveMediaUrl(raw);
}

String studioTitleOf(Map<String, dynamic> item) {
  final title = asStr(item['title']).trim();
  if (title.isNotEmpty) return title;
  final caption = asStr(item['caption']).trim();
  if (caption.isEmpty) return 'Untitled Video';
  return caption.length > 60 ? caption.substring(0, 60) : caption;
}

String studioCategoryOf(Map<String, dynamic> item) {
  if (item['category'] is Map) return asStr((item['category'] as Map)['name']);
  return asStr(item['categoryName']);
}

String studioStatusOf(Map<String, dynamic> item) =>
    asStr(item['status']).isEmpty
    ? 'PUBLISHED'
    : asStr(item['status']).toUpperCase();

String studioVisibilityOf(Map<String, dynamic> item) =>
    asStr(item['visibility']).isEmpty
    ? 'PUBLIC'
    : asStr(item['visibility']).toUpperCase();

int studioStat(Map<String, dynamic> item, String key) {
  final stats = item['stats'];
  if (stats is Map) return asInt(stats[key]);
  return 0;
}

List<String> studioHashtagsOf(Map<String, dynamic> item) {
  final out = <String>[];
  for (final raw
      in (item['hashtags'] is List ? item['hashtags'] as List : const [])) {
    if (raw is String) {
      out.add(raw);
    } else if (raw is Map && raw['hashtag'] is Map) {
      final name = asStr((raw['hashtag'] as Map)['name']);
      if (name.isNotEmpty) out.add(name);
    } else if (raw is Map && raw['name'] != null) {
      out.add(asStr(raw['name']));
    }
  }
  return out.where((e) => e.isNotEmpty).toList();
}

String _escapeCsv(String value) => '"${value.replaceAll('"', '""')}"';

// ---------------------------------------------------------------------------
// Shared widgets
// ---------------------------------------------------------------------------

class StudioMetricCard extends StatelessWidget {
  final String label;
  final String value;
  final Color accent;
  final String? subtitle;
  final VoidCallback? onTap;
  const StudioMetricCard({
    super.key,
    required this.label,
    required this.value,
    required this.accent,
    this.subtitle,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final card = Container(
      padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 6),
      decoration: BoxDecoration(
        color: XhareColors.darkSurface1,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w900,
              color: accent,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 10,
              color: XhareColors.darkTextMuted,
              fontWeight: FontWeight.w600,
            ),
          ),
          if (subtitle != null && subtitle!.isNotEmpty)
            Text(
              subtitle!,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 9,
                color: XhareColors.darkTextMuted,
                fontWeight: FontWeight.w500,
              ),
            ),
        ],
      ),
    );
    return Expanded(
      child: onTap == null
          ? card
          : InkWell(
              onTap: onTap,
              borderRadius: BorderRadius.circular(14),
              child: card,
            ),
    );
  }
}

class StudioPanel extends StatelessWidget {
  final String? title;
  final String? trailingText;
  final Widget child;
  const StudioPanel({
    super.key,
    this.title,
    this.trailingText,
    required this.child,
  });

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
                  child: Text(
                    title!,
                    style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 13.5,
                    ),
                  ),
                ),
                if (trailingText != null)
                  Text(
                    trailingText!,
                    style: const TextStyle(
                      fontSize: 11,
                      color: XhareColors.darkTextMuted,
                    ),
                  ),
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
  const StudioEmpty({
    super.key,
    required this.message,
    this.icon = XhareIcons.info,
  });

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
            style: const TextStyle(
              color: XhareColors.darkTextMuted,
              fontSize: 12.5,
            ),
          ),
        ],
      ),
    );
  }
}

class StudioErrorState extends StatelessWidget {
  final String message;
  final Future<void> Function()? onRetry;
  final String title;
  const StudioErrorState({
    super.key,
    required this.message,
    this.onRetry,
    this.title = 'Could not load this section',
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: XhareColors.danger.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: XhareColors.danger.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                XhareIcons.exclamation,
                color: XhareColors.danger,
                size: 18,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w900,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            _cleanError(message),
            style: const TextStyle(
              fontSize: 11.5,
              color: XhareColors.darkTextMuted,
              height: 1.45,
            ),
          ),
          if (onRetry != null) ...[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () => onRetry!(),
              style: OutlinedButton.styleFrom(
                visualDensity: VisualDensity.compact,
                side: BorderSide(
                  color: XhareColors.danger.withValues(alpha: 0.5),
                ),
              ),
              icon: const Icon(XhareIcons.refresh, size: 14),
              label: const Text(
                'Retry',
                style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800),
              ),
            ),
          ],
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
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Text(
                formatCompactCount(value),
                style: const TextStyle(
                  fontSize: 11.5,
                  color: XhareColors.darkTextMuted,
                ),
              ),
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

class _StudioBadge extends StatelessWidget {
  final String text;
  final Color color;
  final IconData? icon;
  const _StudioBadge({required this.text, required this.color, this.icon});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(7),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 9, color: color),
            const SizedBox(width: 3),
          ],
          Text(
            text,
            style: TextStyle(
              fontSize: 9.5,
              fontWeight: FontWeight.w800,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _StudioMiniStat extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  const _StudioMiniStat({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label.toUpperCase(),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 9,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.4,
              color: XhareColors.darkTextMuted,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w900,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _StudioHeading extends StatelessWidget {
  final String title;
  final String subtitle;
  final Widget? trailing;
  const _StudioHeading({
    required this.title,
    required this.subtitle,
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w900,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: const TextStyle(
                    fontSize: 11,
                    color: XhareColors.darkTextMuted,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
          if (trailing != null) ...[const SizedBox(width: 10), trailing!],
        ],
      ),
    );
  }
}

class _BarsBreakdown extends StatelessWidget {
  final List<Map<String, dynamic>> rows;
  final String labelKey;
  final String valueKey;
  final Color color;
  const _BarsBreakdown({
    required this.rows,
    required this.labelKey,
    required this.valueKey,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    final max = rows.fold<int>(
      1,
      (a, e) => asInt(e[valueKey]) > a ? asInt(e[valueKey]) : a,
    );
    return Column(
      children: rows
          .map(
            (r) => StudioBreakdownRow(
              label: asStr(r[labelKey]).isEmpty
                  ? 'Unknown'
                  : asStr(r[labelKey]),
              value: asInt(r[valueKey]),
              max: max,
              color: color,
            ),
          )
          .toList(),
    );
  }
}

class _DemographicsPanel extends StatelessWidget {
  final Map<String, dynamic> demographics;
  final String title;
  const _DemographicsPanel({required this.demographics, required this.title});

  @override
  Widget build(BuildContext context) {
    final ages = asMaps(demographics['ageGroups']);
    final genders = asMaps(demographics['genders']);
    if (ages.isEmpty && genders.isEmpty) return const SizedBox.shrink();
    return StudioPanel(
      title: title,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (ages.isNotEmpty) ...[
            const Text(
              'AGE BRACKETS',
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.6,
                color: XhareColors.darkTextMuted,
              ),
            ),
            const SizedBox(height: 6),
            _BarsBreakdown(
              rows: ages,
              labelKey: 'label',
              valueKey: 'count',
              color: XhareColors.accent,
            ),
          ],
          if (ages.isNotEmpty && genders.isNotEmpty) const SizedBox(height: 6),
          if (genders.isNotEmpty) ...[
            const Text(
              'GENDER',
              style: TextStyle(
                fontSize: 9.5,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.6,
                color: XhareColors.darkTextMuted,
              ),
            ),
            const SizedBox(height: 6),
            _BarsBreakdown(
              rows: genders,
              labelKey: 'label',
              valueKey: 'count',
              color: XhareColors.primary,
            ),
          ],
        ],
      ),
    );
  }
}

class _ResultSummaryCard extends StatelessWidget {
  final IconData icon;
  final String title;
  final Color accent;
  final VoidCallback onOpen;
  final List<({String label, String value, Color color})> stats;
  final String? error;
  final Future<void> Function()? onRetry;
  const _ResultSummaryCard({
    required this.icon,
    required this.title,
    required this.accent,
    required this.onOpen,
    required this.stats,
    this.error,
    this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(13),
      decoration: BoxDecoration(
        color: XhareColors.darkSurface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              _StudioBadge(text: title, color: accent, icon: icon),
              const Spacer(),
              TextButton(
                onPressed: error == null ? onOpen : null,
                style: TextButton.styleFrom(
                  padding: EdgeInsets.zero,
                  minimumSize: const Size(0, 24),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Text(
                  'Open →',
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w800,
                    color: accent,
                  ),
                ),
              ),
            ],
          ),
          if (error != null) ...[
            const SizedBox(height: 8),
            Text(
              'Data unavailable: ${_cleanError(error!)}',
              style: const TextStyle(
                fontSize: 10.5,
                color: XhareColors.danger,
                height: 1.4,
              ),
            ),
            if (onRetry != null)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: () => onRetry!(),
                  style: TextButton.styleFrom(
                    padding: EdgeInsets.zero,
                    minimumSize: const Size(0, 26),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  icon: const Icon(
                    XhareIcons.refresh,
                    size: 12,
                    color: XhareColors.danger,
                  ),
                  label: const Text(
                    'Retry',
                    style: TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                      color: XhareColors.danger,
                    ),
                  ),
                ),
              ),
          ] else ...[
            const SizedBox(height: 10),
            Row(
              children: [
                for (var i = 0; i < stats.length; i++) ...[
                  if (i > 0) const SizedBox(width: 6),
                  _StudioMiniStat(
                    label: stats[i].label,
                    value: stats[i].value,
                    color: stats[i].color,
                  ),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}
// ---------------------------------------------------------------------------
// Overview / Home
// ---------------------------------------------------------------------------

class StudioOverviewSection extends StatefulWidget {
  final Map<String, dynamic> dash;
  final Map<String, dynamic> linkAnalytics;
  final List<XhareVideo> videos;
  final int days;
  final Future<void> Function() onRefresh;
  final ValueChanged<StudioSection> onOpen;
  final ValueChanged<String> onInspectVideo;
  final String? dashError;
  final String? linkError;
  const StudioOverviewSection({
    super.key,
    required this.dash,
    required this.linkAnalytics,
    required this.videos,
    required this.days,
    required this.onRefresh,
    required this.onOpen,
    required this.onInspectVideo,
    this.dashError,
    this.linkError,
  });

  @override
  State<StudioOverviewSection> createState() => _StudioOverviewSectionState();
}

class _StudioOverviewSectionState extends State<StudioOverviewSection> {
  final _repo = XhareRepository.instance;
  Timer? _timer;
  List<String> _pollIds = const [];
  final Map<String, int> _progress = {};
  final Map<String, bool> _ready = {};
  final Map<String, List<String>> _resolutions = {};

  @override
  void initState() {
    super.initState();
    _syncPolling();
  }

  @override
  void didUpdateWidget(covariant StudioOverviewSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncPolling();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  bool _sameIds(List<String> a, List<String> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  void _syncPolling() {
    final ids = asMaps(widget.dash['processingVideos'])
        .take(3)
        .map((p) => asStr(p['id']))
        .where((id) => id.isNotEmpty)
        .toList();
    if (ids.isEmpty) {
      _timer?.cancel();
      _timer = null;
      _pollIds = const [];
      return;
    }
    if (_sameIds(ids, _pollIds) && _timer != null) return;
    _pollIds = ids;
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => _pollEncoding());
    _pollEncoding();
  }

  Future<void> _pollEncoding() async {
    var anyReady = false;
    for (final id in List<String>.from(_pollIds)) {
      try {
        final res = await _repo.fetchVideoEncodingStatus(id);
        if (!mounted) return;
        final ready = res['isReady'] == true;
        final raw = res['availableResolutions'];
        final resolutions = raw is List
            ? raw
                  .map(
                    (e) => e is Map
                        ? asStr(e['label'] ?? e['resolution'])
                        : asStr(e),
                  )
                  .where((e) => e.isNotEmpty)
                  .toList()
            : <String>[];
        setState(() {
          _progress[id] = asInt(res['encodeProgress']);
          _ready[id] = ready;
          _resolutions[id] = resolutions;
        });
        if (ready) anyReady = true;
      } catch (_) {}
    }
    if (anyReady && mounted) {
      _timer?.cancel();
      _timer = null;
      await widget.onRefresh();
    }
  }

  Future<void> _resetTraffic() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reset test traffic?'),
        content: const Text(
          'This permanently clears qualified views, impressions, watch time and traffic events for your channel. Published videos stay live.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(backgroundColor: XhareColors.danger),
            child: const Text('Reset Test Traffic'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await _repo.resetStudioTraffic();
      await widget.onRefresh();
      if (mounted) showXhareToast(context, 'Traffic counters reset.');
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  Future<void> _publish(String id, String title) async {
    try {
      await _repo.publishVideoNow(id);
      await widget.onRefresh();
      if (mounted) showXhareToast(context, '"$title" published live.');
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  Map<String, dynamic>? _nextScheduled(Map<String, dynamic> dash) {
    final planned = asMaps(dash['plannedVideos']);
    if (planned.isNotEmpty) return planned.first;
    final scheduled =
        widget.videos
            .where((v) => v.status.toUpperCase() == 'SCHEDULED')
            .toList()
          ..sort(
            (a, b) => (a.scheduledAt ?? '').compareTo(b.scheduledAt ?? ''),
          );
    if (scheduled.isEmpty) return null;
    final v = scheduled.first;
    return {
      'id': v.id,
      'title': v.title.isEmpty ? 'Untitled Video' : v.title,
      'scheduledAt': v.scheduledAt,
      'thumbKey': v.thumbUrl,
      'encodingReady': v.qualityStreams.isNotEmpty,
      'resolutions': v.qualityStreams.keys.toList(),
    };
  }

  @override
  Widget build(BuildContext context) {
    final dash = widget.dash;
    final link = widget.linkAnalytics;
    final videoSummary = asMap(link['videoSummary']);
    final postSummary = asMap(link['postSummary']);
    final monetization = asMap(link['monetizationReal']);
    final dashError = widget.dashError;
    final linkError = widget.linkError;

    final totalViews = asInt(dash['totalViews']);
    final totalLikes = asInt(dash['totalLikes']);
    final followers = asInt(dash['followers']);
    final coins = asInt(dash['totalEarnedCoins']);
    final growth = asDouble(dash['viewsGrowthPct']);
    final daily = asMaps(dash['dailySeries']);
    final topVideos = asMaps(dash['topVideos']);
    final recentComments = asMaps(dash['recentComments']);
    final statusCounts = asMap(dash['statusCounts']);
    final processing = asMaps(dash['processingVideos']).take(3).toList();
    final nextScheduled = _nextScheduled(dash);

    final videoCardError = dashError ?? linkError;
    final postCardError = linkError;
    final videoCount = asInt(dash['videoCount']) > 0
        ? asInt(dash['videoCount'])
        : asInt(videoSummary['totalVideos']);
    final videoViews = totalViews > 0
        ? totalViews
        : asInt(videoSummary['totalViews']);

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        children: [
          _StudioHeading(
            title: 'Creator Dashboard',
            subtitle:
                'Live verified channel insights · last ${widget.days} days',
            trailing: TextButton.icon(
              onPressed: _resetTraffic,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 6),
                visualDensity: VisualDensity.compact,
              ),
              icon: const Icon(
                XhareIcons.refresh,
                size: 13,
                color: XhareColors.danger,
              ),
              label: const Text(
                'Reset Test Traffic',
                style: TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w800,
                  color: XhareColors.danger,
                ),
              ),
            ),
          ),
          _ResultSummaryCard(
            icon: XhareIcons.play,
            title: 'Video Results',
            accent: XhareColors.primary,
            error: videoCardError,
            onRetry: widget.onRefresh,
            onOpen: () => widget.onOpen(StudioSection.analytics),
            stats: [
              (
                label: 'Videos',
                value: formatCompactCount(videoCount),
                color: Colors.white,
              ),
              (
                label: 'Views',
                value: formatCompactCount(videoViews),
                color: XhareColors.accent,
              ),
              (
                label: 'Link clicks',
                value: formatCompactCount(
                  asInt(videoSummary['totalLinkClicks']),
                ),
                color: XhareColors.warning,
              ),
              (
                label: 'Link CTR',
                value:
                    '${asDouble(videoSummary['overallLinkCtrPct']).toStringAsFixed(2)}%',
                color: XhareColors.success,
              ),
            ],
          ),
          _ResultSummaryCard(
            icon: XhareIcons.article,
            title: 'Post & Article Results',
            accent: XhareColors.warning,
            error: postCardError,
            onRetry: widget.onRefresh,
            onOpen: () => widget.onOpen(StudioSection.posts),
            stats: [
              (
                label: 'Posts',
                value: formatCompactCount(asInt(postSummary['totalPosts'])),
                color: Colors.white,
              ),
              (
                label: 'Views',
                value: formatCompactCount(asInt(postSummary['totalViews'])),
                color: XhareColors.accent,
              ),
              (
                label: 'Link clicks',
                value: formatCompactCount(
                  asInt(postSummary['totalLinkClicks']),
                ),
                color: XhareColors.warning,
              ),
              (
                label: 'Link CTR',
                value:
                    '${asDouble(postSummary['overallLinkCtrPct']).toStringAsFixed(2)}%',
                color: XhareColors.success,
              ),
            ],
          ),
          if (dashError != null)
            StudioErrorState(
              message: dashError,
              title: 'Channel analytics could not be loaded',
              onRetry: widget.onRefresh,
            )
          else ...[
            Row(
              children: [
                StudioMetricCard(
                  label: 'Views (${widget.days}d)',
                  value: formatCompactCount(totalViews),
                  accent: XhareColors.accent,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Impressions',
                  value: formatCompactCount(asInt(dash['totalImpressions'])),
                  accent: XhareColors.primary,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'CTR',
                  value: '${asDouble(dash['ctrPercent']).toStringAsFixed(1)}%',
                  accent: XhareColors.success,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Watch time',
                  value: fmtDuration(asInt(dash['totalWatchTimeMs'])),
                  accent: XhareColors.warning,
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                StudioMetricCard(
                  label: 'Unique viewers',
                  value: formatCompactCount(asInt(dash['uniqueViewers'])),
                  accent: XhareColors.accent,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Shares',
                  value: formatCompactCount(asInt(dash['totalShares'])),
                  accent: XhareColors.primary,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Saves',
                  value: formatCompactCount(asInt(dash['totalSaves'])),
                  accent: XhareColors.success,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Completion',
                  value:
                      '${asDouble(dash['avgCompletionRate']).toStringAsFixed(1)}%',
                  accent: XhareColors.warning,
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                StudioMetricCard(
                  label: 'Followers',
                  value: formatCompactCount(followers),
                  accent: XhareColors.success,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Likes',
                  value: formatCompactCount(totalLikes),
                  accent: XhareColors.primary,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Comments',
                  value: formatCompactCount(asInt(dash['totalComments'])),
                  accent: XhareColors.accent,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Coins',
                  value: formatCompactCount(coins),
                  accent: XhareColors.warning,
                ),
              ],
            ),
            const SizedBox(height: 12),
            StudioPanel(
              title: 'Views · last ${widget.days} days',
              trailingText: growth >= 0
                  ? '+${growth.toStringAsFixed(1)}% vs prev'
                  : '${growth.toStringAsFixed(1)}% vs prev',
              child: StudioBarChart(data: daily),
            ),
            _ChannelStatusPanel(
              statusCounts: statusCounts,
              followers: followers,
              earnedUsd: asDouble(dash['creatorEarningsUsd']) > 0
                  ? asDouble(dash['creatorEarningsUsd'])
                  : asDouble(monetization['earnedUsd']),
            ),
            if (nextScheduled != null)
              _NextScheduledCard(
                plan: nextScheduled,
                onPublish: () => _publish(
                  asStr(nextScheduled['id']),
                  studioTitleOf(nextScheduled),
                ),
                onPlanner: () => widget.onOpen(StudioSection.planner),
              ),
            _ProcessingQueuePanel(
              items: processing,
              progress: _progress,
              ready: _ready,
              resolutions: _resolutions,
            ),
          ],
          Row(
            children: [
              Expanded(
                child: _QuickAction(
                  icon: XhareIcons.videoCamera,
                  label: 'Video Library',
                  onTap: () => widget.onOpen(StudioSection.content),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _QuickAction(
                  icon: XhareIcons.chart,
                  label: 'Video Results',
                  onTap: () => widget.onOpen(StudioSection.analytics),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: _QuickAction(
                  icon: XhareIcons.comments,
                  label: 'Comments',
                  onTap: () => widget.onOpen(StudioSection.comments),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _QuickAction(
                  icon: XhareIcons.timePast,
                  label: 'Planner',
                  onTap: () => widget.onOpen(StudioSection.planner),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Top Performing Videos',
            trailingText: '${topVideos.length} videos',
            child: dashError != null
                ? StudioErrorState(
                    message: dashError,
                    title: 'Top videos unavailable',
                    onRetry: widget.onRefresh,
                  )
                : topVideos.isEmpty
                ? const StudioEmpty(
                    message: 'Publish videos to unlock video-by-video performance insights.',
                    icon: XhareIcons.chart,
                  )
                : Column(
                    children: topVideos.map((v) {
                      final id = asStr(v['id']);
                      final title = studioTitleOf(v);
                      final views = asInt(v['views']);
                      final avgWatch = asInt(v['avgWatchDurationMs']);
                      final completion = asDouble(v['completionRate']);
                      return InkWell(
                        onTap: id.isEmpty
                            ? null
                            : () => widget.onInspectVideo(id),
                        borderRadius: BorderRadius.circular(12),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            vertical: 6,
                            horizontal: 2,
                          ),
                          child: Row(
                            children: [
                              ClipRRect(
                                borderRadius: BorderRadius.circular(8),
                                child: XhareNetworkImage(
                                  imageUrl: studioThumbUrl(v),
                                  width: 58,
                                  height: 38,
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      title,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${formatCompactCount(views)} views · ${fmtDuration(avgWatch)} avg · '
                                      '${completion.toStringAsFixed(1)}% completion',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 10.5,
                                        color: XhareColors.darkTextMuted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 6),
                              const Text(
                                'Inspect',
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                  color: XhareColors.primary,
                                ),
                              ),
                              const Icon(
                                XhareIcons.angleRight,
                                size: 13,
                                color: XhareColors.primary,
                              ),
                            ],
                          ),
                        ),
                      );
                    }).toList(),
                  ),
          ),
          StudioPanel(
            title: 'Recent Audience Comments',
            child: dashError != null
                ? StudioErrorState(
                    message: dashError,
                    title: 'Recent comments unavailable',
                    onRetry: widget.onRefresh,
                  )
                : recentComments.isEmpty
                ? const StudioEmpty(
                    message: 'No comments on your videos yet.',
                    icon: XhareIcons.comments,
                  )
                : Column(
                    children: recentComments.take(5).map((c) {
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Text(
                                  '@${asStr(c['authorUsername'])}',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w800,
                                    color: XhareColors.accent,
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    asStr(c['videoTitle']),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 11,
                                      color: XhareColors.darkTextMuted,
                                    ),
                                  ),
                                ),
                                Text(
                                  formatRelativeTime(asStr(c['createdAt'])),
                                  style: const TextStyle(
                                    fontSize: 9.5,
                                    color: XhareColors.darkTextMuted,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 2),
                            Text(
                              asStr(c['body']),
                              style: const TextStyle(fontSize: 12.5),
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

class _ChannelStatusPanel extends StatelessWidget {
  final Map<String, dynamic> statusCounts;
  final int followers;
  final double earnedUsd;
  const _ChannelStatusPanel({
    required this.statusCounts,
    required this.followers,
    required this.earnedUsd,
  });

  @override
  Widget build(BuildContext context) {
    Widget count(String label, int value, Color color) {
      return Expanded(
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 9, horizontal: 6),
          decoration: BoxDecoration(
            color: XhareColors.darkSurface2,
            borderRadius: BorderRadius.circular(11),
            border: Border.all(color: XhareColors.darkBorder),
          ),
          child: Column(
            children: [
              Text(
                formatCompactCount(value),
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w900,
                  color: color,
                ),
              ),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 9.5,
                  color: XhareColors.darkTextMuted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      );
    }

    return StudioPanel(
      title: 'Channel Status',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const _StudioBadge(
                text: 'Good Standing',
                color: XhareColors.success,
                icon: XhareIcons.shieldCheck,
              ),
              const Spacer(),
              _StudioBadge(
                text: '${asInt(statusCounts['total'])} total videos',
                color: XhareColors.accent,
                icon: XhareIcons.videoCamera,
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              count(
                'Published',
                asInt(statusCounts['published']),
                XhareColors.success,
              ),
              const SizedBox(width: 6),
              count(
                'Scheduled',
                asInt(statusCounts['scheduled']),
                XhareColors.warning,
              ),
              const SizedBox(width: 6),
              count(
                'Processing',
                asInt(statusCounts['processing']),
                XhareColors.primary,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              const SizedBox(width: 2),
              Text(
                '${formatCompactCount(followers)} followers',
                style: const TextStyle(
                  fontSize: 10.5,
                  color: XhareColors.darkTextMuted,
                ),
              ),
              const Spacer(),
              Text(
                '${fmtUsd(earnedUsd)} creator share (60%)',
                style: const TextStyle(
                  fontSize: 10.5,
                  color: XhareColors.success,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _NextScheduledCard extends StatelessWidget {
  final Map<String, dynamic> plan;
  final VoidCallback onPublish;
  final VoidCallback? onPlanner;
  const _NextScheduledCard({
    required this.plan,
    required this.onPublish,
    this.onPlanner,
  });

  @override
  Widget build(BuildContext context) {
    final scheduledAt = plan['scheduledAt'];
    final ready = plan['encodingReady'] == true;
    final resolutions = (plan['resolutions'] is List)
        ? (plan['resolutions'] as List)
              .map((e) => asStr(e))
              .where((e) => e.isNotEmpty)
              .toList()
        : <String>[];
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(13),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            XhareColors.primary.withValues(alpha: 0.18),
            XhareColors.darkSurface1,
          ],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: XhareColors.primary.withValues(alpha: 0.45)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Next Scheduled Release',
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w900,
                    color: XhareColors.primary,
                  ),
                ),
              ),
              _StudioBadge(
                text: fmtTimeUntil(scheduledAt).isEmpty
                    ? 'Scheduled'
                    : fmtTimeUntil(scheduledAt),
                color: XhareColors.primary,
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(9),
                child: XhareNetworkImage(
                  imageUrl: studioThumbUrl(plan),
                  width: 84,
                  height: 54,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      studioTitleOf(plan),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      fmtShortDate(scheduledAt),
                      style: const TextStyle(
                        fontSize: 10.5,
                        color: XhareColors.darkTextMuted,
                      ),
                    ),
                    const SizedBox(height: 3),
                    _StudioBadge(
                      text: ready
                          ? (resolutions.isEmpty
                                ? 'HD Ready'
                                : 'HD Ready · ${resolutions.take(2).join('/')}')
                          : 'Processing',
                      color: ready ? XhareColors.success : XhareColors.warning,
                      icon: ready
                          ? XhareIcons.checkCircle
                          : XhareIcons.timePast,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: FilledButton.icon(
                  onPressed: onPublish,
                  style: FilledButton.styleFrom(
                    backgroundColor: XhareColors.primary,
                    visualDensity: VisualDensity.compact,
                  ),
                  icon: const Icon(XhareIcons.play, size: 13),
                  label: const Text(
                    'Publish Now',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ),
              if (onPlanner != null) ...[
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: onPlanner,
                  style: OutlinedButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                  ),
                  child: const Text(
                    'Planner',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

class _ProcessingQueuePanel extends StatelessWidget {
  final List<Map<String, dynamic>> items;
  final Map<String, int> progress;
  final Map<String, bool> ready;
  final Map<String, List<String>> resolutions;
  const _ProcessingQueuePanel({
    required this.items,
    required this.progress,
    required this.ready,
    required this.resolutions,
  });

  @override
  Widget build(BuildContext context) {
    return StudioPanel(
      title: 'Media Processing Queue',
      trailingText: items.isEmpty ? 'All HD ready' : '${items.length} active',
      child: items.isEmpty
          ? const Text(
              'Every uploaded video has finished adaptive HD processing and is ready for playback.',
              style: TextStyle(
                fontSize: 11.5,
                color: XhareColors.darkTextMuted,
                height: 1.4,
              ),
            )
          : Column(
              children: items.map((p) {
                final id = asStr(p['id']);
                final isReady = ready[id] == true;
                final pct = (progress[id] ?? 0).clamp(0, 100);
                final res = resolutions[id] ?? const <String>[];
                return Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: XhareColors.darkSurface2,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: XhareColors.darkBorder),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              studioTitleOf(p),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          Text(
                            isReady ? 'HD Ready' : '$pct%',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w900,
                              color: isReady
                                  ? XhareColors.success
                                  : XhareColors.primary,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(4),
                        child: LinearProgressIndicator(
                          value: isReady ? 1.0 : pct / 100,
                          minHeight: 5,
                          backgroundColor: Colors.white12,
                          color: isReady
                              ? XhareColors.success
                              : XhareColors.primary,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        isReady
                            ? 'Adaptive HD ready${res.isEmpty ? '' : ' · ${res.take(3).join('/')}'}'
                            : 'Optimizing adaptive HD · auto-publishes at 100%',
                        style: const TextStyle(
                          fontSize: 9.5,
                          color: XhareColors.darkTextMuted,
                        ),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
    );
  }
}

class _QuickAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  const _QuickAction({
    required this.icon,
    required this.label,
    required this.onTap,
  });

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
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                ),
              ),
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
  final Map<String, dynamic> dash;
  final Map<String, dynamic> linkAnalytics;
  final Future<void> Function() onRefresh;
  final String? initialVideoId;
  final String? dashError;
  final String? linkError;
  final String? videosError;
  const StudioVideoResultsSection({
    super.key,
    required this.videos,
    required this.days,
    required this.dash,
    required this.linkAnalytics,
    required this.onRefresh,
    this.initialVideoId,
    this.dashError,
    this.linkError,
    this.videosError,
  });

  @override
  State<StudioVideoResultsSection> createState() =>
      _StudioVideoResultsSectionState();
}

class _StudioVideoResultsSectionState extends State<StudioVideoResultsSection> {
  final _repo = XhareRepository.instance;
  String _selectedId = 'all';
  Map<String, dynamic> _data = {};
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final initial = widget.initialVideoId;
    if (initial != null && initial.isNotEmpty) _selectedId = initial;
    if (_selectedId != 'all') _load();
  }

  @override
  void didUpdateWidget(covariant StudioVideoResultsSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    final initial = widget.initialVideoId;
    if ((initial == null || initial.isEmpty) &&
        oldWidget.initialVideoId != null &&
        oldWidget.initialVideoId!.isNotEmpty) {
      _selectedId = 'all';
      _data = {};
      _error = null;
      return;
    }
    if (initial != null &&
        initial.isNotEmpty &&
        initial != oldWidget.initialVideoId) {
      _selectedId = initial;
      _load();
      return;
    }
    if (oldWidget.days != widget.days && _selectedId != 'all') {
      _load();
      return;
    }
  }

  Future<void> _load() async {
    if (_selectedId == 'all') {
      if (mounted) {
        setState(() {
          _data = {};
          _loading = false;
          _error = null;
        });
      }
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await _repo.fetchStudioVideoAnalytics(
        _selectedId,
        days: widget.days,
      );
      if (mounted) {
        setState(() {
          _data = data;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = _cleanError(e.toString());
          _loading = false;
        });
      }
    }
  }

  Future<void> _retry() async {
    if (_selectedId == 'all') {
      await widget.onRefresh();
    } else {
      await _load();
    }
  }

  void _select(String? id) {
    if (id == null || id == _selectedId) return;
    setState(() {
      _selectedId = id;
      _data = {};
      _error = null;
    });
    if (id != 'all') _load();
  }

  @override
  Widget build(BuildContext context) {
    final isAll = _selectedId == 'all';
    final dash = widget.dash;
    final link = widget.linkAnalytics;
    final monetization = asMap(link['monetizationReal']);
    final data = isAll ? dash : _data;

    if (isAll && widget.dashError != null) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
        children: [
          const _StudioHeading(
            title: 'Video Results',
            subtitle: 'Real playback, retention, description link CTR and verified creator RPM.',
          ),
          _buildSelector(),
          const SizedBox(height: 12),
          StudioErrorState(
            message: widget.dashError!,
            title: 'Channel video results could not be loaded',
            onRetry: widget.onRefresh,
          ),
        ],
      );
    }

    final impressions = asInt(
      isAll ? dash['totalImpressions'] : data['impressions'],
    );
    final views = asInt(isAll ? dash['totalViews'] : data['views']);
    final uniqueViewers = asInt(
      isAll ? dash['uniqueViewers'] : data['uniqueViewers'],
    );
    final ctr = asDouble(data['ctrPercent']);
    final watchTimeMs = asInt(
      isAll ? dash['totalWatchTimeMs'] : data['watchTimeMs'],
    );
    final avgWatchMs = asInt(
      isAll ? dash['avgWatchDurationMs'] : data['avgWatchDurationMs'],
    );
    final completion = asDouble(
      isAll ? dash['avgCompletionRate'] : data['completionRate'],
    );
    final likes = asInt(isAll ? dash['totalLikes'] : data['likes']);
    final comments = asInt(isAll ? dash['totalComments'] : data['comments']);
    final shares = asInt(isAll ? dash['totalShares'] : data['shares']);
    final saves = asInt(isAll ? dash['totalSaves'] : data['saves']);
    final ratingTotal = isAll ? 0 : asInt(data['ratingTotal']);
    final ratingAverage = isAll ? 0.0 : asDouble(data['ratingAverage']);

    final daily = asMaps(isAll ? dash['dailySeries'] : data['dailySeries']);
    final hourly = asMaps(
      isAll ? dash['hourlyActivity'] : data['hourlyActivity'],
    );
    final retention = isAll
        ? const <Map<String, dynamic>>[]
        : asMaps(data['retention']);
    final devices = asMaps(isAll ? dash['devices'] : data['devices']);
    final countries = asMaps(
      isAll ? dash['geoCountries'] : data['geoCountries'],
    );
    final cities = asMaps(isAll ? dash['geoCities'] : data['geoCities']);
    final sources = asMaps(
      isAll ? dash['trafficSources'] : data['trafficSources'],
    );
    final demographics = asMap(
      isAll ? dash['demographics'] : data['demographics'],
    );
    final links = asMaps(link['videoLinks']);
    final scopedLinks = isAll
        ? links
        : links.where((l) => asStr(l['targetId']) == _selectedId).toList();
    final selectedVideo = isAll
        ? null
        : widget.videos.where((v) => v.id == _selectedId).firstOrNull;

    return RefreshIndicator(
      onRefresh: _retry,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        children: [
          _StudioHeading(
            title: isAll
                ? 'Video Results'
                : 'Video Results — ${selectedVideo?.title ?? 'Selected video'}',
            subtitle: 'Real playback, retention, description link CTR and verified creator RPM.',
          ),
          _buildSelector(),
          if (widget.videosError != null && widget.videos.isEmpty) ...[
            const SizedBox(height: 10),
            StudioErrorState(
              message: widget.videosError!,
              title: 'Video picker could not be loaded',
              onRetry: widget.onRefresh,
            ),
          ],
          if (selectedVideo != null) ...[
            const SizedBox(height: 10),
            _SelectedVideoBanner(
              video: selectedVideo,
              ratingAverage: ratingAverage,
              ratingTotal: ratingTotal,
              onOpen: () => Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => VideoWatchScreen(video: selectedVideo),
                ),
              ),
            ),
          ],
          const SizedBox(height: 12),
          if (!isAll && _loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 40),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (!isAll && _error != null)
            StudioErrorState(
              message: _error!,
              title: 'Single video analytics could not be loaded',
              onRetry: _load,
            )
          else ...[
            Row(
              children: [
                StudioMetricCard(
                  label: 'Impressions',
                  value: formatCompactCount(impressions),
                  accent: XhareColors.primary,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Qualified views',
                  value: formatCompactCount(views),
                  accent: XhareColors.accent,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'CTR',
                  value: '${ctr.toStringAsFixed(1)}%',
                  accent: XhareColors.success,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Watch time',
                  value: fmtDuration(watchTimeMs),
                  accent: XhareColors.warning,
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                StudioMetricCard(
                  label: 'Unique viewers',
                  value: formatCompactCount(uniqueViewers),
                  accent: XhareColors.accent,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Avg watch',
                  value: fmtDuration(avgWatchMs),
                  accent: XhareColors.primary,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Completion',
                  value: '${completion.toStringAsFixed(1)}%',
                  accent: XhareColors.success,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Rating',
                  value: ratingTotal > 0
                      ? '${ratingAverage.toStringAsFixed(1)} (${formatCompactCount(ratingTotal)})'
                      : '—',
                  accent: XhareColors.warning,
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                StudioMetricCard(
                  label: 'Likes',
                  value: formatCompactCount(likes),
                  accent: XhareColors.primary,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Comments',
                  value: formatCompactCount(comments),
                  accent: XhareColors.accent,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Shares',
                  value: formatCompactCount(shares),
                  accent: XhareColors.success,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Saves',
                  value: formatCompactCount(saves),
                  accent: XhareColors.warning,
                ),
              ],
            ),
            const SizedBox(height: 12),
            StudioPanel(
              title: 'Daily Views Trend',
              trailingText: isAll ? 'Channel' : 'This video',
              child: StudioBarChart(data: daily),
            ),
            if (retention.isNotEmpty)
              StudioPanel(
                title: 'Audience Retention',
                child: Column(
                  children: retention.map((r) {
                    final max = retention.fold<int>(
                      1,
                      (a, e) => asInt(e['count']) > a ? asInt(e['count']) : a,
                    );
                    return StudioBreakdownRow(
                      label: asStr(r['bucket']),
                      value: asInt(r['count']),
                      max: max,
                      color: XhareColors.accent,
                    );
                  }).toList(),
                ),
              ),
            StudioPanel(
              title: 'Peak Viewing Hours (24h)',
              child: StudioBarChart(data: hourly, color: XhareColors.primary),
            ),
            _DemographicsPanel(
              demographics: demographics,
              title: 'Audience Demographics',
            ),
            if (devices.isNotEmpty)
              StudioPanel(
                title: 'Devices',
                child: _BarsBreakdown(
                  rows: devices,
                  labelKey: 'name',
                  valueKey: 'views',
                  color: XhareColors.primary,
                ),
              ),
            if (countries.isNotEmpty)
              StudioPanel(
                title: 'Top Countries',
                child: _BarsBreakdown(
                  rows: countries,
                  labelKey: 'name',
                  valueKey: 'views',
                  color: XhareColors.success,
                ),
              ),
            if (cities.isNotEmpty)
              StudioPanel(
                title: 'Top Cities',
                child: _BarsBreakdown(
                  rows: cities,
                  labelKey: 'name',
                  valueKey: 'views',
                  color: XhareColors.accent,
                ),
              ),
            if (sources.isNotEmpty)
              StudioPanel(
                title: 'Traffic Sources',
                child: _BarsBreakdown(
                  rows: sources,
                  labelKey: 'source',
                  valueKey: 'views',
                  color: XhareColors.warning,
                ),
              ),
            if (widget.linkError != null)
              StudioPanel(
                title: 'Video Attached / Description Links',
                child: StudioErrorState(
                  message: widget.linkError!,
                  title: 'Link analytics could not be loaded',
                  onRetry: widget.onRefresh,
                ),
              )
            else
              StudioPanel(
                title:
                    'Video Attached / Description Links (${scopedLinks.length})',
                trailingText:
                    '${formatCompactCount(asInt(asMap(link['videoSummary'])['totalLinkClicks']))} clicks · '
                    '${asDouble(asMap(link['videoSummary'])['overallLinkCtrPct']).toStringAsFixed(2)}% CTR',
                child: scopedLinks.isEmpty
                    ? StudioEmpty(
                        message: isAll
                            ? 'No outbound links added to your video descriptions yet.'
                            : 'No outbound links in this video description yet.',
                        icon: XhareIcons.link,
                      )
                    : _VideoLinksTable(
                        links: scopedLinks,
                        rpmUsd: asDouble(monetization['effectiveRpmUsd']),
                      ),
              ),
            if (asStr(data['viewFormula']).isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2, bottom: 6),
                child: Text(
                  asStr(data['viewFormula']),
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: XhareColors.darkTextMuted,
                    height: 1.4,
                  ),
                ),
              ),
          ],
        ],
      ),
    );
  }

  Widget _buildSelector() {
    final channelCount = asInt(widget.dash['videoCount']) > 0
        ? asInt(widget.dash['videoCount'])
        : widget.videos.length;
    final hasSelectedVideo =
        _selectedId == 'all' || widget.videos.any((v) => v.id == _selectedId);
    return DropdownButtonFormField<String>(
      key: ValueKey('video-results-$_selectedId-${widget.videos.length}'),
      initialValue: _selectedId,
      isExpanded: true,
      decoration: const InputDecoration(
        labelText: 'Inspect results for',
        isDense: true,
        prefixIcon: Icon(XhareIcons.videoCamera, size: 17),
      ),
      items: [
        DropdownMenuItem(
          value: 'all',
          child: Text(
            'All Channel Videos ($channelCount)',
            overflow: TextOverflow.ellipsis,
          ),
        ),
        if (!hasSelectedVideo)
          DropdownMenuItem(
            value: _selectedId,
            child: const Text(
              'Selected video (outside recent 40)',
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ...widget.videos.map(
          (v) => DropdownMenuItem(
            value: v.id,
            child: Text(
              '${v.title.isEmpty ? 'Untitled' : v.title} (${formatCompactCount(v.viewCount)} views)',
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ),
      ],
      onChanged: _select,
    );
  }
}

class _SelectedVideoBanner extends StatelessWidget {
  final XhareVideo video;
  final double ratingAverage;
  final int ratingTotal;
  final VoidCallback onOpen;
  const _SelectedVideoBanner({
    required this.video,
    required this.ratingAverage,
    required this.ratingTotal,
    required this.onOpen,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: XhareColors.primary.withValues(alpha: 0.09),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: XhareColors.primary.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: XhareNetworkImage(
              imageUrl: video.thumbUrl,
              width: 76,
              height: 48,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    _StudioBadge(
                      text: video.status,
                      color: XhareColors.primary,
                    ),
                    if (video.durationMs > 0) ...[
                      const SizedBox(width: 6),
                      Text(
                        fmtDuration(video.durationMs),
                        style: const TextStyle(
                          fontSize: 10,
                          color: XhareColors.darkTextMuted,
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  video.title.isEmpty ? 'Untitled Video' : video.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                if (ratingTotal > 0)
                  Text(
                    '★ ${ratingAverage.toStringAsFixed(1)} · ${formatCompactCount(ratingTotal)} ratings',
                    style: const TextStyle(
                      fontSize: 10,
                      color: XhareColors.warning,
                    ),
                  ),
              ],
            ),
          ),
          TextButton(
            onPressed: onOpen,
            style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
            child: const Text(
              'Open',
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
            ),
          ),
        ],
      ),
    );
  }
}

class _VideoLinksTable extends StatelessWidget {
  final List<Map<String, dynamic>> links;
  final double rpmUsd;
  const _VideoLinksTable({required this.links, required this.rpmUsd});

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: DataTable(
        headingRowHeight: 34,
        dataRowMinHeight: 44,
        dataRowMaxHeight: 60,
        columnSpacing: 18,
        horizontalMargin: 2,
        columns: const [
          DataColumn(
            label: Text(
              'LINK / RESOURCE',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'SOURCE VIDEO',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'VIEWS',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'CLICKS',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'LINK CTR',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'RPM',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
        ],
        rows: links.map((lnk) {
          return DataRow(
            cells: [
              DataCell(
                SizedBox(
                  width: 190,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        asStr(lnk['label']).isEmpty
                            ? asStr(lnk['url'])
                            : asStr(lnk['label']),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        asStr(lnk['url']),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 9.5,
                          color: XhareColors.accent,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              DataCell(
                SizedBox(
                  width: 150,
                  child: Text(
                    asStr(lnk['targetTitle']),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ),
              DataCell(
                Text(
                  formatCompactCount(asInt(lnk['views'])),
                  style: const TextStyle(fontSize: 11),
                ),
              ),
              DataCell(
                Text(
                  formatCompactCount(asInt(lnk['clicks'])),
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: XhareColors.warning,
                  ),
                ),
              ),
              DataCell(
                Text(
                  '${asDouble(lnk['ctrPct']).toStringAsFixed(2)}%',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: XhareColors.success,
                  ),
                ),
              ),
              DataCell(
                Text(
                  fmtUsd(rpmUsd),
                  style: const TextStyle(
                    fontSize: 11,
                    color: XhareColors.darkTextMuted,
                  ),
                ),
              ),
            ],
          );
        }).toList(),
      ),
    );
  }
}
// ---------------------------------------------------------------------------
// Insights & Results — Post & Article Results
// ---------------------------------------------------------------------------

class StudioPostResultsSection extends StatelessWidget {
  final List<XharePost> posts;
  final Map<String, dynamic> postsSummary;
  final Map<String, dynamic> linkAnalytics;
  final Future<void> Function() onRefresh;
  final String? summaryError;
  final String? linkError;
  const StudioPostResultsSection({
    super.key,
    required this.posts,
    required this.postsSummary,
    required this.linkAnalytics,
    required this.onRefresh,
    this.summaryError,
    this.linkError,
  });

  @override
  Widget build(BuildContext context) {
    final summary = postsSummary;
    final link = linkAnalytics;
    final postSummary = asMap(link['postSummary']);
    final monetization = asMap(link['monetizationReal']);
    final items = asMaps(summary['items']);
    final links = asMaps(link['postLinks']);
    final totalPosts = asInt(summary['totalPosts']);
    final totalArticles = asInt(summary['totalArticles']);
    final totalVideoPosts = asInt(summary['totalVideoPosts']);
    final totalViews = asInt(summary['totalViews']);
    final totalReads = asInt(summary['totalReads']);
    final readCompletion = asDouble(summary['readCompletionPct']);
    final avgReadSec = asInt(summary['avgReadDurationSec']);
    final likes = asInt(summary['totalLikes']);
    final comments = asInt(summary['totalComments']);
    final shares = asInt(summary['totalShares']);
    final saves = asInt(summary['totalSaves']);

    if (summaryError != null) {
      return RefreshIndicator(
        onRefresh: onRefresh,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
          children: [
            const _StudioHeading(
              title: 'Post & Article Results',
              subtitle: 'Real editorial reads, outbound link clicks, CTR and verified creator RPM.',
            ),
            StudioErrorState(
              message: summaryError!,
              title: 'Post results could not be loaded',
              onRetry: onRefresh,
            ),
            if (linkError == null)
              StudioPanel(
                title: 'Attached Links & Resource Downloads (${links.length})',
                child: links.isEmpty
                    ? const StudioEmpty(
                        message:
                            'No external links attached to your posts yet.',
                        icon: XhareIcons.link,
                      )
                    : _PostLinksTable(
                        links: links,
                        rpmUsd: asDouble(monetization['effectiveRpmUsd']),
                      ),
              ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        children: [
          const _StudioHeading(
            title: 'Post & Article Results',
            subtitle: '100% real editorial metrics tracked independently from videos — reads, outbound clicks, CTR and verified RPM.',
          ),
          Row(
            children: [
              StudioMetricCard(
                label: 'Published posts',
                value: formatCompactCount(totalPosts),
                accent: XhareColors.accent,
                subtitle:
                    '$totalArticles articles · $totalVideoPosts video posts',
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Views & reads',
                value: formatCompactCount(totalViews),
                accent: XhareColors.primary,
                subtitle:
                    '${formatCompactCount(totalReads)} reads (${readCompletion.toStringAsFixed(1)}%)',
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Link clicks',
                value: linkError != null
                    ? '—'
                    : formatCompactCount(asInt(postSummary['totalLinkClicks'])),
                accent: XhareColors.success,
                subtitle: linkError != null
                    ? 'Link analytics unavailable'
                    : '${asDouble(postSummary['overallLinkCtrPct']).toStringAsFixed(2)}% link CTR',
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Earned / RPM',
                value: linkError != null
                    ? '—'
                    : fmtUsd(monetization['earnedUsd']),
                accent: XhareColors.warning,
                subtitle: linkError != null
                    ? 'Verified revenue unavailable'
                    : '${fmtUsd(monetization['effectiveRpmUsd'])} effective RPM',
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              StudioMetricCard(
                label: 'Likes',
                value: formatCompactCount(likes),
                accent: XhareColors.primary,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Comments',
                value: formatCompactCount(comments),
                accent: XhareColors.success,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Saves',
                value: formatCompactCount(saves),
                accent: XhareColors.warning,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Shares',
                value: formatCompactCount(shares),
                accent: XhareColors.accent,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              StudioMetricCard(
                label: 'Avg read time',
                value: '${avgReadSec}s',
                accent: XhareColors.accent,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Downloads',
                value: formatCompactCount(asInt(summary['totalDownloads'])),
                accent: XhareColors.warning,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Read completion',
                value: '${readCompletion.toStringAsFixed(1)}%',
                accent: XhareColors.success,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Video posts',
                value: '$totalVideoPosts',
                accent: XhareColors.primary,
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (linkError != null)
            StudioPanel(
              title: 'Attached Links & Resource Downloads',
              child: StudioErrorState(
                message: linkError!,
                title: 'Post link analytics could not be loaded',
                onRetry: onRefresh,
              ),
            )
          else
            StudioPanel(
              title: 'Attached Links & Resource Downloads (${links.length})',
              trailingText:
                  '${formatCompactCount(asInt(postSummary['totalLinkClicks']))} clicks',
              child: links.isEmpty
                  ? const StudioEmpty(
                      message: 'No external links or downloadable attachments in your posts yet.',
                      icon: XhareIcons.link,
                    )
                  : _PostLinksTable(
                      links: links,
                      rpmUsd: asDouble(monetization['effectiveRpmUsd']),
                    ),
            ),
          StudioPanel(
            title: 'Published Articles & Posts (${items.length})',
            child: items.isEmpty
                ? const StudioEmpty(
                    message: 'No articles or posts published yet. Write your first creator update in the Posts hub.',
                    icon: XhareIcons.article,
                  )
                : Column(
                    children: items.map((item) {
                      final id = asStr(item['id']);
                      final matches = posts.where((p) => p.id == id).toList();
                      return _PostResultTile(
                        item: item,
                        match: matches.isEmpty ? null : matches.first,
                      );
                    }).toList(),
                  ),
          ),
        ],
      ),
    );
  }
}

class _PostResultTile extends StatelessWidget {
  final Map<String, dynamic> item;
  final XharePost? match;
  const _PostResultTile({required this.item, required this.match});

  @override
  Widget build(BuildContext context) {
    final kind = asStr(item['kind']).toUpperCase();
    final format = kind == 'ARTICLE'
        ? '${asInt(item['readTimeMin'])}m Article'
        : kind == 'VIDEO_POST'
        ? 'Video Post'
        : kind == 'RESOURCE'
        ? 'Resource'
        : 'Post';
    final cover = AppConfig.resolveMediaUrl(asStr(item['coverUrl']));
    final readCount = asInt(item['readCount']);
    final readTime = asInt(item['readTimeMin']);
    return Container(
      margin: const EdgeInsets.only(bottom: 9),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: XhareColors.darkSurface2,
        borderRadius: BorderRadius.circular(13),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(9),
            child: cover.isEmpty
                ? Container(
                    width: 76,
                    height: 52,
                    color: XhareColors.darkSurface3,
                    child: const Icon(
                      XhareIcons.article,
                      size: 19,
                      color: XhareColors.darkTextMuted,
                    ),
                  )
                : XhareNetworkImage(imageUrl: cover, width: 76, height: 52),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    _StudioBadge(
                      text: format,
                      color: kind == 'ARTICLE'
                          ? XhareColors.accent
                          : XhareColors.primary,
                      icon: kind == 'VIDEO_POST'
                          ? XhareIcons.videoCamera
                          : XhareIcons.article,
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        asStr(item['category']).isEmpty
                            ? 'General'
                            : asStr(item['category']),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 9.5,
                          color: XhareColors.darkTextMuted,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 3),
                Text(
                  asStr(item['title']),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${formatCompactCount(asInt(item['viewCount']))} views · '
                  '$readCount reads · $readTime min · '
                  '${formatCompactCount(asInt(item['likeCount']))} likes · '
                  '${formatCompactCount(asInt(item['commentCount']))} comments',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 10.5,
                    color: XhareColors.darkTextMuted,
                  ),
                ),
              ],
            ),
          ),
          if (match != null) ...[
            const SizedBox(width: 6),
            OutlinedButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => PostDetailScreen(post: match!),
                ),
              ),
              style: OutlinedButton.styleFrom(
                visualDensity: VisualDensity.compact,
                padding: const EdgeInsets.symmetric(horizontal: 10),
                minimumSize: const Size(0, 30),
              ),
              child: const Text(
                'Open',
                style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _PostLinksTable extends StatelessWidget {
  final List<Map<String, dynamic>> links;
  final double rpmUsd;
  const _PostLinksTable({required this.links, required this.rpmUsd});

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: DataTable(
        headingRowHeight: 34,
        dataRowMinHeight: 44,
        dataRowMaxHeight: 60,
        columnSpacing: 16,
        horizontalMargin: 2,
        columns: const [
          DataColumn(
            label: Text(
              'LINK / RESOURCE',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'PROVIDER',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'SOURCE POST',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'VIEWS',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'READS',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'CLICKS',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'CTR',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
          DataColumn(
            label: Text(
              'RPM',
              style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800),
            ),
          ),
        ],
        rows: links.map((lnk) {
          return DataRow(
            cells: [
              DataCell(
                SizedBox(
                  width: 180,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        asStr(lnk['label']).isEmpty
                            ? asStr(lnk['url'])
                            : asStr(lnk['label']),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      Text(
                        asStr(lnk['url']),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 9.5,
                          color: XhareColors.accent,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              DataCell(
                _StudioBadge(
                  text: asStr(lnk['provider']).isEmpty
                      ? 'DIRECT'
                      : asStr(lnk['provider']),
                  color: XhareColors.accent,
                ),
              ),
              DataCell(
                SizedBox(
                  width: 140,
                  child: Text(
                    asStr(lnk['targetTitle']),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ),
              DataCell(
                Text(
                  formatCompactCount(asInt(lnk['views'])),
                  style: const TextStyle(fontSize: 11),
                ),
              ),
              DataCell(
                Text(
                  formatCompactCount(asInt(lnk['reads'])),
                  style: const TextStyle(fontSize: 11),
                ),
              ),
              DataCell(
                Text(
                  formatCompactCount(asInt(lnk['clicks'])),
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: XhareColors.warning,
                  ),
                ),
              ),
              DataCell(
                Text(
                  '${asDouble(lnk['ctrPct']).toStringAsFixed(2)}%',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: XhareColors.success,
                  ),
                ),
              ),
              DataCell(
                Text(
                  fmtUsd(rpmUsd),
                  style: const TextStyle(
                    fontSize: 11,
                    color: XhareColors.darkTextMuted,
                  ),
                ),
              ),
            ],
          );
        }).toList(),
      ),
    );
  }
}
// ---------------------------------------------------------------------------
// Insights & Results — Traffic Heatmap
// ---------------------------------------------------------------------------

class StudioTrafficHeatmapSection extends StatefulWidget {
  final Map<String, dynamic> dash;
  final Map<String, dynamic> discovery;
  final int days;
  final Future<void> Function() onRefresh;
  final String? dashError;
  final String? discoveryError;
  const StudioTrafficHeatmapSection({
    super.key,
    required this.dash,
    required this.discovery,
    required this.days,
    required this.onRefresh,
    this.dashError,
    this.discoveryError,
  });

  @override
  State<StudioTrafficHeatmapSection> createState() =>
      _StudioTrafficHeatmapSectionState();
}

class _StudioTrafficHeatmapSectionState
    extends State<StudioTrafficHeatmapSection> {
  final _searchCtrl = TextEditingController();
  String _source = 'ALL';
  String _query = '';

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dash = widget.dash;
    final discovery = widget.discovery;
    final surfaces = asMaps(discovery['surfaces']);
    final summary = asMap(discovery['summary']);
    final topics = asMaps(discovery['topicPerformance']);
    final hourly = asMaps(dash['hourlyActivity']);
    final cities = asMaps(dash['geoCities']);
    final countries = asMaps(dash['geoCountries']);
    final devices = asMaps(dash['devices']);
    final sources = asMaps(dash['trafficSources']);
    final videoTraffic = asMaps(dash['videoTrafficSummary']);
    final filtered = _filterTraffic(videoTraffic);
    final byHour = <int, Map<String, dynamic>>{};
    for (final slot in hourly) {
      byHour[asInt(slot['hour'])] = slot;
    }

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        children: [
          _StudioHeading(
            title: 'Traffic & Discovery Heatmap',
            subtitle: 'Privacy-safe impressions, meaningful views, saves and regional reach across XHARE surfaces.',
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                IconButton(
                  tooltip: 'Refresh',
                  onPressed: () => widget.onRefresh(),
                  icon: const Icon(
                    XhareIcons.refresh,
                    size: 18,
                    color: XhareColors.accent,
                  ),
                ),
                IconButton(
                  tooltip: 'Export CSV',
                  onPressed: () => _exportCsv(filtered),
                  icon: const Icon(
                    XhareIcons.download,
                    size: 18,
                    color: XhareColors.accent,
                  ),
                ),
              ],
            ),
          ),
          if (widget.discoveryError != null)
            StudioErrorState(
              message: widget.discoveryError!,
              title: 'Discovery attribution could not be loaded',
              onRetry: widget.onRefresh,
            )
          else
            StudioPanel(
              title: 'XHARE Discovery Attribution',
              trailingText:
                  '30 days · ${asDouble(summary['saveRatePct']).toStringAsFixed(1)}% save rate',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _SurfacesGrid(rows: surfaces),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      _StudioMiniStat(
                        label: 'Impressions',
                        value: formatCompactCount(
                          asInt(summary['totalImpressions']),
                        ),
                        color: Colors.white,
                      ),
                      const SizedBox(width: 8),
                      _StudioMiniStat(
                        label: 'Meaningful views',
                        value: formatCompactCount(
                          asInt(summary['meaningfulVideoViews']),
                        ),
                        color: XhareColors.accent,
                      ),
                      const SizedBox(width: 8),
                      _StudioMiniStat(
                        label: 'Article reads',
                        value: formatCompactCount(
                          asInt(summary['meaningfulArticleReads']),
                        ),
                        color: XhareColors.primary,
                      ),
                      const SizedBox(width: 8),
                      _StudioMiniStat(
                        label: 'Saves',
                        value: formatCompactCount(asInt(summary['totalSaves'])),
                        color: XhareColors.warning,
                      ),
                    ],
                  ),
                  if (topics.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    const Text(
                      'TOPIC PERFORMANCE',
                      style: TextStyle(
                        fontSize: 9.5,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.6,
                        color: XhareColors.darkTextMuted,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Column(
                      children: topics.map((t) {
                        return Container(
                          margin: const EdgeInsets.only(bottom: 6),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 9,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: XhareColors.darkSurface2,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: XhareColors.darkBorder),
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  asStr(t['topic']).isEmpty
                                      ? 'General'
                                      : asStr(t['topic']),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                              Text(
                                '${formatCompactCount(asInt(t['views']))} views · '
                                '${formatCompactCount(asInt(t['saves']))} saves · '
                                '${formatCompactCount(asInt(t['likes']))} likes',
                                style: const TextStyle(
                                  fontSize: 9.5,
                                  color: XhareColors.darkTextMuted,
                                ),
                              ),
                            ],
                          ),
                        );
                      }).toList(),
                    ),
                  ],
                ],
              ),
            ),
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: XhareColors.accent.withValues(alpha: 0.06),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: XhareColors.accent.withValues(alpha: 0.3),
              ),
            ),
            child: const Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  XhareIcons.shieldCheck,
                  size: 17,
                  color: XhareColors.accent,
                ),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Viewer Privacy Protected: individual viewer identities, visitor trails and IP addresses are restricted to Platform Admins & Safety Officers. Creators receive aggregated regional heatmaps and discovery metrics only.',
                    style: TextStyle(
                      fontSize: 10.5,
                      color: XhareColors.darkTextMuted,
                      height: 1.45,
                    ),
                  ),
                ),
              ],
            ),
          ),
          if (widget.dashError != null)
            StudioErrorState(
              message: widget.dashError!,
              title: 'Traffic heatmap could not be loaded',
              onRetry: widget.onRefresh,
            )
          else ...[
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: XhareColors.darkSurface1,
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        for (final src in const [
                          'ALL',
                          'foryou',
                          'watch',
                          'explore',
                          'profile',
                          'search',
                        ])
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              label: Text(
                                src == 'ALL'
                                    ? 'ALL'
                                    : src == 'foryou'
                                    ? 'For You'
                                    : '${src[0].toUpperCase()}${src.substring(1)}',
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              selected: _source == src,
                              selectedColor: XhareColors.primary,
                              onSelected: (_) => setState(() => _source = src),
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _searchCtrl,
                    onChanged: (value) =>
                        setState(() => _query = value.trim().toLowerCase()),
                    decoration: InputDecoration(
                      isDense: true,
                      hintText: 'Filter by video, district or device',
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
                ],
              ),
            ),
            StudioPanel(
              title: '24-Hour Traffic Intensity',
              trailingText: 'Local distribution',
              child: Wrap(
                spacing: 6,
                runSpacing: 6,
                children: List.generate(24, (hour) {
                  final slot = byHour[hour];
                  final views = asInt(slot?['views']);
                  final peak = hourly.fold<int>(
                    1,
                    (acc, s) =>
                        asInt(s['views']) > acc ? asInt(s['views']) : acc,
                  );
                  final ratio = views <= 0
                      ? 0.0
                      : (views / peak).clamp(0.0, 1.0);
                  final color = views == 0
                      ? Colors.white.withValues(alpha: 0.04)
                      : ratio >= 0.72
                      ? XhareColors.primary.withValues(alpha: 0.75)
                      : ratio >= 0.4
                      ? XhareColors.warning.withValues(alpha: 0.65)
                      : XhareColors.accent.withValues(alpha: 0.32);
                  final label = asStr(slot?['label']).isEmpty
                      ? '${hour % 24}:00'
                      : asStr(slot?['label']);
                  return Container(
                    width: 47,
                    padding: const EdgeInsets.symmetric(vertical: 7),
                    decoration: BoxDecoration(
                      color: color,
                      borderRadius: BorderRadius.circular(9),
                      border: Border.all(color: XhareColors.darkBorder),
                    ),
                    child: Column(
                      children: [
                        Text(
                          label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 8.5,
                            fontWeight: FontWeight.w700,
                            color: Colors.white70,
                          ),
                        ),
                        Text(
                          '$views',
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            color: Colors.white,
                          ),
                        ),
                      ],
                    ),
                  );
                }),
              ),
            ),
            StudioPanel(
              title: 'Top Cities · last ${widget.days} days',
              trailingText: '${cities.length} regions',
              child: cities.isEmpty
                  ? const StudioEmpty(
                      message: 'No regional traffic recorded in this range.',
                      icon: XhareIcons.globe,
                    )
                  : _HeatGrid(rows: cities),
            ),
            StudioPanel(
              title: 'Aggregated Traffic by Video',
              trailingText: '${filtered.length} of ${videoTraffic.length}',
              child: filtered.isEmpty
                  ? const StudioEmpty(
                      message: 'No regional traffic matches this filter yet.',
                      icon: XhareIcons.chart,
                    )
                  : Column(
                      children: filtered.map((row) {
                        return Container(
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.all(9),
                          decoration: BoxDecoration(
                            color: XhareColors.darkSurface2,
                            borderRadius: BorderRadius.circular(11),
                            border: Border.all(color: XhareColors.darkBorder),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      asStr(row['videoTitle']).isEmpty
                                          ? 'Untitled video'
                                          : asStr(row['videoTitle']),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                  Text(
                                    formatCompactCount(asInt(row['views'])),
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w900,
                                      color: XhareColors.accent,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 5),
                              Row(
                                children: [
                                  _StudioBadge(
                                    text: asStr(row['topSource']).isEmpty
                                        ? 'foryou'
                                        : asStr(row['topSource']).toUpperCase(),
                                    color: XhareColors.primary,
                                  ),
                                  const SizedBox(width: 5),
                                  Flexible(
                                    child: Text(
                                      '${asStr(row['topDevice'])} · ${asStr(row['topCity'])}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 9.5,
                                        color: XhareColors.darkTextMuted,
                                      ),
                                    ),
                                  ),
                                  const Spacer(),
                                  Text(
                                    asStr(row['lastActivityAt']).isEmpty
                                        ? ''
                                        : formatRelativeTime(
                                            asStr(row['lastActivityAt']),
                                          ),
                                    style: const TextStyle(
                                      fontSize: 9,
                                      color: XhareColors.darkTextMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        );
                      }).toList(),
                    ),
            ),
            if (countries.isNotEmpty)
              StudioPanel(
                title: 'Countries',
                child: _BarsBreakdown(
                  rows: countries,
                  labelKey: 'name',
                  valueKey: 'views',
                  color: XhareColors.success,
                ),
              ),
            if (devices.isNotEmpty)
              StudioPanel(
                title: 'Devices',
                child: _BarsBreakdown(
                  rows: devices,
                  labelKey: 'name',
                  valueKey: 'views',
                  color: XhareColors.primary,
                ),
              ),
            if (sources.isNotEmpty)
              StudioPanel(
                title: 'Traffic Sources',
                child: _BarsBreakdown(
                  rows: sources,
                  labelKey: 'source',
                  valueKey: 'views',
                  color: XhareColors.accent,
                ),
              ),
          ],
        ],
      ),
    );
  }

  List<Map<String, dynamic>> _filterTraffic(List<Map<String, dynamic>> rows) {
    return rows.where((row) {
      final source = asStr(row['topSource'])
          .toLowerCase()
          .replaceAll('_', '')
          .replaceAll('-', '')
          .replaceAll(' ', '');
      final wanted = _source
          .toLowerCase()
          .replaceAll('_', '')
          .replaceAll('-', '')
          .replaceAll(' ', '');
      if (_source != 'ALL' && source != wanted) return false;
      if (_query.isEmpty) return true;
      final haystack = [
        asStr(row['videoTitle']),
        asStr(row['topCity']),
        asStr(row['topDevice']),
      ].join(' ').toLowerCase();
      return haystack.contains(_query);
    }).toList();
  }

  void _exportCsv(List<Map<String, dynamic>> rows) {
    if (rows.isEmpty) {
      showXhareToast(context, 'No traffic rows to export.', isError: true);
      return;
    }
    final lines = <String>[
      [
        'Video',
        'Views',
        'Top Source',
        'Device',
        'City',
        'Last Activity',
      ].map(_escapeCsv).join(','),
      ...rows.map(
        (row) => [
          asStr(row['videoTitle']),
          '${asInt(row['views'])}',
          asStr(row['topSource']),
          asStr(row['topDevice']),
          asStr(row['topCity']),
          asStr(row['lastActivityAt']),
        ].map(_escapeCsv).join(','),
      ),
    ];
    Clipboard.setData(ClipboardData(text: lines.join('\n')));
    showXhareToast(context, 'Traffic CSV copied to clipboard.');
  }
}

class _SurfacesGrid extends StatelessWidget {
  final List<Map<String, dynamic>> rows;
  const _SurfacesGrid({required this.rows});

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) {
      return const StudioEmpty(
        message:
            'Discovery surfaces will populate as viewers see your content.',
      );
    }
    final children = <Widget>[];
    for (var i = 0; i < rows.length; i += 2) {
      final left = rows[i];
      final right = i + 1 < rows.length ? rows[i + 1] : null;
      children.add(
        Row(
          children: [
            Expanded(child: _SurfaceTile(row: left)),
            const SizedBox(width: 8),
            Expanded(
              child: right == null
                  ? const SizedBox.shrink()
                  : _SurfaceTile(row: right),
            ),
          ],
        ),
      );
      if (i + 2 < rows.length) children.add(const SizedBox(height: 8));
    }
    return Column(children: children);
  }
}

class _SurfaceTile extends StatelessWidget {
  final Map<String, dynamic> row;
  const _SurfaceTile({required this.row});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: XhareColors.darkSurface2,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            asStr(row['label']).isEmpty
                ? asStr(row['key'])
                : asStr(row['label']),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w900),
          ),
          const SizedBox(height: 6),
          _SurfaceLine(
            label: 'Impressions',
            value: formatCompactCount(asInt(row['impressions'])),
            color: Colors.white,
          ),
          const SizedBox(height: 3),
          _SurfaceLine(
            label: 'Meaningful',
            value: formatCompactCount(asInt(row['meaningfulViews'])),
            color: XhareColors.accent,
          ),
          const SizedBox(height: 3),
          _SurfaceLine(
            label: 'Saves',
            value: formatCompactCount(asInt(row['saves'])),
            color: XhareColors.primary,
          ),
        ],
      ),
    );
  }
}

class _SurfaceLine extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  const _SurfaceLine({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 9.5,
              color: XhareColors.darkTextMuted,
            ),
          ),
        ),
        Text(
          value,
          style: TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.w900,
            color: color,
          ),
        ),
      ],
    );
  }
}

class _HeatGrid extends StatelessWidget {
  final List<Map<String, dynamic>> rows;
  const _HeatGrid({required this.rows});

  @override
  Widget build(BuildContext context) {
    final max = rows.fold<int>(
      1,
      (a, e) => asInt(e['views']) > a ? asInt(e['views']) : a,
    );
    return Wrap(
      spacing: 7,
      runSpacing: 7,
      children: rows.map((r) {
        final value = asInt(r['views']);
        final intensity = max <= 0
            ? 0.0
            : (0.15 + (value / max) * 0.85).clamp(0.15, 1.0);
        return Container(
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 7),
          decoration: BoxDecoration(
            color: XhareColors.primary.withValues(alpha: intensity * 0.55),
            borderRadius: BorderRadius.circular(9),
            border: Border.all(
              color: XhareColors.primary.withValues(alpha: 0.5),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                asStr(r['name']),
                style: const TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w800,
                ),
              ),
              Text(
                formatCompactCount(value),
                style: const TextStyle(fontSize: 9.5, color: Colors.white70),
              ),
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
  final Future<void> Function() onRefresh;
  final ValueChanged<String> onInspectVideo;
  const StudioVideoLibrarySection({
    super.key,
    required this.onRefresh,
    required this.onInspectVideo,
  });

  @override
  State<StudioVideoLibrarySection> createState() =>
      _StudioVideoLibrarySectionState();
}

class _StudioVideoLibrarySectionState extends State<StudioVideoLibrarySection> {
  final _repo = XhareRepository.instance;
  final _searchCtrl = TextEditingController();
  List<Map<String, dynamic>> _items = [];
  final Set<String> _selected = {};
  String _status = 'ALL';
  String _query = '';
  String _sort = 'newest';
  bool _loading = true;
  bool _loadingMore = false;
  bool _hasMore = false;
  String? _nextCursor;
  String? _error;
  Timer? _timer;
  List<String> _pollIds = const [];
  final Map<String, int> _progress = {};
  final Map<String, bool> _ready = {};

  @override
  void initState() {
    super.initState();
    _load(reset: true);
  }

  @override
  void dispose() {
    _timer?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load({required bool reset}) async {
    if (reset) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      if (_nextCursor == null || _loadingMore) return;
      setState(() => _loadingMore = true);
    }
    try {
      final res = await _repo.fetchStudioContentPage(
        limit: 80,
        cursor: reset ? null : _nextCursor,
      );
      final items = asMaps(res['items']);
      final rawCursor = res['nextCursor'];
      final cursor = rawCursor == null ? null : asStr(rawCursor);
      final hasMore =
          res['hasMore'] == true || (cursor != null && cursor.isNotEmpty);
      if (!mounted) return;
      setState(() {
        if (reset) {
          _items = items;
          _selected.clear();
        } else {
          _items.addAll(items);
        }
        _nextCursor = cursor != null && cursor.isNotEmpty ? cursor : null;
        _hasMore = hasMore;
        _loading = false;
        _loadingMore = false;
      });
      _syncPolling();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadingMore = false;
        if (reset) _error = _cleanError(e.toString());
      });
      if (!reset) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  bool _sameIds(List<String> a, List<String> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  void _syncPolling() {
    final ids = _items
        .where(
          (item) =>
              studioStatusOf(item) == 'PROCESSING' ||
              !studioEncodingReady(item),
        )
        .take(3)
        .map((item) => asStr(item['id']))
        .where((id) => id.isNotEmpty)
        .toList();
    if (ids.isEmpty) {
      _timer?.cancel();
      _timer = null;
      _pollIds = const [];
      return;
    }
    if (_sameIds(ids, _pollIds) && _timer != null) return;
    _pollIds = ids;
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => _pollEncoding());
    _pollEncoding();
  }

  Future<void> _pollEncoding() async {
    var anyReady = false;
    for (final id in List<String>.from(_pollIds)) {
      try {
        final res = await _repo.fetchVideoEncodingStatus(id);
        if (!mounted) return;
        final ready = res['isReady'] == true;
        setState(() {
          _progress[id] = asInt(res['encodeProgress']);
          _ready[id] = ready;
        });
        if (ready) anyReady = true;
      } catch (_) {}
    }
    if (anyReady && mounted) {
      _timer?.cancel();
      _timer = null;
      await widget.onRefresh();
      await _load(reset: true);
    }
  }

  List<Map<String, dynamic>> get _filtered {
    final query = _query;
    var list = _items.where((item) {
      final status = studioStatusOf(item);
      if (_status != 'ALL') {
        if (_status == 'PROCESSING') {
          if (status != 'PROCESSING' && studioEncodingReady(item)) return false;
        } else if (status != _status) {
          return false;
        }
      }
      if (query.isEmpty) return true;
      final haystack = [
        studioTitleOf(item),
        asStr(item['caption']),
        studioCategoryOf(item),
        ...studioHashtagsOf(item),
      ].join(' ').toLowerCase();
      return haystack.contains(query);
    }).toList();
    if (_sort == 'views') {
      list.sort(
        (a, b) =>
            studioStat(b, 'viewCount').compareTo(studioStat(a, 'viewCount')),
      );
    } else if (_sort == 'watch') {
      list.sort(
        (a, b) => studioStat(
          b,
          'averageWatchDurationMs',
        ).compareTo(studioStat(a, 'averageWatchDurationMs')),
      );
    } else {
      list.sort(
        (a, b) => asStr(b['createdAt']).compareTo(asStr(a['createdAt'])),
      );
    }
    return list;
  }

  int _countFor(String status) {
    if (status == 'ALL') return _items.length;
    if (status == 'PROCESSING') {
      return _items
          .where(
            (item) =>
                studioStatusOf(item) == 'PROCESSING' ||
                !studioEncodingReady(item),
          )
          .length;
    }
    return _items.where((item) => studioStatusOf(item) == status).length;
  }

  void _toggleAll(List<Map<String, dynamic>> visible) {
    final ids = visible
        .map((item) => asStr(item['id']))
        .where((id) => id.isNotEmpty)
        .toSet();
    setState(() {
      if (ids.isNotEmpty && ids.every(_selected.contains)) {
        _selected.removeAll(ids);
      } else {
        _selected.addAll(ids);
      }
    });
  }

  Future<void> _bulk(String action) async {
    if (_selected.isEmpty) return;
    if (action == 'delete') {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Delete selected videos?'),
          content: Text(
            '${_selected.length} videos will be removed from your library.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.danger,
              ),
              child: const Text('Delete'),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
    }
    try {
      final ids = _selected.toList();
      final affected = await _repo.bulkStudioContent(
        action: action,
        videoIds: ids,
      );
      if (!mounted) return;
      setState(() => _selected.clear());
      showXhareToast(context, '$affected videos updated.');
      await widget.onRefresh();
      await _load(reset: true);
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  Future<void> _togglePin(Map<String, dynamic> item) async {
    final id = asStr(item['id']);
    if (id.isEmpty) return;
    final next = item['isPinned'] != true;
    try {
      await ApiClient.instance.patch(
        '/videos/${Uri.encodeComponent(id)}',
        data: {'isPinned': next},
      );
      if (!mounted) return;
      setState(() => item['isPinned'] = next);
      showXhareToast(
        context,
        next ? 'Video pinned to your profile top.' : 'Video unpinned.',
      );
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  Future<void> _toggleVisibility(Map<String, dynamic> item) async {
    final id = asStr(item['id']);
    final next = studioVisibilityOf(item) == 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
    try {
      await _repo.updateVideo(id, visibility: next);
      if (!mounted) return;
      setState(() => item['visibility'] = next);
      showXhareToast(context, 'Visibility updated to $next.');
      await widget.onRefresh();
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  Future<void> _publish(Map<String, dynamic> item) async {
    try {
      await _repo.publishVideoNow(asStr(item['id']));
      if (mounted) {
        showXhareToast(context, '"${studioTitleOf(item)}" published live.');
      }
      await widget.onRefresh();
      await _load(reset: true);
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  Future<void> _delete(Map<String, dynamic> item) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete video?'),
        content: Text(
          '"${studioTitleOf(item)}" will be removed from your library.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(backgroundColor: XhareColors.danger),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await _repo.deleteVideo(asStr(item['id']));
      if (!mounted) return;
      setState(
        () =>
            _items.removeWhere((row) => asStr(row['id']) == asStr(item['id'])),
      );
      showXhareToast(context, 'Video removed from library.');
      await widget.onRefresh();
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  void _exportCsv(List<Map<String, dynamic>> rows) {
    if (rows.isEmpty) {
      showXhareToast(context, 'No videos to export.', isError: true);
      return;
    }
    final header = [
      'Title',
      'Status',
      'Visibility',
      'Category',
      'Duration',
      'Impressions',
      'Views',
      'Avg Watch (s)',
      'Completion %',
      'Likes',
      'Comments',
      'Shares',
      'Scheduled At',
    ];
    final lines = <String>[
      header.map(_escapeCsv).join(','),
      ...rows.map((row) {
        final category = studioCategoryOf(row);
        return [
          studioTitleOf(row),
          studioStatusOf(row),
          studioVisibilityOf(row),
          category.isEmpty ? 'General' : category,
          fmtDuration(asInt(row['durationMs'])),
          '${studioStat(row, 'impressionCount')}',
          '${studioStat(row, 'viewCount')}',
          '${(studioStat(row, 'averageWatchDurationMs') / 1000).round()}',
          '${asDouble(studioStat(row, 'completionRate')).toStringAsFixed(1)}%',
          '${studioStat(row, 'likeCount')}',
          '${studioStat(row, 'commentCount')}',
          '${studioStat(row, 'shareCount')}',
          asStr(row['scheduledAt']),
        ].map(_escapeCsv).join(',');
      }),
    ];
    Clipboard.setData(ClipboardData(text: lines.join('\n')));
    showXhareToast(context, 'Studio video library CSV copied to clipboard.');
  }

  Future<void> _refreshAll() async {
    await _load(reset: true);
    await widget.onRefresh();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 24),
        children: [
          StudioErrorState(
            message: _error!,
            title: 'Video library could not be loaded',
            onRetry: () => _load(reset: true),
          ),
        ],
      );
    }

    final filtered = _filtered;
    final allVisibleSelected =
        filtered.isNotEmpty &&
        filtered.every((item) => _selected.contains(asStr(item['id'])));

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
          child: _StudioHeading(
            title: 'Video Library',
            subtitle: 'Manage every upload, track HD readiness, edit details and inspect analytics.',
            trailing: IconButton(
              tooltip: 'Export CSV',
              onPressed: () => _exportCsv(filtered),
              icon: const Icon(
                XhareIcons.download,
                size: 18,
                color: XhareColors.accent,
              ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
          child: TextField(
            controller: _searchCtrl,
            onChanged: (value) =>
                setState(() => _query = value.trim().toLowerCase()),
            decoration: InputDecoration(
              isDense: true,
              hintText: 'Filter videos, captions, tags or category',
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
          height: 42,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 4),
            children: [
              for (final status in const [
                'ALL',
                'PUBLISHED',
                'SCHEDULED',
                'PROCESSING',
                'DRAFT',
              ])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(
                      status == 'ALL'
                          ? 'All (${_countFor('ALL')})'
                          : '$status (${_countFor(status)})',
                      style: const TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    selected: _status == status,
                    selectedColor: XhareColors.primary,
                    onSelected: (_) => setState(() => _status = status),
                  ),
                ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 2, 12, 6),
          child: Row(
            children: [
              Checkbox(
                value: allVisibleSelected,
                onChanged: (_) => _toggleAll(filtered),
                visualDensity: VisualDensity.compact,
              ),
              Text(
                '${_selected.length} selected',
                style: const TextStyle(
                  fontSize: 10.5,
                  color: XhareColors.darkTextMuted,
                ),
              ),
              const Spacer(),
              DropdownButton<String>(
                value: _sort,
                isDense: true,
                underline: const SizedBox.shrink(),
                style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                ),
                items: const [
                  DropdownMenuItem(
                    value: 'newest',
                    child: Text('Newest first'),
                  ),
                  DropdownMenuItem(value: 'views', child: Text('Most viewed')),
                  DropdownMenuItem(
                    value: 'watch',
                    child: Text('Highest avg watch'),
                  ),
                ],
                onChanged: (value) => setState(() => _sort = value ?? 'newest'),
              ),
            ],
          ),
        ),
        if (_selected.isNotEmpty)
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
            child: Row(
              children: [
                _bulkButton(
                  'Make private',
                  () => _bulk('make_private'),
                  XhareIcons.lock,
                ),
                _bulkButton(
                  'Make public',
                  () => _bulk('make_public'),
                  XhareIcons.globe,
                ),
                _bulkButton(
                  'Unlist',
                  () => _bulk('unlist'),
                  XhareIcons.eyeCrossed,
                ),
                _bulkButton(
                  'Delete',
                  () => _bulk('delete'),
                  XhareIcons.trash,
                  danger: true,
                ),
              ],
            ),
          ),
        Expanded(
          child: filtered.isEmpty
              ? Padding(
                  padding: const EdgeInsets.all(20),
                  child: StudioEmpty(
                    message: _items.isEmpty
                        ? 'Upload your first video to start building your library.'
                        : 'No videos match this filter.',
                    icon: XhareIcons.videoCamera,
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _refreshAll,
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(12, 4, 12, 24),
                    itemCount: filtered.length + (_hasMore ? 1 : 0),
                    separatorBuilder: (_, _) => const SizedBox(height: 9),
                    itemBuilder: (_, index) {
                      if (index >= filtered.length) {
                        return Center(
                          child: _loadingMore
                              ? const Padding(
                                  padding: EdgeInsets.all(12),
                                  child: SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  ),
                                )
                              : OutlinedButton.icon(
                                  onPressed: () => _load(reset: false),
                                  icon: const Icon(
                                    XhareIcons.angleDown,
                                    size: 15,
                                  ),
                                  label: const Text(
                                    'Load more videos',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                        );
                      }
                      final item = filtered[index];
                      return _LibraryVideoCard(
                        item: item,
                        selected: _selected.contains(asStr(item['id'])),
                        progress: _progress[asStr(item['id'])],
                        ready: _ready[asStr(item['id'])],
                        onSelected: (value) {
                          final id = asStr(item['id']);
                          setState(() {
                            if (value) {
                              _selected.add(id);
                            } else {
                              _selected.remove(id);
                            }
                          });
                        },
                        onPreview: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => VideoWatchScreen(
                              video: XhareVideo.fromJson(item),
                            ),
                          ),
                        ),
                        onInspect: () =>
                            widget.onInspectVideo(asStr(item['id'])),
                        onPin: () => _togglePin(item),
                        onVisibility: () => _toggleVisibility(item),
                        onPublish: () => _publish(item),
                        onDelete: () => _delete(item),
                      );
                    },
                  ),
                ),
        ),
      ],
    );
  }

  Widget _bulkButton(
    String label,
    VoidCallback onPressed,
    IconData icon, {
    bool danger = false,
  }) {
    return Padding(
      padding: const EdgeInsets.only(right: 7),
      child: OutlinedButton.icon(
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          visualDensity: VisualDensity.compact,
          side: BorderSide(
            color: danger
                ? XhareColors.danger.withValues(alpha: 0.5)
                : XhareColors.darkBorder,
          ),
        ),
        icon: Icon(
          icon,
          size: 13,
          color: danger ? XhareColors.danger : XhareColors.accent,
        ),
        label: Text(
          label,
          style: TextStyle(
            fontSize: 10.5,
            fontWeight: FontWeight.w800,
            color: danger ? XhareColors.danger : null,
          ),
        ),
      ),
    );
  }
}

class _LibraryVideoCard extends StatelessWidget {
  final Map<String, dynamic> item;
  final bool selected;
  final int? progress;
  final bool? ready;
  final ValueChanged<bool> onSelected;
  final VoidCallback onPreview;
  final VoidCallback onInspect;
  final VoidCallback onPin;
  final VoidCallback onVisibility;
  final VoidCallback onPublish;
  final VoidCallback onDelete;
  const _LibraryVideoCard({
    required this.item,
    required this.selected,
    required this.progress,
    required this.ready,
    required this.onSelected,
    required this.onPreview,
    required this.onInspect,
    required this.onPin,
    required this.onVisibility,
    required this.onPublish,
    required this.onDelete,
  });

  @override
  Widget build(BuildContext context) {
    final status = studioStatusOf(item);
    final visibility = studioVisibilityOf(item);
    final category = studioCategoryOf(item);
    final scheduled = status == 'SCHEDULED';
    final hdReady = ready ?? studioEncodingReady(item);
    final pct = progress ?? asInt(item['encodeProgress']);
    final resolutions = studioResolutionsOf(item);
    final pinned = item['isPinned'] == true;
    final hashtags = studioHashtagsOf(item);

    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: XhareColors.darkSurface1,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: selected ? XhareColors.primary : XhareColors.darkBorder,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Checkbox(
                value: selected,
                onChanged: (value) => onSelected(value == true),
                visualDensity: VisualDensity.compact,
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              GestureDetector(
                onTap: onPreview,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(9),
                  child: XhareNetworkImage(
                    imageUrl: studioThumbUrl(item),
                    width: 84,
                    height: 54,
                  ),
                ),
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      studioTitleOf(item),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Wrap(
                      spacing: 5,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        _StudioBadge(
                          text: status,
                          color: status == 'PUBLISHED'
                              ? XhareColors.success
                              : status == 'SCHEDULED'
                              ? XhareColors.warning
                              : status == 'PROCESSING'
                              ? XhareColors.primary
                              : XhareColors.darkTextMuted,
                        ),
                        GestureDetector(
                          onTap: onVisibility,
                          child: _StudioBadge(
                            text: visibility,
                            color: visibility == 'PUBLIC'
                                ? XhareColors.accent
                                : XhareColors.darkTextMuted,
                            icon: visibility == 'PUBLIC'
                                ? XhareIcons.globe
                                : XhareIcons.lock,
                          ),
                        ),
                        if (pinned)
                          const _StudioBadge(
                            text: 'PINNED',
                            color: XhareColors.warning,
                            icon: XhareIcons.thumbtack,
                          ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      '${category.isEmpty ? 'General' : category} · ${fmtShortDate(item['createdAt'])}'
                      '${hashtags.isEmpty ? '' : ' · #${hashtags.take(2).join(' #')}'}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 9.5,
                        color: XhareColors.darkTextMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              _StudioMiniStat(
                label: 'Impressions',
                value: formatCompactCount(studioStat(item, 'impressionCount')),
                color: Colors.white,
              ),
              const SizedBox(width: 6),
              _StudioMiniStat(
                label: 'Views',
                value: formatCompactCount(studioStat(item, 'viewCount')),
                color: XhareColors.accent,
              ),
              const SizedBox(width: 6),
              _StudioMiniStat(
                label: 'Avg watch',
                value: fmtDuration(studioStat(item, 'averageWatchDurationMs')),
                color: XhareColors.primary,
              ),
              const SizedBox(width: 6),
              _StudioMiniStat(
                label: 'Completion',
                value:
                    '${asDouble(studioStat(item, 'completionRate')).toStringAsFixed(1)}%',
                color: XhareColors.success,
              ),
            ],
          ),
          const SizedBox(height: 7),
          Row(
            children: [
              if (hdReady)
                _StudioBadge(
                  text: resolutions.isEmpty
                      ? 'HD Ready'
                      : 'HD Ready · ${resolutions.take(2).join('/')}',
                  color: XhareColors.success,
                  icon: XhareIcons.checkCircle,
                )
              else
                _StudioBadge(
                  text: 'Processing ${pct.clamp(0, 100)}%',
                  color: XhareColors.warning,
                  icon: XhareIcons.timePast,
                ),
              if (scheduled) ...[
                const SizedBox(width: 6),
                Flexible(
                  child: Text(
                    'Launches ${fmtShortDate(item['scheduledAt'])} (${fmtTimeUntil(item['scheduledAt'])})',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 9.5,
                      fontWeight: FontWeight.w700,
                      color: XhareColors.primary,
                    ),
                  ),
                ),
              ],
              const Spacer(),
              if (scheduled)
                TextButton(
                  onPressed: onPublish,
                  style: TextButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    minimumSize: const Size(0, 28),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  child: const Text(
                    'Publish now',
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: XhareColors.success,
                    ),
                  ),
                ),
              IconButton(
                tooltip: 'Inspect analytics',
                onPressed: onInspect,
                visualDensity: VisualDensity.compact,
                icon: const Icon(
                  XhareIcons.chart,
                  size: 15,
                  color: XhareColors.accent,
                ),
              ),
              IconButton(
                tooltip: pinned ? 'Unpin video' : 'Pin video',
                onPressed: onPin,
                visualDensity: VisualDensity.compact,
                icon: Icon(
                  XhareIcons.thumbtack,
                  size: 15,
                  color: pinned
                      ? XhareColors.warning
                      : XhareColors.darkTextMuted,
                ),
              ),
              IconButton(
                tooltip: 'Delete video',
                onPressed: onDelete,
                visualDensity: VisualDensity.compact,
                icon: const Icon(
                  XhareIcons.trash,
                  size: 15,
                  color: XhareColors.danger,
                ),
              ),
            ],
          ),
          if (!hdReady) ...[
            const SizedBox(height: 3),
            ClipRRect(
              borderRadius: BorderRadius.circular(3),
              child: LinearProgressIndicator(
                value: (pct.clamp(0, 100)) / 100,
                minHeight: 4,
                backgroundColor: Colors.white12,
                color: XhareColors.warning,
              ),
            ),
          ],
        ],
      ),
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
  final String? dashError;
  final String? videosError;
  const StudioPlannerSection({
    super.key,
    required this.videos,
    required this.dash,
    required this.onRefresh,
    this.dashError,
    this.videosError,
  });

  @override
  State<StudioPlannerSection> createState() => _StudioPlannerSectionState();
}

class _StudioPlannerSectionState extends State<StudioPlannerSection> {
  final _repo = XhareRepository.instance;
  Timer? _timer;
  List<String> _pollIds = const [];
  final Map<String, int> _progress = {};
  final Map<String, bool> _ready = {};
  final Map<String, List<String>> _resolutions = {};

  @override
  void initState() {
    super.initState();
    _syncPolling();
  }

  @override
  void didUpdateWidget(covariant StudioPlannerSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncPolling();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  bool _sameIds(List<String> a, List<String> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  void _syncPolling() {
    final ids = asMaps(widget.dash['processingVideos'])
        .take(3)
        .map((p) => asStr(p['id']))
        .where((id) => id.isNotEmpty)
        .toList();
    if (ids.isEmpty) {
      _timer?.cancel();
      _timer = null;
      _pollIds = const [];
      return;
    }
    if (_sameIds(ids, _pollIds) && _timer != null) return;
    _pollIds = ids;
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => _pollEncoding());
    _pollEncoding();
  }

  Future<void> _pollEncoding() async {
    var anyReady = false;
    for (final id in List<String>.from(_pollIds)) {
      try {
        final res = await _repo.fetchVideoEncodingStatus(id);
        if (!mounted) return;
        final ready = res['isReady'] == true;
        final raw = res['availableResolutions'];
        final resolutions = raw is List
            ? raw
                  .map(
                    (e) => e is Map
                        ? asStr(e['label'] ?? e['resolution'])
                        : asStr(e),
                  )
                  .where((e) => e.isNotEmpty)
                  .toList()
            : <String>[];
        setState(() {
          _progress[id] = asInt(res['encodeProgress']);
          _ready[id] = ready;
          _resolutions[id] = resolutions;
        });
        if (ready) anyReady = true;
      } catch (_) {}
    }
    if (anyReady && mounted) {
      _timer?.cancel();
      _timer = null;
      await widget.onRefresh();
    }
  }

  List<Map<String, dynamic>> get _scheduledRows {
    final planned = asMaps(widget.dash['plannedVideos']);
    if (planned.isNotEmpty) {
      return planned..sort(
        (a, b) => asStr(a['scheduledAt']).compareTo(asStr(b['scheduledAt'])),
      );
    }
    final scheduled =
        widget.videos
            .where((v) => v.status.toUpperCase() == 'SCHEDULED')
            .toList()
          ..sort(
            (a, b) => (a.scheduledAt ?? '').compareTo(b.scheduledAt ?? ''),
          );
    return scheduled.map((v) {
      return <String, dynamic>{
        'id': v.id,
        'title': v.title.isEmpty ? 'Untitled Video' : v.title,
        'scheduledAt': v.scheduledAt,
        'thumbKey': v.thumbUrl,
        'durationMs': v.durationMs,
        'kind': v.kind,
        'categoryName': v.categoryName,
        'encodingReady': v.qualityStreams.isNotEmpty,
        'resolutions': v.qualityStreams.keys.toList(),
      };
    }).toList();
  }

  XhareVideo? _matchVideo(String id) {
    final matches = widget.videos.where((v) => v.id == id);
    return matches.isEmpty ? null : matches.first;
  }

  Future<void> _publish(Map<String, dynamic> item) async {
    try {
      await _repo.publishVideoNow(asStr(item['id']));
      await widget.onRefresh();
      if (mounted) {
        showXhareToast(context, '"${studioTitleOf(item)}" published live.');
      }
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  Future<void> _edit(Map<String, dynamic> item) async {
    final id = asStr(item['id']);
    final titleCtrl = TextEditingController(text: studioTitleOf(item));
    var selected =
        DateTime.tryParse(asStr(item['scheduledAt']))?.toLocal() ??
        DateTime.now().add(const Duration(days: 1));
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setDialogState) {
            return AlertDialog(
              title: const Text('Edit & reschedule'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TextField(
                      controller: titleCtrl,
                      decoration: const InputDecoration(labelText: 'Title'),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final picked = await showDatePicker(
                                context: ctx,
                                initialDate: selected.isBefore(DateTime.now())
                                    ? DateTime.now()
                                    : selected,
                                firstDate: DateTime.now(),
                                lastDate: DateTime.now().add(
                                  const Duration(days: 365),
                                ),
                              );
                              if (picked != null) {
                                setDialogState(() {
                                  selected = DateTime(
                                    picked.year,
                                    picked.month,
                                    picked.day,
                                    selected.hour,
                                    selected.minute,
                                  );
                                });
                              }
                            },
                            icon: const Icon(XhareIcons.timePast, size: 14),
                            label: Text(
                              '${selected.year}-${_two(selected.month)}-${_two(selected.day)}',
                              style: const TextStyle(fontSize: 10.5),
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              final picked = await showTimePicker(
                                context: ctx,
                                initialTime: TimeOfDay.fromDateTime(selected),
                              );
                              if (picked != null) {
                                setDialogState(() {
                                  selected = DateTime(
                                    selected.year,
                                    selected.month,
                                    selected.day,
                                    picked.hour,
                                    picked.minute,
                                  );
                                });
                              }
                            },
                            icon: const Icon(XhareIcons.timePast, size: 14),
                            label: Text(
                              '${_two(selected.hour)}:${_two(selected.minute)}',
                              style: const TextStyle(fontSize: 10.5),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Goes live ${fmtShortDate(selected.toIso8601String())}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: XhareColors.darkTextMuted,
                      ),
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(ctx).pop(false),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: () => Navigator.of(ctx).pop(true),
                  child: const Text('Save'),
                ),
              ],
            );
          },
        );
      },
    );
    if (saved != true) {
      titleCtrl.dispose();
      return;
    }
    try {
      await _repo.updateVideo(
        id,
        title: titleCtrl.text.trim().isEmpty ? null : titleCtrl.text.trim(),
        status: 'SCHEDULED',
        scheduledAt: selected,
      );
      titleCtrl.dispose();
      await widget.onRefresh();
      if (mounted) {
        showXhareToast(
          context,
          'Release updated for ${fmtShortDate(selected.toIso8601String())}.',
        );
      }
    } catch (e) {
      titleCtrl.dispose();
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheduled = _scheduledRows;
    final processing = asMaps(widget.dash['processingVideos']).take(3).toList();
    final statusCounts = asMap(widget.dash['statusCounts']);
    final now = DateTime.now();
    final days = List.generate(
      7,
      (index) =>
          DateTime(now.year, now.month, now.day).add(Duration(days: index)),
    );
    final next = scheduled.isEmpty ? null : scheduled.first;

    return RefreshIndicator(
      onRefresh: widget.onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        children: [
          _StudioHeading(
            title: 'Planner & Schedule',
            subtitle: 'Track scheduled releases, HD readiness, reschedule or launch early.',
          ),
          if (widget.dashError != null)
            StudioErrorState(
              message: widget.dashError!,
              title: 'Planner analytics could not be loaded',
              onRetry: widget.onRefresh,
            ),
          if (widget.videosError != null)
            StudioErrorState(
              message: widget.videosError!,
              title: 'Scheduled video details could not be loaded',
              onRetry: widget.onRefresh,
            ),
          StudioPanel(
            title: '7-Day Release Calendar',
            trailingText: '${scheduled.length} scheduled',
            child: SizedBox(
              height: 112,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: days.length,
                separatorBuilder: (_, _) => const SizedBox(width: 7),
                itemBuilder: (_, index) {
                  final day = days[index];
                  final key = dateKey(day);
                  final dayItems = scheduled.where((item) {
                    final parsed = DateTime.tryParse(
                      asStr(item['scheduledAt']),
                    );
                    return parsed != null && dateKey(parsed.toLocal()) == key;
                  }).toList();
                  final today = index == 0;
                  return Container(
                    width: 112,
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: today
                          ? XhareColors.accent.withValues(alpha: 0.08)
                          : dayItems.isNotEmpty
                          ? XhareColors.primary.withValues(alpha: 0.07)
                          : XhareColors.darkSurface2,
                      borderRadius: BorderRadius.circular(11),
                      border: Border.all(
                        color: today
                            ? XhareColors.accent.withValues(alpha: 0.5)
                            : dayItems.isNotEmpty
                            ? XhareColors.primary.withValues(alpha: 0.4)
                            : XhareColors.darkBorder,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(
                              [
                                'Mon',
                                'Tue',
                                'Wed',
                                'Thu',
                                'Fri',
                                'Sat',
                                'Sun',
                              ][day.weekday - 1],
                              style: const TextStyle(
                                fontSize: 9.5,
                                fontWeight: FontWeight.w800,
                                color: XhareColors.darkTextMuted,
                              ),
                            ),
                            const Spacer(),
                            Text(
                              '${day.day}',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: today
                                    ? XhareColors.accent
                                    : Colors.white,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        if (dayItems.isEmpty)
                          const Text(
                            'Open slot',
                            style: TextStyle(
                              fontSize: 9.5,
                              color: XhareColors.darkTextMuted,
                            ),
                          )
                        else
                          ...dayItems.take(2).map((item) {
                            return Padding(
                              padding: const EdgeInsets.only(top: 3),
                              child: Row(
                                children: [
                                  Container(
                                    width: 4,
                                    height: 4,
                                    decoration: const BoxDecoration(
                                      color: XhareColors.primary,
                                      shape: BoxShape.circle,
                                    ),
                                  ),
                                  const SizedBox(width: 4),
                                  Expanded(
                                    child: Text(
                                      '${fmtClock(item['scheduledAt'])} ${studioTitleOf(item)}',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 9,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            );
                          }),
                        const Spacer(),
                        if (dayItems.length > 2)
                          Text(
                            '+${dayItems.length - 2} more',
                            style: const TextStyle(
                              fontSize: 8.5,
                              color: XhareColors.primary,
                            ),
                          ),
                      ],
                    ),
                  );
                },
              ),
            ),
          ),
          if (next != null)
            _NextScheduledCard(plan: next, onPublish: () => _publish(next)),
          StudioPanel(
            title: 'Scheduled Videos Queue',
            trailingText: '${scheduled.length} videos',
            child: scheduled.isEmpty
                ? const StudioEmpty(
                    message: 'Nothing scheduled. Choose Scheduled visibility when uploading to plan a release.',
                    icon: XhareIcons.timePast,
                  )
                : Column(
                    children: scheduled.map((item) {
                      final id = asStr(item['id']);
                      final match = _matchVideo(id);
                      final ready =
                          _ready[id] ?? (item['encodingReady'] == true);
                      final resolutions =
                          _resolutions[id] ??
                          ((item['resolutions'] is List)
                              ? (item['resolutions'] as List)
                                    .map((e) => asStr(e))
                                    .where((e) => e.isNotEmpty)
                                    .toList()
                              : <String>[]);
                      final pct = _progress[id] ?? 0;
                      return Container(
                        margin: const EdgeInsets.only(bottom: 9),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: XhareColors.darkSurface2,
                          borderRadius: BorderRadius.circular(13),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(8),
                                  child: XhareNetworkImage(
                                    imageUrl: studioThumbUrl(item),
                                    width: 76,
                                    height: 48,
                                  ),
                                ),
                                const SizedBox(width: 9),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        studioTitleOf(item),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                      const SizedBox(height: 3),
                                      _StudioBadge(
                                        text: ready
                                            ? (resolutions.isEmpty
                                                  ? 'HD Ready'
                                                  : 'HD Ready · ${resolutions.take(2).join('/')}')
                                            : 'Processing ${pct.clamp(0, 100)}%',
                                        color: ready
                                            ? XhareColors.success
                                            : XhareColors.warning,
                                        icon: ready
                                            ? XhareIcons.checkCircle
                                            : XhareIcons.timePast,
                                      ),
                                      const SizedBox(height: 3),
                                      Text(
                                        '${fmtShortDate(item['scheduledAt'])} · ${fmtTimeUntil(item['scheduledAt'])}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 9.5,
                                          color: XhareColors.primary,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Row(
                              children: [
                                if (match != null)
                                  TextButton(
                                    onPressed: () => Navigator.of(context).push(
                                      MaterialPageRoute(
                                        builder: (_) =>
                                            VideoWatchScreen(video: match),
                                      ),
                                    ),
                                    style: TextButton.styleFrom(
                                      visualDensity: VisualDensity.compact,
                                    ),
                                    child: const Text(
                                      'Preview',
                                      style: TextStyle(fontSize: 10.5),
                                    ),
                                  ),
                                TextButton.icon(
                                  onPressed: () => _edit(item),
                                  style: TextButton.styleFrom(
                                    visualDensity: VisualDensity.compact,
                                  ),
                                  icon: const Icon(XhareIcons.edit, size: 12),
                                  label: const Text(
                                    'Edit & reschedule',
                                    style: TextStyle(fontSize: 10.5),
                                  ),
                                ),
                                const Spacer(),
                                FilledButton(
                                  onPressed: () => _publish(item),
                                  style: FilledButton.styleFrom(
                                    backgroundColor: XhareColors.primary,
                                    visualDensity: VisualDensity.compact,
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                    ),
                                  ),
                                  child: const Text(
                                    'Publish now',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
          ),
          if (widget.dashError == null) ...[
            Row(
              children: [
                StudioMetricCard(
                  label: 'Total',
                  value: '${asInt(statusCounts['total'])}',
                  accent: XhareColors.accent,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Published',
                  value: '${asInt(statusCounts['published'])}',
                  accent: XhareColors.success,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Scheduled',
                  value: '${asInt(statusCounts['scheduled'])}',
                  accent: XhareColors.warning,
                ),
                const SizedBox(width: 8),
                StudioMetricCard(
                  label: 'Processing',
                  value: '${asInt(statusCounts['processing'])}',
                  accent: XhareColors.primary,
                ),
              ],
            ),
            const SizedBox(height: 12),
            StudioPanel(
              title: 'Processing on Bunny Stream',
              trailingText: processing.isEmpty
                  ? 'All HD ready'
                  : '${processing.length} active',
              child: processing.isEmpty
                  ? const StudioEmpty(
                      message: 'No videos are currently processing.',
                    )
                  : Column(
                      children: processing.map((p) {
                        final id = asStr(p['id']);
                        final ready = _ready[id] == true;
                        final pct = (_progress[id] ?? 0).clamp(0, 100);
                        final resolutions =
                            _resolutions[id] ?? const <String>[];
                        final resLabel = resolutions.isEmpty
                            ? ''
                            : ' · ${resolutions.take(2).join('/')}';
                        return ListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          leading: SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              value: ready ? 1 : pct / 100,
                              color: ready
                                  ? XhareColors.success
                                  : XhareColors.accent,
                            ),
                          ),
                          title: Text(
                            studioTitleOf(p),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          subtitle: Text(
                            ready
                                ? 'HD Ready$resLabel'
                                : 'Encoding $pct% · auto-publishes at 100%',
                            style: const TextStyle(
                              fontSize: 10.5,
                              color: XhareColors.darkTextMuted,
                            ),
                          ),
                        );
                      }).toList(),
                    ),
            ),
          ],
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
  State<StudioCommentsManagerSection> createState() =>
      _StudioCommentsManagerSectionState();
}

class _StudioCommentsManagerSectionState
    extends State<StudioCommentsManagerSection> {
  final _repo = XhareRepository.instance;
  final _searchCtrl = TextEditingController();
  final _replyCtrl = TextEditingController();
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  bool _loadingMore = false;
  bool _hasMore = false;
  String? _nextCursor;
  String? _error;
  String _videoFilter = '';
  String _query = '';
  String? _replyTargetId;

  @override
  void initState() {
    super.initState();
    _load(reset: true);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _replyCtrl.dispose();
    super.dispose();
  }

  Future<void> _load({required bool reset}) async {
    if (reset) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      if (_nextCursor == null || _loadingMore) return;
      setState(() => _loadingMore = true);
    }
    try {
      final res = await _repo.fetchStudioCommentPage(
        videoId: _videoFilter.isEmpty ? null : _videoFilter,
        cursor: reset ? null : _nextCursor,
        limit: 40,
      );
      final items = asMaps(res['items']);
      final rawCursor = res['nextCursor'];
      final cursor = rawCursor == null ? null : asStr(rawCursor);
      final hasMore =
          res['hasMore'] == true || (cursor != null && cursor.isNotEmpty);
      if (!mounted) return;
      setState(() {
        if (reset) {
          _items = items;
        } else {
          _items.addAll(items);
        }
        _nextCursor = cursor != null && cursor.isNotEmpty ? cursor : null;
        _hasMore = hasMore;
        _loading = false;
        _loadingMore = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadingMore = false;
        if (reset) _error = _cleanError(e.toString());
      });
      if (!reset) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  List<Map<String, dynamic>> get _filtered {
    if (_query.isEmpty) return _items;
    return _items.where((c) {
      final author = asMap(c['author']);
      final video = asMap(c['video']);
      final haystack = [
        asStr(c['body']),
        asStr(author['username']),
        asStr(author['displayName']),
        asStr(video['caption']),
        asStr(video['id']),
      ].join(' ').toLowerCase();
      return haystack.contains(_query);
    }).toList();
  }

  String _videoTitleOf(Map<String, dynamic> c) {
    final video = asMap(c['video']);
    final caption = asStr(video['caption']);
    if (caption.isNotEmpty) return caption;
    final id = asStr(c['videoId']).isNotEmpty
        ? asStr(c['videoId'])
        : asStr(video['id']);
    return id.isEmpty ? 'Unknown video' : id;
  }

  String _videoIdOf(Map<String, dynamic> c) {
    final direct = asStr(c['videoId']);
    if (direct.isNotEmpty) return direct;
    return asStr(asMap(c['video'])['id']);
  }

  Future<void> _sendReply(Map<String, dynamic> comment) async {
    final body = _replyCtrl.text.trim();
    if (body.isEmpty) {
      showXhareToast(context, 'Write a reply before sending.', isError: true);
      return;
    }
    final videoId = _videoIdOf(comment);
    if (videoId.isEmpty) {
      showXhareToast(
        context,
        'This comment has no associated video.',
        isError: true,
      );
      return;
    }
    try {
      await _repo.addVideoComment(
        videoId,
        body,
        parentId: asStr(comment['id']),
      );
      if (!mounted) return;
      setState(() {
        _replyTargetId = null;
        _replyCtrl.clear();
      });
      showXhareToast(context, 'Reply posted on "${_videoTitleOf(comment)}".');
      await _load(reset: true);
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  Future<void> _delete(Map<String, dynamic> comment) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete comment?'),
        content: Text(
          '"${asStr(comment['body'])}" will be removed permanently.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(backgroundColor: XhareColors.danger),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await _repo.deleteComment(asStr(comment['id']));
      if (!mounted) return;
      setState(
        () => _items.removeWhere((c) => asStr(c['id']) == asStr(comment['id'])),
      );
      showXhareToast(context, 'Comment deleted.');
    } catch (e) {
      if (mounted) {
        showXhareToast(context, _cleanError(e.toString()), isError: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _filtered;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
          child: const _StudioHeading(
            title: 'Comments Manager',
            subtitle: 'Read, reply and moderate audience comments across all your videos.',
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
          child: TextField(
            controller: _searchCtrl,
            onChanged: (value) =>
                setState(() => _query = value.trim().toLowerCase()),
            decoration: InputDecoration(
              isDense: true,
              hintText: 'Search comments, authors or videos',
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
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
          child: DropdownButtonFormField<String>(
            key: ValueKey('comments-filter-$_videoFilter'),
            initialValue: _videoFilter,
            isExpanded: true,
            decoration: const InputDecoration(
              labelText: 'Filter by video',
              isDense: true,
              prefixIcon: Icon(XhareIcons.videoCamera, size: 17),
            ),
            items: [
              const DropdownMenuItem(value: '', child: Text('All videos')),
              ...widget.videos.map(
                (v) => DropdownMenuItem(
                  value: v.id,
                  child: Text(
                    v.title.isEmpty ? 'Untitled' : v.title,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
            ],
            onChanged: (value) {
              setState(() {
                _videoFilter = value ?? '';
                _nextCursor = null;
              });
              _load(reset: true);
            },
          ),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null
              ? ListView(
                  padding: const EdgeInsets.all(12),
                  children: [
                    StudioErrorState(
                      message: _error!,
                      title: 'Comments could not be loaded',
                      onRetry: () => _load(reset: true),
                    ),
                  ],
                )
              : filtered.isEmpty
              ? const Padding(
                  padding: EdgeInsets.all(20),
                  child: Align(
                    alignment: Alignment.topCenter,
                    child: StudioEmpty(
                      message: 'No comments match this filter yet.',
                      icon: XhareIcons.comments,
                    ),
                  ),
                )
              : RefreshIndicator(
                  onRefresh: () => _load(reset: true),
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(12, 4, 12, 24),
                    itemCount: filtered.length + (_hasMore ? 1 : 0),
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (_, index) {
                      if (index >= filtered.length) {
                        return Center(
                          child: _loadingMore
                              ? const Padding(
                                  padding: EdgeInsets.all(12),
                                  child: SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  ),
                                )
                              : OutlinedButton.icon(
                                  onPressed: () => _load(reset: false),
                                  icon: const Icon(
                                    XhareIcons.angleDown,
                                    size: 15,
                                  ),
                                  label: const Text(
                                    'Load more comments',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                        );
                      }
                      final comment = filtered[index];
                      final author = asMap(comment['author']);
                      final username = asStr(author['username']);
                      final displayName = asStr(author['displayName']);
                      final avatar = AppConfig.resolveMediaUrl(
                        asStr(author['avatarKey']),
                      );
                      final replying = _replyTargetId == asStr(comment['id']);
                      return Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: XhareColors.darkSurface1,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                XhareAvatar(
                                  imageUrl: avatar,
                                  name: displayName.isEmpty
                                      ? (username.isEmpty ? 'User' : username)
                                      : displayName,
                                  radius: 17,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        displayName.isEmpty
                                            ? '@$username'
                                            : '$displayName @$username',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                      Text(
                                        'on ${_videoTitleOf(comment)}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 9.5,
                                          color: XhareColors.accent,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Text(
                                  formatRelativeTime(
                                    asStr(comment['createdAt']),
                                  ),
                                  style: const TextStyle(
                                    fontSize: 9,
                                    color: XhareColors.darkTextMuted,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 7),
                            Text(
                              asStr(comment['body']),
                              style: const TextStyle(
                                fontSize: 12.5,
                                height: 1.4,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              fmtDateTime(comment['createdAt']),
                              style: const TextStyle(
                                fontSize: 9,
                                color: XhareColors.darkTextMuted,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Row(
                              children: [
                                TextButton.icon(
                                  onPressed: () {
                                    setState(() {
                                      _replyTargetId = replying
                                          ? null
                                          : asStr(comment['id']);
                                      _replyCtrl.clear();
                                    });
                                  },
                                  style: TextButton.styleFrom(
                                    visualDensity: VisualDensity.compact,
                                  ),
                                  icon: const Icon(
                                    XhareIcons.comment,
                                    size: 12,
                                  ),
                                  label: Text(
                                    replying ? 'Cancel reply' : 'Reply',
                                    style: const TextStyle(
                                      fontSize: 10.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                                const Spacer(),
                                TextButton.icon(
                                  onPressed: () => _delete(comment),
                                  style: TextButton.styleFrom(
                                    visualDensity: VisualDensity.compact,
                                  ),
                                  icon: const Icon(
                                    XhareIcons.trash,
                                    size: 12,
                                    color: XhareColors.danger,
                                  ),
                                  label: const Text(
                                    'Delete',
                                    style: TextStyle(
                                      fontSize: 10.5,
                                      color: XhareColors.danger,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            if (replying) ...[
                              const SizedBox(height: 4),
                              Row(
                                children: [
                                  Expanded(
                                    child: TextField(
                                      controller: _replyCtrl,
                                      autofocus: true,
                                      minLines: 1,
                                      maxLines: 3,
                                      decoration: InputDecoration(
                                        isDense: true,
                                        hintText: 'Reply to @$username…',
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  FilledButton(
                                    onPressed: () => _sendReply(comment),
                                    style: FilledButton.styleFrom(
                                      backgroundColor: XhareColors.primary,
                                      visualDensity: VisualDensity.compact,
                                    ),
                                    child: const Text(
                                      'Send',
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ],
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
// Insights & Results — Music Analytics
// ---------------------------------------------------------------------------

class StudioMusicAnalyticsSection extends StatelessWidget {
  final Map<String, dynamic> music;
  final int days;
  final Future<void> Function() onRefresh;
  final String? error;
  const StudioMusicAnalyticsSection({
    super.key,
    required this.music,
    required this.days,
    required this.onRefresh,
    this.error,
  });

  @override
  Widget build(BuildContext context) {
    if (error != null) {
      return RefreshIndicator(
        onRefresh: onRefresh,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
          children: [
            const _StudioHeading(
              title: 'Music Analytics',
              subtitle: 'Streams, unique listeners, completion and playlist reach for your uploaded catalog.',
            ),
            StudioErrorState(
              message: error!,
              title: 'Music analytics could not be loaded',
              onRetry: onRefresh,
            ),
          ],
        ),
      );
    }
    final summary = asMap(music['summary']);
    final tracks = asMaps(music['tracks']);
    final daily = asMaps(music['dailySeries']);
    final streams = asMaps(music['dailyStreams']);
    final chartData = daily.isNotEmpty
        ? daily.map((d) {
            final raw = asStr(d['date']);
            return <String, dynamic>{
              'label': raw.length >= 10 ? raw.substring(5) : raw,
              'value': asInt(d['plays']),
            };
          }).toList()
        : streams.map((d) {
            final raw = asStr(d['date']);
            return <String, dynamic>{
              'label': raw.length >= 10 ? raw.substring(5) : raw,
              'value': asInt(d['streams']),
            };
          }).toList();
    final platforms = asMaps(music['platforms']);

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        children: [
          _StudioHeading(
            title: 'Music Analytics',
            subtitle: 'Real streams, unique listeners, likes and shares across your uploaded catalog.',
            trailing: FilledButton.icon(
              onPressed: () async {
                await Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const MusicHubScreen()),
                );
                if (context.mounted) onRefresh();
              },
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                visualDensity: VisualDensity.compact,
              ),
              icon: const Icon(XhareIcons.cloudUpload, size: 13),
              label: const Text(
                'Upload New Song',
                style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800),
              ),
            ),
          ),
          Row(
            children: [
              StudioMetricCard(
                label: 'Streams',
                value: formatCompactCount(asInt(summary['totalPlays'])),
                accent: XhareColors.primary,
                subtitle: '${asInt(summary['totalTracks'])} uploaded songs',
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Unique listeners',
                value: formatCompactCount(asInt(summary['uniqueListeners'])),
                accent: XhareColors.accent,
                subtitle: '${asInt(summary['playlistCount'])} playlists',
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Playlists',
                value: formatCompactCount(asInt(summary['playlistCount'])),
                accent: XhareColors.success,
                subtitle: 'Public & private',
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Uploaded songs',
                value: formatCompactCount(asInt(summary['trackCount'])),
                accent: XhareColors.warning,
                subtitle: 'Owned originals',
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              StudioMetricCard(
                label: 'Listen time',
                value:
                    '${asDouble(summary['totalListenMinutes']).toStringAsFixed(1)}m',
                accent: XhareColors.accent,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Completion',
                value: '${asInt(summary['avgCompletionPct']).clamp(0, 100)}%',
                accent: XhareColors.success,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Likes',
                value: formatCompactCount(asInt(summary['totalLikes'])),
                accent: XhareColors.primary,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Shares',
                value: formatCompactCount(asInt(summary['totalShares'])),
                accent: XhareColors.warning,
              ),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Streaming Trend (recent days)',
            trailingText: 'Fixed 14-day window',
            child: StudioBarChart(data: chartData, color: XhareColors.primary),
          ),
          if (platforms.isNotEmpty)
            StudioPanel(
              title: 'Listening Platforms',
              child: _BarsBreakdown(
                rows: platforms,
                labelKey: 'name',
                valueKey: 'count',
                color: XhareColors.accent,
              ),
            ),
          StudioPanel(
            title: 'Your Uploaded Songs (${tracks.length})',
            trailingText:
                '${formatCompactCount(asInt(summary['totalPlays']))} total streams',
            child: tracks.isEmpty
                ? StudioEmpty(
                    message: 'Upload your first original song to start tracking streams and listeners.',
                    icon: XhareIcons.music,
                  )
                : Column(
                    children: tracks.map((track) {
                      final cover = AppConfig.resolveMediaUrl(
                        asStr(track['coverUrl']),
                      );
                      final duration = asInt(track['durationSec']);
                      final trackModel = XhareMusicTrack.fromJson(track);
                      return Container(
                        margin: const EdgeInsets.only(bottom: 9),
                        padding: const EdgeInsets.all(9),
                        decoration: BoxDecoration(
                          color: XhareColors.darkSurface2,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: XhareColors.darkBorder),
                        ),
                        child: Row(
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: cover.isEmpty
                                  ? Container(
                                      width: 52,
                                      height: 52,
                                      color: XhareColors.darkSurface3,
                                      child: const Icon(
                                        XhareIcons.music,
                                        size: 20,
                                        color: XhareColors.darkTextMuted,
                                      ),
                                    )
                                  : XhareNetworkImage(
                                      imageUrl: cover,
                                      width: 52,
                                      height: 52,
                                    ),
                            ),
                            const SizedBox(width: 9),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    asStr(track['title']),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 12.5,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${asStr(track['artistName']).isEmpty ? 'Independent Artist' : asStr(track['artistName'])} · '
                                    '${asStr(track['genre']).isEmpty ? 'Pop' : asStr(track['genre'])} · ${fmtDurationSec(duration)}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 10,
                                      color: XhareColors.darkTextMuted,
                                    ),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    '${formatCompactCount(asInt(track['playCount']))} plays · '
                                    '${formatCompactCount(asInt(track['likeCount']))} likes · '
                                    '${formatCompactCount(asInt(track['shareCount']))} shares · '
                                    '${asDouble(track['listenMinutes']).toStringAsFixed(1)}m listened',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 9.5,
                                      color: XhareColors.darkTextMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              tooltip: 'Play track',
                              onPressed: () => XhareAudioController.instance
                                  .playTrack(trackModel),
                              icon: const Icon(
                                XhareIcons.playCircle,
                                size: 22,
                                color: XhareColors.accent,
                              ),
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
// Monetization — Earnings
// ---------------------------------------------------------------------------

class StudioEarningsSection extends StatefulWidget {
  final Map<String, dynamic> dash;
  final Map<String, dynamic> linkAnalytics;
  final Future<void> Function() onRefresh;
  final String? linkError;
  const StudioEarningsSection({
    super.key,
    required this.dash,
    required this.linkAnalytics,
    required this.onRefresh,
    this.linkError,
  });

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
        _repo.fetchWallet(),
        _repo.fetchPayouts(),
        _repo.fetchPayoutPolicy(),
      ]);
      if (mounted) {
        setState(() {
          _wallet = results[0] as XhareWallet;
          _payouts = results[1] as List<Map<String, dynamic>>;
          _policy = results[2] as Map<String, dynamic>;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = _cleanError(e.toString());
          _loading = false;
        });
      }
    }
  }

  Future<void> _showPayoutComingSoon() async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Creator payouts are coming soon'),
        content: const Text(
          'Secure creator payouts are being finalized. Backend checkout is currently disabled, so payout requests cannot be submitted right now. '
          'Your earned balance remains safely recorded in your wallet and history below stays read-only.',
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(),
            style: FilledButton.styleFrom(backgroundColor: XhareColors.primary),
            child: const Text('Got it'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 24),
        children: [
          StudioErrorState(
            message: _error!,
            title: 'Creator earnings could not be loaded',
            onRetry: _load,
          ),
        ],
      );
    }
    final wallet = _wallet ?? const XhareWallet();
    final earningsUsd = wallet.totalEarnedCoins * 0.01;
    final monetization = asMap(widget.linkAnalytics['monetizationReal']);
    final linkEarned = asDouble(monetization['earnedUsd']);
    final linkRpm = asDouble(monetization['effectiveRpmUsd']);
    final minCoins = asInt(_policy['minCoins']);

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        children: [
          _StudioHeading(
            title: 'Creator Earnings',
            subtitle: 'Coins, verified link revenue and payout status. Creators keep 60% of eligible platform earnings.',
            trailing: FilledButton.icon(
              onPressed: () => Navigator.of(
                context,
              ).push(MaterialPageRoute(builder: (_) => const WalletScreen())),
              style: FilledButton.styleFrom(
                backgroundColor: XhareColors.primary,
                visualDensity: VisualDensity.compact,
              ),
              icon: const Icon(XhareIcons.wallet, size: 13),
              label: const Text(
                'Open Wallet',
                style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800),
              ),
            ),
          ),
          Row(
            children: [
              StudioMetricCard(
                label: 'Balance',
                value: formatCompactCount(wallet.balanceCoins),
                accent: XhareColors.warning,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Earned coins',
                value: formatCompactCount(wallet.totalEarnedCoins),
                accent: XhareColors.success,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Withdrawable',
                value: formatCompactCount(wallet.withdrawableEarnedCoins),
                accent: XhareColors.accent,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Link revenue',
                value: widget.linkError != null ? '—' : fmtUsd(linkEarned),
                accent: XhareColors.primary,
                subtitle: widget.linkError != null
                    ? 'Unavailable'
                    : 'Verified earnings',
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              StudioMetricCard(
                label: 'Effective RPM',
                value: widget.linkError != null ? '—' : fmtUsd(linkRpm),
                accent: XhareColors.accent,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'USD est. balance',
                value: fmtUsd(earningsUsd),
                accent: XhareColors.primary,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Payouts',
                value: 'Coming soon',
                accent: XhareColors.warning,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Payout requests',
                value: '${_payouts.length}',
                accent: XhareColors.darkTextMuted,
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (widget.linkError != null)
            StudioErrorState(
              message: widget.linkError!,
              title: 'Link revenue could not be loaded',
              onRetry: widget.onRefresh,
            ),
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: XhareColors.success.withValues(alpha: 0.07),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: XhareColors.success.withValues(alpha: 0.32),
              ),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(
                  XhareIcons.gift,
                  size: 17,
                  color: XhareColors.success,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '60% Creator Share: creators keep 60% of eligible gift, coin and monetization earnings. Link revenue shown here is verified creator revenue from real outbound click tracking.',
                    style: const TextStyle(
                      fontSize: 10.5,
                      color: XhareColors.darkTextMuted,
                      height: 1.45,
                    ),
                  ),
                ),
              ],
            ),
          ),
          StudioPanel(
            title: 'Creator Payouts',
            trailingText: 'Read-only history',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  minCoins > 0
                      ? 'Minimum payout policy: $minCoins coins. Secure bank checkout is currently disabled while creator payouts are finalized.'
                      : 'Secure bank checkout is currently disabled while creator payouts are finalized.',
                  style: const TextStyle(
                    fontSize: 12,
                    color: XhareColors.darkTextMuted,
                    height: 1.45,
                  ),
                ),
                const SizedBox(height: 10),
                FilledButton.icon(
                  onPressed: _showPayoutComingSoon,
                  style: FilledButton.styleFrom(
                    backgroundColor: XhareColors.darkSurface3,
                    foregroundColor: Colors.white,
                  ),
                  icon: const Icon(
                    XhareIcons.timePast,
                    size: 15,
                    color: XhareColors.warning,
                  ),
                  label: const Text(
                    'Creator payouts are coming soon',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
                  ),
                ),
              ],
            ),
          ),
          StudioPanel(
            title: 'Payout History',
            child: _payouts.isEmpty
                ? const StudioEmpty(
                    message: 'No payout history yet. This record is read-only.',
                    icon: XhareIcons.wallet,
                  )
                : Column(
                    children: _payouts.map((p) {
                      final status = asStr(p['status']).isEmpty
                          ? 'PENDING'
                          : asStr(p['status']).toUpperCase();
                      final statusColor =
                          status == 'PAID' ||
                              status == 'COMPLETED' ||
                              status == 'APPROVED'
                          ? XhareColors.success
                          : status == 'REJECTED' || status == 'FAILED'
                          ? XhareColors.danger
                          : XhareColors.warning;
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: const Icon(
                          XhareIcons.wallet,
                          size: 17,
                          color: XhareColors.accent,
                        ),
                        title: Text(
                          '${asInt(p['coins'])} coins · ${asStr(p['bankName']).isEmpty ? 'Bank' : asStr(p['bankName'])}',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text(
                          '${asStr(p['accountName']).isEmpty ? 'Creator account' : asStr(p['accountName'])} · ${fmtDateTime(p['createdAt'])}',
                          style: const TextStyle(
                            fontSize: 10.5,
                            color: XhareColors.darkTextMuted,
                          ),
                        ),
                        trailing: _StudioBadge(
                          text: status,
                          color: statusColor,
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
      if (mounted) {
        setState(() {
          _claims = asMaps(res['claims']);
          _strikes = asMaps(res['strikes']);
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = _cleanError(e.toString());
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return ListView(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 24),
        children: [
          StudioErrorState(
            message: _error!,
            title: 'Copyright status could not be loaded',
            onRetry: _load,
          ),
        ],
      );
    }
    final goodStanding = _claims.isEmpty && _strikes.isEmpty;
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 28),
        children: [
          const _StudioHeading(
            title: 'Copyright Center',
            subtitle: 'Monitor claims and strikes while keeping your channel in good standing.',
          ),
          if (goodStanding)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [
                    XhareColors.success.withValues(alpha: 0.20),
                    XhareColors.darkSurface1,
                  ],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: XhareColors.success.withValues(alpha: 0.45),
                ),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: XhareColors.success.withValues(alpha: 0.16),
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(
                      XhareIcons.shieldCheck,
                      size: 21,
                      color: XhareColors.success,
                    ),
                  ),
                  const SizedBox(width: 11),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Good Standing',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            color: XhareColors.success,
                          ),
                        ),
                        SizedBox(height: 3),
                        Text(
                          'Zero claims or strikes — all tools unlocked. Your channel is fully eligible for monetization, discovery and creator features.',
                          style: TextStyle(
                            fontSize: 11.5,
                            color: XhareColors.darkTextMuted,
                            height: 1.45,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          Row(
            children: [
              StudioMetricCard(
                label: 'Claims',
                value: '${_claims.length}',
                accent: XhareColors.warning,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Active strikes',
                value: '${_strikes.length}',
                accent: XhareColors.danger,
              ),
              const SizedBox(width: 8),
              StudioMetricCard(
                label: 'Channel status',
                value: goodStanding ? 'Good' : 'Review',
                accent: goodStanding
                    ? XhareColors.success
                    : XhareColors.warning,
              ),
            ],
          ),
          const SizedBox(height: 12),
          StudioPanel(
            title: 'Copyright Claims (${_claims.length})',
            child: _claims.isEmpty
                ? const StudioEmpty(
                    message: 'No copyright claims against your content.',
                    icon: XhareIcons.shieldCheck,
                  )
                : Column(
                    children: _claims.map((c) {
                      final video = c['video'] is Map
                          ? Map<String, dynamic>.from(c['video'] as Map)
                          : <String, dynamic>{};
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: const Icon(
                          XhareIcons.shieldCheck,
                          size: 17,
                          color: XhareColors.warning,
                        ),
                        title: Text(
                          asStr(c['claimantName']).isEmpty
                              ? 'Claimant'
                              : asStr(c['claimantName']),
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text(
                          '${asStr(c['status'])} · ${asStr(video['caption']).isEmpty ? asStr(video['id']) : asStr(video['caption'])}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 11,
                            color: XhareColors.darkTextMuted,
                          ),
                        ),
                      );
                    }).toList(),
                  ),
          ),
          StudioPanel(
            title: 'Account Strikes (${_strikes.length})',
            child: _strikes.isEmpty
                ? const StudioEmpty(
                    message: 'Your account has no active strikes.',
                    icon: XhareIcons.badgeCheck,
                  )
                : Column(
                    children: _strikes.map((s) {
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        dense: true,
                        leading: const Icon(
                          XhareIcons.exclamation,
                          size: 17,
                          color: XhareColors.danger,
                        ),
                        title: Text(
                          asStr(s['severity']),
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        subtitle: Text(
                          asStr(s['reason']),
                          style: const TextStyle(fontSize: 11),
                        ),
                        trailing: Text(
                          formatRelativeTime(asStr(s['createdAt'])),
                          style: const TextStyle(
                            fontSize: 10.5,
                            color: XhareColors.darkTextMuted,
                          ),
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
          title: Text(
            title,
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13.5),
          ),
          subtitle: Text(subtitle, style: const TextStyle(fontSize: 11.5)),
          trailing: const Icon(XhareIcons.angleRight, size: 15),
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) => SettingsActivityScreen(initialTab: tab),
            ),
          ),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
      children: [
        const _StudioHeading(
          title: 'Studio Settings',
          subtitle: 'Fine-tune your creator account, privacy, notifications and monetization.',
        ),
        tile(
          XhareIcons.user,
          'Account',
          'Profile, username, email and sign-in',
          0,
        ),
        tile(
          XhareIcons.lock,
          'Privacy',
          'Account privacy, comments, downloads and blocked users',
          1,
        ),
        tile(
          XhareIcons.globe,
          'Content preferences',
          'Language, region and theme',
          2,
        ),
        tile(XhareIcons.bell, 'Notifications', 'Push and email preferences', 3),
        tile(
          XhareIcons.wallet,
          'Monetization',
          'Payouts and creator earnings',
          4,
        ),
        tile(
          XhareIcons.shieldCheck,
          'Safety',
          'Restricted mode, filters and reports',
          5,
        ),
      ],
    );
  }
}
