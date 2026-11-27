import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../../core/theme/xhare_icons.dart';
import '../../../core/theme/xhare_theme.dart';
import 'sri_lanka_geo.dart';

String _asStr(dynamic value) => value?.toString() ?? '';

int _asInt(dynamic value) {
  if (value is num && value.isFinite) return value.toInt();
  return int.tryParse(value?.toString() ?? '') ?? 0;
}

String _compactCount(int value) {
  if (value >= 1000000) return '${(value / 1000000).toStringAsFixed(1)}M';
  if (value >= 1000) return '${(value / 1000).toStringAsFixed(1)}K';
  return value.toString();
}

TextPainter _buildMapText(String text, TextStyle style) {
  final painter = TextPainter(
    text: TextSpan(text: text, style: style),
    textDirection: TextDirection.ltr,
    maxLines: 1,
  )..layout();
  return painter;
}

class _HeatTone {
  final String label;
  final Color color;
  final Color core;
  const _HeatTone(this.label, this.color, this.core);
}

const _HeatTone _peakTone = _HeatTone(
  'Peak Glow',
  XhareColors.primary,
  Color(0xFFFFF1F2),
);
const _HeatTone _highTone = _HeatTone(
  'High Heat',
  Color(0xFFF97316),
  Color(0xFFFFEDD5),
);
const _HeatTone _warmTone = _HeatTone(
  'Warm',
  Color(0xFFF59E0B),
  Color(0xFFFEF3C7),
);
const _HeatTone _lightTone = _HeatTone(
  'Light',
  XhareColors.accent,
  Color(0xFFCFFAFE),
);

_HeatTone _toneForRatio(double ratio) {
  if (ratio >= 0.72) return _peakTone;
  if (ratio >= 0.42) return _highTone;
  if (ratio >= 0.18) return _warmTone;
  return _lightTone;
}

class _DotVisual {
  final Color fill;
  final double opacity;
  final double radius;
  const _DotVisual(this.fill, this.opacity, this.radius);
}

_DotVisual _dotVisualForHeat(double heat) {
  if (heat < 0.06) {
    return const _DotVisual(Color(0xFF94A3B8), 0.22, 2.0);
  }
  if (heat < 0.28) {
    final t = heat / 0.28;
    return _DotVisual(
      XhareColors.accent,
      (0.28 + heat * 1.45).clamp(0.0, 1.0).toDouble(),
      2.1 + t * 0.6,
    );
  }
  if (heat < 0.62) {
    final t = (heat - 0.28) / 0.34;
    return _DotVisual(
      const Color(0xFFF59E0B),
      (0.62 + (heat - 0.28) * 0.9).clamp(0.0, 1.0).toDouble(),
      2.5 + t * 0.6,
    );
  }
  if (heat < 0.88) {
    final t = (heat - 0.62) / 0.26;
    return _DotVisual(
      XhareColors.primary,
      (0.88 + (heat - 0.62) * 0.45).clamp(0.0, 1.0).toDouble(),
      2.8 + t * 0.6,
    );
  }
  final t = (heat - 0.88) / 0.12;
  return _DotVisual(const Color(0xFFFFF1F2), 1.0, 3.2 + t * 0.6);
}

class _HotspotData {
  final SriLankaDistrict district;
  final int count;
  final Offset point;
  final double weight;
  const _HotspotData({
    required this.district,
    required this.count,
    required this.point,
    required this.weight,
  });

  String get key => district.key;
}

const List<String> _referenceCityKeys = <String>[
  'jaffna',
  'kandy',
  'colombo',
  'galle',
  'trincomalee',
];

/// Interactive dotted heat map of Sri Lanka with Gaussian district halos,
/// tap-to-select hotspots, an animated ranking and a thermal legend.
class SriLankaHeatMap extends StatefulWidget {
  final List<Map<String, dynamic>> rows;
  final String nameKey;
  final String valueKey;
  final String title;
  final String subtitle;
  final String metricLabel;
  const SriLankaHeatMap({
    super.key,
    required this.rows,
    this.nameKey = 'name',
    this.valueKey = 'views',
    this.title = 'Sri Lanka Live Traffic Map',
    this.subtitle =
        'Real-time regional traffic distribution plotted by district',
    this.metricLabel = 'views',
  });

  @override
  State<SriLankaHeatMap> createState() => _SriLankaHeatMapState();
}

