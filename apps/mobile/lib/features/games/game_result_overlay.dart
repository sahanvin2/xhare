import 'dart:math' as math;
import 'dart:ui';

import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_game_audio.dart';

class ArcadeRankTier {
  final String id;
  final String name;
  final int minPts;
  final int minWins;
  final Color badgeColor;
  final String skinId;

  const ArcadeRankTier({
    required this.id,
    required this.name,
    required this.minPts,
    required this.minWins,
    required this.badgeColor,
    required this.skinId,
  });
}

class ArcadeSnakeSkin {
  final String id;
  final String name;
  final String requiredRank;
  final Color headColor;
  final Color bodyColor;
  final Color glowColor;
  final bool isRainbow;

  const ArcadeSnakeSkin({
    required this.id,
    required this.name,
    required this.requiredRank,
    required this.headColor,
    required this.bodyColor,
    required this.glowColor,
    this.isRainbow = false,
  });
}

class ArcadeLevelMeta {
  final int level;
  final String label;
  final String subtitle;

  const ArcadeLevelMeta({
    required this.level,
    required this.label,
    required this.subtitle,
  });
}

const List<ArcadeRankTier> kArcadeRanks = [
  ArcadeRankTier(
    id: 'bronze',
    name: 'Bronze Rookie',
    minPts: 0,
    minWins: 0,
    badgeColor: Color(0xFFCD7F32),
    skinId: 'emerald',
  ),
  ArcadeRankTier(
    id: 'silver',
    name: 'Silver Challenger',
    minPts: 150,
    minWins: 1,
    badgeColor: Color(0xFFE2E8F0),
    skinId: 'crimson',
  ),
  ArcadeRankTier(
    id: 'gold',
    name: 'Gold Striker',
    minPts: 500,
    minWins: 3,
    badgeColor: Color(0xFFFBBF24),
    skinId: 'gold',
  ),
  ArcadeRankTier(
    id: 'platinum',
    name: 'Platinum Viper',
    minPts: 1200,
    minWins: 6,
    badgeColor: Color(0xFF25F4EE),
    skinId: 'cyan',
  ),
  ArcadeRankTier(
    id: 'diamond',
    name: 'Diamond Master',
    minPts: 2500,
    minWins: 10,
    badgeColor: Color(0xFFA855F7),
    skinId: 'amethyst',
  ),
  ArcadeRankTier(
    id: 'grandmaster',
    name: 'Grandmaster Legend',
    minPts: 5000,
    minWins: 18,
    badgeColor: Color(0xFFFE2C55),
    skinId: 'mythic',
  ),
];

const List<ArcadeSnakeSkin> kSnakeSkins = [
  ArcadeSnakeSkin(
    id: 'emerald',
    name: 'Neon Emerald',
    requiredRank: 'Bronze Rookie (Starter)',
    headColor: Color(0xFF25F4EE),
    bodyColor: Color(0xFF10B981),
    glowColor: Color(0xFF10B981),
  ),
  ArcadeSnakeSkin(
    id: 'crimson',
    name: 'Cyber Crimson',
    requiredRank: 'Silver Challenger (150+ pts or 1 win)',
    headColor: Color(0xFFFDE047),
    bodyColor: Color(0xFFFE2C55),
    glowColor: Color(0xFFFE2C55),
  ),
  ArcadeSnakeSkin(
    id: 'gold',
    name: 'Solar Gold',
    requiredRank: 'Gold Striker (500+ pts or 3 wins)',
    headColor: Colors.white,
    bodyColor: Color(0xFFF59E0B),
    glowColor: Color(0xFFFBBF24),
  ),
  ArcadeSnakeSkin(
    id: 'cyan',
    name: 'Arctic Cyan',
    requiredRank: 'Platinum Viper (1,200+ pts or 6 wins)',
    headColor: Colors.white,
    bodyColor: Color(0xFF38BDF8),
    glowColor: Color(0xFF25F4EE),
  ),
  ArcadeSnakeSkin(
    id: 'amethyst',
    name: 'Royal Amethyst',
    requiredRank: 'Diamond Master (2,500+ pts or 10 wins)',
    headColor: Color(0xFFF472B6),
    bodyColor: Color(0xFFA855F7),
    glowColor: Color(0xFFA855F7),
  ),
  ArcadeSnakeSkin(
    id: 'mythic',
    name: 'Prismatic Mythic',
    requiredRank: 'Grandmaster Legend (5,000+ pts or 18 wins)',
    headColor: Colors.white,
    bodyColor: Color(0xFFFE2C55),
    glowColor: Color(0xFFFDE047),
    isRainbow: true,
  ),
];

