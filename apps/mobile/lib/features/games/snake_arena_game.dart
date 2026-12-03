import 'dart:async';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_game_audio.dart';
import '../../widgets/xhare_widgets.dart';
import 'game_engines.dart';
import 'game_result_overlay.dart';

class _SnakeEntity {
  final String userId;
  final int seat;
  final String displayName;
  String skinId;
  List<Point<int>> body;
  Point<int> dir;
  int score;
  bool alive;
  int eliminatedAtTick = 0;

  _SnakeEntity({
    required this.userId,
    required this.seat,
    required this.displayName,
    required this.skinId,
    required this.body,
    required this.dir,
    this.score = 0,
    this.alive = true,
  });

  Map<String, dynamic> toJson() => {
    'userId': userId,
    'seat': seat,
    'displayName': displayName,
    'skinId': skinId,
    'body': body.map((p) => {'x': p.x, 'y': p.y}).toList(),
    'dir': {'x': dir.x, 'y': dir.y},
    'score': score,
    'alive': alive,
  };

  factory _SnakeEntity.fromJson(Map<String, dynamic> j) {
    final rawBody = j['body'] is List ? j['body'] as List : const [];
    final pts = <Point<int>>[];
    for (final item in rawBody) {
      if (item is Map) {
        pts.add(
          Point(
            (item['x'] as num?)?.toInt() ?? 0,
            (item['y'] as num?)?.toInt() ?? 0,
          ),
        );
      }
    }
    final rawDir = j['dir'] is Map ? j['dir'] as Map : const {};
    return _SnakeEntity(
      userId: (j['userId'] ?? '').toString(),
      seat: (j['seat'] as num?)?.toInt() ?? 0,
      displayName: (j['displayName'] ?? 'Player').toString(),
      skinId: (j['skinId'] ?? 'emerald').toString(),
      body: pts.isNotEmpty ? pts : const [Point(6, 6)],
      dir: Point(
        (rawDir['x'] as num?)?.toInt() ?? 1,
        (rawDir['y'] as num?)?.toInt() ?? 0,
      ),
      score: (j['score'] as num?)?.toInt() ?? 0,
      alive: j['alive'] != false,
    );
  }
}

class XhareNeonSnakeArena extends StatefulWidget {
  final bool isMultiplayer;
  final bool isHost;
  final bool started;
  final int level;
  final int myPlayerIndex;
  final String myUserId;
  final List<Map<String, dynamic>> roomPlayers;
  final String selectedSnakeSkin;
  final List<String> unlockedSkins;
  final String playerRankName;
  final ValueChanged<String>? onSelectSnakeSkin;
  final Map<String, dynamic>? remoteState;
  final Map<String, dynamic>? roomActionSignal;
  final ValueChanged<Map<String, dynamic>>? onEmitAction;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  final GameRichFinishCallback? onFinishRich;
  final GameStatePushCallback onPushState;

  const XhareNeonSnakeArena({
    super.key,
    required this.isMultiplayer,
    required this.isHost,
    required this.started,
    required this.level,
    required this.myPlayerIndex,
    required this.myUserId,
    required this.roomPlayers,
    required this.selectedSnakeSkin,
    required this.unlockedSkins,
    required this.playerRankName,
    this.onSelectSnakeSkin,
    required this.remoteState,
    required this.roomActionSignal,
    required this.onEmitAction,
    required this.onScore,
    required this.onFinish,
    this.onFinishRich,
    required this.onPushState,
  });

  @override
  State<XhareNeonSnakeArena> createState() => _XhareNeonSnakeArenaState();
}

class _XhareNeonSnakeArenaState extends State<XhareNeonSnakeArena> {
  static const int _gridSize = 28;
  static const List<String> _seatFallbackSkins = [
    'emerald',
    'crimson',
    'gold',
    'cyan',
    'amethyst',
    'mythic',
    'emerald',
    'cyan',
  ];

  final _rng = Random();
  final FocusNode _focusNode = FocusNode();
  Timer? _tickTimer;
  int _tickCount = 0;

  // Shared state
  late Set<Point<int>> _obstacles;
  List<Point<int>> _foods = [const Point(14, 14)];
  Point<int>? _bonus;
  int _bonusTtl = 0;
  String? _koText;
  bool _ended = false;
  bool _finishReported = false;

  // Solo state
  List<Point<int>> _soloSnake = const [
    Point(8, 14),
    Point(7, 14),
    Point(6, 14),
    Point(5, 14),
  ];
  Point<int> _soloDir = const Point(1, 0);
  final List<Point<int>> _soloQueue = [];
  int _soloScore = 0;

  // Multiplayer 2-8P state
  List<_SnakeEntity> _mpSnakes = [];
  final Map<String, List<Point<int>>> _mpQueues = {};
  final Map<String, String> _mpSkinPrefs = {};

