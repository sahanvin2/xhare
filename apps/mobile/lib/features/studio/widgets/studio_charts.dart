import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../../core/theme/xhare_icons.dart';
import '../../../core/theme/xhare_theme.dart';

/// Immutable point consumed by the chart painters.
class XChartPoint {
  final String label;
  final double value;
  const XChartPoint(this.label, this.value);
}

String _asStr(dynamic value) => value?.toString() ?? '';

double _asDouble(dynamic value) {
  final parsed = value is num
      ? value.toDouble()
      : double.tryParse(value?.toString() ?? '') ?? 0.0;
  return parsed.isFinite ? parsed : 0.0;
}

int _asInt(dynamic value) {
  if (value is num && value.isFinite) return value.toInt();
  return int.tryParse(value?.toString() ?? '') ?? 0;
}

String _compactNumber(double value) {
  if (!value.isFinite) return '0';
  final abs = value.abs();
  if (abs >= 1000000) return '${(value / 1000000).toStringAsFixed(1)}M';
  if (abs >= 1000) return '${(value / 1000).toStringAsFixed(1)}K';
  if (value == value.roundToDouble()) return value.toInt().toString();
  return value.toStringAsFixed(1);
}

double _niceCeiling(double value) {
  if (!value.isFinite || value <= 0) return 1;
  final exponent = (math.log(value) / math.ln10).floor();
  final magnitude = math.pow(10, exponent).toDouble();
  final normalized = value / magnitude;
  final double nice;
  if (normalized <= 1) {
    nice = 1;
  } else if (normalized <= 2) {
    nice = 2;
  } else if (normalized <= 2.5) {
    nice = 2.5;
  } else if (normalized <= 5) {
    nice = 5;
  } else {
    nice = 10;
  }
  return nice * magnitude;
}

const double _trendLeftPad = 34;
const double _trendRightPad = 8;
const double _trendTopPad = 10;
const double _trendBottomPad = 22;

const TextStyle _chartTickStyle = TextStyle(
  fontSize: 8.5,
  fontWeight: FontWeight.w600,
  color: XhareColors.darkTextMuted,
);

TextPainter _buildText(String text, TextStyle style) {
  final painter = TextPainter(
    text: TextSpan(text: text, style: style),
    textDirection: TextDirection.ltr,
    maxLines: 1,
  )..layout();
  return painter;
}

void _paintDashedVertical(Canvas canvas, Offset from, Offset to, Paint paint) {
  const dash = 4.0;
  const gap = 3.0;
  var y = from.dy;
  while (y < to.dy) {
    final end = math.min(y + dash, to.dy);
    canvas.drawLine(Offset(from.dx, y), Offset(from.dx, end), paint);
    y += dash + gap;
  }
}

/// Fritsch-Carlson monotone cubic interpolation so the curve never overshoots
/// measured values between points.
Path _monotoneCubicPath(List<Offset> points) {
  final path = Path();
  if (points.isEmpty) return path;
  path.moveTo(points.first.dx, points.first.dy);
  if (points.length == 1) return path;

  final n = points.length;
  final slopes = List<double>.filled(n - 1, 0);
  for (var i = 0; i < n - 1; i++) {
    final dx = points[i + 1].dx - points[i].dx;
    slopes[i] = dx == 0 ? 0 : (points[i + 1].dy - points[i].dy) / dx;
  }

  final tangents = List<double>.filled(n, 0);
  tangents[0] = slopes.first;
  tangents[n - 1] = slopes.last;
  for (var i = 1; i < n - 1; i++) {
    final previous = slopes[i - 1];
    final next = slopes[i];
    if (previous * next <= 0) {
      tangents[i] = 0;
      continue;
    }
    final h0 = points[i].dx - points[i - 1].dx;
    final h1 = points[i + 1].dx - points[i].dx;
    final w1 = 2 * h1 + h0;
    final w2 = h1 + 2 * h0;
    final denominator = w1 / previous + w2 / next;
    tangents[i] = denominator == 0 ? 0 : (w1 + w2) / denominator;
  }

  for (var i = 0; i < n - 1; i++) {
    final dx = points[i + 1].dx - points[i].dx;
    final cp1 = Offset(
      points[i].dx + dx / 3,
      points[i].dy + tangents[i] * dx / 3,
    );
    final cp2 = Offset(
      points[i + 1].dx - dx / 3,
      points[i + 1].dy - tangents[i + 1] * dx / 3,
    );
    path.cubicTo(
      cp1.dx,
      cp1.dy,
      cp2.dx,
      cp2.dy,
      points[i + 1].dx,
      points[i + 1].dy,
    );
  }
  return path;
}