const Map<String, List<ArcadeLevelMeta>> kGameLevels = {
  'ludo': [
    ArcadeLevelMeta(level: 1, label: 'Lv.1 Casual', subtitle: 'Balanced rolls'),
    ArcadeLevelMeta(level: 2, label: 'Lv.2 Blitz', subtitle: 'Aggressive bots'),
    ArcadeLevelMeta(
      level: 3,
      label: 'Lv.3 Tactician',
      subtitle: 'Safe-zone hunter bots',
    ),
    ArcadeLevelMeta(level: 4, label: 'Lv.4 Pro', subtitle: 'Smart capture AI'),
    ArcadeLevelMeta(
      level: 5,
      label: 'Lv.5 Royale',
      subtitle: 'Grandmaster bots',
    ),
  ],
  'connect4': [
    ArcadeLevelMeta(level: 1, label: 'Lv.1 Casual', subtitle: 'Depth 1 AI'),
    ArcadeLevelMeta(level: 2, label: 'Lv.2 Club', subtitle: 'Depth 2 AI'),
    ArcadeLevelMeta(level: 3, label: 'Lv.3 Tactical', subtitle: 'Depth 3 AI'),
    ArcadeLevelMeta(level: 4, label: 'Lv.4 Master', subtitle: 'Depth 4 AI'),
    ArcadeLevelMeta(
      level: 5,
      label: 'Lv.5 Genius',
      subtitle: 'Depth 5 Minimax',
    ),
  ],
  'tictactoe': [
    ArcadeLevelMeta(
      level: 1,
      label: 'Lv.1 Novice',
      subtitle: '3x3 Friendly AI',
    ),
    ArcadeLevelMeta(
      level: 2,
      label: 'Lv.2 Smart',
      subtitle: '3x3 Block & Fork',
    ),
    ArcadeLevelMeta(
      level: 3,
      label: 'Lv.3 Unbeatable',
      subtitle: '3x3 Perfect AI',
    ),
    ArcadeLevelMeta(
      level: 4,
      label: 'Lv.4 Blitz 5x5',
      subtitle: '5x5 · 4-in-row',
    ),
    ArcadeLevelMeta(
      level: 5,
      label: 'Lv.5 Master 5x5',
      subtitle: '5x5 Tactical AI',
    ),
  ],
  'snake': [
    ArcadeLevelMeta(level: 1, label: 'Lv.1 Classic', subtitle: 'Open Neon Arena'),
    ArcadeLevelMeta(
      level: 2,
      label: 'Lv.2 Pillars',
      subtitle: 'Center Barriers',
    ),
    ArcadeLevelMeta(level: 3, label: 'Lv.3 Gates', subtitle: 'Cross Dividers'),
    ArcadeLevelMeta(level: 4, label: 'Lv.4 Vault', subtitle: 'Quad Obstacles'),
    ArcadeLevelMeta(
      level: 5,
      label: 'Lv.5 Turbo',
      subtitle: 'Fast Neon Matrix',
    ),
  ],
  '2048': [
    ArcadeLevelMeta(level: 1, label: 'Lv.1 Sprint', subtitle: 'Goal: 256 Tile'),
    ArcadeLevelMeta(
      level: 2,
      label: 'Lv.2 Builder',
      subtitle: 'Goal: 512 Tile',
    ),
    ArcadeLevelMeta(
      level: 3,
      label: 'Lv.3 Classic',
      subtitle: 'Goal: 1024 Tile',
    ),
    ArcadeLevelMeta(
      level: 4,
      label: 'Lv.4 2048 Pro',
      subtitle: 'Goal: 2048 Tile',
    ),
    ArcadeLevelMeta(
      level: 5,
      label: 'Lv.5 4096 God',
      subtitle: 'Goal: 4096 Tile',
    ),
  ],
  'pong': [
    ArcadeLevelMeta(
      level: 1,
      label: 'Lv.1 Warmup',
      subtitle: 'First to 5 · Calm',
    ),
    ArcadeLevelMeta(
      level: 2,
      label: 'Lv.2 Rally',
      subtitle: 'First to 7 · Standard',
    ),
    ArcadeLevelMeta(
      level: 3,
      label: 'Lv.3 Spin',
      subtitle: 'First to 7 · Fast Spin',
    ),
    ArcadeLevelMeta(
      level: 4,
      label: 'Lv.4 Turbo',
      subtitle: 'First to 9 · High Speed',
    ),
    ArcadeLevelMeta(
      level: 5,
      label: 'Lv.5 Hyper',
      subtitle: 'First to 11 · Master AI',
    ),
  ],
  'memory': [
    ArcadeLevelMeta(
      level: 1,
      label: 'Lv.1 Warmup',
      subtitle: '3x4 · 6 Pairs',
    ),
    ArcadeLevelMeta(
      level: 2,
      label: 'Lv.2 Standard',
      subtitle: '4x4 · 8 Pairs',
    ),
    ArcadeLevelMeta(
      level: 3,
      label: 'Lv.3 Extended',
      subtitle: '4x5 · 10 Pairs',
    ),
    ArcadeLevelMeta(
      level: 4,
      label: 'Lv.4 Pro Deck',
      subtitle: '4x6 · 12 Pairs',
    ),
    ArcadeLevelMeta(
      level: 5,
      label: 'Lv.5 Legend',
      subtitle: '4x5 · Fast Peek',
    ),
  ],
  'checkers': [
    ArcadeLevelMeta(level: 1, label: 'Lv.1 Casual', subtitle: 'Light tactics'),
    ArcadeLevelMeta(level: 2, label: 'Lv.2 Club', subtitle: 'Capture chains'),
    ArcadeLevelMeta(
      level: 3,
      label: 'Lv.3 Tactical',
      subtitle: '2-Ply lookahead',
    ),
    ArcadeLevelMeta(
      level: 4,
      label: 'Lv.4 Master',
      subtitle: 'Deep chain search',
    ),
    ArcadeLevelMeta(
      level: 5,
      label: 'Lv.5 Blitz Pro',
      subtitle: 'Maximum lookahead',
    ),
  ],
  'racing': [
    ArcadeLevelMeta(level: 1, label: 'Lv.1 City', subtitle: 'Goal: 150m'),
    ArcadeLevelMeta(level: 2, label: 'Lv.2 Highway', subtitle: 'Goal: 250m'),
    ArcadeLevelMeta(
      level: 3,
      label: 'Lv.3 Night Drift',
      subtitle: 'Goal: 400m',
    ),
    ArcadeLevelMeta(level: 4, label: 'Lv.4 Storm', subtitle: 'Goal: 600m'),
    ArcadeLevelMeta(level: 5, label: 'Lv.5 Hyper', subtitle: 'Goal: 900m'),
  ],
};