  Offset? _dragAnchor;

  int get _tickMs {
    switch (widget.level.clamp(1, 5)) {
      case 1:
        return 142;
      case 2:
        return 132;
      case 3:
        return 122;
      case 4:
        return 112;
      default:
        return 98;
    }
  }

  @override
  void initState() {
    super.initState();
    _initArena();
  }

  @override
  void didUpdateWidget(covariant XhareNeonSnakeArena oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!widget.isMultiplayer && oldWidget.level != widget.level) {
      _initArena();
      return;
    }
    if (widget.isMultiplayer &&
        widget.started &&
        !oldWidget.started &&
        widget.isHost) {
      _initArena();
      return;
    }
    if (widget.isMultiplayer &&
        widget.roomActionSignal != null &&
        widget.roomActionSignal != oldWidget.roomActionSignal) {
      _handleRoomAction(widget.roomActionSignal!);
    }
    if (widget.isMultiplayer &&
        widget.remoteState != null &&
        widget.remoteState != oldWidget.remoteState) {
      _applyRemoteState(widget.remoteState!);
    }
    if (widget.isMultiplayer &&
        oldWidget.selectedSnakeSkin != widget.selectedSnakeSkin) {
      widget.onEmitAction?.call({
        'type': 'snake:skin',
        'skinId': widget.selectedSnakeSkin,
      });
    }
  }

  @override
  void dispose() {
    _tickTimer?.cancel();
    _focusNode.dispose();
    super.dispose();
  }

  Set<Point<int>> _buildObstacles(int lvl) {
    final pts = <Point<int>>{};
    if (lvl <= 1) return pts;
    if (lvl == 2) {
      for (int y = 8; y <= 19; y++) {
        if (y >= 12 && y <= 15) continue;
        pts.add(Point(13, y));
        pts.add(Point(14, y));
      }
    } else if (lvl == 3) {
      for (int i = 7; i <= 20; i++) {
        if (i >= 12 && i <= 15) continue;
        pts.add(Point(i, 14));
        pts.add(Point(14, i));
      }
    } else if (lvl >= 4) {
      for (final cx in [7, 20]) {
        for (final cy in [7, 20]) {
          pts.add(Point(cx, cy));
          pts.add(Point(cx - 1, cy));
          pts.add(Point(cx, cy - 1));
        }
      }
      if (lvl >= 5) {
        for (int y = 11; y <= 16; y++) {
          if (y == 13 || y == 14) continue;
          pts.add(Point(13, y));
          pts.add(Point(14, y));
        }
      }
    }
    return pts;
  }

  List<_SnakeEntity> _buildInitialMpSnakes() {
    final sorted = List<Map<String, dynamic>>.from(widget.roomPlayers)
      ..sort(
        (a, b) => ((a['seat'] as num?)?.toInt() ?? 0).compareTo(
          (b['seat'] as num?)?.toInt() ?? 0,
        ),
      );
    final roster = sorted.isNotEmpty
        ? sorted.take(8).toList()
        : [
            {'userId': widget.myUserId, 'seat': 0, 'displayName': 'You'},
          ];

    const spawns = [
      (Point(4, 4), Point(1, 0)),
      (Point(23, 23), Point(-1, 0)),
      (Point(23, 4), Point(-1, 0)),
      (Point(4, 23), Point(1, 0)),
      (Point(14, 4), Point(0, 1)),
      (Point(14, 23), Point(0, -1)),
      (Point(4, 14), Point(1, 0)),
      (Point(23, 14), Point(-1, 0)),
    ];

    final out = <_SnakeEntity>[];
    for (int i = 0; i < roster.length; i++) {
      final p = roster[i];
      final uid = (p['userId'] ?? 'seat-$i').toString();
      final seat = (p['seat'] as num?)?.toInt() ?? i;
      final name = (p['displayName'] ?? 'Player ${seat + 1}').toString();
      final (head, dir) = spawns[i % spawns.length];
      final body = List.generate(
        4,
        (seg) => Point(
          (head.x - dir.x * seg).clamp(1, _gridSize - 2),
          (head.y - dir.y * seg).clamp(1, _gridSize - 2),
        ),
      );
      final preferred = uid == widget.myUserId
          ? widget.selectedSnakeSkin
          : (_mpSkinPrefs[uid] ??
                _seatFallbackSkins[seat % _seatFallbackSkins.length]);
      out.add(
        _SnakeEntity(
          userId: uid,
          seat: seat,
          displayName: name,
          skinId: preferred,
          body: body,
          dir: dir,
        ),
      );
    }
    return out;
  }

  void _initArena() {
    _tickTimer?.cancel();
    _tickCount = 0;
    _obstacles = _buildObstacles(widget.level);
    _ended = false;
    _finishReported = false;
    _koText = null;
    _bonus = null;
    _bonusTtl = 0;
    _soloQueue.clear();
    _mpQueues.clear();

    if (widget.isMultiplayer) {
      _mpSnakes = _buildInitialMpSnakes();
      _foods = _spawnFoods(max(3, _mpSnakes.length));
      if (widget.isHost && widget.started) {
        widget.onPushState({
          'state': {
            'snakes': _mpSnakes.map((e) => e.toJson()).toList(),
            'foods': _foods.map((p) => {'x': p.x, 'y': p.y}).toList(),
            'bonus': null,
            'koText': null,
            'ended': false,
            'level': widget.level,
          },
          'status': 'PLAYING',
          'winnerText': null,
        });
      }
      if (widget.isHost && widget.started) {
        _tickTimer = Timer.periodic(
          Duration(milliseconds: _tickMs),
          (_) => _stepHostMultiplayer(),
        );
      }
      if (widget.remoteState != null && !widget.isHost) {
        _applyRemoteState(widget.remoteState!);
      }
    } else {
      _soloSnake = const [
        Point(8, 14),
        Point(7, 14),
        Point(6, 14),
        Point(5, 14),
      ];
      _soloDir = const Point(1, 0);
      _soloScore = 0;
      _foods = _spawnFoods(2);
      _tickTimer = Timer.periodic(
        Duration(milliseconds: _tickMs),
        (_) => _stepSolo(),
      );
    }
    if (mounted) setState(() {});
  }

  List<Point<int>> _spawnFoods(int count) {
    final occupied = <Point<int>>{..._obstacles};
    if (widget.isMultiplayer) {
      for (final s in _mpSnakes) {
        if (s.alive) occupied.addAll(s.body);
      }
    } else {
      occupied.addAll(_soloSnake);
    }
    final list = <Point<int>>[];
    int guard = 0;
    while (list.length < count && guard++ < 250) {
      final p = Point(
        _rng.nextInt(_gridSize - 2) + 1,
        _rng.nextInt(_gridSize - 2) + 1,
      );
      if (!occupied.contains(p) && !list.contains(p)) {
        list.add(p);
      }
    }
    return list;
  }

  Point<int> _spawnSingleFood(List<Point<int>> existing) {
    final occupied = <Point<int>>{..._obstacles, ...existing};
    if (widget.isMultiplayer) {
      for (final s in _mpSnakes) {
        if (s.alive) occupied.addAll(s.body);
      }
    } else {
      occupied.addAll(_soloSnake);
    }
    for (int guard = 0; guard < 200; guard++) {
      final p = Point(_rng.nextInt(_gridSize), _rng.nextInt(_gridSize));
      if (!occupied.contains(p)) return p;
    }
    return const Point(14, 14);
  }

  void _handleRoomAction(Map<String, dynamic> signal) {
    final fromUid = (signal['fromUserId'] ?? '').toString();
    final raw = signal['action'];
    if (raw is! Map) return;
    final type = (raw['type'] ?? '').toString();
    if (type == 'snake:skin' && raw['skinId'] != null) {
      final skin = raw['skinId'].toString();
      _mpSkinPrefs[fromUid] = skin;
      final idx = _mpSnakes.indexWhere((s) => s.userId == fromUid);
      if (idx != -1 && mounted) {
        setState(() => _mpSnakes[idx].skinId = skin);
      }
    } else if (widget.isHost && type == 'snake:dir') {
      final dx = (raw['dx'] as num?)?.toInt();
      final dy = (raw['dy'] as num?)?.toInt();
      if (dx == null || dy == null || (dx.abs() + dy.abs() != 1)) return;
      final sn = _mpSnakes.cast<_SnakeEntity?>().firstWhere(
        (s) => s?.userId == fromUid,
        orElse: () => null,
      );
      if (sn == null || !sn.alive) return;
      final q = _mpQueues.putIfAbsent(fromUid, () => []);
      final refDir = q.isNotEmpty ? q.last : sn.dir;
      if (dx == -refDir.x && dy == -refDir.y) return;
      if (q.length < 3) q.add(Point(dx, dy));
    }
  }

  void _applyRemoteState(Map<String, dynamic> rs) {
    if (widget.isHost || !mounted) return;
    if (rs['snakes'] is! List) return;
    final parsed = <_SnakeEntity>[];
    for (final item in rs['snakes'] as List) {
      if (item is Map) parsed.add(_SnakeEntity.fromJson(Map<String, dynamic>.from(item)));
    }
    final foods = <Point<int>>[];
    if (rs['foods'] is List) {
      for (final f in rs['foods'] as List) {
        if (f is Map) {
          foods.add(
            Point((f['x'] as num?)?.toInt() ?? 0, (f['y'] as num?)?.toInt() ?? 0),
          );
        }
      }
    }
    Point<int>? bonusPt;
    if (rs['bonus'] is Map) {
      final b = rs['bonus'] as Map;
      bonusPt = Point(
        (b['x'] as num?)?.toInt() ?? 0,
        (b['y'] as num?)?.toInt() ?? 0,
      );
    }
    final lvl = (rs['level'] as num?)?.toInt();
    setState(() {
      _mpSnakes = parsed;
      if (foods.isNotEmpty) _foods = foods;
      _bonus = bonusPt;
      _koText = rs['koText']?.toString();
      _ended = rs['ended'] == true;
      if (lvl != null) _obstacles = _buildObstacles(lvl);
    });

    final mine = parsed.cast<_SnakeEntity?>().firstWhere(
      (s) => s?.userId == widget.myUserId || s?.seat == widget.myPlayerIndex,
      orElse: () => null,
    );
    if (mine != null) widget.onScore(mine.score);

    if (_ended && !_finishReported) {
      _finishReported = true;
      _tickTimer?.cancel();
      final alive = parsed.where((s) => s.alive).toList();
      final ranked = List<_SnakeEntity>.from(parsed)
        ..sort((a, b) => b.score.compareTo(a.score));
      final winner = alive.isNotEmpty
          ? alive.first
          : (ranked.isNotEmpty ? ranked.first : null);
      final iWon =
          winner != null &&
          (winner.userId == widget.myUserId ||
              winner.seat == widget.myPlayerIndex);
      final myPts = mine?.score ?? 0;
      widget.onFinishRich?.call(
        myPts + (iWon ? 150 : 25),
        iWon,
        winnerLabel: winner?.displayName ?? 'Arena Champion',
      );
      widget.onFinish(myPts + (iWon ? 150 : 25), iWon);
    }
  }

  void _queueTurn(int dx, int dy) {
    if (_ended) return;
    if (widget.isMultiplayer) {
      if (!widget.started) return;
      if (!widget.isHost) {
        widget.onEmitAction?.call({'type': 'snake:dir', 'dx': dx, 'dy': dy});
        return;
      }
      final mine = _mpSnakes.cast<_SnakeEntity?>().firstWhere(
        (s) => s?.userId == widget.myUserId || s?.seat == widget.myPlayerIndex,
        orElse: () => null,
      );
      if (mine == null || !mine.alive) return;
      final q = _mpQueues.putIfAbsent(mine.userId, () => []);
      final ref = q.isNotEmpty ? q.last : mine.dir;
      if (dx == -ref.x && dy == -ref.y) return;
      if (q.length < 3) q.add(Point(dx, dy));
    } else {
      final ref = _soloQueue.isNotEmpty ? _soloQueue.last : _soloDir;
      if (dx == -ref.x && dy == -ref.y) return;
      if (_soloQueue.length < 3) _soloQueue.add(Point(dx, dy));
    }
  }

  void _stepSolo() {
    if (!mounted || _ended) return;
    _tickCount++;
    if (_soloQueue.isNotEmpty) _soloDir = _soloQueue.removeAt(0);
    final head = _soloSnake.first;
    final nextHead = Point(
      (head.x + _soloDir.x + _gridSize) % _gridSize,
      (head.y + _soloDir.y + _gridSize) % _gridSize,
    );

    // Outer borders portal-wrap seamlessly; only barriers and self tail-bite end the run
    final hitObstacle = _obstacles.contains(nextHead);
    final ateFoodCheck = _foods.contains(nextHead) || _bonus == nextHead;
    final bodyToCheck =
        ateFoodCheck ? _soloSnake : _soloSnake.take(_soloSnake.length - 1);
    final hitTail = bodyToCheck.any((p) => p == nextHead);
    if (hitObstacle || hitTail) {
      _tickTimer?.cancel();
      XhareGameAudio.playCrash().ignore();
      final winGoal = 100 + widget.level * 40;
      final won = _soloScore >= winGoal;
      setState(() {
        _ended = true;
        _koText = hitTail
            ? '💀 Bit your own tail!'
            : '💥 Crashed into barrier!';
      });
      if (!_finishReported) {
        _finishReported = true;
        widget.onFinishRich?.call(
          _soloScore,
          won,
          winnerLabel: won ? 'You' : _koText!,
        );
        widget.onFinish(_soloScore, won);
      }
      return;
    }

    final newBody = [nextHead, ..._soloSnake];
    final fIdx = _foods.indexOf(nextHead);
    final ateBonus = _bonus == nextHead;
    if (fIdx != -1) {
      _soloScore += 20;
      XhareGameAudio.playPoint().ignore();
      _foods[fIdx] = _spawnSingleFood(_foods);
      widget.onScore(_soloScore);
      if (_bonus == null && _rng.nextDouble() < 0.28) {
        _bonus = _spawnSingleFood(_foods);
        _bonusTtl = 45;
      }
    } else if (ateBonus) {
      _soloScore += 60;
      XhareGameAudio.playBonus().ignore();
      _bonus = null;
      _bonusTtl = 0;
      widget.onScore(_soloScore);
    } else {
      newBody.removeLast();
    }

    if (_bonus != null) {
      _bonusTtl--;
      if (_bonusTtl <= 0) _bonus = null;
    }

    setState(() => _soloSnake = newBody);
  }

  void _stepHostMultiplayer() {
    if (!mounted || !widget.isHost || !widget.started || _ended) return;
    _tickCount++;

    final nextHeads = <String, Point<int>>{};
    final grew = <String, bool>{};
    for (final sn in _mpSnakes) {
      if (!sn.alive) continue;
      final q = _mpQueues[sn.userId];
      if (q != null && q.isNotEmpty) sn.dir = q.removeAt(0);
      final nh = Point(
        (sn.body.first.x + sn.dir.x + _gridSize) % _gridSize,
        (sn.body.first.y + sn.dir.y + _gridSize) % _gridSize,
      );
      nextHeads[sn.userId] = nh;
      grew[sn.userId] = _foods.contains(nh) || _bonus == nh;
    }

    String? roundKo;
    // Detect obstacle, self tail-bite, and rival collisions (outer borders wrap)
    final doomed = <String, String>{};
    for (final sn in _mpSnakes) {
      if (!sn.alive) continue;
      final nh = nextHeads[sn.userId]!;
      if (_obstacles.contains(nh)) {
        doomed[sn.userId] = 'Hit barrier!';
        continue;
      }
      // Tail bite self-collision (ignoring retreating last segment when not growing)
      final ownBody = grew[sn.userId] == true
          ? sn.body
          : sn.body.take(sn.body.length - 1);
      if (ownBody.any((seg) => seg == nh)) {
        doomed[sn.userId] = 'Bit own tail!';
        continue;
      }
      // Rival body or head-on collision
      for (final other in _mpSnakes) {
        if (!other.alive || other.userId == sn.userId) continue;
        final otherNext = nextHeads[other.userId];
        if (otherNext != null && nh == otherNext) {
          if (sn.body.length <= other.body.length) {
            doomed[sn.userId] = 'Head-on with ${other.displayName}!';
          }
          break;
        }
        if (other.body.any((seg) => seg == nh)) {
          doomed[sn.userId] = 'Crashed into ${other.displayName}!';
          other.score += 45;
          break;
        }
      }
    }

    // Apply deaths + drop loot orbs from eliminated snakes
    for (final sn in _mpSnakes) {
      if (!sn.alive) continue;
      final reason = doomed[sn.userId];
      if (reason != null) {
        sn.alive = false;
        sn.eliminatedAtTick = _tickCount;
        roundKo = '💀 ${sn.displayName}: $reason';
        for (int i = 0; i < sn.body.length; i += 2) {
          if (_foods.length < 18) _foods.add(sn.body[i]);
        }
      } else {
        final nh = nextHeads[sn.userId]!;
        sn.body = [nh, ...sn.body];
        final fIdx = _foods.indexOf(nh);
        if (fIdx != -1) {
          sn.score += 20;
          _foods[fIdx] = _spawnSingleFood(_foods);
          if (_bonus == null && _rng.nextDouble() < 0.24) {
            _bonus = _spawnSingleFood(_foods);
            _bonusTtl = 45;
          }
        } else if (_bonus == nh) {
          sn.score += 60;
          _bonus = null;
          _bonusTtl = 0;
        } else {
          sn.body.removeLast();
        }
      }
    }

    if (_bonus != null) {
      _bonusTtl--;
      if (_bonusTtl <= 0) _bonus = null;
    }
    if (roundKo != null) _koText = roundKo;

    final aliveList = _mpSnakes.where((s) => s.alive).toList();
    final isOver =
        (_mpSnakes.length > 1 && aliveList.length <= 1) || aliveList.isEmpty;

    final mine = _mpSnakes.cast<_SnakeEntity?>().firstWhere(
      (s) => s?.userId == widget.myUserId || s?.seat == widget.myPlayerIndex,
      orElse: () => null,
    );
    if (mine != null) widget.onScore(mine.score);

    if (isOver) {
      _tickTimer?.cancel();
      _ended = true;
      final sorted = List<_SnakeEntity>.from(_mpSnakes)
        ..sort((a, b) {
          if (a.alive != b.alive) return a.alive ? -1 : 1;
          if (b.eliminatedAtTick != a.eliminatedAtTick) {
            return b.eliminatedAtTick.compareTo(a.eliminatedAtTick);
          }
          return b.score.compareTo(a.score);
        });
      final winner = aliveList.isNotEmpty
          ? aliveList.first
          : (sorted.isNotEmpty ? sorted.first : null);
      final winText = '${winner?.displayName ?? 'Player'} Wins Neon Snake!';
      widget.onPushState({
        'state': {
          'snakes': _mpSnakes.map((e) => e.toJson()).toList(),
          'foods': _foods.map((p) => {'x': p.x, 'y': p.y}).toList(),
          'bonus': null,
          'koText': roundKo ?? winText,
          'ended': true,
          'level': widget.level,
        },
        'status': 'FINISHED',
        'winnerText': winText,
      });
      if (!_finishReported) {
        _finishReported = true;
        final iWon =
            winner != null &&
            (winner.userId == widget.myUserId ||
                winner.seat == widget.myPlayerIndex);
        final pts = (mine?.score ?? 0) + (iWon ? 150 : 25);
        widget.onFinishRich?.call(
          pts,
          iWon,
          winnerLabel: winner?.displayName ?? 'Champion',
        );
        widget.onFinish(pts, iWon);
      }
    } else if (_tickCount % 2 == 0 || roundKo != null) {
      widget.onPushState({
        'state': {
          'snakes': _mpSnakes.map((e) => e.toJson()).toList(),
          'foods': _foods.map((p) => {'x': p.x, 'y': p.y}).toList(),
          'bonus': _bonus != null
              ? {'x': _bonus!.x, 'y': _bonus!.y, 'ttl': _bonusTtl}
              : null,
          'koText': _koText,
          'ended': false,
          'level': widget.level,
        },
        'status': 'PLAYING',
        'winnerText': null,
      });
    }
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final activeSkin = snakeSkinById(widget.selectedSnakeSkin);

    return Column(
      children: [
        // Top HUD: Rank, Score, Arena Goal, KO banner
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: Colors.white10,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Text(
                widget.isMultiplayer
                    ? '${_mpSnakes.where((s) => s.alive).length}/${_mpSnakes.length} Alive · 28×28'
                    : 'Score: $_soloScore · Goal: ${100 + widget.level * 40}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: Color(0xFF25F4EE),
                ),
              ),
            ),
            if (!widget.isMultiplayer)
              TextButton.icon(
                onPressed: _initArena,
                icon: const Icon(Icons.refresh_rounded, size: 15),
                label: const Text('Restart', style: TextStyle(fontSize: 12)),
              )
            else
              Text(
                widget.playerRankName,
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w800,
                  color: Color(0xFFFBBF24),
                ),
              ),
          ],
        ),

        // Multiplayer 2-8 Player Live Pills Strip on Shared Screen
        if (widget.isMultiplayer && _mpSnakes.isNotEmpty) ...[
          const SizedBox(height: 6),
          SizedBox(
            height: 32,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _mpSnakes.length,
              separatorBuilder: (_, _) => const SizedBox(width: 6),
              itemBuilder: (_, i) {
                final sn = _mpSnakes[i];
                final sk = snakeSkinById(sn.skinId);
                final isMe =
                    sn.userId == widget.myUserId ||
                    sn.seat == widget.myPlayerIndex;
                return Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 9,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: sn.alive
                        ? sk.bodyColor.withValues(alpha: isMe ? 0.25 : 0.14)
                        : Colors.white10,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: isMe
                          ? sk.headColor
                          : (sn.alive ? sk.bodyColor : Colors.white24),
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: sn.alive ? sk.bodyColor : Colors.grey,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 5),
                      Text(
                        '${sn.displayName}: ${sn.score}${sn.alive ? '' : ' 💀'}',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: isMe ? FontWeight.w900 : FontWeight.w700,
                          color: sn.alive ? Colors.white : Colors.white54,
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],

        if (_koText != null && _koText!.isNotEmpty) ...[
          const SizedBox(height: 6),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
            decoration: BoxDecoration(
              color: XhareColors.danger.withValues(alpha: 0.2),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: XhareColors.danger.withValues(alpha: 0.4)),
            ),
            child: Text(
              _koText!,
              style: const TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w800,
                color: Colors.white,
              ),
            ),
          ),
        ],

        const SizedBox(height: 8),

        // 28x28 Neon Arena Canvas (Unified Swipe + Keyboard)
        KeyboardListener(
          focusNode: _focusNode,
          onKeyEvent: (ev) {
            if (ev is! KeyDownEvent) return;
            final k = ev.logicalKey;
            if (k == LogicalKeyboardKey.arrowUp || k == LogicalKeyboardKey.keyW) {
              _queueTurn(0, -1);
            } else if (k == LogicalKeyboardKey.arrowDown ||
                k == LogicalKeyboardKey.keyS) {
              _queueTurn(0, 1);
            } else if (k == LogicalKeyboardKey.arrowLeft ||
                k == LogicalKeyboardKey.keyA) {
              _queueTurn(-1, 0);
            } else if (k == LogicalKeyboardKey.arrowRight ||
                k == LogicalKeyboardKey.keyD) {
              _queueTurn(1, 0);
            }
          },
          child: AspectRatio(
            aspectRatio: 1,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => _focusNode.requestFocus(),
              onPanStart: (d) => _dragAnchor = d.localPosition,
              onPanUpdate: (d) {
                final anchor = _dragAnchor;
                if (anchor == null) return;
                final diff = d.localPosition - anchor;
                if (diff.distance < 16) return;
                if (diff.dx.abs() > diff.dy.abs()) {
                  _queueTurn(diff.dx > 0 ? 1 : -1, 0);
                } else {
                  _queueTurn(0, diff.dy > 0 ? 1 : -1);
                }
                _dragAnchor = d.localPosition;
              },
              onPanEnd: (_) => _dragAnchor = null,
              child: Container(
                decoration: BoxDecoration(
                  color: const Color(0xFF070912),
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: activeSkin.glowColor.withValues(alpha: 0.45),
                    width: 1.5,
                  ),
                ),
                clipBehavior: Clip.antiAlias,
                child: CustomPaint(
                  painter: _NeonSnakeArenaPainter(
                    gridSize: _gridSize,
                    isMultiplayer: widget.isMultiplayer,
                    soloSnake: _soloSnake,
                    soloSkin: activeSkin,
                    mpSnakes: _mpSnakes,
                    foods: _foods,
                    bonus: _bonus,
                    obstacles: _obstacles,
                    tickCount: _tickCount,
                  ),
                ),
              ),
            ),
          ),
        ),

        const SizedBox(height: 10),

        // Rank-Unlocked Snake Skin Selector
        SizedBox(
          height: 36,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: kSnakeSkins.length,
            separatorBuilder: (_, _) => const SizedBox(width: 6),
            itemBuilder: (_, i) {
              final sk = kSnakeSkins[i];
              final unlocked = widget.unlockedSkins.contains(sk.id);
              final selected = widget.selectedSnakeSkin == sk.id;
              return GestureDetector(
                onTap: () {
                  if (!unlocked) {
                    showXhareToast(
                      context,
                      'Unlock ${sk.name} at ${sk.requiredRank}',
                    );
                    return;
                  }
                  widget.onSelectSnakeSkin?.call(sk.id);
                  if (widget.isMultiplayer) {
                    widget.onEmitAction?.call({
                      'type': 'snake:skin',
                      'skinId': sk.id,
                    });
                  }
                },
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: selected
                        ? sk.bodyColor.withValues(alpha: 0.25)
                        : Colors.white10,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(
                      color: selected
                          ? sk.headColor
                          : (unlocked
                                ? sk.bodyColor.withValues(alpha: 0.45)
                                : Colors.white24),
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          gradient: sk.isRainbow
                              ? const SweepGradient(
                                  colors: [
                                    Color(0xFFFE2C55),
                                    Color(0xFFFDE047),
                                    Color(0xFF25F4EE),
                                    Color(0xFFA855F7),
                                  ],
                                )
                              : null,
                          color: sk.isRainbow ? null : sk.bodyColor,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 6),
                      Text(
                        unlocked ? sk.name : '🔒 ${sk.name}',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: selected
                              ? FontWeight.w900
                              : FontWeight.w700,
                          color: unlocked ? Colors.white : Colors.white54,
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),

        const SizedBox(height: 10),

        // Precision Touch D-Pad
        Column(
          children: [
            _SnakePadBtn(label: '▲', onTap: () => _queueTurn(0, -1)),
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                _SnakePadBtn(label: '◀', onTap: () => _queueTurn(-1, 0)),
                const SizedBox(width: 14),
                _SnakePadBtn(label: '▼', onTap: () => _queueTurn(0, 1)),
                const SizedBox(width: 14),
                _SnakePadBtn(label: '▶', onTap: () => _queueTurn(1, 0)),
              ],
            ),
          ],
        ),
      ],
    );
  }
}