class _SriLankaHeatMapState extends State<SriLankaHeatMap> {
  List<_HotspotData> _hotspots = const <_HotspotData>[];
  List<double> _dotHeats = const <double>[];
  int _totalCount = 0;
  int _maxCount = 1;
  int _unmappedViews = 0;
  int _unmappedRows = 0;
  String? _selectedKey;
  int _revision = -1;

  @override
  void initState() {
    super.initState();
    _rebuild();
  }

  @override
  void didUpdateWidget(covariant SriLankaHeatMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.nameKey != widget.nameKey ||
        oldWidget.valueKey != widget.valueKey ||
        _computeRevision() != _revision) {
      _rebuild();
    }
  }

  int _computeRevision() {
    return Object.hash(
      widget.nameKey,
      widget.valueKey,
      Object.hashAll(<int>[
        for (final row in widget.rows)
          Object.hash(row[widget.nameKey], row[widget.valueKey]),
      ]),
    );
  }

  void _rebuild() {
    _revision = _computeRevision();
    final counts = <String, int>{};
    var total = 0;
    var unmappedViews = 0;
    var unmappedRows = 0;

    for (final row in widget.rows) {
      final count = math.max(0, _asInt(row[widget.valueKey]));
      total += count;
      final name = _asStr(row[widget.nameKey]);
      final key = matchSriLankaDistrictKey(name);
      if (key == null) {
        unmappedViews += count;
        if (name.trim().isNotEmpty) unmappedRows += 1;
        continue;
      }
      counts[key] = (counts[key] ?? 0) + count;
    }

    final hotspots = <_HotspotData>[];
    for (final entry in counts.entries) {
      final district = sriLankaDistrictByKey[entry.key];
      if (district == null) continue;
      hotspots.add(
        _HotspotData(
          district: district,
          count: entry.value,
          point: projectSriLanka(district.lng, district.lat),
          weight: 0,
        ),
      );
    }
    hotspots.sort((a, b) {
      final byCount = b.count.compareTo(a.count);
      if (byCount != 0) return byCount;
      return a.district.name.compareTo(b.district.name);
    });
    final maxCount = hotspots.isEmpty ? 1 : math.max(1, hotspots.first.count);
    final weighted = <_HotspotData>[
      for (final hotspot in hotspots)
        _HotspotData(
          district: hotspot.district,
          count: hotspot.count,
          point: hotspot.point,
          weight: math.max(0.22, hotspot.count / maxCount),
        ),
    ];

    final heats = <double>[];
    for (final dot in sriLankaMapDots) {
      if (weighted.isEmpty) {
        heats.add(0);
        continue;
      }
      var accumulated = 0.0;
      final dotPoint = Offset(dot.x, dot.y);
      for (final hotspot in weighted) {
        final distance = (hotspot.point - dotPoint).distance;
        final sigma = 13 + hotspot.weight * 19;
        accumulated +=
            hotspot.weight *
            math.exp(-(distance * distance) / (2 * sigma * sigma));
      }
      heats.add(math.min(1.0, accumulated));
    }

    _hotspots = List<_HotspotData>.unmodifiable(weighted);
    _dotHeats = List<double>.unmodifiable(heats);
    _totalCount = total;
    _maxCount = maxCount;
    _unmappedViews = unmappedViews;
    _unmappedRows = unmappedRows;

    final hasSelection =
        _selectedKey != null && weighted.any((h) => h.key == _selectedKey);
    if (!hasSelection) {
      _selectedKey = weighted.isEmpty ? null : weighted.first.key;
    }
  }

  _HotspotData? get _selectedHotspot {
    for (final hotspot in _hotspots) {
      if (hotspot.key == _selectedKey) return hotspot;
    }
    return null;
  }

  void _handleMapTap(Offset local, Size size) {
    if (size.width <= 0 || size.height <= 0) return;
    final designPoint = Offset(
      local.dx / size.width * sriLankaMapWidth,
      local.dy / size.height * sriLankaMapHeight,
    );
    _HotspotData? nearest;
    var bestDistance = 14.0;
    for (final hotspot in _hotspots) {
      final distance = (hotspot.point - designPoint).distance;
      if (distance <= bestDistance) {
        bestDistance = distance;
        nearest = hotspot;
      }
    }
    setState(() => _selectedKey = nearest?.key);
  }

  @override
  Widget build(BuildContext context) {
    final selected = _selectedHotspot;
    final selectedRatio = selected == null
        ? 0.0
        : (selected.count / _maxCount).clamp(0.0, 1.0).toDouble();
    final selectedTone = _toneForRatio(selectedRatio);
    final selectedPct = selected == null || _totalCount <= 0
        ? 0
        : (selected.count / _totalCount * 100).round();

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [XhareColors.darkSurface1, XhareColors.darkSurface2],
        ),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 28,
                height: 28,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: XhareColors.primary.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(9),
                ),
                child: const Icon(
                  XhareIcons.globe,
                  size: 15,
                  color: XhareColors.primary,
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      widget.subtitle,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 10,
                        color: XhareColors.darkTextMuted,
                        height: 1.35,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: XhareColors.darkSurface3,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: XhareColors.darkBorder),
                ),
                child: Text(
                  '${_compactCount(_totalCount)} ${widget.metricLabel}',
                  style: const TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w900,
                    color: XhareColors.accent,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 276),
              child: Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: const Color(0xFF05060A),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: XhareColors.darkBorder),
                ),
                child: AspectRatio(
                  aspectRatio: sriLankaMapWidth / sriLankaMapHeight,
                  child: LayoutBuilder(
                    builder: (context, constraints) {
                      final mapSize = Size(
                        constraints.maxWidth,
                        constraints.maxHeight,
                      );
                      return Semantics(
                        container: true,
                        label:
                            'Sri Lanka traffic heatmap. '
                            '${_compactCount(_totalCount)} ${widget.metricLabel} '
                            'across ${_hotspots.length} districts.',
                        child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTapDown: (details) =>
                              _handleMapTap(details.localPosition, mapSize),
                          child: ClipRect(
                            child: RepaintBoundary(
                              child: CustomPaint(
                                size: mapSize,
                                painter: _SriLankaMapPainter(
                                  hotspots: _hotspots,
                                  heats: _dotHeats,
                                  selectedKey: _selectedKey,
                                  maxCount: _maxCount,
                                  revision: _revision,
                                ),
                              ),
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 9),
          Row(
            children: [
              const Text(
                'Low',
                style: TextStyle(
                  fontSize: 9.5,
                  color: XhareColors.darkTextMuted,
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Container(
                  height: 6,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(999),
                    gradient: const LinearGradient(
                      colors: [
                        Color(0xFF1E293B),
                        XhareColors.accent,
                        Color(0xFFF59E0B),
                        XhareColors.primary,
                      ],
                    ),
                    boxShadow: [
                      BoxShadow(
                        color: XhareColors.primary.withValues(alpha: 0.35),
                        blurRadius: 8,
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 6),
              const Text(
                'Peak Light',
                style: TextStyle(
                  fontSize: 9.5,
                  fontWeight: FontWeight.w800,
                  color: Color(0xFFFF6482),
                ),
              ),
            ],
          ),
          const SizedBox(height: 9),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: selected == null
                  ? XhareColors.darkSurface2
                  : XhareColors.primary.withValues(alpha: 0.10),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: selected == null
                    ? XhareColors.darkBorder
                    : XhareColors.primary.withValues(alpha: 0.30),
              ),
            ),
            child: selected == null
                ? Text(
                    _hotspots.isEmpty
                        ? 'Waiting for regional traffic heat...'
                        : 'Tap a glowing district to inspect its traffic.',
                    style: const TextStyle(
                      fontSize: 10.5,
                      color: XhareColors.darkTextMuted,
                    ),
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              selected.district.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ),
                          Text(
                            '${_compactCount(selected.count)} ${widget.metricLabel}',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w900,
                              color: XhareColors.primary,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Row(
                        children: [
                          Text(
                            '${selected.district.province} Province',
                            style: const TextStyle(
                              fontSize: 9.5,
                              color: XhareColors.darkTextMuted,
                            ),
                          ),
                          const SizedBox(width: 6),
                          _ToneBadge(tone: selectedTone),
                          const Spacer(),
                          Text(
                            '$selectedPct% of total',
                            style: const TextStyle(
                              fontSize: 9.5,
                              color: XhareColors.darkTextMuted,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
          ),
          if (_unmappedRows > 0) ...[
            const SizedBox(height: 7),
            Text(
              '${_compactCount(_unmappedViews)} ${widget.metricLabel} from '
              '$_unmappedRows unmapped location${_unmappedRows == 1 ? '' : 's'} '
              'not plotted.',
              style: const TextStyle(
                fontSize: 9.5,
                color: XhareColors.darkTextMuted,
              ),
            ),
          ],
          const SizedBox(height: 12),
          Row(
            children: [
              const Expanded(
                child: Text(
                  'SRI LANKA REGIONAL HEAT INTENSITY',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 9.5,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.6,
                    color: XhareColors.darkTextMuted,
                  ),
                ),
              ),
              Text(
                '${_hotspots.length} district${_hotspots.length == 1 ? '' : 's'} glowing',
                style: const TextStyle(
                  fontSize: 9.5,
                  color: XhareColors.darkTextMuted,
                ),
              ),
            ],
          ),
          const SizedBox(height: 7),
          if (_hotspots.isEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 12),
              decoration: BoxDecoration(
                color: XhareColors.darkSurface2.withValues(alpha: 0.7),
                borderRadius: BorderRadius.circular(11),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: const Text(
                'No district traffic logged yet. Regions light up automatically '
                'on the Sri Lanka heatmap as viewers watch.',
                style: TextStyle(
                  fontSize: 10.5,
                  color: XhareColors.darkTextMuted,
                  height: 1.4,
                ),
              ),
            )
          else
            for (final hotspot in _hotspots.take(7))
              _RankingRow(
                key: ValueKey<String>('sl-rank-${hotspot.key}'),
                hotspot: hotspot,
                maxCount: _maxCount,
                totalCount: _totalCount,
                selected: hotspot.key == _selectedKey,
                metricLabel: widget.metricLabel,
                onTap: () => setState(() => _selectedKey = hotspot.key),
              ),
        ],
      ),
    );
  }
}

class _ToneBadge extends StatelessWidget {
  final _HeatTone tone;
  const _ToneBadge({required this.tone});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
      decoration: BoxDecoration(
        color: tone.color.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: tone.color.withValues(alpha: 0.38)),
      ),
      child: Text(
        tone.label,
        style: TextStyle(
          fontSize: 8.5,
          fontWeight: FontWeight.w900,
          letterSpacing: 0.2,
          color: tone.color,
        ),
      ),
    );
  }
}

class _RankingRow extends StatelessWidget {
  final _HotspotData hotspot;
  final int maxCount;
  final int totalCount;
  final bool selected;
  final String metricLabel;
  final VoidCallback onTap;
  const _RankingRow({
    super.key,
    required this.hotspot,
    required this.maxCount,
    required this.totalCount,
    required this.selected,
    required this.metricLabel,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final ratio = (hotspot.count / maxCount).clamp(0.0, 1.0).toDouble();
    final tone = _toneForRatio(ratio);
    final pct = totalCount > 0 ? (hotspot.count / totalCount * 100).round() : 0;
    final barFraction = math.max(0.04, pct / 100);

    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: InkWell(
        borderRadius: BorderRadius.circular(11),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 7),
          decoration: BoxDecoration(
            color: selected
                ? XhareColors.primary.withValues(alpha: 0.10)
                : XhareColors.darkSurface2.withValues(alpha: 0.55),
            borderRadius: BorderRadius.circular(11),
            border: Border.all(
              color: selected
                  ? XhareColors.primary.withValues(alpha: 0.45)
                  : XhareColors.darkBorder,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    width: 9,
                    height: 9,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: tone.color,
                      boxShadow: [
                        BoxShadow(
                          color: tone.color.withValues(alpha: 0.6),
                          blurRadius: 6 + ratio * 10,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 7),
                  Expanded(
                    child: Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(
                            text: hotspot.district.name,
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                            ),
                          ),
                          TextSpan(
                            text: ' · ${hotspot.district.province}',
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w500,
                              color: XhareColors.darkTextMuted,
                            ),
                          ),
                        ],
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  _ToneBadge(tone: tone),
                  const SizedBox(width: 6),
                  Text(
                    '${_compactCount(hotspot.count)} ($pct%)',
                    style: const TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w900,
                      color: Colors.white,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 5),
              LayoutBuilder(
                builder: (context, constraints) {
                  return SizedBox(
                    height: 6,
                    child: Stack(
                      children: [
                        Container(
                          width: double.infinity,
                          height: 6,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.06),
                            borderRadius: BorderRadius.circular(3),
                          ),
                        ),
                        TweenAnimationBuilder<double>(
                          tween: Tween<double>(begin: 0, end: barFraction),
                          duration: const Duration(milliseconds: 480),
                          curve: Curves.easeOutCubic,
                          builder: (context, animated, child) {
                            return Container(
                              width: constraints.maxWidth * animated,
                              height: 6,
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(3),
                                gradient: LinearGradient(
                                  colors: [XhareColors.accent, tone.color],
                                ),
                                boxShadow: [
                                  BoxShadow(
                                    color: tone.color.withValues(alpha: 0.45),
                                    blurRadius: 8,
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SriLankaMapPainter extends CustomPainter {
  final List<_HotspotData> hotspots;
  final List<double> heats;
  final String? selectedKey;
  final int maxCount;
  final int revision;

  const _SriLankaMapPainter({
    required this.hotspots,
    required this.heats,
    required this.selectedKey,
    required this.maxCount,
    required this.revision,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (size.width <= 0 || size.height <= 0) return;
    canvas.save();
    canvas.scale(
      size.width / sriLankaMapWidth,
      size.height / sriLankaMapHeight,
    );

    for (final hotspot in hotspots) {
      final ratio = (hotspot.count / maxCount).clamp(0.0, 1.0).toDouble();
      final tone = _toneForRatio(ratio);
      final radius = 18 + ratio * 34;
      final opacity = 0.25 + ratio * 0.75;
      final rect = Rect.fromCircle(center: hotspot.point, radius: radius);
      final shader = RadialGradient(
        stops: const <double>[0.0, 0.34, 1.0],
        colors: <Color>[
          tone.core.withValues(alpha: 0.92 * opacity),
          tone.color.withValues(alpha: 0.48 * opacity),
          tone.color.withValues(alpha: 0),
        ],
      ).createShader(rect);
      canvas.drawCircle(hotspot.point, radius, Paint()..shader = shader);
    }

    for (var i = 0; i < sriLankaMapDots.length; i++) {
      final dot = sriLankaMapDots[i];
      final heat = i < heats.length ? heats[i] : 0.0;
      final visual = _dotVisualForHeat(heat);
      canvas.drawCircle(
        Offset(dot.x, dot.y),
        visual.radius,
        Paint()..color = visual.fill.withValues(alpha: visual.opacity),
      );
    }

    for (final district in sriLankaDistricts) {
      if (!_referenceCityKeys.contains(district.key)) continue;
      if (hotspots.any((hotspot) => hotspot.key == district.key)) continue;
      final point = projectSriLanka(district.lng, district.lat);
      canvas.drawCircle(
        point,
        2.2,
        Paint()..color = Colors.white.withValues(alpha: 0.30),
      );
      final label = _buildMapText(
        district.name,
        const TextStyle(
          fontSize: 8,
          fontWeight: FontWeight.w500,
          color: XhareColors.darkTextMuted,
        ),
      );
      label.paint(canvas, Offset(point.dx + 5, point.dy - label.height / 2));
    }

    for (final hotspot in hotspots) {
      final ratio = (hotspot.count / maxCount).clamp(0.0, 1.0).toDouble();
      final tone = _toneForRatio(ratio);
      final coreRadius = 3.4 + ratio * 4.4;
      final ringRadius = coreRadius + 3.5 + ratio * 4;
      final isSelected = hotspot.key == selectedKey;
      canvas.drawCircle(
        hotspot.point,
        ringRadius,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = isSelected ? 1.8 : 1.1
          ..color = tone.color.withValues(
            alpha: (0.35 + ratio * 0.55).clamp(0.0, 1.0),
          ),
      );
      canvas.drawCircle(
        hotspot.point,
        coreRadius,
        Paint()
          ..color = tone.color.withValues(alpha: 0.75)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4),
      );
      canvas.drawCircle(
        hotspot.point,
        coreRadius,
        Paint()
          ..color = tone.color
          ..style = PaintingStyle.fill,
      );
      canvas.drawCircle(
        hotspot.point,
        coreRadius,
        Paint()
          ..color = tone.core
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.3,
      );
      canvas.drawCircle(
        hotspot.point,
        math.max(1.5, coreRadius * 0.42),
        Paint()
          ..color = tone.core.withValues(
            alpha: (0.6 + ratio * 0.4).clamp(0.0, 1.0),
          ),
      );
      final label = _buildMapText(
        hotspot.district.name,
        const TextStyle(
          fontSize: 10,
          fontWeight: FontWeight.w700,
          color: Colors.white,
          shadows: [Shadow(color: Colors.black, blurRadius: 3)],
        ),
      );
      final labelOnLeft = hotspot.point.dx > sriLankaMapWidth - 70;
      label.paint(
        canvas,
        Offset(
          labelOnLeft
              ? hotspot.point.dx - coreRadius - 5 - label.width
              : hotspot.point.dx + coreRadius + 5,
          hotspot.point.dy - label.height / 2,
        ),
      );
    }

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _SriLankaMapPainter oldDelegate) {
    return oldDelegate.revision != revision ||
        oldDelegate.selectedKey != selectedKey ||
        oldDelegate.maxCount != maxCount;
  }
}