class _ChartEmpty extends StatelessWidget {
  final String message;
  final double height;
  const _ChartEmpty({required this.message, this.height = 64});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: height,
      padding: const EdgeInsets.symmetric(horizontal: 14),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: XhareColors.darkSurface2,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: XhareColors.darkBorder),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(
            XhareIcons.chart,
            size: 15,
            color: XhareColors.darkTextMuted,
          ),
          const SizedBox(width: 7),
          Flexible(
            child: Text(
              message,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 11,
                color: XhareColors.darkTextMuted,
                height: 1.3,
              ),
            ),
          ),
        ],
      ),
    );
  }
} // ---------------------------------------------------------------------------
// XTrendChart
// ---------------------------------------------------------------------------

/// Smooth monotone-cubic trend with gradient area, compact grid, x-axis
/// labels and a touch/hover tooltip card. No chart packages required.
class XTrendChart extends StatefulWidget {
  final List<Map<String, dynamic>> data;
  final String valueKey;
  final String labelKey;
  final Color color;
  final double height;
  final String emptyMessage;
  const XTrendChart({
    super.key,
    required this.data,
    this.valueKey = 'views',
    this.labelKey = 'label',
    this.color = XhareColors.accent,
    this.height = 170,
    this.emptyMessage = 'No trend data recorded yet.',
  });

  @override
  State<XTrendChart> createState() => _XTrendChartState();
}

class _XTrendChartState extends State<XTrendChart> {
  int? _selected;

