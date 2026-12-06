import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/theme/xhare_icons.dart';
import '../core/theme/xhare_theme.dart';
import '../services/xhare_repository.dart';

/// Shared replay bus so any screen (e.g. Profile menu) can re-open the Spotlight Guide.
final ValueNotifier<int> xhareOnboardingReplayTick = ValueNotifier<int>(0);

void triggerXhareOnboardingTour() {
  xhareOnboardingReplayTick.value += 1;
}

class XhareTourStep {
  final String id;
  final GlobalKey targetKey;
  final IconData icon;
  final String area;
  final String message;
  final bool preferAbove;

  const XhareTourStep({
    required this.id,
    required this.targetKey,
    required this.icon,
    required this.area,
    required this.message,
    this.preferAbove = true,
  });
}

/// First-time user spotlight + chat-bubble guide matching Web `OnboardingTour.tsx`.
/// Draws a dimmed backdrop with a glowing `#FE2C55` cutout ring around real UI targets
/// and persists seen status via `SharedPreferences` + `/api/v1/telemetry/onboarding-seen`.
class XhareOnboardingTourOverlay extends StatefulWidget {
  final List<XhareTourStep> steps;
  final VoidCallback onDismiss;

  const XhareOnboardingTourOverlay({
    super.key,
    required this.steps,
    required this.onDismiss,
  });

  static const String _prefsKey = 'xhare_tour_seen_v2';

  static String _deviceFingerprint(BuildContext context) {
    final mq = MediaQuery.of(context);
    final raw =
        '${defaultTargetPlatform.name}|${mq.size.width.round()}x${mq.size.height.round()}@${mq.devicePixelRatio.toStringAsFixed(1)}';
    var hash = 0;
    for (var i = 0; i < raw.length; i++) {
      hash = ((hash * 31) + raw.codeUnitAt(i)) & 0xFFFFFFFF;
    }
    return hash.toRadixString(16).padLeft(8, '0');
  }

  static Future<bool> shouldShow(BuildContext context) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(_prefsKey) == true) return false;
      if (!context.mounted) return false;
      final fp = _deviceFingerprint(context);
      final seenRemote = await XhareRepository.instance.fetchOnboardingStatus(fp);
      if (seenRemote) {
        await prefs.setBool(_prefsKey, true);
        return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  static Future<void> markSeen(BuildContext context) async {
    final fp = context.mounted ? _deviceFingerprint(context) : '';
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_prefsKey, true);
    } catch (_) {}
    if (fp.isNotEmpty) {
      unawaited(XhareRepository.instance.markOnboardingSeen(fp));
    }
  }

  @override
  State<XhareOnboardingTourOverlay> createState() =>
      _XhareOnboardingTourOverlayState();
}