ArcadeSnakeSkin snakeSkinById(String? id) {
  return kSnakeSkins.firstWhere(
    (s) => s.id == id,
    orElse: () => kSnakeSkins.first,
  );
}

enum GameMatchOutcome { win, lose, draw }

class XhareGameResultOverlay extends StatefulWidget {
  final GameMatchOutcome outcome;
  final String gameName;
  final String winnerLabel;
  final int score;
  final int level;
  final String rankName;
  final VoidCallback onPlayAgain;
  final VoidCallback? onNextLevel;
  final VoidCallback onAllGames;
  final VoidCallback onDismiss;

  const XhareGameResultOverlay({
    super.key,
    required this.outcome,
    required this.gameName,
    required this.winnerLabel,
    required this.score,
    required this.level,
    required this.rankName,
    required this.onPlayAgain,
    this.onNextLevel,
    required this.onAllGames,
    required this.onDismiss,
  });

  @override
  State<XhareGameResultOverlay> createState() => _XhareGameResultOverlayState();
}

class _XhareGameResultOverlayState extends State<XhareGameResultOverlay>
    with TickerProviderStateMixin {
  late final AnimationController _entryCtrl;
  late final AnimationController _loopCtrl;
  late final List<_EmojiBurstSpec> _particles;

  @override
  void initState() {
    super.initState();
    // Play atmospheric audio based on match outcome
    switch (widget.outcome) {
      case GameMatchOutcome.win:
        XhareGameAudio.playWin().ignore();
      case GameMatchOutcome.lose:
        XhareGameAudio.playLose().ignore();
      case GameMatchOutcome.draw:
        XhareGameAudio.playDraw().ignore();
    }
    _entryCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 520),
    )..forward();
    _loopCtrl = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 4),
    )..repeat();

    final rng = math.Random(42);
    final pool = widget.outcome == GameMatchOutcome.win
        ? const ['🏆', '🎉', '✨', '🔥', '👑', '🥳', '💎']
        : widget.outcome == GameMatchOutcome.draw
        ? const ['🤝', '⚡', '🔥', '🎯', '✨']
        : const ['💪', '🎯', '😅', '🔥', '👏', '⚡'];
    _particles = List.generate(22, (i) {
      return _EmojiBurstSpec(
        emoji: pool[i % pool.length],
        xFrac: 0.06 + rng.nextDouble() * 0.88,
        yStart: 0.1 + rng.nextDouble() * 0.8,
        speed: 0.35 + rng.nextDouble() * 0.8,
        size: 20 + rng.nextDouble() * 14,
        phase: rng.nextDouble() * math.pi * 2,
      );
    });
  }

  @override
  void dispose() {
    _entryCtrl.dispose();
    _loopCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isWin = widget.outcome == GameMatchOutcome.win;
    final isDraw = widget.outcome == GameMatchOutcome.draw;
    final accent = isWin
        ? const Color(0xFFFBBF24)
        : isDraw
        ? const Color(0xFF25F4EE)
        : XhareColors.primary;

    return Positioned.fill(
      child: Material(
        color: Colors.transparent,
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
          child: Container(
            decoration: BoxDecoration(
              gradient: RadialGradient(
                center: Alignment.center,
                radius: 1.1,
                colors: [
                  accent.withValues(alpha: isWin ? 0.24 : 0.16),
                  Colors.black.withValues(alpha: 0.86),
                ],
              ),
            ),
            child: SafeArea(
              child: Stack(
                children: [
                  // Animated floating emoji confetti across full screen
                  AnimatedBuilder(
                    animation: _loopCtrl,
                    builder: (_, _) {
                      final size = MediaQuery.of(context).size;
                      return IgnorePointer(
                        child: Stack(
                          children: _particles.map((p) {
                            final t = (_loopCtrl.value * p.speed + p.yStart) % 1.0;
                            final dx =
                                math.sin(_loopCtrl.value * math.pi * 2 + p.phase) *
                                18;
                            return Positioned(
                              left: (p.xFrac * size.width + dx)
                                  .clamp(8.0, size.width - 36.0),
                              top: (1.0 - t) * size.height * 0.92,
                              child: Opacity(
                                opacity: isWin ? 0.85 : 0.55,
                                child: Text(
                                  p.emoji,
                                  style: TextStyle(fontSize: p.size),
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                      );
                    },
                  ),

                  // Close button
                  Positioned(
                    top: 12,
                    right: 14,
                    child: IconButton.filledTonal(
                      onPressed: widget.onDismiss,
                      style: IconButton.styleFrom(
                        backgroundColor: Colors.white.withValues(alpha: 0.14),
                        foregroundColor: Colors.white,
                      ),
                      icon: const Icon(Icons.close_rounded, size: 22),
                    ),
                  ),

                  // Centered Winner / Loser / Draw Celebration
                  Center(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 20,
                        vertical: 28,
                      ),
                      child: ScaleTransition(
                        scale: CurvedAnimation(
                          parent: _entryCtrl,
                          curve: Curves.elasticOut,
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (isWin) ...[
                              // Curved Arc "🎉 YOU WIN! 🏆" Text
                              SizedBox(
                                width: 320,
                                height: 112,
                                child: CustomPaint(
                                  painter: _CurvedWinArcPainter(
                                    text: '🎉  YOU WIN!  🏆',
                                  ),
                                ),
                              ),
                              // Bouncing Glowing Trophy
                              AnimatedBuilder(
                                animation: _loopCtrl,
                                builder: (_, _) {
                                  final bounce =
                                      math.sin(_loopCtrl.value * math.pi * 2) *
                                      8;
                                  return Transform.translate(
                                    offset: Offset(0, bounce),
                                    child: Container(
                                      width: 146,
                                      height: 146,
                                      decoration: BoxDecoration(
                                        shape: BoxShape.circle,
                                        gradient: const LinearGradient(
                                          begin: Alignment.topLeft,
                                          end: Alignment.bottomRight,
                                          colors: [
                                            Color(0xFFFDE047),
                                            Color(0xFFF59E0B),
                                            Color(0xFFFE2C55),
                                          ],
                                        ),
                                        boxShadow: [
                                          BoxShadow(
                                            color: const Color(0xFFFBBF24)
                                                .withValues(alpha: 0.6),
                                            blurRadius: 44,
                                            spreadRadius: 8,
                                          ),
                                        ],
                                      ),
                                      child: Center(
                                        child: Container(
                                          width: 132,
                                          height: 132,
                                          decoration: const BoxDecoration(
                                            color: Color(0xFF13131A),
                                            shape: BoxShape.circle,
                                          ),
                                          child: const Center(
                                            child: Text(
                                              '🏆',
                                              style: TextStyle(fontSize: 72),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  );
                                },
                              ),
                              const SizedBox(height: 14),
                              Text(
                                '👑 ${widget.winnerLabel} · CHAMPION! ✨',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  color: Color(0xFFFDE047),
                                  fontSize: 18,
                                  fontWeight: FontWeight.w900,
                                  letterSpacing: 0.4,
                                ),
                              ),
                            ] else if (isDraw) ...[
                              const Text('🤝⚡🔥', style: TextStyle(fontSize: 44)),
                              const SizedBox(height: 8),
                              _LinedResultBanner(
                                title: "IT'S A DRAW!",
                                subtitle: 'DEADLOCKED MATCHUP · REMATCH NOW!',
                                lineColor: const Color(0xFF25F4EE),
                                textColor: Colors.white,
                              ),
                            ] else ...[
                              // Loser Animation: Expressive Emojis + Bold Lined "MAYBE NEXT TIME!"
                              AnimatedBuilder(
                                animation: _loopCtrl,
                                builder: (_, _) {
                                  final bob =
                                      math.sin(_loopCtrl.value * math.pi * 2) *
                                      5;
                                  return Transform.translate(
                                    offset: Offset(0, bob),
                                    child: const Text(
                                      '💪🎯😅',
                                      style: TextStyle(fontSize: 52),
                                    ),
                                  );
                                },
                              ),
                              const SizedBox(height: 12),
                              _LinedResultBanner(
                                title: 'MAYBE NEXT TIME!',
                                subtitle:
                                    'Winner: ${widget.winnerLabel} · Keep grinding!',
                                lineColor: XhareColors.primary,
                                textColor: Colors.white,
                              ),
                            ],

                            const SizedBox(height: 20),

                            // Score + Level + Rank glass summary card
                            Container(
                              width: double.infinity,
                              constraints: const BoxConstraints(maxWidth: 360),
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.08),
                                borderRadius: BorderRadius.circular(22),
                                border: Border.all(
                                  color: accent.withValues(alpha: 0.45),
                                ),
                              ),
                              child: Column(
                                children: [
                                  Text(
                                    widget.gameName,
                                    style: const TextStyle(
                                      color: Colors.white70,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: 0.6,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  Row(
                                    mainAxisAlignment:
                                        MainAxisAlignment.spaceEvenly,
                                    children: [
                                      _StatCol(
                                        label: 'LEVEL',
                                        value: 'Lv.${widget.level}',
                                        color: const Color(0xFF25F4EE),
                                      ),
                                      _StatCol(
                                        label: 'SCORE',
                                        value: '${widget.score}',
                                        color: const Color(0xFFFDE047),
                                      ),
                                      _StatCol(
                                        label: 'RANK',
                                        value: widget.rankName.split(' ').first,
                                        color: XhareColors.primary,
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),

                            const SizedBox(height: 22),

                            // Action Buttons
                            ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 360),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  if (widget.onNextLevel != null &&
                                      widget.level < 5) ...[
                                    FilledButton.icon(
                                      onPressed: widget.onNextLevel,
                                      style: FilledButton.styleFrom(
                                        backgroundColor: XhareColors.primary,
                                        foregroundColor: Colors.white,
                                        padding: const EdgeInsets.symmetric(
                                          vertical: 14,
                                        ),
                                      ),
                                      icon: const Icon(
                                        Icons.arrow_forward_rounded,
                                        size: 18,
                                      ),
                                      label: Text(
                                        'Next Level (Lv.${widget.level + 1})',
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w900,
                                          fontSize: 15,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 10),
                                  ],
                                  FilledButton.icon(
                                    onPressed: widget.onPlayAgain,
                                    style: FilledButton.styleFrom(
                                      backgroundColor:
                                          widget.onNextLevel == null ||
                                              widget.level >= 5
                                          ? XhareColors.primary
                                          : Colors.white.withValues(
                                              alpha: 0.16,
                                            ),
                                      foregroundColor: Colors.white,
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 14,
                                      ),
                                    ),
                                    icon: const Icon(
                                      Icons.replay_rounded,
                                      size: 18,
                                    ),
                                    label: const Text(
                                      'Play Again',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w900,
                                        fontSize: 15,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  OutlinedButton.icon(
                                    onPressed: widget.onAllGames,
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: Colors.white,
                                      side: const BorderSide(
                                        color: Colors.white30,
                                      ),
                                      padding: const EdgeInsets.symmetric(
                                        vertical: 13,
                                      ),
                                    ),
                                    icon: const Icon(
                                      XhareIcons.gamepad,
                                      size: 16,
                                    ),
                                    label: const Text(
                                      'All Arcade Games',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ),
                                ],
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
          ),
        ),
      ),
    );
  }
}

class _EmojiBurstSpec {
  final String emoji;
  final double xFrac;
  final double yStart;
  final double speed;
  final double size;
  final double phase;

  const _EmojiBurstSpec({
    required this.emoji,
    required this.xFrac,
    required this.yStart,
    required this.speed,
    required this.size,
    required this.phase,
  });
}

class _CurvedWinArcPainter extends CustomPainter {
  final String text;

  const _CurvedWinArcPainter({required this.text});

  @override
  void paint(Canvas canvas, Size size) {
    final chars = text.runes.map(String.fromCharCode).toList();
    if (chars.isEmpty) return;
    final radius = size.width * 0.62;
    final cx = size.width / 2;
    final cy = size.height + radius * 0.62;
    const totalSweep = math.pi * 0.44;
    final startAngle = -math.pi / 2 - totalSweep / 2;
    final step = chars.length > 1 ? totalSweep / (chars.length - 1) : 0.0;

    for (var i = 0; i < chars.length; i++) {
      final angle = startAngle + step * i;
      final px = cx + radius * math.cos(angle);
      final py = cy + radius * math.sin(angle);
      final tp = TextPainter(
        text: TextSpan(
          text: chars[i],
          style: const TextStyle(
            fontSize: 30,
            fontWeight: FontWeight.w900,
            color: Color(0xFFFDE047),
            shadows: [
              Shadow(
                color: Color(0xFFFE2C55),
                blurRadius: 14,
                offset: Offset(0, 3),
              ),
              Shadow(
                color: Colors.black87,
                blurRadius: 6,
                offset: Offset(0, 2),
              ),
            ],
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();

      canvas.save();
      canvas.translate(px, py);
      canvas.rotate(angle + math.pi / 2);
      tp.paint(canvas, Offset(-tp.width / 2, -tp.height / 2));
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(covariant _CurvedWinArcPainter oldDelegate) =>
      oldDelegate.text != text;
}

class _LinedResultBanner extends StatelessWidget {
  final String title;
  final String subtitle;
  final Color lineColor;
  final Color textColor;

  const _LinedResultBanner({
    required this.title,
    required this.subtitle,
    required this.lineColor,
    required this.textColor,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            Expanded(
              child: Container(
                height: 3,
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [Colors.transparent, lineColor],
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10),
              child: Icon(Icons.bolt_rounded, color: lineColor, size: 22),
            ),
            Expanded(
              child: Container(
                height: 3,
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [lineColor, Colors.transparent],
                  ),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Text(
          title,
          textAlign: TextAlign.center,
          style: TextStyle(
            color: textColor,
            fontSize: 34,
            fontWeight: FontWeight.w900,
            letterSpacing: 1.5,
            height: 1.05,
            shadows: [
              Shadow(
                color: lineColor.withValues(alpha: 0.7),
                blurRadius: 18,
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: Container(
                height: 2,
                color: lineColor.withValues(alpha: 0.6),
              ),
            ),
            const SizedBox(width: 10),
            Flexible(
              flex: 4,
              child: Text(
                subtitle,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.white70,
                  fontSize: 13.5,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Container(
                height: 2,
                color: lineColor.withValues(alpha: 0.6),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _StatCol extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _StatCol({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          style: const TextStyle(
            color: Colors.white60,
            fontSize: 10,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.8,
          ),
        ),
        const SizedBox(height: 3),
        Text(
          value,
          style: TextStyle(
            color: color,
            fontSize: 18,
            fontWeight: FontWeight.w900,
          ),
        ),
      ],
    );
  }
}