  @override
  void didUpdateWidget(covariant XTrendChart oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.data.length != widget.data.length) _selected = null;
  }

  void _selectAt(Offset local, double width) {
    final count = widget.data.length;
    if (count == 0) return;
    final plotWidth = math.max(1.0, width - _trendLeftPad - _trendRightPad);
    final relative = (local.dx - _trendLeftPad).clamp(0.0, plotWidth);
    final index = count == 1
        ? 0
        : math.min(
            count - 1,
            math.max(0, ((relative / plotWidth) * (count - 1)).round()),
          );
    if (index != _selected) setState(() => _selected = index);
  }

  void _clearSelection() {
    if (_selected != null) setState(() => _selected = null);
  }

  @override
  Widget build(BuildContext context) {
    if (widget.data.isEmpty) {
      return _ChartEmpty(message: widget.emptyMessage, height: 80);
    }

    final points = <XChartPoint>[
      for (final row in widget.data)
        XChartPoint(
          _asStr(row[widget.labelKey]),
          _asDouble(row[widget.valueKey]),
        ),
    ];
    var rawMax = 0.0;
    for (final point in points) {
      if (point.value > rawMax) rawMax = point.value;
    }
    final maxValue = _niceCeiling(rawMax);
    final revision = Object.hashAll(<int>[
      for (final row in widget.data)
        Object.hash(row[widget.labelKey], row[widget.valueKey]),
    ]);
    final selected =
        (_selected != null && _selected! >= 0 && _selected! < points.length)
        ? _selected
        : null;

    return SizedBox(
      width: double.infinity,
      height: widget.height,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.maxWidth;
          final plotWidth = math.max(
            1.0,
            width - _trendLeftPad - _trendRightPad,
          );
          final plotHeight = math.max(
            1.0,
            widget.height - _trendTopPad - _trendBottomPad,
          );
          final double? selectedX = selected == null
              ? null
              : points.length == 1
              ? _trendLeftPad + plotWidth / 2
              : _trendLeftPad + plotWidth * selected / (points.length - 1);
          final double? selectedY = selected == null
              ? null
              : widget.height -
                    _trendBottomPad -
                    (points[selected].value / maxValue).clamp(0.0, 1.0) *
                        plotHeight;
          final maxCardLeft = math.max(4.0, width - 132);
          final cardLeft = selectedX == null
              ? 0.0
              : (selectedX - 62).clamp(4.0, maxCardLeft).toDouble();

          return MouseRegion(
            onHover: (event) => _selectAt(event.localPosition, width),
            onExit: (_) => _clearSelection(),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTapDown: (details) => _selectAt(details.localPosition, width),
              onLongPressStart: (details) =>
                  _selectAt(details.localPosition, width),
              onLongPressMoveUpdate: (details) =>
                  _selectAt(details.localPosition, width),
              onHorizontalDragStart: (details) =>
                  _selectAt(details.localPosition, width),
              onHorizontalDragUpdate: (details) =>
                  _selectAt(details.localPosition, width),
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Positioned.fill(
                    child: RepaintBoundary(
                      child: CustomPaint(
                        painter: _TrendPainter(
                          points: points,
                          revision: revision,
                          color: widget.color,
                          maxValue: maxValue,
                          selected: selected,
                        ),
                      ),
                    ),
                  ),
                  if (selected != null &&
                      selectedX != null &&
                      selectedY != null)
                    Positioned(
                      top: 2,
                      left: cardLeft,
                      child: IgnorePointer(
                        child: Container(
                          width: 124,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 9,
                            vertical: 6,
                          ),
                          decoration: BoxDecoration(
                            color: XhareColors.darkSurface2,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: widget.color.withValues(alpha: 0.45),
                            ),
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.35),
                                blurRadius: 10,
                                offset: const Offset(0, 3),
                              ),
                            ],
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                points[selected].label,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 9,
                                  fontWeight: FontWeight.w700,
                                  color: XhareColors.darkTextMuted,
                                ),
                              ),
                              Text(
                                _compactNumber(points[selected].value),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w900,
                                  color: widget.color,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _TrendPainter extends CustomPainter {
  final List<XChartPoint> points;
  final int revision;
  final Color color;
  final double maxValue;
  final int? selected;

  const _TrendPainter({
    required this.points,
    required this.revision,
    required this.color,
    required this.maxValue,
    required this.selected,
  });
  @override
  void paint(Canvas canvas, Size size) {
    final plotWidth = math.max(
      1.0,
      size.width - _trendLeftPad - _trendRightPad,
    );
    final plotHeight = math.max(
      1.0,
      size.height - _trendTopPad - _trendBottomPad,
    );
    final baseline = size.height - _trendBottomPad;
    final right = size.width - _trendRightPad;
    final count = points.length;

    final offsets = <Offset>[];
    for (var i = 0; i < count; i++) {
      final x = count == 1
          ? _trendLeftPad + plotWidth / 2
          : _trendLeftPad + plotWidth * i / (count - 1);
      final normalized = (points[i].value / maxValue).clamp(0.0, 1.0);
      offsets.add(Offset(x, baseline - normalized * plotHeight));
    }

    final gridPaint = Paint()
      ..color = XhareColors.darkBorder
      ..strokeWidth = 1;
    for (var i = 0; i <= 4; i++) {
      final t = i / 4;
      final y = baseline - plotHeight * t;
      canvas.drawLine(Offset(_trendLeftPad, y), Offset(right, y), gridPaint);
      final label = _buildText(_compactNumber(maxValue * t), _chartTickStyle);
      label.paint(
        canvas,
        Offset(_trendLeftPad - 6 - label.width, y - label.height / 2),
      );
    }

    if (offsets.isEmpty) return;

    if (count > 1) {
      final linePath = _monotoneCubicPath(offsets);
      final areaPath = Path.from(linePath)
        ..lineTo(offsets.last.dx, baseline)
        ..lineTo(offsets.first.dx, baseline)
        ..close();
      final areaPaint = Paint()
        ..shader =
            LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                color.withValues(alpha: 0.30),
                color.withValues(alpha: 0.015),
              ],
            ).createShader(
              Rect.fromLTRB(_trendLeftPad, _trendTopPad, right, baseline),
            );
      canvas.drawPath(areaPath, areaPaint);

      final glowPaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 7
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..color = color.withValues(alpha: 0.16)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5);
      canvas.drawPath(linePath, glowPaint);

      final strokePaint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.1
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..shader =
            LinearGradient(colors: [color.withValues(alpha: 0.75), color])
                .createShader(
                  Rect.fromLTRB(_trendLeftPad, _trendTopPad, right, baseline),
                );
      canvas.drawPath(linePath, strokePaint);

      if (count <= 14) {
        final dotPaint = Paint()..color = color.withValues(alpha: 0.9);
        final dotRing = Paint()
          ..color = XhareColors.darkSurface1
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.2;
        for (final point in offsets) {
          canvas.drawCircle(point, 2.4, dotPaint);
          canvas.drawCircle(point, 2.4, dotRing);
        }
      }
    } else {
      final dotPaint = Paint()..color = color.withValues(alpha: 0.9);
      canvas.drawCircle(offsets.first, 3.2, dotPaint);
    }

    if (selected != null && selected! >= 0 && selected! < offsets.length) {
      final point = offsets[selected!];
      final dashPaint = Paint()
        ..color = color.withValues(alpha: 0.55)
        ..strokeWidth = 1;
      _paintDashedVertical(
        canvas,
        Offset(point.dx, _trendTopPad),
        Offset(point.dx, baseline),
        dashPaint,
      );
      canvas.drawCircle(
        point,
        8,
        Paint()..color = color.withValues(alpha: 0.22),
      );
      canvas.drawCircle(point, 4.2, Paint()..color = color);
      canvas.drawCircle(point, 1.7, Paint()..color = Colors.white);
    }

    final firstLabel = _buildText(points.first.label, _chartTickStyle);
    firstLabel.paint(
      canvas,
      Offset(
        count == 1 ? offsets.first.dx - firstLabel.width / 2 : _trendLeftPad,
        baseline + 6,
      ),
    );
    if (count > 2) {
      final mid = _buildText(points[count ~/ 2].label, _chartTickStyle);
      mid.paint(
        canvas,
        Offset(_trendLeftPad + plotWidth / 2 - mid.width / 2, baseline + 6),
      );
    }
    if (count > 1) {
      final last = _buildText(points.last.label, _chartTickStyle);
      last.paint(canvas, Offset(right - last.width, baseline + 6));
    }
  }

  @override
  bool shouldRepaint(covariant _TrendPainter oldDelegate) {
    return oldDelegate.revision != revision ||
        oldDelegate.color != color ||
        oldDelegate.maxValue != maxValue ||
        oldDelegate.selected != selected;
  }
}

