import 'dart:async';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_game_audio.dart';
import 'game_engines.dart';

class _PongSpark {
  double x;
  double y;
  double vx;
  double vy;
  Color color;
  int life;

  _PongSpark(this.x, this.y, this.vx, this.vy, this.color, this.life);
}

class XharePingPongDuel extends StatefulWidget {
  final bool isMultiplayer;
  final bool isHost;
  final bool started;
  final int level;
  final int myPlayerIndex;
  final List<String> playerNames;
  final Map<String, dynamic>? remoteState;
  final Map<String, dynamic>? roomActionSignal;
  final ValueChanged<Map<String, dynamic>>? onEmitAction;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  final GameStatePushCallback onPushState;

  const XharePingPongDuel({
    super.key,
    required this.isMultiplayer,
    required this.isHost,
    required this.started,
    required this.level,
    required this.myPlayerIndex,
    required this.playerNames,
    required this.remoteState,
    required this.roomActionSignal,
    required this.onEmitAction,
    required this.onScore,
    required this.onFinish,
    required this.onPushState,
  });

  @override
  State<XharePingPongDuel> createState() => _XharePingPongDuelState();
}

class _XharePingPongDuelState extends State<XharePingPongDuel> {
  static const double _topPadY = 0.095;
  static const double _botPadY = 0.905;
  static const double _halfPad = 0.132;
  static const double _ballRx = 0.024;
  static const double _ballRy = 0.020;

  final _rng = Random();
  final FocusNode _focusNode = FocusNode();
  Timer? _timer;
  DateTime _lastTick = DateTime.now();
  DateTime _lastPaddleEmit = DateTime.fromMillisecondsSinceEpoch(0);
  int _syncCounter = 0;

  double _bx = 0.5;
  double _by = 0.5;
  double _vx = 0.42;
  double _vy = 0.58;
  double _prevPlayerX = 0.5;
  double _playerX = 0.5;
  double _topX = 0.5;
  int _myScore = 0;
  int _oppScore = 0;
  bool _running = true;
  bool _finishReported = false;
  int _rally = 0;

  final List<Offset> _trail = [];
  final List<_PongSpark> _sparks = [];

  int get _targetScore {
    switch (widget.level.clamp(1, 5)) {
      case 1:
        return 5;
      case 2:
      case 3:
        return 7;
      case 4:
        return 9;
      default:
        return 11;
    }
  }

  double get _speedScale => 0.88 + (widget.level.clamp(1, 5) - 1) * 0.14;
  bool get _simulatesPhysics => !widget.isMultiplayer || widget.isHost;

  @override
  void initState() {
    super.initState();
    _initMatch();
  }

  @override
  void didUpdateWidget(covariant XharePingPongDuel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!widget.isMultiplayer && oldWidget.level != widget.level) {
      _initMatch();
      return;
    }
    if (widget.isMultiplayer && widget.started && !oldWidget.started) {
      _initMatch();
      return;
    }
    if (widget.isMultiplayer &&
        widget.isHost &&
        widget.roomActionSignal != null &&
        widget.roomActionSignal != oldWidget.roomActionSignal) {
      _handleGuestAction(widget.roomActionSignal!);
    }
    if (widget.isMultiplayer &&
        !widget.isHost &&
        widget.remoteState != null &&
        widget.remoteState != oldWidget.remoteState) {
      _applyRemoteState(widget.remoteState!);
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _focusNode.dispose();
    super.dispose();
  }

  void _initMatch() {
    _timer?.cancel();
    _myScore = 0;
    _oppScore = 0;
    _playerX = 0.5;
    _prevPlayerX = 0.5;
    _topX = 0.5;
    _rally = 0;
    _running = !widget.isMultiplayer || widget.started;
    _finishReported = false;
    _trail.clear();
    _sparks.clear();
    _resetBall(1);
    _lastTick = DateTime.now();

    if (widget.isMultiplayer && widget.isHost && widget.started) {
      _pushHostState(running: true);
    }
    if (_simulatesPhysics) {
      _timer = Timer.periodic(
        const Duration(milliseconds: 16),
        (_) => _step(),
      );
    }
    if (mounted) setState(() {});
  }