class _SnakePadBtn extends StatelessWidget {
  final String label;
  final VoidCallback onTap;

  const _SnakePadBtn({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapDown: (_) => onTap(),
      child: Container(
        width: 64,
        height: 48,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: const Color(0xFF161622),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: Colors.white24),
        ),
        child: Text(
          label,
          style: const TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w900,
            color: Colors.white,
          ),
        ),
      ),
    );
  }
}

class _NeonSnakeArenaPainter extends CustomPainter {
  final int gridSize;
  final bool isMultiplayer;
  final List<Point<int>> soloSnake;
  final ArcadeSnakeSkin soloSkin;
  final List<_SnakeEntity> mpSnakes;
  final List<Point<int>> foods;
  final Point<int>? bonus;
  final Set<Point<int>> obstacles;
  final int tickCount;

  const _NeonSnakeArenaPainter({
    required this.gridSize,
    required this.isMultiplayer,
    required this.soloSnake,
    required this.soloSkin,
    required this.mpSnakes,
    required this.foods,
    required this.bonus,
    required this.obstacles,
    required this.tickCount,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final cell = size.width / gridSize;
    final gridPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.04)
      ..strokeWidth = 0.7;
    for (int i = 1; i < gridSize; i++) {
      final pos = i * cell;
      canvas.drawLine(Offset(pos, 0), Offset(pos, size.height), gridPaint);
      canvas.drawLine(Offset(0, pos), Offset(size.width, pos), gridPaint);
    }

    // Draw Obstacles
    if (obstacles.isNotEmpty) {
      final obPaint = Paint()..color = const Color(0xFF334155);
      final obStroke = Paint()
        ..color = Colors.white24
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1;
      for (final ob in obstacles) {
        final rect = Rect.fromLTWH(
          ob.x * cell + 1,
          ob.y * cell + 1,
          cell - 2,
          cell - 2,
        );
        canvas.drawRRect(
          RRect.fromRectAndRadius(rect, const Radius.circular(3)),
          obPaint,
        );
        canvas.drawRRect(
          RRect.fromRectAndRadius(rect, const Radius.circular(3)),
          obStroke,
        );
      }
    }

    // Draw Foods
    for (final f in foods) {
      final center = Offset((f.x + 0.5) * cell, (f.y + 0.5) * cell);
      canvas.drawCircle(
        center,
        cell * 0.52,
        Paint()..color = XhareColors.primary.withValues(alpha: 0.25),
      );
      canvas.drawCircle(
        center,
        cell * 0.34,
        Paint()..color = XhareColors.primary,
      );
    }

    // Bonus Fruit
    if (bonus != null) {
      final center = Offset((bonus!.x + 0.5) * cell, (bonus!.y + 0.5) * cell);
      canvas.drawCircle(
        center,
        cell * 0.58,
        Paint()..color = const Color(0xFFFDE047).withValues(alpha: 0.32),
      );
      canvas.drawCircle(
        center,
        cell * 0.38,
        Paint()..color = const Color(0xFFFBBF24),
      );
    }

    void drawSnake(
      List<Point<int>> body,
      ArcadeSnakeSkin skin,
      bool alive,
      String? label,
    ) {
      if (body.isEmpty) return;
      for (int i = body.length - 1; i >= 0; i--) {
        final seg = body[i];
        final isHead = i == 0;
        Color segColor = skin.bodyColor;
        if (skin.isRainbow) {
          final hue = ((tickCount * 18 + i * 24) % 360).toDouble();
          segColor = HSVColor.fromAHSV(1.0, hue, 0.9, 1.0).toColor();
        }
        final paint = Paint()
          ..color = !alive
              ? Colors.grey.withValues(alpha: 0.35)
              : (isHead
                    ? skin.headColor
                    : segColor.withValues(alpha: 0.92 - min(0.45, i * 0.015)));
        final pad = isHead ? 0.7 : 1.3;
        final rect = Rect.fromLTWH(
          seg.x * cell + pad,
          seg.y * cell + pad,
          cell - pad * 2,
          cell - pad * 2,
        );
        canvas.drawRRect(
          RRect.fromRectAndRadius(rect, Radius.circular(isHead ? 5 : 3.5)),
          paint,
        );
      }

      if (label != null && alive) {
        final head = body.first;
        final tp = TextPainter(
          text: TextSpan(
            text: label,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 9.5,
              fontWeight: FontWeight.w900,
              shadows: [Shadow(color: Colors.black, blurRadius: 4)],
            ),
          ),
          textDirection: TextDirection.ltr,
        )..layout();
        tp.paint(
          canvas,
          Offset(
            (head.x * cell - tp.width / 2 + cell / 2)
                .clamp(2.0, size.width - tp.width - 2),
            max(2.0, head.y * cell - 13),
          ),
        );
      }
    }

    if (isMultiplayer) {
      for (final sn in mpSnakes) {
        drawSnake(
          sn.body,
          snakeSkinById(sn.skinId),
          sn.alive,
          sn.displayName.split(' ').first,
        );
      }
    } else {
      drawSnake(soloSnake, soloSkin, true, null);
    }
  }

  @override
  bool shouldRepaint(covariant _NeonSnakeArenaPainter oldDelegate) => true;
}