// ---------------------------------------------------------------------------
// XHeatStrip
// ---------------------------------------------------------------------------

/// 24-cell thermal strip with ratio colors, glow at high intensity, tap detail
/// and a graceful empty state.
class XHeatStrip extends StatefulWidget {
  final List<Map<String, dynamic>> data;
  final String valueKey;
  final String labelKey;
  final String emptyMessage;
  const XHeatStrip({
    super.key,
    required this.data,
    this.valueKey = 'views',
    this.labelKey = 'label',
    this.emptyMessage = 'No hourly activity recorded yet.',
  });

  @override
  State<XHeatStrip> createState() => _XHeatStripState();
}

class _XHeatStripState extends State<XHeatStrip> {
  int? _selectedHour;

  String _fallbackLabel(int hour) {
    final suffix = hour < 12 ? 'a' : 'p';
    final adjusted = hour == 0 ? 12 : (hour > 12 ? hour - 12 : hour);
    return '$adjusted$suffix';
  }

  @override
  Widget build(BuildContext context) {
    if (widget.data.isEmpty) {
      return _ChartEmpty(message: widget.emptyMessage);
    }

    final slots = List<Map<String, dynamic>?>.filled(24, null);
    for (final row in widget.data) {
      final hour = _asInt(row['hour']);
      if (hour < 0 || hour > 23) continue;
      slots[hour] = row;
    }
    var maxViews = 1;
    for (final row in slots) {
      final views = _asInt(row?[widget.valueKey]);
      if (views > maxViews) maxViews = views;
    }

    final selected = _selectedHour;
    final selectedRow = selected == null ? null : slots[selected];
    final selectedViews = _asInt(selectedRow?[widget.valueKey]);
    final selectedLabel = selected == null
        ? ''
        : _asStr(selectedRow?[widget.labelKey]).isEmpty
        ? _fallbackLabel(selected)
        : _asStr(selectedRow?[widget.labelKey]);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (selected != null) ...[
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            decoration: BoxDecoration(
              color: XhareColors.darkSurface2,
              borderRadius: BorderRadius.circular(9),
              border: Border.all(color: XhareColors.darkBorder),
            ),
            child: Row(
              children: [
                Text(
                  selectedLabel,
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    color: XhareColors.accent,
                  ),
                ),
                const Spacer(),
                Text(
                  '${_compactNumber(selectedViews.toDouble())} ${widget.valueKey} · '
                  '${(selectedViews / maxViews * 100).round()}% of peak',
                  style: const TextStyle(
                    fontSize: 10,
                    color: XhareColors.darkTextMuted,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 7),
        ],
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: List<Widget>.generate(24, (hour) {
              final row = slots[hour];
              final views = _asInt(row?[widget.valueKey]);
              final label = _asStr(row?[widget.labelKey]).isEmpty
                  ? _fallbackLabel(hour)
                  : _asStr(row?[widget.labelKey]);
              final ratio = views <= 0
                  ? 0.0
                  : (views / maxViews).clamp(0.0, 1.0).toDouble();
              final color = views <= 0
                  ? Colors.white.withValues(alpha: 0.04)
                  : ratio >= 0.72
                  ? XhareColors.primary.withValues(alpha: 0.88)
                  : ratio >= 0.40
                  ? XhareColors.warning.withValues(alpha: 0.72)
                  : XhareColors.accent.withValues(alpha: 0.42);
              final isSelected = _selectedHour == hour;
              return Padding(
                padding: EdgeInsets.only(right: hour == 23 ? 0 : 5),
                child: Semantics(
                  label: '$label, $views ${widget.valueKey}',
                  button: true,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: () => setState(
                      () => _selectedHour = _selectedHour == hour ? null : hour,
                    ),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 240),
                      width: 42,
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      decoration: BoxDecoration(
                        color: color,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: isSelected
                              ? XhareColors.primary
                              : XhareColors.darkBorder,
                          width: isSelected ? 1.4 : 1,
                        ),
                        boxShadow: ratio >= 0.65
                            ? [
                                BoxShadow(
                                  color: XhareColors.primary.withValues(
                                    alpha: 0.35,
                                  ),
                                  blurRadius: 10,
                                  spreadRadius: 0.5,
                                ),
                              ]
                            : null,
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
                            _compactNumber(views.toDouble()),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w900,
                              color: views <= 0
                                  ? XhareColors.darkTextMuted
                                  : Colors.white,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              );
            }),
          ),
        ),
      ],
    );
  }
} // ---------------------------------------------------------------------------
// XRetentionCurve
// ---------------------------------------------------------------------------