  void _resetBall(int dirY) {
    _bx = 0.5;
    _by = 0.5;
    final dirX = _rng.nextBool() ? 1.0 : -1.0;
    _vx = (0.34 + _rng.nextDouble() * 0.14) * dirX * _speedScale;
    _vy = 0.56 * dirY * _speedScale;
    _rally = 0;
    _trail.clear();
  }

  void _handleGuestAction(Map<String, dynamic> signal) {
    final action = signal['action'];
    if (action is! Map) return;
    if (action['type'] == 'pong:paddle' && action['x'] is num) {
      final rawX = (action['x'] as num).toDouble();
      final norm = rawX > 1.0 ? (rawX / 400.0) : rawX;
      // Guest sits at bottom on their screen; mirror horizontally onto host's top!
      _topX = (1.0 - norm).clamp(_halfPad, 1.0 - _halfPad);
    }
  }

  void _applyRemoteState(Map<String, dynamic> rs) {
    if (widget.isHost || !mounted) return;
    double normX(dynamic v, double fallback) {
      if (v is! num) return fallback;
      final d = v.toDouble();
      return (d > 1.0 ? d / 400.0 : d).clamp(0.0, 1.0);
    }

    double normY(dynamic v, double fallback) {
      if (v is! num) return fallback;
      final d = v.toDouble();
      return (d > 1.0 ? d / 480.0 : d).clamp(0.0, 1.0);
    }

    final hostBx = normX(rs['bx'], 0.5);
    final hostBy = normY(rs['by'], 0.5);
    final hostP0x = normX(rs['p0x'], 0.5);
    final s0 = (rs['s0'] as num?)?.toInt() ?? 0;
    final s1 = (rs['s1'] as num?)?.toInt() ?? 0;
    final running = rs['running'] != false;
    final goal = (rs['goal'] as num?)?.toInt() ?? _targetScore;

    setState(() {
      // Flip 180° for Guest perspective
      _bx = 1.0 - hostBx;
      _by = 1.0 - hostBy;
      _topX = (1.0 - hostP0x).clamp(_halfPad, 1.0 - _halfPad);
      _myScore = s1;
      _oppScore = s0;
      _running = running;
      _trail.add(Offset(_bx, _by));
      if (_trail.length > 8) _trail.removeAt(0);
    });

    if (!running && !_finishReported && (s0 >= goal || s1 >= goal)) {
      _finishReported = true;
      final won = _myScore > _oppScore;
      final finalScore = _myScore * 60 + (won ? 180 : 0);
      widget.onScore(finalScore);
      widget.onFinish(finalScore, won);
    } else if (running) {
      _finishReported = false;
    }
  }

  void _spawnImpactSparks(double x, double y, Color color) {
    for (int i = 0; i < 10; i++) {
      final angle = _rng.nextDouble() * pi * 2;
      final spd = 0.008 + _rng.nextDouble() * 0.016;
      _sparks.add(
        _PongSpark(x, y, cos(angle) * spd, sin(angle) * spd, color, 16),
      );
    }
  }

  void _pushHostState({required bool running, String? winnerText}) {
    if (!widget.isMultiplayer || !widget.isHost) return;
    widget.onPushState({
      'state': {
        'bx': _bx * 400.0,
        'by': _by * 480.0,
        'p0x': _playerX * 400.0,
        'p1x': (1.0 - _topX) * 400.0,
        's0': _myScore,
        's1': _oppScore,
        'goal': _targetScore,
        'running': running,
      },
      'status': running ? 'PLAYING' : 'FINISHED',
      'winnerText': winnerText,
    });
  }