class _XhareOnboardingTourOverlayState extends State<XhareOnboardingTourOverlay>
    with SingleTickerProviderStateMixin {
  int _index = 0;
  Rect? _targetRect;
  late final AnimationController _pulseCtrl;

  @override
  void initState() {
    super.initState();
    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..repeat(reverse: true);
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
  }

  @override
  void dispose() {
    _pulseCtrl.dispose();
    super.dispose();
  }

  void _measure() {
    if (!mounted || widget.steps.isEmpty) return;
    final step = widget.steps[_index];
    final ctx = step.targetKey.currentContext;
    final ro = ctx?.findRenderObject();
    if (ro is RenderBox && ro.hasSize && ro.attached) {
      final offset = ro.localToGlobal(Offset.zero);
      final raw = offset & ro.size;
      if (raw.width >= 4 && raw.height >= 4) {
        setState(() => _targetRect = raw.inflate(6));
        return;
      }
    }
    setState(() => _targetRect = null);
  }

  void _go(int next) {
    if (next < 0) return;
    if (next >= widget.steps.length) {
      _finish();
      return;
    }
    setState(() => _index = next);
    WidgetsBinding.instance.addPostFrameCallback((_) => _measure());
  }

  void _finish() {
    unawaited(XhareOnboardingTourOverlay.markSeen(context));
    widget.onDismiss();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.steps.isEmpty) return const SizedBox.shrink();
    final mq = MediaQuery.of(context);
    final screen = mq.size;
    final step = widget.steps[_index];
    final total = widget.steps.length;
    final isLast = _index == total - 1;
    final rect = _targetRect;

    final cardWidth = math.min(340.0, screen.width - 28.0);
    const estCardHeight = 205.0;
    final safeTop = mq.padding.top + 14.0;
    final safeBottom = screen.height - mq.padding.bottom - 14.0;

    double cardLeft = (screen.width - cardWidth) / 2;
    double cardTop = (screen.height - estCardHeight) / 2;
    bool placeAbove = step.preferAbove;

    if (rect != null) {
      cardLeft = (rect.center.dx - cardWidth / 2)
          .clamp(14.0, math.max(14.0, screen.width - cardWidth - 14.0));
      final spaceAbove = rect.top - safeTop;
      final spaceBelow = safeBottom - rect.bottom;
      if (step.preferAbove && spaceAbove >= estCardHeight + 16) {
        placeAbove = true;
      } else if (!step.preferAbove && spaceBelow >= estCardHeight + 16) {
        placeAbove = false;
      } else {
        placeAbove = spaceAbove >= spaceBelow;
      }
      cardTop = placeAbove
          ? (rect.top - estCardHeight - 16).clamp(safeTop, math.max(safeTop, safeBottom - estCardHeight))
          : (rect.bottom + 16).clamp(safeTop, math.max(safeTop, safeBottom - estCardHeight));
    }

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final cardBg = isDark
        ? const Color(0xF2121218)
        : const Color(0xFAFFFFFF);
    final cardBorder = isDark
        ? Colors.white.withValues(alpha: 0.14)
        : Colors.black.withValues(alpha: 0.10);
    final bubbleBg = isDark
        ? Colors.white.withValues(alpha: 0.06)
        : const Color(0xFFF3F4F6);
    final fg = isDark ? Colors.white : const Color(0xFF111827);
    final muted = isDark ? Colors.white70 : const Color(0xFF4B5563);

    return Material(
      type: MaterialType.transparency,
      child: Stack(
        fit: StackFit.expand,
        children: [
          // Dimmed backdrop with glowing rounded cutout ring
          GestureDetector(
            onTap: () => _go(_index + 1),
            behavior: HitTestBehavior.opaque,
            child: AnimatedBuilder(
              animation: _pulseCtrl,
              builder: (_, _) => CustomPaint(
                size: screen,
                painter: _SpotlightPainter(
                  targetRect: rect,
                  pulse: _pulseCtrl.value,
                ),
              ),
            ),
          ),

          // Clamped floating chat-bubble card
          AnimatedPositioned(
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            left: cardLeft,
            top: cardTop,
            width: cardWidth,
            child: Container(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
              decoration: BoxDecoration(
                color: cardBg,
                borderRadius: BorderRadius.circular(22),
                border: Border.all(color: cardBorder),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.42),
                    blurRadius: 28,
                    offset: const Offset(0, 12),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 30,
                        height: 30,
                        decoration: BoxDecoration(
                          color: XhareColors.primary.withValues(alpha: 0.16),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(step.icon, size: 15, color: XhareColors.primary),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Container(
                                  width: 7,
                                  height: 7,
                                  decoration: const BoxDecoration(
                                    color: Color(0xFF10B981),
                                    shape: BoxShape.circle,
                                  ),
                                ),
                                const SizedBox(width: 5),
                                Text(
                                  'XHARE Guide · ${_index + 1} / $total',
                                  style: TextStyle(
                                    fontSize: 10.5,
                                    fontWeight: FontWeight.w700,
                                    color: muted,
                                  ),
                                ),
                              ],
                            ),
                            Text(
                              step.area,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w900,
                                color: fg,
                              ),
                            ),
                          ],
                        ),
                      ),
                      InkWell(
                        onTap: _finish,
                        borderRadius: BorderRadius.circular(14),
                        child: Padding(
                          padding: const EdgeInsets.all(6),
                          child: Icon(XhareIcons.cross, size: 14, color: muted),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    decoration: BoxDecoration(
                      color: bubbleBg,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Text(
                      step.message,
                      style: TextStyle(
                        fontSize: 12.8,
                        height: 1.42,
                        fontWeight: FontWeight.w500,
                        color: fg,
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  // Progress dots
                  Row(
                    children: [
                      Row(
                        children: List.generate(
                          total,
                          (i) => AnimatedContainer(
                            duration: const Duration(milliseconds: 180),
                            margin: const EdgeInsets.only(right: 4),
                            height: 5,
                            width: i == _index ? 16 : 5,
                            decoration: BoxDecoration(
                              color: i == _index
                                  ? XhareColors.primary
                                  : muted.withValues(alpha: 0.35),
                              borderRadius: BorderRadius.circular(99),
                            ),
                          ),
                        ),
                      ),
                      const Spacer(),
                      TextButton(
                        onPressed: _index == 0 ? _finish : () => _go(_index - 1),
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        child: Text(
                          _index == 0 ? 'Skip' : 'Back',
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: muted,
                          ),
                        ),
                      ),
                      const SizedBox(width: 6),
                      FilledButton(
                        onPressed: () => _go(_index + 1),
                        style: FilledButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          shape: const StadiumBorder(),
                        ),
                        child: Text(
                          isLast ? 'Got it! ✓' : 'Next ›',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SpotlightPainter extends CustomPainter {
  final Rect? targetRect;
  final double pulse;

  const _SpotlightPainter({this.targetRect, required this.pulse});

  @override
  void paint(Canvas canvas, Size size) {
    final overlayPaint = Paint()
      ..color = Colors.black.withValues(alpha: 0.66)
      ..style = PaintingStyle.fill;

    final fullPath = Path()..addRect(Offset.zero & size);
    if (targetRect != null) {
      final radius = Radius.circular(
        math.min(28.0, math.min(targetRect!.width, targetRect!.height) / 2),
      );
      final cutout = RRect.fromRectAndRadius(targetRect!, radius);
      final combined = Path()
        ..fillType = PathFillType.evenOdd
        ..addPath(fullPath, Offset.zero)
        ..addRRect(cutout);
      canvas.drawPath(combined, overlayPaint);

      // Soft outer glow ring
      final glowPaint = Paint()
        ..color = XhareColors.primary.withValues(alpha: 0.25 + pulse * 0.22)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 6.0 + pulse * 3.0
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8);
      canvas.drawRRect(cutout.inflate(1.5), glowPaint);

      // Crisp `#FE2C55` 2px ring
      final ringPaint = Paint()
        ..color = XhareColors.primary
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.2;
      canvas.drawRRect(cutout, ringPaint);
    } else {
      canvas.drawPath(fullPath, overlayPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _SpotlightPainter oldDelegate) =>
      oldDelegate.targetRect != targetRect || oldDelegate.pulse != pulse;
}