/// Four cumulative retention anchors at 0/25/50/75% of the video timeline.
/// Hides completely when no retention data is available.
class XRetentionCurve extends StatelessWidget {
  final List<Map<String, dynamic>> data;
  final Color color;
  final double height;
  const XRetentionCurve({
    super.key,
    required this.data,
    this.color = XhareColors.accent,
    this.height = 132,
  });

  @override
  Widget build(BuildContext context) {
    if (data.isEmpty) return const SizedBox.shrink();

    var maxCount = 1;
    for (final row in data) {
      final count = _asInt(row['count']);
      if (count > maxCount) maxCount = count;
    }
    final percentages = <double>[
      for (final row in data)
        (row['pct'] != null
                ? _asDouble(row['pct'])
                : _asInt(row['count']) / maxCount * 100)
            .clamp(0.0, 100.0)
            .toDouble(),
    ];
    final revision = Object.hashAll(percentages);

    return SizedBox(
      width: double.infinity,
      height: height,
      child: RepaintBoundary(
        child: CustomPaint(
          painter: _RetentionPainter(
            percentages: percentages,
            revision: revision,
            color: color,
          ),
        ),
      ),
    );
  }
}

class _RetentionPainter extends CustomPainter {
  final List<double> percentages;
  final int revision;
  final Color color;