  void _step() {
    if (!mounted || !_running || !_simulatesPhysics) return;
    if (widget.isMultiplayer && !widget.started) return;

    final now = DateTime.now();
    final rawDt = now.difference(_lastTick).inMicroseconds / 1e6;
    _lastTick = now;
    final dt = rawDt.clamp(0.004, 0.032);

    // Move Solo AI smoothly ONLY when NOT multiplayer!
    if (!widget.isMultiplayer) {
      final aiSpeed = (0.38 + widget.level * 0.14) * dt;
      final targetX = _vy < 0 ? _bx : 0.5;
      final diff = targetX - _topX;
      if (diff.abs() > 0.01) {
        _topX = (_topX + diff.sign * min(aiSpeed, diff.abs())).clamp(
          _halfPad,
          1.0 - _halfPad,
        );
      }
    }

    final playerPaddleVel = (_playerX - _prevPlayerX).clamp(-0.08, 0.08);
    _prevPlayerX = _playerX;

    // 3-Substep Continuous Collision Detection (eliminates ball tunneling / edge misses!)
    const int substeps = 3;
    final subDt = dt / substeps;
    final hitMargin = _halfPad + _ballRx * 1.2;

    for (int s = 0; s < substeps; s++) {
      final prevY = _by;
      _bx += _vx * subDt;
      _by += _vy * subDt;

      // Side walls
      if (_bx <= _ballRx) {
        _bx = _ballRx;
        _vx = _vx.abs();
        XhareGameAudio.playBounce().ignore();
        _spawnImpactSparks(_bx, _by, const Color(0xFF25F4EE));
      } else if (_bx >= 1.0 - _ballRx) {
        _bx = 1.0 - _ballRx;
        _vx = -_vx.abs();
        XhareGameAudio.playBounce().ignore();
        _spawnImpactSparks(_bx, _by, const Color(0xFF25F4EE));
      }

      // Bottom paddle continuous swept check
      if (_vy > 0 &&
          prevY + _ballRy <= _botPadY + 0.025 &&
          _by + _ballRy >= _botPadY - 0.004 &&
          (_bx - _playerX).abs() <= hitMargin) {
        _by = _botPadY - _ballRy - 0.002;
        final offset = ((_bx - _playerX) / hitMargin).clamp(-1.0, 1.0);
        final nextSpeedY = min(1.35 * _speedScale, _vy.abs() * 1.03 + 0.012);
        _vy = -nextSpeedY;
        _vx = (offset * 0.78 * _speedScale + playerPaddleVel * 3.0)
            .clamp(-1.05 * _speedScale, 1.05 * _speedScale);
        _rally++;
        XhareGameAudio.playBounce().ignore();
        _spawnImpactSparks(_bx, _botPadY, XhareColors.primary);
      }

      // Top paddle continuous swept check
      if (_vy < 0 &&
          prevY - _ballRy >= _topPadY - 0.025 &&
          _by - _ballRy <= _topPadY + 0.004 &&
          (_bx - _topX).abs() <= hitMargin) {
        _by = _topPadY + _ballRy + 0.002;
        final offset = ((_bx - _topX) / hitMargin).clamp(-1.0, 1.0);
        final nextSpeedY = min(1.35 * _speedScale, _vy.abs() * 1.03 + 0.012);
        _vy = nextSpeedY;
        _vx = (offset * 0.78 * _speedScale)
            .clamp(-1.05 * _speedScale, 1.05 * _speedScale);
        _rally++;
        XhareGameAudio.playBounce().ignore();
        _spawnImpactSparks(_bx, _topPadY, const Color(0xFF25F4EE));
      }

      // Goal scoring checks
      if (_by < -0.02) {
        _myScore++;
        XhareGameAudio.playPoint().ignore();
        widget.onScore(_myScore * 60 + _rally * 5);
        _spawnImpactSparks(_bx, 0.02, XhareColors.success);
        if (_myScore >= _targetScore) {
          _running = false;
          if (!_finishReported) {
            _finishReported = true;
            final pts = _myScore * 60 + 180;
            _pushHostState(
              running: false,
              winnerText: 'Player 1 Won $_myScore-$_oppScore',
            );
            widget.onFinish(pts, true);
          }
        } else {
          _resetBall(1);
        }
        break;
      } else if (_by > 1.02) {
        _oppScore++;
        XhareGameAudio.playCrash().ignore();
        _spawnImpactSparks(_bx, 0.98, XhareColors.danger);
        if (_oppScore >= _targetScore) {
          _running = false;
          if (!_finishReported) {
            _finishReported = true;
            final pts = _myScore * 60;
            _pushHostState(
              running: false,
              winnerText: 'Opponent Won $_oppScore-$_myScore',
            );
            widget.onFinish(pts, false);
          }
        } else {
          _resetBall(-1);
        }
        break;
      }
    }

    // Update trail & sparks
    _trail.add(Offset(_bx, _by));
    if (_trail.length > 9) _trail.removeAt(0);
    for (int i = _sparks.length - 1; i >= 0; i--) {
      _sparks[i].x += _sparks[i].vx;
      _sparks[i].y += _sparks[i].vy;
      _sparks[i].life--;
      if (_sparks[i].life <= 0) _sparks.removeAt(i);
    }

    _syncCounter++;
    if (widget.isMultiplayer && widget.isHost && _syncCounter % 2 == 0) {
      _pushHostState(running: _running);
    }

    setState(() {});
  }

