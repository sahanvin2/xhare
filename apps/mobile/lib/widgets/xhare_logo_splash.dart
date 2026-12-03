import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

/// Clean cold-launch splash screen displaying XHARE's official black X mark
/// on a crisp white canvas, gently settling into view and fading out in ~480ms.
class XhareSplashOverlay extends StatefulWidget {
  final Widget child;
  const XhareSplashOverlay({super.key, required this.child});

  @override
  State<XhareSplashOverlay> createState() => _XhareSplashOverlayState();
}

class _XhareSplashOverlayState extends State<XhareSplashOverlay>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;
  bool _done = kIsWeb;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 480),
    );
    if (!kIsWeb) {
      _ctrl.forward().whenComplete(() {
        if (mounted) setState(() => _done = true);
      });
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_done) return widget.child;
    return Stack(
      fit: StackFit.expand,
      children: [
        widget.child,
        IgnorePointer(
          child: AnimatedBuilder(
            animation: _ctrl,
            builder: (_, _) {
              final t = _ctrl.value;
              final fade = t < 0.7
                  ? 1.0
                  : (1.0 - ((t - 0.7) / 0.3)).clamp(0.0, 1.0);
              final scale = 0.94 + 0.06 * Curves.easeOutCubic.transform((t.clamp(0.0, 0.7)) / 0.7);
              return Opacity(
                opacity: fade,
                child: ColoredBox(
                  color: Colors.white,
                  child: Center(
                    child: Transform.scale(
                      scale: scale,
                      child: Image.asset(
                        'assets/images/logo.png',
                        width: 168,
                        height: 168,
                        fit: BoxFit.contain,
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