  const _RetentionPainter({
    required this.percentages,
    required this.revision,
    required this.color,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (percentages.isEmpty) return;
    const left = 6.0;
    const right = 6.0;
    const top = 22.0;
    const bottom = 20.0;
    final plotWidth = math.max(1.0, size.width - left - right);
    final plotHeight = math.max(1.0, size.height - top - bottom);
    final baseline = size.height - bottom;

    final gridPaint = Paint()
      ..color = XhareColors.darkBorder
      ..strokeWidth = 1;
    for (var i = 0; i <= 2; i++) {
      final y = baseline - plotHeight * i / 2;
      canvas.drawLine(
        Offset(left, y),
        Offset(size.width - right, y),
        gridPaint,
      );
    }

    final points = <Offset>[];
    for (var i = 0; i < percentages.length; i++) {
      final x = percentages.length == 1
          ? left + plotWidth / 2
          : left + plotWidth * i / (percentages.length - 1);
      final y = baseline - (percentages[i] / 100) * plotHeight;
      points.add(Offset(x, y));
    }

    final path = _monotoneCubicPath(points);
    final areaPath = Path.from(path)
      ..lineTo(points.last.dx, baseline)
      ..lineTo(points.first.dx, baseline)
      ..close();
    final areaPaint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [color.withValues(alpha: 0.26), color.withValues(alpha: 0.01)],
      ).createShader(Rect.fromLTRB(left, top, size.width - right, baseline));
    canvas.drawPath(areaPath, areaPaint);

    final strokePaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..shader = LinearGradient(colors: [color, color.withValues(alpha: 0.7)])
          .createShader(Rect.fromLTRB(left, top, size.width - right, baseline));
    canvas.drawPath(path, strokePaint);

    for (var i = 0; i < points.length; i++) {
      final point = points[i];
      canvas.drawCircle(
        point,
        7,
        Paint()..color = color.withValues(alpha: 0.18),
      );
      canvas.drawCircle(point, 3.2, Paint()..color = color);
      canvas.drawCircle(point, 1.3, Paint()..color = XhareColors.darkSurface1);
      final value = _buildText(
        '${percentages[i].round()}%',
        const TextStyle(
          fontSize: 10.5,
          fontWeight: FontWeight.w900,
          color: Colors.white,
        ),
      );
      value.paint(
        canvas,
        Offset(
          (point.dx - value.width / 2).clamp(0.0, size.width - value.width),
          math.max(0.0, point.dy - value.height - 8),
        ),
      );
      final tick = _buildText(
        '${i * 25}%',
        const TextStyle(
          fontSize: 8.5,
          fontWeight: FontWeight.w600,
          color: XhareColors.darkTextMuted,
        ),
      );
      tick.paint(
        canvas,
        Offset(
          (point.dx - tick.width / 2).clamp(0.0, size.width - tick.width),
          baseline + 6,
        ),
      );
    }
  }

  @override
  bool shouldRepaint(covariant _RetentionPainter oldDelegate) {
    return oldDelegate.revision != revision || oldDelegate.color != color;
  }
} // ---------------------------------------------------------------------------
// XHorizontalBars
// ---------------------------------------------------------------------------

/// Animated label/value rows with 6px bars scaled against the series max.
class XHorizontalBars extends StatelessWidget {
  final List<Map<String, dynamic>> data;
  final String labelKey;
  final String valueKey;
  final Color color;
  final int? maxRows;
  final String emptyMessage;
  const XHorizontalBars({
    super.key,
    required this.data,
    this.labelKey = 'label',
    this.valueKey = 'count',
    this.color = XhareColors.primary,
    this.maxRows,
    this.emptyMessage = 'No breakdown data yet.',
  });