  void _setPlayerX(double nextFrac) {
    final clamped = nextFrac.clamp(_halfPad, 1.0 - _halfPad);
    if ((clamped - _playerX).abs() < 0.001) return;
    setState(() => _playerX = clamped);
    if (widget.isMultiplayer && !widget.isHost && widget.started) {
      final now = DateTime.now();
      if (now.difference(_lastPaddleEmit).inMilliseconds >= 20) {
        _lastPaddleEmit = now;
        widget.onEmitAction?.call({'type': 'pong:paddle', 'x': clamped * 400.0});
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p0Name = widget.playerNames.isNotEmpty
        ? widget.playerNames.first.split(' ').first
        : 'You';
    final p1Name = widget.isMultiplayer
        ? (widget.playerNames.length > 1
              ? widget.playerNames[1].split(' ').first
              : 'Rival')
        : 'AI Lv.${widget.level}';

    return Column(
      children: [
        // Scoreboard
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            _PongScorePill(
              label: widget.isHost || !widget.isMultiplayer ? p0Name : p1Name,
              score: _myScore,
              color: XhareColors.primary,
            ),
            Column(
              children: [
                Text(
                  'First to $_targetScore',
                  style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: Colors.white70,
                  ),
                ),
                if (_rally >= 3)
                  Text(
                    '🔥 ${_rally}x Rally',
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFFFDE047),
                    ),
                  ),
              ],
            ),
            _PongScorePill(
              label: widget.isHost || !widget.isMultiplayer ? p1Name : p0Name,
              score: _oppScore,
              color: const Color(0xFF25F4EE),
            ),
          ],
        ),

        const SizedBox(height: 8),

        // Court Canvas with direct horizontal touch capture (never drops!)
        KeyboardListener(
          focusNode: _focusNode,
          onKeyEvent: (ev) {
            if (ev is KeyDownEvent || ev is KeyRepeatEvent) {
              if (ev.logicalKey == LogicalKeyboardKey.arrowLeft ||
                  ev.logicalKey == LogicalKeyboardKey.keyA) {
                _setPlayerX(_playerX - 0.06);
              } else if (ev.logicalKey == LogicalKeyboardKey.arrowRight ||
                  ev.logicalKey == LogicalKeyboardKey.keyD) {
                _setPlayerX(_playerX + 0.06);
              }
            }
          },
          child: LayoutBuilder(
            builder: (context, constraints) {
              final w = constraints.maxWidth;
              return GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTapDown: (d) {
                  _focusNode.requestFocus();
                  _setPlayerX(d.localPosition.dx / w);
                },
                onHorizontalDragStart: (d) =>
                    _setPlayerX(d.localPosition.dx / w),
                onHorizontalDragUpdate: (d) =>
                    _setPlayerX(d.localPosition.dx / w),
                child: Container(
                  width: w,
                  height: 410,
                  decoration: BoxDecoration(
                    color: const Color(0xFF070914),
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(
                      color: const Color(0xFF25F4EE).withValues(alpha: 0.35),
                      width: 1.5,
                    ),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: CustomPaint(
                    painter: _PongDuelPainter(
                      bx: _bx,
                      by: _by,
                      playerX: _playerX,
                      topX: _topX,
                      halfPad: _halfPad,
                      topPadY: _topPadY,
                      botPadY: _botPadY,
                      trail: _trail,
                      sparks: _sparks,
                    ),
                  ),
                ),
              );
            },
          ),
        ),

        const SizedBox(height: 10),

        // Dedicated Wide Thumb Slider Track for Zero-Lag Mobile Control
        LayoutBuilder(
          builder: (context, constraints) {
            final trackW = constraints.maxWidth;
            return GestureDetector(
              behavior: HitTestBehavior.opaque,
              onHorizontalDragDown: (d) =>
                  _setPlayerX(d.localPosition.dx / trackW),
              onHorizontalDragUpdate: (d) =>
                  _setPlayerX(d.localPosition.dx / trackW),
              onTapDown: (d) => _setPlayerX(d.localPosition.dx / trackW),
              child: Container(
                height: 46,
                decoration: BoxDecoration(
                  color: const Color(0xFF141520),
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: Colors.white24),
                ),
                padding: const EdgeInsets.symmetric(horizontal: 10),
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    const Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '◀ SLIDE PADDLE',
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                            color: Colors.white38,
                          ),
                        ),
                        Text(
                          'SLIDE PADDLE ▶',
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                            color: Colors.white38,
                          ),
                        ),
                      ],
                    ),
                    Align(
                      alignment: Alignment((_playerX * 2.0 - 1.0).clamp(-1.0, 1.0), 0),
                      child: Container(
                        width: 84,
                        height: 30,
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [XhareColors.primary, Color(0xFFFF6B8A)],
                          ),
                          borderRadius: BorderRadius.circular(18),
                          boxShadow: [
                            BoxShadow(
                              color: XhareColors.primary.withValues(alpha: 0.5),
                              blurRadius: 10,
                            ),
                          ],
                        ),
                        child: const Center(
                          child: Icon(
                            Icons.drag_handle_rounded,
                            color: Colors.white,
                            size: 18,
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
      ],
    );
  }
}

class _PongScorePill extends StatelessWidget {
  final String label;
  final int score;
  final Color color;

  const _PongScorePill({
    required this.label,
    required this.score,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withValues(alpha: 0.45)),
      ),
      child: Text(
        '$label: $score',
        style: TextStyle(
          color: color,
          fontSize: 12.5,
          fontWeight: FontWeight.w900,
        ),
      ),
    );
  }
}

class _PongDuelPainter extends CustomPainter {
  final double bx;
  final double by;
  final double playerX;
  final double topX;
  final double halfPad;
  final double topPadY;
  final double botPadY;
  final List<Offset> trail;
  final List<_PongSpark> sparks;

  const _PongDuelPainter({
    required this.bx,
    required this.by,
    required this.playerX,
    required this.topX,
    required this.halfPad,
    required this.topPadY,
    required this.botPadY,
    required this.trail,
    required this.sparks,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    // Dashed mid-court line & center circle
    final midPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.14)
      ..strokeWidth = 2;
    for (double x = 8; x < w - 8; x += 18) {
      canvas.drawLine(Offset(x, h / 2), Offset(x + 9, h / 2), midPaint);
    }
    canvas.drawCircle(
      Offset(w / 2, h / 2),
      34,
      Paint()
        ..color = Colors.white.withValues(alpha: 0.08)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.5,
    );

    // Ball motion trail
    for (int i = 0; i < trail.length; i++) {
      final frac = (i + 1) / (trail.length + 1);
      final pt = trail[i];
      canvas.drawCircle(
        Offset(pt.dx * w, pt.dy * h),
        5.0 + frac * 4.0,
        Paint()..color = const Color(0xFF25F4EE).withValues(alpha: frac * 0.28),
      );
    }

    // Impact sparks
    for (final sp in sparks) {
      canvas.drawCircle(
        Offset(sp.x * w, sp.y * h),
        2.5,
        Paint()..color = sp.color.withValues(alpha: (sp.life / 16).clamp(0.0, 1.0)),
      );
    }

    // Top paddle (Rival / AI)
    final padW = halfPad * 2 * w;
    final topRect = RRect.fromRectAndRadius(
      Rect.fromCenter(center: Offset(topX * w, topPadY * h), width: padW, height: 14),
      const Radius.circular(7),
    );
    canvas.drawRRect(
      topRect,
      Paint()..color = const Color(0xFF25F4EE),
    );

    // Bottom paddle (Player)
    final botRect = RRect.fromRectAndRadius(
      Rect.fromCenter(center: Offset(playerX * w, botPadY * h), width: padW, height: 14),
      const Radius.circular(7),
    );
    canvas.drawRRect(
      botRect,
      Paint()..color = XhareColors.primary,
    );

    // Glowing ball
    final ballCenter = Offset(bx * w, by * h);
    canvas.drawCircle(
      ballCenter,
      14,
      Paint()..color = Colors.white.withValues(alpha: 0.22),
    );
    canvas.drawCircle(ballCenter, 9, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(covariant _PongDuelPainter oldDelegate) => true;
}