  @override
  Widget build(BuildContext context) {
    if (data.isEmpty) return _ChartEmpty(message: emptyMessage);

    final rows = maxRows == null ? data : data.take(maxRows!).toList();
    var max = 1;
    for (final row in rows) {
      final value = _asInt(row[valueKey]);
      if (value > max) max = value;
    }

    return Column(
      children: [
        for (var i = 0; i < rows.length; i++)
          Padding(
            padding: EdgeInsets.only(bottom: i == rows.length - 1 ? 0 : 9),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        _asStr(rows[i][labelKey]).isEmpty
                            ? 'Unknown'
                            : _asStr(rows[i][labelKey]),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      _compactNumber(_asInt(rows[i][valueKey]).toDouble()),
                      style: const TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w800,
                        color: XhareColors.darkTextMuted,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 5),
                _AnimatedBar(
                  key: ValueKey<String>(
                    '${_asStr(rows[i][labelKey])}-${_asInt(rows[i][valueKey])}',
                  ),
                  ratio: (_asInt(rows[i][valueKey]) / max)
                      .clamp(0.0, 1.0)
                      .toDouble(),
                  color: color,
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _AnimatedBar extends StatelessWidget {
  final double ratio;
  final Color color;
  const _AnimatedBar({super.key, required this.ratio, required this.color});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 6,
      child: LayoutBuilder(
        builder: (context, constraints) {
          return ClipRRect(
            borderRadius: BorderRadius.circular(3),
            child: Stack(
              children: [
                Container(
                  width: double.infinity,
                  height: 6,
                  color: Colors.white.withValues(alpha: 0.08),
                ),
                TweenAnimationBuilder<double>(
                  tween: Tween<double>(begin: 0, end: ratio),
                  duration: const Duration(milliseconds: 520),
                  curve: Curves.easeOutCubic,
                  builder: (context, animated, child) {
                    return Container(
                      width: constraints.maxWidth * animated,
                      height: 6,
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: [color.withValues(alpha: 0.75), color],
                        ),
                        borderRadius: BorderRadius.circular(3),
                      ),
                    );
                  },
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// XSparkline
// ---------------------------------------------------------------------------

/// Compact inline sparkline for secondary metrics.
class XSparkline extends StatelessWidget {
  final List<double> values;
  final Color color;
  final double height;
  const XSparkline({
    super.key,
    required this.values,
    this.color = XhareColors.accent,
    this.height = 34,
  });

  @override
  Widget build(BuildContext context) {
    if (values.isEmpty) return SizedBox(height: height);
    return SizedBox(
      width: double.infinity,
      height: height,
      child: RepaintBoundary(
        child: CustomPaint(
          painter: _SparklinePainter(
            values: List<double>.unmodifiable(values),
            revision: Object.hashAll(values),
            color: color,
          ),
        ),
      ),
    );
  }
}

class _SparklinePainter extends CustomPainter {
  final List<double> values;
  final int revision;
  final Color color;
  const _SparklinePainter({
    required this.values,
    required this.revision,
    required this.color,
  });

  @override
  void paint(Canvas canvas, Size size) {
    if (values.isEmpty) return;
    var min = values.first;
    var max = values.first;
    for (final value in values) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
    final range = math.max(0.0001, max - min);
    final points = <Offset>[
      for (var i = 0; i < values.length; i++)
        Offset(
          values.length == 1
              ? size.width / 2
              : size.width * i / (values.length - 1),
          size.height - ((values[i] - min) / range) * size.height,
        ),
    ];
    final path = _monotoneCubicPath(points);
    if (points.length > 1) {
      final area = Path.from(path)
        ..lineTo(points.last.dx, size.height)
        ..lineTo(points.first.dx, size.height)
        ..close();
      canvas.drawPath(
        area,
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [color.withValues(alpha: 0.22), color.withValues(alpha: 0)],
          ).createShader(Offset.zero & size),
      );
    }
    canvas.drawPath(
      path,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.7
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..color = color,
    );
  }

  @override
  bool shouldRepaint(covariant _SparklinePainter oldDelegate) {
    return oldDelegate.revision != revision || oldDelegate.color != color;
  }
}
