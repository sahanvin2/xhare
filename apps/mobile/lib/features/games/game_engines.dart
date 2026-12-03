import 'dart:async';
import 'dart:math';
import 'package:material_ui/material_ui.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_game_audio.dart';
import 'pong_duel_game.dart';
import 'snake_arena_game.dart';

typedef GameFinishCallback = void Function(int score, bool won);
typedef GameRichFinishCallback =
    void Function(int score, bool won, {bool isDraw, String? winnerLabel});
typedef GameScoreCallback = void Function(int score);
typedef GameStatePushCallback = void Function(Map<String, dynamic> payload);

/// Router widget rendering all 9 upgraded native 60fps XHARE Arcade games.
class XhareGameCanvas extends StatelessWidget {
  final String gameId;
  final bool isMultiplayer;
  final bool teamMode;
  final bool isHost;
  final bool started;
  final int level;
  final int myPlayerIndex;
  final String myUserId;
  final List<int> roomSeats;
  final List<String> playerNames;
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

  const XhareGameCanvas({
    super.key,
    required this.gameId,
    required this.isMultiplayer,
    required this.teamMode,
    required this.isHost,
    required this.started,
    this.level = 1,
    required this.myPlayerIndex,
    this.myUserId = '',
    this.roomSeats = const [0],
    this.playerNames = const ['You'],
    this.roomPlayers = const [],
    this.selectedSnakeSkin = 'emerald',
    this.unlockedSkins = const ['emerald'],
    this.playerRankName = 'Bronze Rookie',
    this.onSelectSnakeSkin,
    required this.remoteState,
    this.roomActionSignal,
    this.onEmitAction,
    required this.onScore,
    required this.onFinish,
    this.onFinishRich,
    required this.onPushState,
  });

  @override
  Widget build(BuildContext context) {
    switch (gameId) {
      case 'ludo':
        return _LudoRoyaleGame(
          isMultiplayer: isMultiplayer,
          teamMode: teamMode,
          isHost: isHost,
          started: started,
          level: level,
          myPlayerIndex: myPlayerIndex,
          roomSeats: roomSeats,
          playerNames: playerNames,
          remoteState: remoteState,
          onScore: onScore,
          onFinish: onFinish,
          onPushState: onPushState,
        );
      case 'checkers':
        return _CheckersProGame(
          isMultiplayer: isMultiplayer,
          isHost: isHost,
          started: started,
          level: level,
          myPlayerIndex: myPlayerIndex,
          remoteState: remoteState,
          onScore: onScore,
          onFinish: onFinish,
          onPushState: onPushState,
        );
      case 'connect4':
        return _ConnectFourGame(
          isMultiplayer: isMultiplayer,
          isHost: isHost,
          started: started,
          level: level,
          myPlayerIndex: myPlayerIndex,
          remoteState: remoteState,
          onScore: onScore,
          onFinish: onFinish,
          onFinishRich: onFinishRich,
          onPushState: onPushState,
        );
      case 'tictactoe':
        return _TicTacToeGame(
          isMultiplayer: isMultiplayer,
          isHost: isHost,
          started: started,
          level: level,
          myPlayerIndex: myPlayerIndex,
          remoteState: remoteState,
          onScore: onScore,
          onFinish: onFinish,
          onFinishRich: onFinishRich,
          onPushState: onPushState,
        );
      case 'snake':
        return XhareNeonSnakeArena(
          isMultiplayer: isMultiplayer,
          isHost: isHost,
          started: started,
          level: level,
          myPlayerIndex: myPlayerIndex,
          myUserId: myUserId,
          roomPlayers: roomPlayers,
          selectedSnakeSkin: selectedSnakeSkin,
          unlockedSkins: unlockedSkins,
          playerRankName: playerRankName,
          onSelectSnakeSkin: onSelectSnakeSkin,
          remoteState: remoteState,
          roomActionSignal: roomActionSignal,
          onEmitAction: onEmitAction,
          onScore: onScore,
          onFinish: onFinish,
          onFinishRich: onFinishRich,
          onPushState: onPushState,
        );
      case '2048':
        return _Game2048(
          level: level,
          onScore: onScore,
          onFinish: onFinish,
        );
      case 'pong':
        return XharePingPongDuel(
          isMultiplayer: isMultiplayer,
          isHost: isHost,
          started: started,
          level: level,
          myPlayerIndex: myPlayerIndex,
          playerNames: playerNames,
          remoteState: remoteState,
          roomActionSignal: roomActionSignal,
          onEmitAction: onEmitAction,
          onScore: onScore,
          onFinish: onFinish,
          onPushState: onPushState,
        );
      case 'memory':
        return _MemoryMatchGame(
          level: level,
          onScore: onScore,
          onFinish: onFinish,
        );
      case 'racing':
      default:
        return _MiniCarRacingGame(
          level: level,
          onScore: onScore,
          onFinish: onFinish,
        );
    }
  }
}

// =============================================================================
// 1. LUDO ROYALE — AUTHENTIC CLASSIC 15x15 BOARD + PIP DICE + 2v2 TEAM ALLIANCE
// =============================================================================

const List<List<int>> _ludoTrack = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

const List<List<List<int>>> _ludoHomeLanes = [
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]], // Red
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]], // Blue
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]], // Yellow
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]], // Green
];

const List<List<double>> _ludoHomeCenter = [
  [7.0, 6.35],
  [6.35, 7.0],
  [7.0, 7.65],
  [7.65, 7.0],
];

const List<List<List<double>>> _ludoYardPads = [
  [[1.8, 1.8], [1.8, 4.2], [4.2, 1.8], [4.2, 4.2]],
  [[1.8, 10.8], [1.8, 13.2], [4.2, 10.8], [4.2, 13.2]],
  [[10.8, 10.8], [10.8, 13.2], [13.2, 10.8], [13.2, 13.2]],
  [[10.8, 1.8], [10.8, 4.2], [13.2, 1.8], [13.2, 4.2]],
];

const List<Color> _ludoColors = [
  Color(0xFFEF4444), // Red (Alpha)
  Color(0xFF2563EB), // Blue (Bravo)
  Color(0xFFEAB308), // Yellow (Alpha)
  Color(0xFF16A34A), // Green (Bravo)
];

const List<String> _ludoNames = ['Red', 'Blue', 'Yellow', 'Green'];
const List<int> _ludoStartOffsets = [0, 13, 26, 39];
const Set<int> _ludoSafe = {0, 8, 13, 21, 26, 34, 39, 47};
const int _ludoHomeStep = 56;

class _LudoRoyaleGame extends StatefulWidget {
  final bool isMultiplayer;
  final bool teamMode;
  final bool isHost;
  final bool started;
  final int level;
  final int myPlayerIndex;
  final List<int> roomSeats;
  final List<String> playerNames;
  final Map<String, dynamic>? remoteState;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  final GameStatePushCallback onPushState;

  const _LudoRoyaleGame({
    required this.isMultiplayer,
    required this.teamMode,
    required this.isHost,
    required this.started,
    this.level = 1,
    required this.myPlayerIndex,
    this.roomSeats = const [0],
    this.playerNames = const ['You'],
    required this.remoteState,
    required this.onScore,
    required this.onFinish,
    required this.onPushState,
  });

  @override
  State<_LudoRoyaleGame> createState() => _LudoRoyaleGameState();
}

class _LudoRoyaleGameState extends State<_LudoRoyaleGame> {
  final _rng = Random();
  String _soloPreset = '4p'; // '2p' | '4p' | '2v2'
  late List<List<int>> _tokens;
  int _turn = 0;
  int? _dice;
  int _lastRoll = 6;
  bool _rolling = false;
  int _sixStreak = 0;
  String? _winner;
  int? _winnerSeat;
  bool _finishReported = false;
  String _status = 'Your turn (Red)! Roll 6 to unlock a token.';

  bool get _effectiveTeam => widget.isMultiplayer ? widget.teamMode : _soloPreset == '2v2';
  List<int> get _activeSeats {
    if (widget.isMultiplayer) {
      final joined = widget.roomSeats.map((s) => s % 4).toSet().toList()..sort();
      return joined.length >= 2 ? joined : const [0, 1];
    }
    return _soloPreset == '2p' ? const [0, 2] : const [0, 1, 2, 3];
  }

  @override
  void initState() {
    super.initState();
    if (widget.teamMode) _soloPreset = '2v2';
    _reset();
    final rs = widget.remoteState;
    if (widget.isMultiplayer && rs != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final latest = widget.remoteState;
        if (mounted && latest != null) _applyRemoteState(latest);
      });
    }
  }

  @override
  void didUpdateWidget(covariant _LudoRoyaleGame oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isMultiplayer && widget.remoteState != null && widget.remoteState != oldWidget.remoteState) {
      _applyRemoteState(widget.remoteState!);
    }
  }

  void _applyRemoteState(Map<String, dynamic> rs) {
    if (rs['tokens'] is! List || (rs['tokens'] as List).length != 4) return;
    setState(() {
      _tokens = (rs['tokens'] as List)
          .map((row) => (row as List).map((e) => (e as num).toInt()).toList())
          .toList();
      _turn = (rs['turn'] as num?)?.toInt() ?? _turn;
      _dice = (rs['dice'] as num?)?.toInt();
      _lastRoll = (rs['lastRoll'] as num?)?.toInt() ?? _lastRoll;
      _winner = rs['winner']?.toString();
      _winnerSeat = (rs['winnerSeat'] as num?)?.toInt();
      if (_winnerSeat == null) _finishReported = false;
      _status = (rs['status'] ?? _status).toString();
    });
    _reportRemoteFinish();
  }

  void _reportRemoteFinish() {
    if (!widget.isMultiplayer || _finishReported || _winnerSeat == null) return;
    _finishReported = true;
    final mySeat = widget.myPlayerIndex % 4;
    final iWon = _isTeammate(mySeat, _winnerSeat!);
    final score = _scoreFor(mySeat);
    widget.onScore(score);
    widget.onFinish(score + (iWon ? 450 : 60), iWon);
  }

  void _reset({String? preset, bool broadcast = false}) {
    if (preset != null) _soloPreset = preset;
    setState(() {
      _tokens = List.generate(4, (_) => [-1, -1, -1, -1]);
      _turn = 0;
      _dice = null;
      _lastRoll = 6;
      _rolling = false;
      _sixStreak = 0;
      _winner = null;
      _winnerSeat = null;
      _finishReported = false;
      _status = _effectiveTeam
          ? '2v2 Alliance: Red+Yellow (Alpha) vs Blue+Green (Bravo)'
          : 'Your turn (Red)! Roll 6 to enter the track.';
    });
    if (broadcast && (!widget.isMultiplayer || widget.isHost)) _broadcast();
  }

  void _broadcast() {
    if (!widget.isMultiplayer) return;
    widget.onPushState({
      'state': {
        'tokens': _tokens,
        'turn': _turn,
        'dice': _dice,
        'lastRoll': _lastRoll,
        'status': _status,
        'winner': _winner,
        'winnerSeat': _winnerSeat,
      },
      'turnSeat': _turn,
      'status': _winner != null ? 'FINISHED' : 'PLAYING',
      'winnerText': _winner,
    });
  }

  bool _isTeammate(int a, int b) => _effectiveTeam ? (a % 2) == (b % 2) : a == b;

  int _controlledSeat(int seat) {
    if (!_effectiveTeam) return seat;
    if (!_tokens[seat].every((s) => s >= _ludoHomeStep)) return seat;
    final partner = (seat + 2) % 4;
    return _tokens[partner].every((s) => s >= _ludoHomeStep) ? seat : partner;
  }

  int _nextSeat(int cur) {
    final idx = _activeSeats.indexOf(cur);
    return _activeSeats[(idx + 1) % _activeSeats.length];
  }

  int _globalIdx(int p, int step) {
    if (step < 0 || step > 50) return -1;
    return (_ludoStartOffsets[p] + step) % 52;
  }

  List<int> _movable(int p, int roll) {
    final out = <int>[];
    for (int i = 0; i < 4; i++) {
      final s = _tokens[p][i];
      if (s == -1 && roll == 6) {
        out.add(i);
      } else if (s >= 0 && s + roll <= _ludoHomeStep) {
        out.add(i);
      }
    }
    return out;
  }

  int _scoreFor(int p) {
    int sum = 0;
    for (final s in _tokens[p]) {
      if (s >= _ludoHomeStep) {
        sum += 150;
      } else if (s >= 0) {
        sum += (s + 1) * 2;
      }
    }
    return sum;
  }

  Future<void> _rollDice() async {
    if (!widget.started || _rolling || _winner != null || _dice != null) return;
    final mySeat = widget.isMultiplayer ? (widget.myPlayerIndex % 4) : 0;
    if (_turn != mySeat) return;

    setState(() => _rolling = true);
    XhareGameAudio.playDiceRoll().ignore();
    await Future.delayed(const Duration(milliseconds: 240));
    if (!mounted) return;
    final val = _rng.nextInt(6) + 1;
    if (val == 6) XhareGameAudio.playBonus().ignore();
    _handleRollResult(val);
  }

  void _handleRollResult(int val) {
    final newStreak = val == 6 ? _sixStreak + 1 : 0;
    if (newStreak >= 3) {
      final nt = _nextSeat(_turn);
      setState(() {
        _rolling = false;
        _lastRoll = val;
        _sixStreak = 0;
        _dice = null;
        _turn = nt;
        _status = 'Three 6s in a row! Turn passes to ${_ludoNames[nt]}.';
      });
      _broadcast();
      _scheduleBotIfNeeded();
      return;
    }

    final moveSeat = _controlledSeat(_turn);
    final movable = _movable(moveSeat, val);
    if (movable.isEmpty) {
      final prevName = _ludoNames[_turn];
      final nt = _nextSeat(_turn);
      setState(() {
        _rolling = false;
        _lastRoll = val;
        _sixStreak = 0;
        _dice = null;
        _turn = nt;
        _status = '$prevName rolled $val — skipped. ${_ludoNames[nt]}\'s turn.';
      });
      _broadcast();
      _scheduleBotIfNeeded();
      return;
    }

    final uniquePos = movable.map((i) => _tokens[moveSeat][i]).toSet();
    final mySeat = widget.isMultiplayer ? (widget.myPlayerIndex % 4) : 0;
    setState(() {
      _rolling = false;
      _lastRoll = val;
      _sixStreak = newStreak;
      _dice = val;
      _status = '${_ludoNames[_turn]} rolled $val! Tap a glowing token.';
    });
    _broadcast();

    if (_turn == mySeat && (movable.length == 1 || uniquePos.length == 1)) {
      Future.delayed(const Duration(milliseconds: 260), () {
        if (mounted && _dice == val && _winner == null) {
          _executeMove(moveSeat, movable.first, val);
        }
      });
    } else if (!widget.isMultiplayer && _turn != 0) {
      Future.delayed(const Duration(milliseconds: 680), () {
        if (!mounted || _winner != null) return;
        final pick = _pickBotToken(moveSeat, val, movable);
        _executeMove(moveSeat, pick, val);
      });
    }
  }

  int _pickBotToken(int seat, int roll, List<int> movable) {
    if (widget.level <= 1 && movable.length > 1 && _rng.nextDouble() < 0.35) {
      return movable[_rng.nextInt(movable.length)];
    }
    int best = movable.first;
    int bestScore = -9999;
    final capBonus = 150 + widget.level * 35;
    final safeBonus = 45 + widget.level * 15;
    for (final idx in movable) {
      final pos = _tokens[seat][idx];
      final target = pos == -1 ? 0 : pos + roll;
      int w = pos == -1 ? 55 : pos;
      if (target == _ludoHomeStep) w += 220 + widget.level * 20;
      if (target >= 51 && pos < 51) w += 120;
      final gTarget = _globalIdx(seat, target);
      if (gTarget >= 0 && _ludoSafe.contains(gTarget)) w += safeBonus;
      if (gTarget >= 0 && !_ludoSafe.contains(gTarget)) {
        for (int op = 0; op < 4; op++) {
          if (_isTeammate(seat, op)) continue;
          for (int ot = 0; ot < 4; ot++) {
            if (_globalIdx(op, _tokens[op][ot]) == gTarget) w += capBonus;
          }
        }
      }
      if (w > bestScore) {
        bestScore = w;
        best = idx;
      }
    }
    return best;
  }

  void _executeMove(int moveSeat, int tokenIdx, int rollVal) {
    if (!widget.started) return;
    final cur = _tokens[moveSeat][tokenIdx];
    final nextPos = cur == -1 ? 0 : cur + rollVal;
    _tokens[moveSeat][tokenIdx] = nextPos;

    String? captured;
    final gIdx = _globalIdx(moveSeat, nextPos);
    if (gIdx >= 0 && !_ludoSafe.contains(gIdx)) {
      for (int op = 0; op < 4; op++) {
        if (_isTeammate(moveSeat, op)) continue;
        for (int ot = 0; ot < 4; ot++) {
          if (_globalIdx(op, _tokens[op][ot]) == gIdx) {
            _tokens[op][ot] = -1;
            captured = _ludoNames[op];
          }
        }
      }
    }

    final mySeat = widget.isMultiplayer ? (widget.myPlayerIndex % 4) : 0;
    widget.onScore(_scoreFor(mySeat));
    if (captured != null || nextPos == _ludoHomeStep) {
      XhareGameAudio.playCapture().ignore();
    } else {
      XhareGameAudio.playMove().ignore();
    }

    final seatDone = _tokens[moveSeat].every((s) => s >= _ludoHomeStep);
    final partnerDone = !_effectiveTeam || _tokens[(moveSeat + 2) % 4].every((s) => s >= _ludoHomeStep);
    if (seatDone && partnerDone) {
      final winText = _effectiveTeam
          ? (moveSeat % 2 == 0 ? 'Team Alpha (Red + Yellow) Wins!' : 'Team Bravo (Blue + Green) Wins!')
          : '${_ludoNames[moveSeat]} Wins Ludo Royale!';
      setState(() {
        _winner = winText;
        _winnerSeat = moveSeat;
        _finishReported = true;
        _dice = null;
        _status = '🏆 $winText';
      });
      _broadcast();
      final iWon = _isTeammate(mySeat, moveSeat);
      widget.onFinish(_scoreFor(mySeat) + (iWon ? 450 : 60), iWon);
      return;
    }

    final bonus = rollVal == 6 || captured != null || nextPos == _ludoHomeStep;
    final actor = _ludoNames[_turn];
    final nextTurn = bonus ? _turn : _nextSeat(_turn);
    setState(() {
      _dice = null;
      _turn = nextTurn;
      if (rollVal != 6) _sixStreak = 0;
      _status = captured != null
          ? '💥 $actor captured $captured! Bonus roll!'
          : nextPos == _ludoHomeStep
              ? '👑 $actor reached Home! Bonus roll!'
              : rollVal == 6
                  ? '🎲 $actor rolled 6! Roll again!'
                  : '${_ludoNames[nextTurn]}\'s turn — Roll!';
    });
    _broadcast();
    _scheduleBotIfNeeded();
  }

  void _scheduleBotIfNeeded() {
    if (!widget.isMultiplayer && _turn != 0 && _winner == null && _dice == null) {
      Future.delayed(const Duration(milliseconds: 950), () {
        if (!mounted || _turn == 0 || _winner != null || _dice != null) return;
        final val = _rng.nextInt(6) + 1;
        _handleRollResult(val);
      });
    }
  }

  Offset _tokenBoardPos(int p, int t, int step) {
    if (step < 0) {
      final pad = _ludoYardPads[p][t];
      return Offset(pad[1], pad[0]);
    }
    if (step <= 50) {
      final rc = _ludoTrack[_globalIdx(p, step)];
      return Offset(rc[1] + 0.5, rc[0] + 0.5);
    }
    if (step <= 55) {
      final rc = _ludoHomeLanes[p][step - 51];
      return Offset(rc[1] + 0.5, rc[0] + 0.5);
    }
    final hc = _ludoHomeCenter[p];
    return Offset(hc[1], hc[0]);
  }

  Offset _rotOffset(Offset pt, int rotSteps) {
    double x = pt.dx;
    double y = pt.dy;
    for (int i = 0; i < rotSteps; i++) {
      final nx = 15.0 - y;
      final ny = x;
      x = nx;
      y = ny;
    }
    return Offset(x, y);
  }

  Widget _cornerPlayerBadge(int seat, int mySeat) {
    final active = _activeSeats.contains(seat);
    final isTurn = _turn == seat;
    final col = _ludoColors[seat];
    final idx = _activeSeats.indexOf(seat);
    final name = (widget.isMultiplayer && idx >= 0 && idx < widget.playerNames.length)
        ? widget.playerNames[idx]
        : (seat == mySeat ? '${_ludoNames[seat]} (YOU)' : (widget.isMultiplayer ? _ludoNames[seat] : '${_ludoNames[seat]} Bot'));
    final homeCount = _tokens[seat].where((s) => s >= _ludoHomeStep).length;
    return Expanded(
      child: Opacity(
        opacity: active ? 1.0 : 0.35,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: isTurn ? col.withValues(alpha: 0.22) : const Color(0xFF12121A),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: isTurn ? Colors.white : XhareColors.darkBorder, width: isTurn ? 1.8 : 1),
          ),
          child: Row(
            children: [
              CircleAvatar(radius: 5, backgroundColor: col),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800),
                ),
              ),
              Text('👑$homeCount', style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: XhareColors.warning)),
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(8)),
                child: Text('🎲 ${isTurn ? (_dice ?? _lastRoll) : '—'}',
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Colors.white)),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final mySeat = widget.isMultiplayer ? (widget.myPlayerIndex % 4) : 0;
    final rotSteps = (3 - mySeat + 4) % 4;
    final topLeftSeat = (mySeat + 1) % 4;
    final topRightSeat = (mySeat + 2) % 4;
    final bottomLeftSeat = mySeat;
    final bottomRightSeat = (mySeat + 3) % 4;
    final moveSeat = _controlledSeat(_turn);
    final movable = (_dice != null && _turn == mySeat) ? _movable(moveSeat, _dice!).toSet() : <int>{};

    return Column(
      children: [
        if (!widget.isMultiplayer)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                for (final item in const [('2p', '1v1 Bot'), ('4p', '4P Classic'), ('2v2', '2v2 Teams')])
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(
                        item.$2,
                        style: const TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                        ),
                      ),
                      selected: _soloPreset == item.$1,
                      selectedColor: XhareColors.primary,
                      backgroundColor: const Color(0xFF1A1A20),
                      checkmarkColor: Colors.white,
                      onSelected: (_) => _reset(preset: item.$1),
                    ),
                  ),
              ],
            ),
          ),

        // Turn banner
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: _ludoColors[_turn].withValues(alpha: 0.16),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: _ludoColors[_turn].withValues(alpha: 0.55)),
          ),
          child: Row(
            children: [
              CircleAvatar(radius: 6, backgroundColor: _ludoColors[_turn]),
              const SizedBox(width: 8),
              Expanded(child: Text(_status, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800))),
              TextButton(
                onPressed: (!widget.isMultiplayer || widget.isHost)
                    ? () => _reset(broadcast: widget.isMultiplayer)
                    : null,
                style: TextButton.styleFrom(minimumSize: Size.zero, padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4)),
                child: const Text('Reset', style: TextStyle(fontSize: 11.5, color: XhareColors.accent, fontWeight: FontWeight.w800)),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),

        // Top Corner Players + Dice Strip
        Row(
          children: [
            _cornerPlayerBadge(topLeftSeat, mySeat),
            const SizedBox(width: 8),
            _cornerPlayerBadge(topRightSeat, mySeat),
          ],
        ),
        const SizedBox(height: 8),

        // REAL CLASSIC 15x15 LUDO KING BOARD — Rotated so YOUR yard is ALWAYS Bottom-Left!
        LayoutBuilder(
          builder: (context, constraints) {
            const borderW = 4.0;
            final screenH = MediaQuery.of(context).size.height;
            final outerSize = min(constraints.maxWidth, min(screenH * 0.50, 420.0));
            final innerSize = outerSize - borderW * 2;
            final cell = innerSize / 15.0;

            // Group tokens by rotated cell so stacked tokens offset neatly
            final Map<String, List<(int, int, Offset, int)>> buckets = {};
            for (final p in _activeSeats) {
              for (int t = 0; t < 4; t++) {
                final step = _tokens[p][t];
                final pos = _rotOffset(_tokenBoardPos(p, t, step), rotSteps);
                final key = '${pos.dx.toStringAsFixed(1)}_${pos.dy.toStringAsFixed(1)}';
                buckets.putIfAbsent(key, () => []).add((p, t, pos, step));
              }
            }

            final tokenWidgets = <Widget>[];
            for (final group in buckets.values) {
              final n = group.length;
              for (int i = 0; i < n; i++) {
                final item = group[i];
                final p = item.$1;
                final t = item.$2;
                final pos = item.$3;
                final step = item.$4;
                final angle = n > 1 ? (i / n) * pi * 2 : 0.0;
                final spread = n > 1 ? 0.22 : 0.0;
                final canTap = widget.started && p == moveSeat && movable.contains(t);
                final diameter = cell * (canTap ? 1.15 : (n > 2 ? 0.72 : (n == 2 ? 0.82 : 0.94)));
                final left = (pos.dx + cos(angle) * spread) * cell - diameter / 2;
                final top = (pos.dy + sin(angle) * spread) * cell - diameter / 2;

                tokenWidgets.add(
                  AnimatedPositioned(
                    key: ValueKey('tok_${p}_$t'),
                    duration: const Duration(milliseconds: 220),
                    curve: Curves.easeOutCubic,
                    left: left,
                    top: top,
                    width: diameter,
                    height: diameter,
                    child: GestureDetector(
                      onTap: canTap && _dice != null ? () => _executeMove(p, t, _dice!) : null,
                      child: Container(
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: RadialGradient(
                            center: const Alignment(-0.35, -0.35),
                            colors: [Colors.white.withValues(alpha: 0.7), _ludoColors[p], _ludoColors[p].withValues(alpha: 0.85)],
                          ),
                          border: Border.all(color: canTap ? Colors.amberAccent : Colors.white, width: canTap ? 3 : 2),
                          boxShadow: [
                            BoxShadow(
                              color: canTap ? Colors.amberAccent.withValues(alpha: 0.9) : Colors.black54,
                              blurRadius: canTap ? 10 : 4,
                            ),
                          ],
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          step >= _ludoHomeStep ? '★' : '${t + 1}',
                          style: TextStyle(
                            fontSize: diameter * 0.45,
                            fontWeight: FontWeight.w900,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ),
                  ),
                );
              }
            }

            return Container(
              width: outerSize,
              height: outerSize,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: const Color(0xFFF59E0B), width: borderW),
                boxShadow: const [BoxShadow(color: Colors.black87, blurRadius: 20)],
              ),
              clipBehavior: Clip.antiAlias,
              child: SizedBox(
                width: innerSize,
                height: innerSize,
                child: Stack(
                  children: [
                    Positioned.fill(
                      child: CustomPaint(
                        painter: _ClassicLudoBoardPainter(
                          activeTurn: _turn,
                          activeSeats: _activeSeats.toSet(),
                          homeCounts: [for (int p = 0; p < 4; p++) _tokens[p].where((s) => s >= _ludoHomeStep).length],
                          rotSteps: rotSteps,
                        ),
                      ),
                    ),
                    ...tokenWidgets,
                  ],
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 8),

        // Bottom Corner Players + Dice Strip
        Row(
          children: [
            _cornerPlayerBadge(bottomLeftSeat, mySeat),
            const SizedBox(width: 8),
            _cornerPlayerBadge(bottomRightSeat, mySeat),
          ],
        ),
        const SizedBox(height: 12),

        // 3D Pip Dice Control Bar
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _PipDiceButton(
              value: _dice ?? _lastRoll,
              rolling: _rolling,
              color: _ludoColors[_turn],
              enabled: widget.started && !_rolling && _winner == null && _dice == null && _turn == mySeat,
              label: _rolling
                  ? 'Rolling...'
                  : _dice != null
                      ? 'Pick Token ($_dice)'
                      : _turn == mySeat
                          ? 'Roll Dice'
                          : '${_ludoNames[_turn]}...',
              onTap: _rollDice,
            ),
          ],
        ),
      ],
    );
  }
}

class _PipDiceButton extends StatelessWidget {
  final int value;
  final bool rolling;
  final Color color;
  final bool enabled;
  final String label;
  final VoidCallback onTap;

  const _PipDiceButton({
    required this.value,
    required this.rolling,
    required this.color,
    required this.enabled,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: enabled ? onTap : null,
      child: AnimatedOpacity(
        duration: const Duration(milliseconds: 160),
        opacity: enabled ? 1.0 : 0.55,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
          decoration: BoxDecoration(
            gradient: LinearGradient(colors: [color, const Color(0xFF151520)]),
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: color, width: 2),
            boxShadow: enabled ? [BoxShadow(color: color.withValues(alpha: 0.45), blurRadius: 14)] : null,
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(10),
                  boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 4)],
                ),
                child: CustomPaint(painter: _PipDicePainter(value: value)),
              ),
              const SizedBox(width: 12),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: Colors.white)),
                  Text('Rolled: $value', style: const TextStyle(fontSize: 10.5, color: Colors.white70)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PipDicePainter extends CustomPainter {
  final int value;
  const _PipDicePainter({required this.value});

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final paint = Paint()..color = value == 6 ? const Color(0xFFE11D48) : const Color(0xFF111827);
    const map = {
      1: [Offset(0.5, 0.5)],
      2: [Offset(0.28, 0.28), Offset(0.72, 0.72)],
      3: [Offset(0.28, 0.28), Offset(0.5, 0.5), Offset(0.72, 0.72)],
      4: [Offset(0.28, 0.28), Offset(0.72, 0.28), Offset(0.28, 0.72), Offset(0.72, 0.72)],
      5: [Offset(0.28, 0.28), Offset(0.72, 0.28), Offset(0.5, 0.5), Offset(0.28, 0.72), Offset(0.72, 0.72)],
      6: [Offset(0.28, 0.24), Offset(0.72, 0.24), Offset(0.28, 0.5), Offset(0.72, 0.5), Offset(0.28, 0.76), Offset(0.72, 0.76)],
    };
    for (final pt in map[value] ?? map[6]!) {
      canvas.drawCircle(Offset(pt.dx * w, pt.dy * h), w * 0.1, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _PipDicePainter old) => old.value != value;
}

class _ClassicLudoBoardPainter extends CustomPainter {
  final int activeTurn;
  final Set<int> activeSeats;
  final List<int> homeCounts;
  final int rotSteps;

  _ClassicLudoBoardPainter({required this.activeTurn, required this.activeSeats, required this.homeCounts, this.rotSteps = 0});

  void _drawStar(Canvas canvas, Offset c, double r, Color color) {
    final path = Path();
    for (int i = 0; i < 10; i++) {
      final rad = (i.isEven ? r : r * 0.44);
      final ang = -pi / 2 + i * pi / 5;
      final pt = Offset(c.dx + cos(ang) * rad, c.dy + sin(ang) * rad);
      if (i == 0) {
        path.moveTo(pt.dx, pt.dy);
      } else {
        path.lineTo(pt.dx, pt.dy);
      }
    }
    path.close();
    canvas.drawPath(path, Paint()..color = color);
  }

  @override
  void paint(Canvas canvas, Size size) {
    final cell = size.width / 15.0;
    canvas.save();
    if (rotSteps != 0) {
      canvas.translate(size.width / 2, size.height / 2);
      canvas.rotate(rotSteps * pi / 2);
      canvas.translate(-size.width / 2, -size.height / 2);
    }
    // White track base
    canvas.drawRect(Offset.zero & size, Paint()..color = const Color(0xFFF8FAFC));

    // Draw track cell highlights + grid
    final gridPaint = Paint()
      ..color = const Color(0xFF94A3B8)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.8;

    for (int r = 0; r < 15; r++) {
      for (int c = 0; c < 15; c++) {
        final inYard = (r < 6 && c < 6) || (r < 6 && c >= 9) || (r >= 9 && c < 6) || (r >= 9 && c >= 9);
        final inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
        if (inYard || inCenter) continue;

        final rect = Rect.fromLTWH(c * cell, r * cell, cell, cell);
        Color? fill;
        Color? star;
        if (r == 7 && c >= 1 && c <= 5) fill = _ludoColors[0];
        if (c == 7 && r >= 1 && r <= 5) fill = _ludoColors[1];
        if (r == 7 && c >= 9 && c <= 13) fill = _ludoColors[2];
        if (c == 7 && r >= 9 && r <= 13) fill = _ludoColors[3];
        if (r == 6 && c == 1) { fill = _ludoColors[0]; star = Colors.white; }
        if (r == 1 && c == 8) { fill = _ludoColors[1]; star = Colors.white; }
        if (r == 8 && c == 13) { fill = _ludoColors[2]; star = const Color(0xFF111827); }
        if (r == 13 && c == 6) { fill = _ludoColors[3]; star = Colors.white; }
        if (r == 2 && c == 6) { fill = const Color(0xFFFEF3C7); star = _ludoColors[1]; }
        if (r == 6 && c == 12) { fill = const Color(0xFFFEF3C7); star = const Color(0xFFCA8A04); }
        if (r == 12 && c == 8) { fill = const Color(0xFFFEF3C7); star = _ludoColors[3]; }
        if (r == 8 && c == 2) { fill = const Color(0xFFFEF3C7); star = _ludoColors[0]; }

        if (fill != null) canvas.drawRect(rect, Paint()..color = fill);
        canvas.drawRect(rect, gridPaint);
        if (star != null) _drawStar(canvas, rect.center, cell * 0.34, star);
      }
    }

    // 4 Corner Yards (6x6)
    final yardRects = [
      Rect.fromLTWH(0, 0, cell * 6, cell * 6),
      Rect.fromLTWH(cell * 9, 0, cell * 6, cell * 6),
      Rect.fromLTWH(cell * 9, cell * 9, cell * 6, cell * 6),
      Rect.fromLTWH(0, cell * 9, cell * 6, cell * 6),
    ];
    for (int p = 0; p < 4; p++) {
      final yr = yardRects[p];
      final col = activeSeats.contains(p) ? _ludoColors[p] : _ludoColors[p].withValues(alpha: 0.35);
      canvas.drawRect(yr, Paint()..color = col);
      if (activeTurn == p) {
        canvas.drawRect(
          yr.deflate(2),
          Paint()..color = Colors.white..style = PaintingStyle.stroke..strokeWidth = 3.5,
        );
      }
      final inner = yr.deflate(cell * 0.85);
      canvas.drawRRect(
        RRect.fromRectAndRadius(inner, Radius.circular(cell * 0.55)),
        Paint()..color = Colors.white,
      );
      for (int t = 0; t < 4; t++) {
        final pad = _ludoYardPads[p][t];
        final center = Offset(pad[1] * cell, pad[0] * cell);
        canvas.drawCircle(center, cell * 0.55, Paint()..color = col.withValues(alpha: 0.22));
        canvas.drawCircle(center, cell * 0.55, Paint()..color = col..style = PaintingStyle.stroke..strokeWidth = 2);
      }
    }

    // Center 3x3 Home Crown Triangles
    final cLeft = cell * 6;
    final cTop = cell * 6;
    final cRight = cell * 9;
    final cBottom = cell * 9;
    final mid = Offset(cell * 7.5, cell * 7.5);
    final triList = [
      ([Offset(cLeft, cTop), mid, Offset(cLeft, cBottom)], _ludoColors[0]),
      ([Offset(cLeft, cTop), Offset(cRight, cTop), mid], _ludoColors[1]),
      ([Offset(cRight, cTop), Offset(cRight, cBottom), mid], _ludoColors[2]),
      ([Offset(cLeft, cBottom), Offset(cRight, cBottom), mid], _ludoColors[3]),
    ];
    for (final tri in triList) {
      final path = Path()
        ..moveTo(tri.$1[0].dx, tri.$1[0].dy)
        ..lineTo(tri.$1[1].dx, tri.$1[1].dy)
        ..lineTo(tri.$1[2].dx, tri.$1[2].dy)
        ..close();
      canvas.drawPath(path, Paint()..color = tri.$2);
      canvas.drawPath(path, Paint()..color = const Color(0xFF0F172A)..style = PaintingStyle.stroke..strokeWidth = 1.2);
    }
    canvas.drawCircle(mid, cell * 0.55, Paint()..color = const Color(0xFF111827));
    canvas.drawCircle(mid, cell * 0.55, Paint()..color = const Color(0xFFFBBF24)..style = PaintingStyle.stroke..strokeWidth = 2);
    _drawStar(canvas, mid, cell * 0.34, const Color(0xFFFBBF24));
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _ClassicLudoBoardPainter old) => true;
}

// =============================================================================
// 2. CHECKERS PRO — MULTI-JUMP CHAIN CAPTURES (CUT 2, 3, 4+ IN ONE TURN!)
// =============================================================================

class _ChkMove {
  final int from;
  final int to;
  final int? captured;
  const _ChkMove(this.from, this.to, [this.captured]);
}

class _CheckersProGame extends StatefulWidget {
  final bool isMultiplayer;
  final bool isHost;
  final bool started;
  final int level;
  final int myPlayerIndex;
  final Map<String, dynamic>? remoteState;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  final GameStatePushCallback onPushState;

  const _CheckersProGame({
    required this.isMultiplayer,
    required this.isHost,
    required this.started,
    this.level = 1,
    required this.myPlayerIndex,
    required this.remoteState,
    required this.onScore,
    required this.onFinish,
    required this.onPushState,
  });

  @override
  State<_CheckersProGame> createState() => _CheckersProGameState();
}

class _CheckersProGameState extends State<_CheckersProGame> {
  late List<int> _board;
  int _turn = 1; // 1 Pink bottom, -1 Cyan top
  int? _selected;
  int? _chainPiece;
  int _chainCount = 0;
  int _myCaps = 0;
  int _oppCaps = 0;
  int _winner = 0;
  bool _finishReported = false;
  String _banner = 'Pink Turn · Cut 2, 3, 4+ in a single chain!';

  @override
  void initState() {
    super.initState();
    _reset();
    final rs = widget.remoteState;
    if (widget.isMultiplayer && rs != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final latest = widget.remoteState;
        if (mounted && latest != null) _applyRemoteState(latest);
      });
    }
  }

  @override
  void didUpdateWidget(covariant _CheckersProGame oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isMultiplayer && widget.remoteState != null && widget.remoteState != oldWidget.remoteState) {
      _applyRemoteState(widget.remoteState!);
    }
  }

  void _applyRemoteState(Map<String, dynamic> rs) {
    if (rs['board'] is! List || (rs['board'] as List).length != 64) return;
    setState(() {
      _board = (rs['board'] as List).map((e) => (e as num).toInt()).toList();
      _turn = (rs['turn'] as num?)?.toInt() ?? 1;
      _chainPiece = (rs['chainPiece'] as num?)?.toInt();
      _winner = (rs['winner'] as num?)?.toInt() ?? 0;
      if (_winner == 0) {
        _finishReported = false;
        _banner = _turn == -1
            ? 'Cyan Turn · Chain-cut multiple pieces in one turn!'
            : 'Your Turn (Pink) · Chain-cut multiple pieces in one turn!';
      }
      _selected = _chainPiece;
    });
    _reportRemoteWinner();
  }

  int _capturesForSide(int side) {
    final remaining = _board.where((v) => (v > 0 ? 1 : v < 0 ? -1 : 0) == -side).length;
    return max(0, 12 - remaining);
  }

  void _reportRemoteWinner() {
    if (!widget.isMultiplayer || _finishReported || _winner == 0) return;
    _finishReported = true;
    final mySide = widget.myPlayerIndex % 2 == 0 ? 1 : -1;
    final won = _winner == mySide;
    final caps = _capturesForSide(mySide);
    final pts = caps * 50 + (won ? 300 : 40);
    widget.onScore(pts);
    widget.onFinish(pts, won);
  }

  void _reset({bool broadcast = false}) {
    final b = List.filled(64, 0);
    for (int r = 0; r < 8; r++) {
      for (int c = 0; c < 8; c++) {
        if ((r + c) % 2 == 1) {
          if (r < 3) b[r * 8 + c] = -1;
          if (r > 4) b[r * 8 + c] = 1;
        }
      }
    }
    setState(() {
      _board = b;
      _turn = 1;
      _selected = null;
      _chainPiece = null;
      _chainCount = 0;
      _myCaps = 0;
      _oppCaps = 0;
      _winner = 0;
      _finishReported = false;
      _banner = 'Pink Turn · Multi-jump chain cuts enabled!';
    });
    if (broadcast && (!widget.isMultiplayer || widget.isHost)) {
      widget.onPushState({
        'state': {'board': _board, 'turn': 1, 'chainPiece': null, 'winner': 0},
        'turnSeat': 0,
        'status': 'PLAYING',
        'winnerText': null,
      });
    }
  }

  List<_ChkMove> _movesForPiece(List<int> b, int idx, bool jumpsOnly) {
    final piece = b[idx];
    if (piece == 0) return const [];
    final side = piece > 0 ? 1 : -1;
    final isKing = piece.abs() == 2;
    final r = idx ~/ 8;
    final c = idx % 8;

    // International / Sri Lankan Draughts rules:
    // - Regular pieces step forward diagonally; Kings step all 4 diagonals.
    // - Captures (including backward multi-jump chain cuts!) are legal in ALL 4 diagonals!
    const captureDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    final stepDirs = <List<int>>[];
    if (side == 1 || isKing) stepDirs.addAll(const [[-1, -1], [-1, 1]]);
    if (side == -1 || isKing) stepDirs.addAll(const [[1, -1], [1, 1]]);

    final jumps = <_ChkMove>[];
    for (final d in captureDirs) {
      final nr = r + d[0];
      final nc = c + d[1];
      if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
      final mid = nr * 8 + nc;
      if (b[mid] != 0 && (b[mid] > 0 ? 1 : -1) != side) {
        final jr = nr + d[0];
        final jc = nc + d[1];
        if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8 && b[jr * 8 + jc] == 0) {
          jumps.add(_ChkMove(idx, jr * 8 + jc, mid));
        }
      }
    }
    if (jumps.isNotEmpty || jumpsOnly) return jumps;

    final steps = <_ChkMove>[];
    for (final d in stepDirs) {
      final nr = r + d[0];
      final nc = c + d[1];
      if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
      final mid = nr * 8 + nc;
      if (b[mid] == 0) {
        steps.add(_ChkMove(idx, mid));
      }
    }
    return steps;
  }

  List<_ChkMove> _allMoves(List<int> b, int side, int? locked) {
    if (locked != null) return _movesForPiece(b, locked, true);
    final jumps = <_ChkMove>[];
    final steps = <_ChkMove>[];
    for (int i = 0; i < 64; i++) {
      if ((b[i] > 0 ? 1 : (b[i] < 0 ? -1 : 0)) != side) continue;
      jumps.addAll(_movesForPiece(b, i, true));
      if (jumps.isEmpty) steps.addAll(_movesForPiece(b, i, false));
    }
    return jumps.isNotEmpty ? jumps : steps;
  }

  (int, List<_ChkMove>) _bestBotChain(List<int> b, int side, int? locked) {
    final moves = _allMoves(b, side, locked);
    if (moves.isEmpty) return (-999, const []);
    if (widget.level <= 1 && locked == null && moves.length > 1 && Random().nextDouble() < 0.4) {
      return (0, [moves[Random().nextInt(moves.length)]]);
    }
    int bestScore = -9999;
    List<_ChkMove> bestChain = [moves.first];
    final trapPenalty = widget.level >= 3 ? 42 : (widget.level == 2 ? 25 : 10);
    for (final m in moves) {
      final nb = List<int>.from(b);
      var p = nb[m.from];
      nb[m.from] = 0;
      if (m.captured != null) nb[m.captured!] = 0;
      final toR = m.to ~/ 8;
      if (p == 1 && toR == 0) p = 2;
      if (p == -1 && toR == 7) p = -2;
      nb[m.to] = p;

      int sc = (m.captured != null ? (45 + widget.level * 10) : 0) + (side == -1 ? toR : 7 - toR);
      if (p.abs() == 2 && b[m.from].abs() == 1) sc += 25 + widget.level * 5;
      if (m.captured != null) {
        final more = _movesForPiece(nb, m.to, true);
        if (more.isNotEmpty) {
          final sub = _bestBotChain(nb, side, m.to);
          if (sc + sub.$1 > bestScore) {
            bestScore = sc + sub.$1;
            bestChain = [m, ...sub.$2];
          }
          continue;
        }
      }
      if (_allMoves(nb, -side, null).any((om) => om.captured != null)) sc -= trapPenalty;
      if (sc > bestScore) {
        bestScore = sc;
        bestChain = [m];
      }
    }
    return (bestScore, bestChain);
  }

  void _applyMove(_ChkMove m) {
    final mySide = widget.isMultiplayer ? (widget.myPlayerIndex % 2 == 0 ? 1 : -1) : 1;
    var piece = _board[m.from];
    _board[m.from] = 0;
    if (m.captured != null) {
      _board[m.captured!] = 0;
      _chainCount++;
      XhareGameAudio.playCapture().ignore();
      if (_turn == mySide) {
        _myCaps++;
        widget.onScore(_myCaps * 50 + (_chainCount > 1 ? _chainCount * 35 : 0));
      } else {
        _oppCaps++;
      }
    } else {
      XhareGameAudio.playMove().ignore();
    }
    final toRow = m.to ~/ 8;
    if (piece == 1 && toRow == 0) piece = 2;
    if (piece == -1 && toRow == 7) piece = -2;
    _board[m.to] = piece;

    // MULTI-JUMP CHAIN CONTINUATION (2, 3, 4+ cuts in one turn!)
    if (m.captured != null) {
      final followUps = _movesForPiece(_board, m.to, true);
      if (followUps.isNotEmpty) {
        setState(() {
          _chainPiece = m.to;
          _selected = m.to;
          _banner = '🔥 ${_chainCount}x MULTI-JUMP! Cut again!';
        });
        if (widget.isMultiplayer) {
          widget.onPushState({
            'state': {'board': _board, 'turn': _turn, 'chainPiece': _chainPiece, 'winner': 0},
            'turnSeat': _turn == 1 ? 0 : 1,
            'status': 'PLAYING',
            'winnerText': null,
          });
        }
        if (!widget.isMultiplayer && _turn == -1) {
          Future.delayed(const Duration(milliseconds: 340), _botStep);
        }
        return;
      }
    }

    final nextTurn = -_turn;
    final oppCanMove = _allMoves(_board, nextTurn, null).isNotEmpty;
    final prevChain = _chainCount;
    _chainPiece = null;
    _selected = null;
    _chainCount = 0;

    if (!oppCanMove) {
      final winLabel = _turn == 1 ? 'Pink Wins Checkers Pro!' : 'Cyan Wins Checkers Pro!';
      setState(() {
        _winner = _turn;
        _finishReported = true;
        _banner = '🏆 $winLabel';
      });
      if (widget.isMultiplayer) {
        widget.onPushState({
          'state': {'board': _board, 'turn': nextTurn, 'chainPiece': null, 'winner': _winner},
          'turnSeat': nextTurn == 1 ? 0 : 1,
          'status': 'FINISHED',
          'winnerText': winLabel,
        });
      }
      widget.onFinish(_myCaps * 50 + (_winner == mySide ? 300 : 30), _winner == mySide);
      return;
    }

    setState(() {
      _turn = nextTurn;
      _banner = prevChain >= 2
          ? '💥 ${prevChain}x Multi-Cut! ${nextTurn == 1 ? 'Pink' : 'Cyan'} turn'
          : (nextTurn == 1 ? 'Your Turn (Pink)' : 'Cyan Thinking...');
    });
    if (widget.isMultiplayer) {
      widget.onPushState({
        'state': {'board': _board, 'turn': _turn, 'chainPiece': null, 'winner': 0},
        'turnSeat': _turn == 1 ? 0 : 1,
        'status': 'PLAYING',
        'winnerText': null,
      });
    }
    if (!widget.isMultiplayer && _turn == -1) {
      Future.delayed(const Duration(milliseconds: 340), _botStep);
    }
  }

  void _botStep() {
    if (!mounted || _winner != 0 || _turn != -1) return;
    final chain = _bestBotChain(_board, -1, _chainPiece).$2;
    if (chain.isEmpty) {
      setState(() => _winner = 1);
      widget.onFinish(_myCaps * 50 + 300, true);
      return;
    }
    _applyMove(chain.first);
  }

  void _tapSquare(int idx) {
    if (!widget.started || _winner != 0) return;
    final mySide = widget.isMultiplayer ? (widget.myPlayerIndex % 2 == 0 ? 1 : -1) : 1;
    if (_turn != mySide) return;

    final legal = _allMoves(_board, _turn, _chainPiece);
    if (_selected != null) {
      for (final m in legal) {
        if (m.from == _selected && m.to == idx) {
          _applyMove(m);
          return;
        }
      }
    }
    if (_chainPiece != null) {
      setState(() => _selected = _chainPiece);
      return;
    }
    if (legal.any((m) => m.from == idx)) {
      setState(() => _selected = idx);
    }
  }

  @override
  Widget build(BuildContext context) {
    final mySide = widget.isMultiplayer ? (widget.myPlayerIndex % 2 == 0 ? 1 : -1) : 1;
    final legal = _winner == 0 ? _allMoves(_board, _turn, _chainPiece) : const <_ChkMove>[];
    final mustJump = legal.any((m) => m.captured != null);
    final jumpSources = legal.map((m) => m.from).toSet();
    final activeMoves = _selected != null ? legal.where((m) => m.from == _selected).toList() : const <_ChkMove>[];
    final targetSet = activeMoves.map((m) => m.to).toSet();
    final enemyTargetSet = activeMoves.where((m) => m.captured != null).map((m) => m.captured!).toSet();

    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Pink Cuts: $_myCaps', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: XhareColors.primary)),
            Expanded(
              child: Text(_banner,
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: _chainPiece != null ? XhareColors.warning : Colors.white)),
            ),
            Text('Cyan: $_oppCaps', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: XhareColors.accent)),
          ],
        ),
        if (mustJump && _turn == mySide && _winner == 0)
          Container(
            margin: const EdgeInsets.only(top: 6),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: XhareColors.warning.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: XhareColors.warning.withValues(alpha: 0.5)),
            ),
            child: Text(
              _chainPiece != null ? '🔥 MULTI-JUMP CHAIN (${_chainCount}x)! Tap glowing green square!' : '⚡ Capture available! Tap a gold-ringed piece.',
              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: XhareColors.warning),
            ),
          ),
        const SizedBox(height: 8),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 344),
          child: AspectRatio(
            aspectRatio: 1,
            child: Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: const Color(0xFF4A3020), width: 5),
                boxShadow: const [BoxShadow(color: Colors.black87, blurRadius: 22, offset: Offset(0, 8))],
              ),
              clipBehavior: Clip.antiAlias,
              child: GridView.builder(
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 8),
                itemCount: 64,
                itemBuilder: (_, i) {
                  final r = i ~/ 8;
                  final c = i % 8;
                  final dark = (r + c) % 2 == 1;
                  final piece = _board[i];
                  final isSel = _selected == i;
                  final isTarget = targetSet.contains(i);
                  final isJumpSrc = mustJump && _turn == mySide && jumpSources.contains(i);
                  final isVictim = enemyTargetSet.contains(i);

                  return GestureDetector(
                    onTap: () => _tapSquare(i),
                    child: Container(
                      decoration: BoxDecoration(
                        gradient: isTarget
                            ? LinearGradient(colors: [XhareColors.success.withValues(alpha: 0.45), XhareColors.success.withValues(alpha: 0.25)])
                            : isSel
                                ? LinearGradient(colors: [XhareColors.warning.withValues(alpha: 0.45), XhareColors.warning.withValues(alpha: 0.25)])
                                : LinearGradient(
                                    begin: Alignment.topLeft,
                                    end: Alignment.bottomRight,
                                    colors: dark
                                        ? const [Color(0xFF121622), Color(0xFF0A0D16)]
                                        : const [Color(0xFF343A52), Color(0xFF262B3E)],
                                  ),
                      ),
                      alignment: Alignment.center,
                      child: piece == 0
                          ? (isTarget
                              ? Container(
                                  width: 12,
                                  height: 12,
                                  decoration: const BoxDecoration(
                                    shape: BoxShape.circle,
                                    color: XhareColors.success,
                                    boxShadow: [BoxShadow(color: XhareColors.success, blurRadius: 10)],
                                  ),
                                )
                              : null)
                          : Container(
                              width: 31,
                              height: 31,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: RadialGradient(
                                  center: const Alignment(-0.32, -0.32),
                                  colors: piece > 0
                                      ? const [Color(0xFFFF8FA8), Color(0xFFFE2C55), Color(0xFF881337)]
                                      : const [Color(0xFFA5F3FC), Color(0xFF06B6D4), Color(0xFF164E63)],
                                ),
                                border: Border.all(
                                  color: isVictim
                                      ? Colors.redAccent
                                      : isJumpSrc
                                          ? Colors.amberAccent
                                          : Colors.white70,
                                  width: (isJumpSrc || isVictim) ? 2.5 : 1.6,
                                ),
                                boxShadow: const [BoxShadow(color: Colors.black54, blurRadius: 5, offset: Offset(0, 2))],
                              ),
                              alignment: Alignment.center,
                              child: Container(
                                width: 21,
                                height: 21,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  border: Border.all(color: Colors.white.withValues(alpha: 0.28), width: 1),
                                ),
                                alignment: Alignment.center,
                                child: piece.abs() == 2
                                    ? CustomPaint(size: const Size(14, 14), painter: _GoldCrownPainter())
                                    : null,
                              ),
                            ),
                    ),
                  );
                },
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        OutlinedButton(
          onPressed: (!widget.isMultiplayer || widget.isHost)
              ? () => _reset(broadcast: widget.isMultiplayer)
              : null,
          child: const Text('Reset Checkers Pro', style: TextStyle(fontWeight: FontWeight.w800)),
        ),
      ],
    );
  }
}

class _GoldCrownPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final path = Path()
      ..moveTo(w * 0.1, h * 0.8)
      ..lineTo(w * 0.05, h * 0.25)
      ..lineTo(w * 0.32, h * 0.52)
      ..lineTo(w * 0.5, h * 0.14)
      ..lineTo(w * 0.68, h * 0.52)
      ..lineTo(w * 0.95, h * 0.25)
      ..lineTo(w * 0.9, h * 0.8)
      ..close();
    canvas.drawPath(path, Paint()..color = const Color(0xFFFDE047));
    canvas.drawPath(path, Paint()..color = const Color(0xFF713F12)..style = PaintingStyle.stroke..strokeWidth = 1.1);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

// =============================================================================
// 3. CONNECT FOUR — ROYAL BLUE RACK + COLUMN ARROWS + 4-PLY MINIMAX AI
// =============================================================================

class _ConnectFourGame extends StatefulWidget {
  final bool isMultiplayer;
  final bool isHost;
  final bool started;
  final int level;
  final int myPlayerIndex;
  final Map<String, dynamic>? remoteState;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  final GameRichFinishCallback? onFinishRich;
  final GameStatePushCallback onPushState;

  const _ConnectFourGame({
    required this.isMultiplayer,
    required this.isHost,
    required this.started,
    this.level = 1,
    required this.myPlayerIndex,
    required this.remoteState,
    required this.onScore,
    required this.onFinish,
    this.onFinishRich,
    required this.onPushState,
  });

  @override
  State<_ConnectFourGame> createState() => _ConnectFourGameState();
}

class _ConnectFourGameState extends State<_ConnectFourGame> {
  static const _rows = 6;
  static const _cols = 7;
  late List<int> _grid;
  int _turn = 1;
  int _winner = 0;
  int _lastCell = -1;
  Set<int> _winSet = {};
  int _p1Wins = 0;
  int _p2Wins = 0;
  bool _finishReported = false;

  @override
  void initState() {
    super.initState();
    _reset();
    final rs = widget.remoteState;
    if (widget.isMultiplayer && rs != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final latest = widget.remoteState;
        if (mounted && latest != null) _applyRemoteState(latest);
      });
    }
  }

  @override
  void didUpdateWidget(covariant _ConnectFourGame oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isMultiplayer && widget.remoteState != null && widget.remoteState != oldWidget.remoteState) {
      _applyRemoteState(widget.remoteState!);
    }
  }

  void _applyRemoteState(Map<String, dynamic> rs) {
    if (rs['grid'] is! List || (rs['grid'] as List).length != 42) return;
    setState(() {
      _grid = (rs['grid'] as List).map((e) => (e as num).toInt()).toList();
      _turn = (rs['turn'] as num?)?.toInt() ?? 1;
      _lastCell = (rs['lastCell'] as num?)?.toInt() ?? -1;
      final res = _checkWin(_grid);
      _winner = (rs['winner'] as num?)?.toInt() ?? res.$1;
      if (_winner == 0) _finishReported = false;
      _winSet = res.$2;
    });
    _reportRemoteWinner();
  }

  void _reportRemoteWinner() {
    if (!widget.isMultiplayer || _finishReported || _winner == 0) return;
    _finishReported = true;
    final mySide = widget.myPlayerIndex % 2 == 0 ? 1 : 2;
    final isDraw = _winner == 3;
    final won = !isDraw && _winner == mySide;
    final pts = isDraw ? 90 : (won ? 250 : 60);
    widget.onScore(pts);
    widget.onFinishRich?.call(
      pts,
      won,
      isDraw: isDraw,
      winnerLabel: isDraw ? 'Draw!' : (_winner == 1 ? 'Red' : 'Yellow'),
    );
    widget.onFinish(pts, won);
  }

  void _reset({bool broadcast = false}) {
    setState(() {
      _grid = List.filled(42, 0);
      _turn = 1;
      _winner = 0;
      _lastCell = -1;
      _winSet = {};
      _finishReported = false;
    });
    if (broadcast && (!widget.isMultiplayer || widget.isHost)) {
      widget.onPushState({
        'state': {'grid': _grid, 'turn': 1, 'lastCell': -1, 'winner': 0},
        'turnSeat': 0,
        'status': 'PLAYING',
        'winnerText': null,
      });
    }
  }

  int _dropRow(List<int> g, int col) {
    for (int r = _rows - 1; r >= 0; r--) {
      if (g[r * _cols + col] == 0) return r;
    }
    return -1;
  }

  (int, Set<int>) _checkWin(List<int> g) {
    for (int r = 0; r < _rows; r++) {
      for (int c = 0; c < _cols; c++) {
        final v = g[r * _cols + c];
        if (v == 0) continue;
        for (final d in const [[0, 1], [1, 0], [1, 1], [1, -1]]) {
          final s = <int>{r * _cols + c};
          for (int k = 1; k < 4; k++) {
            final nr = r + d[0] * k;
            final nc = c + d[1] * k;
            if (nr < 0 || nr >= _rows || nc < 0 || nc >= _cols || g[nr * _cols + nc] != v) break;
            s.add(nr * _cols + nc);
          }
          if (s.length == 4) return (v, s);
        }
      }
    }
    if (g.every((e) => e != 0)) return (3, {});
    return (0, {});
  }

  int _evalBoard(List<int> g) {
    int score = 0;
    for (int r = 0; r < _rows; r++) {
      if (g[r * 7 + 3] == 2) score += 4;
      if (g[r * 7 + 3] == 1) score -= 4;
    }
    int win4(int a, int b, int c, int d) {
      int c1 = 0, c2 = 0, c0 = 0;
      for (final x in [a, b, c, d]) {
        if (x == 1) c1++;
        if (x == 2) c2++;
        if (x == 0) c0++;
      }
      if (c2 == 4) return 10000;
      if (c1 == 4) return -10000;
      if (c2 == 3 && c0 == 1) return 18;
      if (c2 == 2 && c0 == 2) return 4;
      if (c1 == 3 && c0 == 1) return -22;
      if (c1 == 2 && c0 == 2) return -4;
      return 0;
    }
    for (int r = 0; r < _rows; r++) {
      for (int c = 0; c < _cols; c++) {
        if (c <= 3) score += win4(g[r * 7 + c], g[r * 7 + c + 1], g[r * 7 + c + 2], g[r * 7 + c + 3]);
        if (r <= 2) score += win4(g[r * 7 + c], g[(r + 1) * 7 + c], g[(r + 2) * 7 + c], g[(r + 3) * 7 + c]);
        if (r <= 2 && c <= 3) score += win4(g[r * 7 + c], g[(r + 1) * 7 + c + 1], g[(r + 2) * 7 + c + 2], g[(r + 3) * 7 + c + 3]);
        if (r >= 3 && c <= 3) score += win4(g[r * 7 + c], g[(r - 1) * 7 + c + 1], g[(r - 2) * 7 + c + 2], g[(r - 3) * 7 + c + 3]);
      }
    }
    return score;
  }

  (int, int) _minimax(List<int> g, int depth, int alpha, int beta, bool maxing) {
    final w = _checkWin(g).$1;
    if (w == 2) return (100000 + depth, -1);
    if (w == 1) return (-100000 - depth, -1);
    if (w == 3 || depth == 0) return (_evalBoard(g), -1);

    final order = [3, 2, 4, 1, 5, 0, 6].where((c) => _dropRow(g, c) >= 0).toList();
    int bestCol = order.first;
    if (maxing) {
      int best = -999999;
      for (final c in order) {
        final r = _dropRow(g, c);
        g[r * 7 + c] = 2;
        final sc = _minimax(g, depth - 1, alpha, beta, false).$1;
        g[r * 7 + c] = 0;
        if (sc > best) {
          best = sc;
          bestCol = c;
        }
        alpha = max(alpha, best);
        if (alpha >= beta) break;
      }
      return (best, bestCol);
    } else {
      int best = 999999;
      for (final c in order) {
        final r = _dropRow(g, c);
        g[r * 7 + c] = 1;
        final sc = _minimax(g, depth - 1, alpha, beta, true).$1;
        g[r * 7 + c] = 0;
        if (sc < best) {
          best = sc;
          bestCol = c;
        }
        beta = min(beta, best);
        if (alpha >= beta) break;
      }
      return (best, bestCol);
    }
  }

  void _drop(int col, int actor) {
    if (!widget.started || _winner != 0) return;
    final row = _dropRow(_grid, col);
    if (row < 0) return;
    final cell = row * _cols + col;
    setState(() {
      _grid[cell] = actor;
      _lastCell = cell;
      final res = _checkWin(_grid);
      _winner = res.$1;
      _winSet = res.$2;
      if (_winner == 0) {
        _turn = actor == 1 ? 2 : 1;
        XhareGameAudio.playMove().ignore();
      }
      if (_winner == 1) _p1Wins++;
      if (_winner == 2) _p2Wins++;
    });

    if (widget.isMultiplayer) {
      final winLabel = _winner == 0
          ? null
          : _winner == 3
              ? 'Connect Four Draw!'
              : '${_winner == 1 ? 'Red' : 'Yellow'} Wins!';
      widget.onPushState({
        'state': {'grid': _grid, 'turn': _turn, 'lastCell': _lastCell, 'winner': _winner},
        'turnSeat': _turn - 1,
        'status': _winner != 0 ? 'FINISHED' : 'PLAYING',
        'winnerText': winLabel,
      });
    }
    final mySide = widget.isMultiplayer ? (widget.myPlayerIndex % 2 == 0 ? 1 : 2) : 1;
    if (_winner != 0) {
      final isDraw = _winner == 3;
      final won = !isDraw && _winner == mySide;
      final pts = isDraw ? 90 : (won ? 250 : 60);
      _finishReported = true;
      widget.onScore(pts);
      widget.onFinishRich?.call(
        pts,
        won,
        isDraw: isDraw,
        winnerLabel: isDraw ? 'Draw!' : (_winner == 1 ? 'Red' : 'Yellow'),
      );
      widget.onFinish(pts, won);
      return;
    }
    if (!widget.isMultiplayer && _turn == 2) {
      Future.delayed(const Duration(milliseconds: 260), () {
        if (!mounted || _winner != 0 || _turn != 2) return;
        final depth = widget.level.clamp(1, 5);
        final colPick = _minimax(List<int>.from(_grid), depth, -999999, 999999, true).$2;
        if (colPick >= 0) _drop(colPick, 2);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final mySide = widget.isMultiplayer ? (widget.myPlayerIndex % 2 == 0 ? 1 : 2) : 1;
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('🔴 Red: $_p1Wins', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w900, color: Color(0xFFFB7185))),
            Text(
              _winner == 3
                  ? '🤝 Draw!'
                  : _winner != 0
                      ? '🏆 ${_winner == 1 ? 'Red' : 'Yellow'} Wins!'
                      : (_turn == mySide ? 'Tap a column ▼' : 'AI Thinking...'),
              style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w900),
            ),
            Text('🟡 Bot: $_p2Wins', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w900, color: Color(0xFFFBBF24))),
          ],
        ),
        const SizedBox(height: 8),
        // Column drop arrows row
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 356),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Row(
              children: List.generate(7, (c) {
                final valid = _winner == 0 && _turn == mySide && _dropRow(_grid, c) >= 0;
                return Expanded(
                  child: GestureDetector(
                    onTap: valid ? () => _drop(c, mySide) : null,
                    child: Container(
                      height: 24,
                      margin: const EdgeInsets.symmetric(horizontal: 2),
                      decoration: BoxDecoration(
                        color: valid ? Colors.blue.withValues(alpha: 0.25) : Colors.transparent,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      alignment: Alignment.center,
                      child: Text('▼', style: TextStyle(fontSize: 11, color: valid ? Colors.white : Colors.white24)),
                    ),
                  ),
                );
              }),
            ),
          ),
        ),
        const SizedBox(height: 6),
        // Glossy Royal Blue Rack
        Container(
          constraints: const BoxConstraints(maxWidth: 356),
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [Color(0xFF2563EB), Color(0xFF1D4ED8), Color(0xFF1E3A8A)],
            ),
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: const Color(0xFF60A5FA).withValues(alpha: 0.6), width: 3),
            boxShadow: [BoxShadow(color: const Color(0xFF1D4ED8).withValues(alpha: 0.45), blurRadius: 18)],
          ),
          child: AspectRatio(
            aspectRatio: 7 / 6,
            child: GridView.builder(
              physics: const NeverScrollableScrollPhysics(),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: _cols,
                crossAxisSpacing: 6,
                mainAxisSpacing: 6,
              ),
              itemCount: 42,
              itemBuilder: (_, i) {
                final col = i % _cols;
                final v = _grid[i];
                final glow = _winSet.contains(i);
                final recent = i == _lastCell;
                return GestureDetector(
                  onTap: () {
                    if (_winner == 0 && _turn == mySide) _drop(col, mySide);
                  },
                  child: Container(
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: const Color(0xFF090D1C),
                      border: Border.all(color: Colors.blue.shade200.withValues(alpha: 0.25)),
                    ),
                    child: v == 0
                        ? const SizedBox.shrink()
                        : AnimatedScale(
                            duration: const Duration(milliseconds: 200),
                            scale: glow ? 1.08 : (recent ? 1.03 : 1.0),
                            child: Container(
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: RadialGradient(
                                  center: const Alignment(-0.3, -0.3),
                                  colors: v == 1
                                      ? const [Color(0xFFFDA4AF), Color(0xFFEF4444), Color(0xFF991B1B)]
                                      : const [Color(0xFFFEF08A), Color(0xFFF59E0B), Color(0xFFB45309)],
                                ),
                                border: Border.all(color: glow ? Colors.white : Colors.white24, width: glow ? 2.6 : 1),
                              ),
                            ),
                          ),
                  ),
                );
              },
            ),
          ),
        ),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: (!widget.isMultiplayer || widget.isHost)
              ? () => _reset(broadcast: widget.isMultiplayer)
              : null,
          child: const Text('New Match', style: TextStyle(fontWeight: FontWeight.w800)),
        ),
      ],
    );
  }
}

// =============================================================================
// 4. TIC-TAC-TOE BLITZ (3x3 UNBEATABLE MINIMAX + 5x5 PRO)
// =============================================================================

class _TicTacToeGame extends StatefulWidget {
  final bool isMultiplayer;
  final bool isHost;
  final bool started;
  final int level;
  final int myPlayerIndex;
  final Map<String, dynamic>? remoteState;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  final GameRichFinishCallback? onFinishRich;
  final GameStatePushCallback onPushState;

  const _TicTacToeGame({
    required this.isMultiplayer,
    required this.isHost,
    required this.started,
    this.level = 1,
    required this.myPlayerIndex,
    required this.remoteState,
    required this.onScore,
    required this.onFinish,
    this.onFinishRich,
    required this.onPushState,
  });

  @override
  State<_TicTacToeGame> createState() => _TicTacToeGameState();
}

class _TicTacToeGameState extends State<_TicTacToeGame> {
  int _size = 3;
  bool _hardAi = true;
  late List<String> _board;
  String _turn = 'X';
  String? _winner;
  Set<int> _winCells = {};
  int _xWins = 0, _draws = 0, _oWins = 0;
  bool _finishReported = false;

  @override
  void initState() {
    super.initState();
    _size = (!widget.isMultiplayer && widget.level >= 4) ? 5 : 3;
    _hardAi = widget.level >= 2;
    _reset(_size);
    final rs = widget.remoteState;
    if (widget.isMultiplayer && rs != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final latest = widget.remoteState;
        if (mounted && latest != null) _applyRemoteState(latest);
      });
    }
  }

  @override
  void didUpdateWidget(covariant _TicTacToeGame oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isMultiplayer && widget.remoteState != null && widget.remoteState != oldWidget.remoteState) {
      _applyRemoteState(widget.remoteState!);
    } else if (!widget.isMultiplayer && oldWidget.level != widget.level) {
      _hardAi = widget.level >= 2;
      _reset(widget.level >= 4 ? 5 : 3);
    }
  }

  void _applyRemoteState(Map<String, dynamic> rs) {
    if (rs['board'] is! List) return;
    setState(() {
      _board = (rs['board'] as List).map((e) => e.toString()).toList();
      _size = _board.length == 25 ? 5 : 3;
      _turn = (rs['turn'] ?? 'X').toString();
      final res = _checkWin(_board, _size);
      _winner = rs['winner']?.toString() == 'DRAW' ? 'DRAW' : res.$1;
      if (_winner == null) _finishReported = false;
      _winCells = res.$2;
    });
    _reportRemoteWinner();
  }

  void _reportRemoteWinner() {
    if (!widget.isMultiplayer || _finishReported || _winner == null) return;
    _finishReported = true;
    final myMark = widget.myPlayerIndex % 2 == 0 ? 'X' : 'O';
    final isDraw = _winner == 'DRAW';
    final won = !isDraw && _winner == myMark;
    final pts = won ? (_size == 5 ? 200 : 140) : (isDraw ? 50 : 15);
    widget.onScore(pts);
    widget.onFinishRich?.call(
      pts,
      won,
      isDraw: isDraw,
      winnerLabel: isDraw ? 'Draw!' : 'Player $_winner',
    );
    widget.onFinish(pts, won);
  }

  void _reset(int newSize, {bool broadcast = false}) {
    setState(() {
      _size = newSize;
      _board = List.filled(newSize * newSize, '');
      _turn = 'X';
      _winner = null;
      _winCells = {};
      _finishReported = false;
    });
    if (broadcast && (!widget.isMultiplayer || widget.isHost)) {
      widget.onPushState({
        'state': {'size': _size, 'board': _board, 'turn': 'X', 'winner': null},
        'turnSeat': 0,
        'status': 'PLAYING',
        'winnerText': null,
      });
    }
  }

  (String?, Set<int>) _checkWin(List<String> b, int n) {
    final need = n == 3 ? 3 : 4;
    for (int r = 0; r < n; r++) {
      for (int c = 0; c < n; c++) {
        final v = b[r * n + c];
        if (v.isEmpty) continue;
        for (final dir in const [[0, 1], [1, 0], [1, 1], [1, -1]]) {
          final cells = <int>{r * n + c};
          for (int k = 1; k < need; k++) {
            final nr = r + dir[0] * k;
            final nc = c + dir[1] * k;
            if (nr < 0 || nr >= n || nc < 0 || nc >= n || b[nr * n + nc] != v) break;
            cells.add(nr * n + nc);
          }
          if (cells.length == need) return (v, cells);
        }
      }
    }
    if (b.every((e) => e.isNotEmpty)) return ('DRAW', {});
    return (null, {});
  }

  int _minimax3(List<String> b, bool isO, int depth) {
    final w = _checkWin(b, 3).$1;
    if (w == 'O') return 10 - depth;
    if (w == 'X') return depth - 10;
    if (w == 'DRAW') return 0;
    int best = isO ? -99 : 99;
    for (int i = 0; i < 9; i++) {
      if (b[i].isNotEmpty) continue;
      b[i] = isO ? 'O' : 'X';
      final sc = _minimax3(b, !isO, depth + 1);
      b[i] = '';
      best = isO ? max(best, sc) : min(best, sc);
    }
    return best;
  }

  void _tapCell(int idx) {
    if (_winner != null || _board[idx].isNotEmpty) return;
    final myMark = widget.isMultiplayer ? (widget.myPlayerIndex % 2 == 0 ? 'X' : 'O') : 'X';
    if (widget.isMultiplayer && _turn != myMark) return;
    _commit(idx, _turn);
  }

  void _commit(int idx, String mark) {
    if (!widget.started) return;
    final myMark = widget.isMultiplayer ? (widget.myPlayerIndex % 2 == 0 ? 'X' : 'O') : 'X';
    setState(() {
      _board[idx] = mark;
      final res = _checkWin(_board, _size);
      _winner = res.$1;
      _winCells = res.$2;
      if (_winner == null) {
        _turn = mark == 'X' ? 'O' : 'X';
        XhareGameAudio.playMove().ignore();
      } else {
        if (_winner == 'X') _xWins++;
        if (_winner == 'DRAW') _draws++;
        if (_winner == 'O') _oWins++;
      }
    });
    if (widget.isMultiplayer) {
      final winLabel = _winner == null
          ? null
          : _winner == 'DRAW'
              ? 'Tic-Tac-Toe Draw!'
              : '$_winner Wins!';
      widget.onPushState({
        'state': {'size': _size, 'board': _board, 'turn': _turn, 'winner': _winner},
        'turnSeat': _turn == 'X' ? 0 : 1,
        'status': _winner != null ? 'FINISHED' : 'PLAYING',
        'winnerText': winLabel,
      });
    }
    if (_winner != null) {
      final isDraw = _winner == 'DRAW';
      final won = !isDraw && _winner == myMark;
      final pts = won ? (_size == 5 ? 200 : 140) : (isDraw ? 50 : 15);
      _finishReported = true;
      widget.onScore(pts);
      widget.onFinishRich?.call(
        pts,
        won,
        isDraw: isDraw,
        winnerLabel: isDraw ? 'Draw!' : 'Player $_winner',
      );
      widget.onFinish(pts, won);
      return;
    }
    if (!widget.isMultiplayer && _turn == 'O') {
      Future.delayed(const Duration(milliseconds: 260), _botMove);
    }
  }

  void _botMove() {
    if (!mounted || _winner != null || _turn != 'O') return;
    final empty = [for (int i = 0; i < _board.length; i++) if (_board[i].isEmpty) i];
    if (empty.isEmpty) return;
    int pick = empty.first;
    if (_size == 3 && _hardAi) {
      int best = -999;
      for (final i in empty) {
        _board[i] = 'O';
        final sc = _minimax3(_board, false, 0);
        _board[i] = '';
        if (sc > best) {
          best = sc;
          pick = i;
        }
      }
    } else {
      pick = -1;
      for (final m in const ['O', 'X']) {
        for (final i in empty) {
          _board[i] = m;
          if (_checkWin(_board, _size).$1 == m) pick = i;
          _board[i] = '';
          if (pick != -1) break;
        }
        if (pick != -1) break;
      }
      if (pick == -1) {
        final mid = _board.length ~/ 2;
        pick = _board[mid].isEmpty ? mid : empty[Random().nextInt(empty.length)];
      }
    }
    _commit(pick, 'O');
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Wrap(
          spacing: 6,
          alignment: WrapAlignment.center,
          children: [
            ChoiceChip(
              label: const Text(
                '3×3',
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
              selected: _size == 3,
              selectedColor: XhareColors.primary,
              backgroundColor: const Color(0xFF1A1A20),
              checkmarkColor: Colors.white,
              onSelected: widget.isMultiplayer ? null : (_) => _reset(3),
            ),
            ChoiceChip(
              label: const Text(
                '5×5 Pro',
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
              selected: _size == 5,
              selectedColor: XhareColors.primary,
              backgroundColor: const Color(0xFF1A1A20),
              checkmarkColor: Colors.white,
              onSelected: widget.isMultiplayer ? null : (_) => _reset(5),
            ),
            if (!widget.isMultiplayer && _size == 3)
              ActionChip(
                label: Text(_hardAi ? 'AI: Unbeatable' : 'AI: Casual', style: const TextStyle(fontSize: 11.5, color: XhareColors.accent)),
                onPressed: () => setState(() => _hardAi = !_hardAi),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
          children: [
            Text('X: $_xWins', style: const TextStyle(fontWeight: FontWeight.w900, color: XhareColors.primary)),
            Text('Draws: $_draws', style: const TextStyle(fontWeight: FontWeight.w700, color: XhareColors.darkTextMuted)),
            Text('O: $_oWins', style: const TextStyle(fontWeight: FontWeight.w900, color: XhareColors.accent)),
          ],
        ),
        const SizedBox(height: 10),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 320),
          child: AspectRatio(
            aspectRatio: 1,
            child: GridView.builder(
              physics: const NeverScrollableScrollPhysics(),
              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: _size, crossAxisSpacing: 8, mainAxisSpacing: 8),
              itemCount: _board.length,
              itemBuilder: (_, i) {
                final val = _board[i];
                final isWin = _winCells.contains(i);
                return GestureDetector(
                  onTap: () => _tapCell(i),
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 160),
                    decoration: BoxDecoration(
                      color: isWin ? (val == 'X' ? XhareColors.primary : XhareColors.accent).withValues(alpha: 0.28) : const Color(0xFF14141D),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: isWin ? (val == 'X' ? XhareColors.primary : XhareColors.accent) : XhareColors.darkBorder,
                        width: isWin ? 2 : 1,
                      ),
                    ),
                    alignment: Alignment.center,
                    child: Text(val, style: TextStyle(fontSize: _size == 3 ? 42 : 24, fontWeight: FontWeight.w900, color: val == 'X' ? XhareColors.primary : XhareColors.accent)),
                  ),
                );
              },
            ),
          ),
        ),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: (!widget.isMultiplayer || widget.isHost)
              ? () => _reset(_size, broadcast: widget.isMultiplayer)
              : null,
          child: const Text('New Round', style: TextStyle(fontWeight: FontWeight.w800)),
        ),
      ],
    );
  }
}

// =============================================================================
// 5. NEON SNAKE ARENA — 60FPS INTERPOLATED GLIDE + INPUT BUFFER + GOLDEN FRUIT
// =============================================================================

class _NeonSnakeGame extends StatefulWidget {
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  const _NeonSnakeGame({required this.onScore, required this.onFinish});

  @override
  State<_NeonSnakeGame> createState() => _NeonSnakeGameState();
}

class _NeonSnakeGameState extends State<_NeonSnakeGame> {
  static const _cols = 20;
  final _rng = Random();
  Timer? _timer;
  List<Point<int>> _snake = const [Point(10, 10), Point(9, 10), Point(8, 10)];
  List<Point<int>> _prevSnake = const [Point(10, 10), Point(9, 10), Point(8, 10)];
  Point<int> _dir = const Point(1, 0);
  final List<Point<int>> _queue = [];
  Point<int> _food = const Point(15, 10);
  Point<int>? _bonus;
  int _bonusTtl = 0;
  int _score = 0;
  int _best = 0;
  double _frac = 1.0;
  int _stepMs = 115;
  int _elapsedMs = 0;
  bool _running = false;
  bool _gameOver = false;
  bool _wrapWalls = true;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _start() {
    _timer?.cancel();
    setState(() {
      _snake = const [Point(10, 10), Point(9, 10), Point(8, 10)];
      _prevSnake = List<Point<int>>.from(_snake);
      _dir = const Point(1, 0);
      _queue.clear();
      _food = _spawnFree(_snake);
      _bonus = null;
      _bonusTtl = 0;
      _score = 0;
      _stepMs = 115;
      _elapsedMs = 0;
      _frac = 1.0;
      _gameOver = false;
      _running = true;
    });
    _timer = Timer.periodic(const Duration(milliseconds: 16), (_) => _frame());
  }

  Point<int> _spawnFree(List<Point<int>> occ) {
    for (int i = 0; i < 160; i++) {
      final p = Point(_rng.nextInt(_cols), _rng.nextInt(_cols));
      if (!occ.contains(p)) return p;
    }
    return const Point(2, 2);
  }

  void _steer(Point<int> d) {
    final ref = _queue.isNotEmpty ? _queue.last : _dir;
    if (d.x == -ref.x && d.y == -ref.y) return;
    if (d == ref) return;
    if (_queue.length < 2) _queue.add(d);
    if (!_running && !_gameOver) _start();
  }

  void _frame() {
    if (!mounted || !_running) return;
    _elapsedMs += 16;
    if (_elapsedMs >= _stepMs) {
      _elapsedMs = 0;
      _prevSnake = List<Point<int>>.from(_snake);
      if (_queue.isNotEmpty) _dir = _queue.removeAt(0);
      var nx = _snake.first.x + _dir.x;
      var ny = _snake.first.y + _dir.y;
      if (_wrapWalls) {
        nx = (nx + _cols) % _cols;
        ny = (ny + _cols) % _cols;
      } else if (nx < 0 || nx >= _cols || ny < 0 || ny >= _cols) {
        _end();
        return;
      }
      final head = Point(nx, ny);
      final ate = head == _food;
      final ateBonus = _bonus != null && head == _bonus;
      final body = ate ? _snake : _snake.sublist(0, _snake.length - 1);
      if (body.contains(head)) {
        _end();
        return;
      }
      final next = [head, ..._snake];
      if (!ate) next.removeLast();
      _snake = next;
      if (ate) {
        _score += 10;
        _best = max(_best, _score);
        _stepMs = max(68, 115 - (_score ~/ 25) * 3);
        _food = _spawnFree(_snake);
        if (_bonus == null && _rng.nextDouble() < 0.28) {
          _bonus = _spawnFree([..._snake, _food]);
          _bonusTtl = 55;
        }
        widget.onScore(_score);
      }
      if (ateBonus) {
        _score += 35;
        _best = max(_best, _score);
        _bonus = null;
        widget.onScore(_score);
      }
      if (_bonus != null) {
        _bonusTtl--;
        if (_bonusTtl <= 0) _bonus = null;
      }
    }
    _frac = (_elapsedMs / _stepMs).clamp(0.0, 1.0);
    setState(() {});
  }

  void _end() {
    _timer?.cancel();
    setState(() {
      _running = false;
      _gameOver = true;
    });
    widget.onFinish(_score, _score >= 120);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Score: $_score · Best: $_best', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w900, color: XhareColors.accent)),
            Row(
              children: [
                const Text('Wrap', style: TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                Switch(value: _wrapWalls, activeThumbColor: XhareColors.primary, onChanged: (v) => setState(() => _wrapWalls = v)),
              ],
            ),
          ],
        ),
        GestureDetector(
          onPanUpdate: (d) {
            if (d.delta.dx.abs() > d.delta.dy.abs()) {
              _steer(d.delta.dx > 0 ? const Point(1, 0) : const Point(-1, 0));
            } else {
              _steer(d.delta.dy > 0 ? const Point(0, 1) : const Point(0, -1));
            }
          },
          child: Container(
            constraints: const BoxConstraints(maxWidth: 390),
            decoration: BoxDecoration(
              color: const Color(0xFF070912),
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: XhareColors.accent.withValues(alpha: 0.45), width: 1.5),
            ),
            clipBehavior: Clip.antiAlias,
            child: AspectRatio(
              aspectRatio: 1,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  CustomPaint(
                    painter: _SmoothSnakePainter(
                      snake: _snake,
                      prevSnake: _prevSnake,
                      dir: _dir,
                      food: _food,
                      bonus: _bonus,
                      frac: _frac,
                      cols: _cols,
                    ),
                  ),
                  if (!_running)
                    Container(
                      color: Colors.black54,
                      child: Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(_gameOver ? 'Game Over · $_score pts' : 'Neon Snake Arena',
                                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                            const SizedBox(height: 4),
                            const Text('Golden Star = +35 pts!', style: TextStyle(fontSize: 11.5, color: XhareColors.warning)),
                            const SizedBox(height: 10),
                            FilledButton(
                              onPressed: _start,
                              style: FilledButton.styleFrom(
                                backgroundColor: XhareColors.primary,
                                foregroundColor: Colors.white,
                              ),
                              child: Text(_gameOver ? 'Play Again' : 'Start Snake', style: const TextStyle(fontWeight: FontWeight.w900)),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 10),
        Column(
          children: [
            _DpadBtn(label: '▲', onTap: () => _steer(const Point(0, -1))),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                _DpadBtn(label: '◀', onTap: () => _steer(const Point(-1, 0))),
                const SizedBox(width: 44),
                _DpadBtn(label: '▶', onTap: () => _steer(const Point(1, 0))),
              ],
            ),
            _DpadBtn(label: '▼', onTap: () => _steer(const Point(0, 1))),
          ],
        ),
      ],
    );
  }
}

class _SmoothSnakePainter extends CustomPainter {
  final List<Point<int>> snake;
  final List<Point<int>> prevSnake;
  final Point<int> dir;
  final Point<int> food;
  final Point<int>? bonus;
  final double frac;
  final int cols;

  _SmoothSnakePainter({
    required this.snake,
    required this.prevSnake,
    required this.dir,
    required this.food,
    required this.bonus,
    required this.frac,
    required this.cols,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.width / cols;
    final gridPaint = Paint()..color = Colors.white.withValues(alpha: 0.04)..strokeWidth = 0.7;
    for (int i = 1; i < cols; i++) {
      canvas.drawLine(Offset(i * c, 0), Offset(i * c, size.height), gridPaint);
      canvas.drawLine(Offset(0, i * c), Offset(size.width, i * c), gridPaint);
    }

    // Apple
    final fc = Offset((food.x + 0.5) * c, (food.y + 0.5) * c);
    canvas.drawCircle(fc, c * 0.44, Paint()..color = XhareColors.primary.withValues(alpha: 0.35));
    canvas.drawCircle(fc, c * 0.32, Paint()..color = XhareColors.primary);

    // Golden bonus fruit
    if (bonus != null) {
      final bc = Offset((bonus!.x + 0.5) * c, (bonus!.y + 0.5) * c);
      canvas.drawCircle(bc, c * 0.48, Paint()..color = const Color(0xFFFBBF24).withValues(alpha: 0.35));
      canvas.drawCircle(bc, c * 0.35, Paint()..color = const Color(0xFFFDE047));
    }

    for (int i = snake.length - 1; i >= 0; i--) {
      final cur = snake[i];
      final prev = prevSnake[min(i, prevSnake.length - 1)];
      final jumped = (cur.x - prev.x).abs() > 1 || (cur.y - prev.y).abs() > 1;
      final ix = jumped ? cur.x.toDouble() : prev.x + (cur.x - prev.x) * frac;
      final iy = jumped ? cur.y.toDouble() : prev.y + (cur.y - prev.y) * frac;
      final t = (1.0 - (i / (snake.length + 3))).clamp(0.38, 1.0);
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(ix * c + 1.5, iy * c + 1.5, c - 3, c - 3), const Radius.circular(5)),
        Paint()..color = i == 0 ? XhareColors.accent : Color.fromRGBO(16, 185, 129, t),
      );
      if (i == 0) {
        final cx = (ix + 0.5) * c;
        final cy = (iy + 0.5) * c;
        final eye = Paint()..color = const Color(0xFF070912);
        canvas.drawCircle(Offset(cx + dir.x * 3 - dir.y * 3, cy + dir.y * 3 + dir.x * 3), 2, eye);
        canvas.drawCircle(Offset(cx + dir.x * 3 + dir.y * 3, cy + dir.y * 3 - dir.x * 3), 2, eye);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _SmoothSnakePainter old) => true;
}

// =============================================================================
// 6. 2048 ARENA (UNDO + BEST SCORE + SWIPE + D-PAD)
// =============================================================================

class _Game2048 extends StatefulWidget {
  final int level;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  const _Game2048({this.level = 1, required this.onScore, required this.onFinish});

  @override
  State<_Game2048> createState() => _Game2048State();
}

class _Game2048State extends State<_Game2048> {
  final _rng = Random();
  late List<int> _grid;
  List<int>? _prevGrid;
  int _prevScore = 0;
  int _score = 0;
  int _best = 0;
  bool _over = false;

  int get _goalTile => const [256, 512, 1024, 2048, 4096][(widget.level - 1).clamp(0, 4)];

  @override
  void initState() {
    super.initState();
    _reset();
  }

  void _reset() {
    _grid = List.filled(16, 0);
    _prevGrid = null;
    _score = 0;
    _over = false;
    _spawn();
    _spawn();
    setState(() {});
  }

  void _spawn() {
    final empty = [for (int i = 0; i < 16; i++) if (_grid[i] == 0) i];
    if (empty.isEmpty) return;
    _grid[empty[_rng.nextInt(empty.length)]] = _rng.nextDouble() < 0.9 ? 2 : 4;
  }

  List<int> _compress(List<int> line) {
    final vals = line.where((v) => v != 0).toList();
    final out = <int>[];
    for (int i = 0; i < vals.length; i++) {
      if (i + 1 < vals.length && vals[i] == vals[i + 1]) {
        final merged = vals[i] * 2;
        out.add(merged);
        _score += merged;
        i++;
      } else {
        out.add(vals[i]);
      }
    }
    while (out.length < 4) {
      out.add(0);
    }
    return out;
  }

  bool _hasMoves() {
    if (_grid.contains(0)) return true;
    for (int r = 0; r < 4; r++) {
      for (int c = 0; c < 4; c++) {
        final v = _grid[r * 4 + c];
        if (c < 3 && _grid[r * 4 + c + 1] == v) return true;
        if (r < 3 && _grid[(r + 1) * 4 + c] == v) return true;
      }
    }
    return false;
  }

  void _move(String dir) {
    if (_over) return;
    final before = List<int>.from(_grid);
    final beforeScore = _score;
    if (dir == 'left' || dir == 'right') {
      for (int r = 0; r < 4; r++) {
        var row = [for (int c = 0; c < 4; c++) _grid[r * 4 + c]];
        if (dir == 'right') row = row.reversed.toList();
        row = _compress(row);
        if (dir == 'right') row = row.reversed.toList();
        for (int c = 0; c < 4; c++) {
          _grid[r * 4 + c] = row[c];
        }
      }
    } else {
      for (int c = 0; c < 4; c++) {
        var col = [for (int r = 0; r < 4; r++) _grid[r * 4 + c]];
        if (dir == 'down') col = col.reversed.toList();
        col = _compress(col);
        if (dir == 'down') col = col.reversed.toList();
        for (int r = 0; r < 4; r++) {
          _grid[r * 4 + c] = col[r];
        }
      }
    }
    bool changed = false;
    for (int i = 0; i < 16; i++) {
      if (_grid[i] != before[i]) changed = true;
    }
    if (!changed) return;
    if (_score > beforeScore) {
      XhareGameAudio.playPoint().ignore();
    } else {
      XhareGameAudio.playMove().ignore();
    }
    _prevGrid = before;
    _prevScore = beforeScore;
    _spawn();
    _best = max(_best, _score);
    widget.onScore(_score);
    final hitGoal = _grid.any((v) => v >= _goalTile);
    final noMoves = !_hasMoves();
    setState(() => _over = noMoves || hitGoal);
    if (noMoves || hitGoal) {
      widget.onFinish(_score, hitGoal || _score >= _goalTile * 2);
    }
  }

  Color _tileColor(int v) {
    switch (v) {
      case 2: return const Color(0xFF1F2230);
      case 4: return const Color(0xFF282E42);
      case 8: return const Color(0xFFFE6B40);
      case 16: return const Color(0xFFFE2C55);
      case 32: return const Color(0xFFE11D48);
      case 64: return const Color(0xFF9333EA);
      case 128: return const Color(0xFF0EA5E9);
      case 256: return const Color(0xFF14B8A6);
      case 512: return const Color(0xFF22C55E);
      case 1024: return const Color(0xFFF59E0B);
      case 2048: return const Color(0xFF25F4EE);
      default: return const Color(0xFF12131A);
    }
  }

  @override
  Widget build(BuildContext context) {
    Offset? startPos;
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Score: $_score · Best: $_best', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w900, color: XhareColors.accent)),
            Row(
              children: [
                TextButton(
                  onPressed: _prevGrid != null ? () => setState(() { _grid = _prevGrid!; _score = _prevScore; _prevGrid = null; _over = false; }) : null,
                  child: const Text('Undo'),
                ),
                OutlinedButton(onPressed: _reset, child: const Text('Reset')),
              ],
            ),
          ],
        ),
        const SizedBox(height: 8),
        GestureDetector(
          onPanStart: (d) => startPos = d.localPosition,
          onPanUpdate: (d) {
            if (startPos == null) return;
            final delta = d.localPosition - startPos!;
            if (delta.distance < 26) return;
            startPos = null;
            if (delta.dx.abs() > delta.dy.abs()) {
              _move(delta.dx > 0 ? 'right' : 'left');
            } else {
              _move(delta.dy > 0 ? 'down' : 'up');
            }
          },
          child: Container(
            constraints: const BoxConstraints(maxWidth: 390),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: const Color(0xFF0C0C12), borderRadius: BorderRadius.circular(18), border: Border.all(color: XhareColors.darkBorder)),
            child: AspectRatio(
              aspectRatio: 1,
              child: GridView.builder(
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 4, crossAxisSpacing: 8, mainAxisSpacing: 8),
                itemCount: 16,
                itemBuilder: (_, i) {
                  final v = _grid[i];
                  return AnimatedContainer(
                    duration: const Duration(milliseconds: 120),
                    decoration: BoxDecoration(color: _tileColor(v), borderRadius: BorderRadius.circular(12)),
                    alignment: Alignment.center,
                    child: v == 0
                        ? const SizedBox.shrink()
                        : Text('$v', style: TextStyle(fontSize: v >= 1024 ? 18 : (v >= 128 ? 22 : 26), fontWeight: FontWeight.w900, color: v == 2048 ? Colors.black : Colors.white)),
                  );
                },
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _DpadBtn(label: '◀', onTap: () => _move('left')),
            const SizedBox(width: 8),
            _DpadBtn(label: '▲', onTap: () => _move('up')),
            const SizedBox(width: 8),
            _DpadBtn(label: '▼', onTap: () => _move('down')),
            const SizedBox(width: 8),
            _DpadBtn(label: '▶', onTap: () => _move('right')),
          ],
        ),
      ],
    );
  }
}

// =============================================================================
// 7. PING PONG DUEL — 60FPS SPIN PHYSICS + BALL TRAIL + IMPACT SPARKS
// =============================================================================

class _Spark {
  double x, y, vx, vy;
  int life;
  Color color;
  _Spark(this.x, this.y, this.vx, this.vy, this.life, this.color);
}

class _PingPongGame extends StatefulWidget {
  final bool isMultiplayer;
  final bool isHost;
  final bool started;
  final int myPlayerIndex;
  final Map<String, dynamic>? remoteState;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  final GameStatePushCallback onPushState;
  const _PingPongGame({
    required this.isMultiplayer,
    required this.isHost,
    required this.started,
    required this.myPlayerIndex,
    required this.remoteState,
    required this.onScore,
    required this.onFinish,
    required this.onPushState,
  });

  @override
  State<_PingPongGame> createState() => _PingPongGameState();
}

class _PingPongGameState extends State<_PingPongGame> {
  final _rng = Random();
  Timer? _timer;
  double _bx = 0.5, _by = 0.5, _vx = 0.011, _vy = 0.013;
  double _playerX = 0.5, _botX = 0.5;
  int _myScore = 0, _botScore = 0;
  bool _running = false;
  bool _finishReported = false;
  bool _hostHydrated = false;
  int _syncTick = 0;
  final List<Offset> _trail = [];
  final List<_Spark> _sparks = [];

  bool get _isHost => !widget.isMultiplayer || widget.isHost;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _applyRemoteState();
    });
  }

  @override
  void didUpdateWidget(covariant _PingPongGame oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Host migration: if the previous host left mid-rally, resume the sim.
    if (widget.isMultiplayer && !oldWidget.isHost && widget.isHost) {
      _hostHydrated = true;
      if (_running && _timer == null) {
        _timer = Timer.periodic(const Duration(milliseconds: 16), (_) => _step());
      }
    }
    if (!widget.isMultiplayer || widget.remoteState == null || widget.remoteState == oldWidget.remoteState) return;
    _applyRemoteState();
  }

  void _applyRemoteState() {
    final rs = widget.remoteState;
    if (!widget.isMultiplayer || rs == null) return;
    setState(() {
      if (_isHost) {
        if (!_hostHydrated && (rs['bx'] is num || rs['running'] is bool)) {
          if (rs['bx'] is num) _bx = (rs['bx'] as num).toDouble() / 400.0;
          if (rs['by'] is num) _by = (rs['by'] as num).toDouble() / 440.0;
          if (rs['p0x'] is num) _playerX = (rs['p0x'] as num).toDouble() / 400.0;
          if (rs['s0'] is num && rs['s1'] is num) {
            _myScore = (rs['s0'] as num).toInt();
            _botScore = (rs['s1'] as num).toInt();
          }
          if (rs['running'] is bool) _running = rs['running'] as bool;
          _hostHydrated = true;
        }
        if (rs['p1x'] is num) _botX = 1.0 - (rs['p1x'] as num).toDouble() / 400.0;
      } else {
        if (rs['bx'] is num) _bx = 1.0 - (rs['bx'] as num).toDouble() / 400.0;
        if (rs['by'] is num) _by = 1.0 - (rs['by'] as num).toDouble() / 440.0;
        if (rs['p0x'] is num) _botX = 1.0 - (rs['p0x'] as num).toDouble() / 400.0;
        if (rs['s0'] is num && rs['s1'] is num) {
          _myScore = (rs['s1'] as num).toInt();
          _botScore = (rs['s0'] as num).toInt();
        }
        if (rs['running'] is bool) _running = rs['running'] as bool;
      }
    });
    if (_isHost) {
      if (_running && _timer == null) {
        _timer = Timer.periodic(const Duration(milliseconds: 16), (_) => _step());
      }
      return;
    }
    if (rs['running'] == true) _finishReported = false;
    final mine = (rs['s1'] as num?)?.toInt() ?? 0;
    final opp = (rs['s0'] as num?)?.toInt() ?? 0;
    if (rs['running'] != false || (mine < 7 && opp < 7) || _finishReported) return;
    _finishReported = true;
    final won = mine >= 7;
    final finalScore = mine * 60 + (won ? 180 : 0);
    widget.onScore(finalScore);
    widget.onFinish(finalScore, won);
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _start() {
    if (!widget.started || (widget.isMultiplayer && !_isHost)) return;
    _timer?.cancel();
    setState(() {
      _myScore = 0;
      _botScore = 0;
      _playerX = 0.5;
      _botX = 0.5;
      _sparks.clear();
      _resetBall(1);
      _running = true;
      _finishReported = false;
      _hostHydrated = true;
    });
    if (widget.isMultiplayer) {
      widget.onPushState({
        'state': {'bx': 200.0, 'by': 220.0, 'p0x': 200.0, 'p1x': 200.0, 's0': 0, 's1': 0, 'running': true},
        'turnSeat': 0,
        'status': 'PLAYING',
        'winnerText': null,
      });
    }
    _timer = Timer.periodic(const Duration(milliseconds: 16), (_) => _step());
  }

  void _resetBall(int dirY) {
    _bx = 0.5;
    _by = 0.5;
    _vx = (_rng.nextBool() ? 1 : -1) * (0.008 + _rng.nextDouble() * 0.005);
    _vy = dirY * 0.013;
    _trail.clear();
  }

  void _burst(double x, double y, Color col) {
    for (int i = 0; i < 8; i++) {
      _sparks.add(_Spark(x, y, (_rng.nextDouble() - 0.5) * 0.03, (_rng.nextDouble() - 0.5) * 0.03, 15, col));
    }
  }

  void _step() {
    if (!mounted || !_running) return;
    if (widget.isMultiplayer && !_isHost) return;
    _syncTick++;
    _bx += _vx;
    _by += _vy;
    _trail.add(Offset(_bx, _by));
    if (_trail.length > 9) _trail.removeAt(0);

    if (_bx <= 0.03 || _bx >= 0.97) {
      _vx = -_vx;
      _bx = _bx.clamp(0.03, 0.97);
      _burst(_bx, _by, Colors.white);
    }

    _botX = (_botX + (_bx - _botX).clamp(-0.014, 0.014)).clamp(0.14, 0.86);

    if (_by >= 0.88 && _by <= 0.93 && _vy > 0 && (_bx - _playerX).abs() <= 0.16) {
      _vy = -(_vy.abs() * 1.045).clamp(0.012, 0.028);
      _vx = ((_bx - _playerX) * 0.12).clamp(-0.024, 0.024);
      _burst(_bx, 0.90, XhareColors.primary);
    }
    if (_by <= 0.12 && _by >= 0.07 && _vy < 0 && (_bx - _botX).abs() <= 0.16) {
      _vy = (_vy.abs() * 1.04).clamp(0.012, 0.028);
      _vx = ((_bx - _botX) * 0.11).clamp(-0.024, 0.024);
      _burst(_bx, 0.10, XhareColors.accent);
    }

    for (int i = _sparks.length - 1; i >= 0; i--) {
      _sparks[i].x += _sparks[i].vx;
      _sparks[i].y += _sparks[i].vy;
      _sparks[i].life--;
      if (_sparks[i].life <= 0) _sparks.removeAt(i);
    }

    if (_by < 0.01) {
      _myScore++;
      widget.onScore(_myScore * 60);
      if (_myScore >= 7) {
        _running = false;
        _timer?.cancel();
        _finishReported = true;
        widget.onFinish(_myScore * 60 + 180, true);
      } else {
        _resetBall(1);
      }
    } else if (_by > 0.99) {
      _botScore++;
      if (_botScore >= 7) {
        _running = false;
        _timer?.cancel();
        _finishReported = true;
        widget.onFinish(_myScore * 60, false);
      } else {
        _resetBall(-1);
      }
    }
    if (widget.isMultiplayer && _isHost && _syncTick % 3 == 0) {
      widget.onPushState({
        'state': {
          'bx': _bx * 400.0,
          'by': _by * 440.0,
          'p0x': _playerX * 400.0,
          'p1x': (1.0 - _botX) * 400.0,
          's0': _myScore,
          's1': _botScore,
          'running': _running,
        },
        'status': _running ? 'PLAYING' : 'FINISHED',
        'winnerText': _running
            ? null
            : _myScore >= 7
                ? 'You Won $_myScore-$_botScore'
                : 'Opponent Won $_botScore-$_myScore',
      });
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final oppLabel = widget.isMultiplayer ? 'OPPONENT' : 'BOT';
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
          children: [
            Text('YOU: $_myScore', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: XhareColors.primary)),
            const Text('First to 7', style: TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)),
            Text('$oppLabel: $_botScore', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: XhareColors.accent)),
          ],
        ),
        const SizedBox(height: 8),
        LayoutBuilder(
          builder: (context, c) {
            final w = min(c.maxWidth, 390.0);
            void movePaddle(double nx) {
              setState(() => _playerX = nx.clamp(0.14, 0.86));
              if (widget.isMultiplayer && !_isHost) {
                widget.onPushState({
                  'state': {...?widget.remoteState, 'p1x': _playerX * 400.0},
                });
              }
            }
            return GestureDetector(
              onHorizontalDragUpdate: (d) => movePaddle(_playerX + d.delta.dx / w),
              onTapDown: (d) => movePaddle(d.localPosition.dx / w),
              child: Container(
                width: w,
                height: 410,
                decoration: BoxDecoration(color: const Color(0xFF070912), borderRadius: BorderRadius.circular(18), border: Border.all(color: XhareColors.darkBorder, width: 1.5)),
                clipBehavior: Clip.antiAlias,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    CustomPaint(painter: _PongPainter(bx: _bx, by: _by, px: _playerX, botX: _botX, trail: _trail, sparks: _sparks)),
                    if (!_running)
                      Container(
                        color: Colors.black54,
                        child: Center(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(_myScore >= 7 ? '🏆 You Won $_myScore-$_botScore!' : _botScore >= 7 ? 'Bot Won $_botScore-$_myScore' : 'Drag Paddle to Smash!',
                                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
                              const SizedBox(height: 10),
                              if (widget.isMultiplayer && !_isHost)
                                const Text(
                                  'Waiting for host to serve...',
                                  style: TextStyle(fontSize: 12.5, color: XhareColors.darkTextMuted),
                                )
                              else
                                FilledButton(
                                  onPressed: _start,
                                  style: FilledButton.styleFrom(
                                    backgroundColor: XhareColors.primary,
                                    foregroundColor: Colors.white,
                                  ),
                                  child: const Text('Serve Ball', style: TextStyle(fontWeight: FontWeight.w900)),
                                ),
                            ],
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

class _PongPainter extends CustomPainter {
  final double bx, by, px, botX;
  final List<Offset> trail;
  final List<_Spark> sparks;
  _PongPainter({required this.bx, required this.by, required this.px, required this.botX, required this.trail, required this.sparks});

  @override
  void paint(Canvas canvas, Size size) {
    final mid = Paint()..color = Colors.white12..strokeWidth = 1.5;
    for (double x = 0; x < size.width; x += 14) {
      canvas.drawLine(Offset(x, size.height / 2), Offset(x + 7, size.height / 2), mid);
    }
    for (int i = 0; i < trail.length; i++) {
      final pt = trail[i];
      canvas.drawCircle(Offset(pt.dx * size.width, pt.dy * size.height), 3 + (i / 9) * 4, Paint()..color = Colors.white.withValues(alpha: (i + 1) / 24));
    }
    for (final sp in sparks) {
      canvas.drawRect(Rect.fromCenter(center: Offset(sp.x * size.width, sp.y * size.height), width: 4, height: 4), Paint()..color = sp.color.withValues(alpha: sp.life / 15));
    }
    final pw = size.width * 0.28;
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(botX * size.width, size.height * 0.09), width: pw, height: 11), const Radius.circular(6)), Paint()..color = XhareColors.accent);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(px * size.width, size.height * 0.91), width: pw, height: 11), const Radius.circular(6)), Paint()..color = XhareColors.primary);
    canvas.drawCircle(Offset(bx * size.width, by * size.height), 8, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(covariant _PongPainter old) => true;
}

// =============================================================================
// 8. MEMORY MATCH (4x4 & 4x5 + COMBO MULTIPLIER)
// =============================================================================

class _MemoryMatchGame extends StatefulWidget {
  final int level;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  const _MemoryMatchGame({this.level = 1, required this.onScore, required this.onFinish});

  @override
  State<_MemoryMatchGame> createState() => _MemoryMatchGameState();
}

class _MemoryMatchGameState extends State<_MemoryMatchGame> {
  static const _icons = ['🎬', '🎧', '🎮', '🚀', '🔥', '💎', '⚡', '👑', '🐉', '🎸', '🌟', '🏆'];
  int _pairs = 8;
  late List<String> _deck;
  final Set<int> _matched = {};
  final List<int> _flipped = [];
  int _moves = 0, _combo = 0, _score = 0;
  bool _lock = false;

  int _pairsForLevel(int lvl) => const [6, 8, 10, 12, 10][(lvl - 1).clamp(0, 4)];

  @override
  void initState() {
    super.initState();
    _reset(_pairsForLevel(widget.level));
  }

  @override
  void didUpdateWidget(covariant _MemoryMatchGame oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.level != widget.level) {
      _reset(_pairsForLevel(widget.level));
    }
  }

  void _reset(int pairs) {
    final slice = _icons.take(pairs).toList();
    final cards = [...slice, ...slice]..shuffle();
    setState(() {
      _pairs = pairs;
      _deck = cards;
      _matched.clear();
      _flipped.clear();
      _moves = 0;
      _combo = 0;
      _score = 0;
      _lock = false;
    });
  }

  void _tap(int idx) {
    if (_lock || _matched.contains(idx) || _flipped.contains(idx)) return;
    setState(() => _flipped.add(idx));
    if (_flipped.length < 2) {
      XhareGameAudio.playMove().ignore();
      return;
    }
    _moves++;
    final a = _flipped[0], b = _flipped[1];
    if (_deck[a] == _deck[b]) {
      XhareGameAudio.playCapture().ignore();
      _combo++;
      _score += 60 * _combo;
      _matched.addAll([a, b]);
      _flipped.clear();
      widget.onScore(_score);
      setState(() {});
      if (_matched.length == _deck.length) {
        _score += max(0, (_pairs * 3 - _moves) * 20);
        widget.onScore(_score);
        widget.onFinish(_score, true);
      }
    } else {
      _combo = 0;
      _lock = true;
      Future.delayed(const Duration(milliseconds: 600), () {
        if (mounted) setState(() { _flipped.clear(); _lock = false; });
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Score: $_score · x${max(1, _combo)}', style: const TextStyle(fontWeight: FontWeight.w900, color: XhareColors.accent, fontSize: 12.5)),
            Text('Moves: $_moves', style: const TextStyle(color: XhareColors.darkTextMuted, fontWeight: FontWeight.w700, fontSize: 12)),
            Row(
              children: [
                ChoiceChip(
                  label: const Text(
                    '4×4',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                    ),
                  ),
                  selected: _pairs == 8,
                  selectedColor: XhareColors.primary,
                  backgroundColor: const Color(0xFF1A1A20),
                  checkmarkColor: Colors.white,
                  onSelected: (_) => _reset(8),
                ),
                const SizedBox(width: 4),
                ChoiceChip(
                  label: const Text(
                    '4×5',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                    ),
                  ),
                  selected: _pairs == 10,
                  selectedColor: XhareColors.primary,
                  backgroundColor: const Color(0xFF1A1A20),
                  checkmarkColor: Colors.white,
                  onSelected: (_) => _reset(10),
                ),
              ],
            ),
          ],
        ),
        const SizedBox(height: 10),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 320),
          child: GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 4, crossAxisSpacing: 8, mainAxisSpacing: 8),
            itemCount: _deck.length,
            itemBuilder: (_, i) {
              final open = _matched.contains(i) || _flipped.contains(i);
              return GestureDetector(
                onTap: () => _tap(i),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  decoration: BoxDecoration(
                    color: _matched.contains(i) ? XhareColors.success.withValues(alpha: 0.22) : open ? XhareColors.primary.withValues(alpha: 0.25) : const Color(0xFF15151E),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: _matched.contains(i) ? XhareColors.success : open ? XhareColors.primary : XhareColors.darkBorder),
                  ),
                  alignment: Alignment.center,
                  child: open ? Text(_deck[i], style: const TextStyle(fontSize: 26)) : const Text('✦', style: TextStyle(fontSize: 18, color: Colors.white24)),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 10),
        OutlinedButton(onPressed: () => _reset(_pairs), child: const Text('Shuffle Deck', style: TextStyle(fontWeight: FontWeight.w800))),
      ],
    );
  }
}

// =============================================================================
// 9. MINI CAR RACING — 60FPS SMOOTH DRIFT + SAFE SPAWNER + SHIELD + NITRO
// =============================================================================

class _RaceItem {
  int lane;
  double y;
  String kind; // 'car' | 'truck' | 'coin' | 'shield'
  Color color;
  _RaceItem({required this.lane, required this.y, required this.kind, required this.color});
}

class _MiniCarRacingGame extends StatefulWidget {
  final int level;
  final GameScoreCallback onScore;
  final GameFinishCallback onFinish;
  const _MiniCarRacingGame({this.level = 1, required this.onScore, required this.onFinish});

  @override
  State<_MiniCarRacingGame> createState() => _MiniCarRacingGameState();
}

class _MiniCarRacingGameState extends State<_MiniCarRacingGame> {
  final _rng = Random();
  Timer? _timer;
  int _targetLane = 1;
  double _carX = 1.0;
  double _tilt = 0.0;
  int _score = 0;
  double _speed = 0.013;

  int get _goalMeters => const [150, 250, 400, 600, 900][(widget.level - 1).clamp(0, 4)];
  double get _baseSpeed => 0.011 + widget.level.clamp(1, 5) * 0.0022;

  @override
  void didUpdateWidget(covariant _MiniCarRacingGame oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.level != widget.level) {
      _speed = _baseSpeed;
    }
  }
  double _roadOffset = 0;
  bool _running = false;
  bool _crashed = false;
  bool _nitro = false;
  bool _shield = false;
  final List<_RaceItem> _items = [];
  int _tick = 0;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _start() {
    _timer?.cancel();
    setState(() {
      _targetLane = 1;
      _carX = 1.0;
      _tilt = 0.0;
      _score = 0;
      _speed = _baseSpeed;
      _items.clear();
      _crashed = false;
      _shield = false;
      _running = true;
      _tick = 0;
    });
    _timer = Timer.periodic(const Duration(milliseconds: 16), (_) => _step());
  }

  void _step() {
    if (!mounted || !_running) return;
    _tick++;
    final eff = _speed * (_nitro ? 1.55 : 1.0);
    _roadOffset = (_roadOffset + eff * 44) % 44;
    _speed = (_baseSpeed + _score * 0.00001).clamp(_baseSpeed, 0.036);

    // Smooth drift interpolation & steering tilt
    final dx = _targetLane - _carX;
    _carX += dx * 0.22;
    _tilt = dx * 0.22;

    if (_tick % 4 == 0) {
      _score += _nitro ? 3 : 1;
      if (_tick % 24 == 0) widget.onScore(_score);
    }

    // Guaranteed passable lane spawning (never spawns 3-lane wall!)
    if (_tick % 30 == 0) {
      final topBlocked = _items.where((it) => it.y < 0.34 && (it.kind == 'car' || it.kind == 'truck')).map((e) => e.lane).toSet();
      final open = [0, 1, 2].where((l) => !topBlocked.contains(l)).toList();
      if (open.length >= 2) {
        final lane = open[_rng.nextInt(open.length)];
        final r = _rng.nextDouble();
        if (r < 0.09 && !_shield) {
          _items.add(_RaceItem(lane: lane, y: -0.08, kind: 'shield', color: const Color(0xFF38BDF8)));
        } else if (r < 0.36) {
          _items.add(_RaceItem(lane: lane, y: -0.08, kind: 'coin', color: const Color(0xFFFBBF24)));
        } else {
          const cols = [Color(0xFF6366F1), Color(0xFF10B981), Color(0xFFEC4899), Color(0xFFF59E0B)];
          _items.add(_RaceItem(lane: lane, y: -0.10, kind: _rng.nextDouble() < 0.3 ? 'truck' : 'car', color: cols[_rng.nextInt(cols.length)]));
        }
      }
    }

    for (int i = _items.length - 1; i >= 0; i--) {
      final it = _items[i];
      it.y += (it.kind == 'coin' || it.kind == 'shield') ? eff : eff * 0.85;
      if ((it.lane - _carX).abs() < 0.42 && it.y >= 0.72 && it.y <= 0.90) {
        if (it.kind == 'coin') {
          _score += 30;
          XhareGameAudio.playPoint().ignore();
          widget.onScore(_score);
          _items.removeAt(i);
        } else if (it.kind == 'shield') {
          _shield = true;
          XhareGameAudio.playBonus().ignore();
          _items.removeAt(i);
        } else if (_shield) {
          _shield = false;
          XhareGameAudio.playBounce().ignore();
          _items.removeAt(i);
        } else {
          _running = false;
          _crashed = true;
          XhareGameAudio.playCrash().ignore();
          _timer?.cancel();
          widget.onFinish(_score, _score >= _goalMeters);
          break;
        }
      } else if (it.y > 1.15) {
        _items.removeAt(i);
      }
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('${_score}m', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: XhareColors.accent)),
            if (_shield)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(color: Colors.lightBlue.withValues(alpha: 0.2), borderRadius: BorderRadius.circular(10)),
                child: const Text('🛡 SHIELD ON', style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: Colors.lightBlueAccent)),
              ),
            Text('${(_speed * 10500).round()} km/h', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: XhareColors.warning)),
          ],
        ),
        const SizedBox(height: 8),
        LayoutBuilder(
          builder: (context, c) {
            final roadW = min(c.maxWidth, 370.0);
            return GestureDetector(
              onHorizontalDragEnd: (d) {
                final v = d.primaryVelocity ?? 0;
                if (v < -60) setState(() => _targetLane = (_targetLane - 1).clamp(0, 2));
                if (v > 60) setState(() => _targetLane = (_targetLane + 1).clamp(0, 2));
              },
              child: Container(
                width: roadW,
                height: 420,
                decoration: BoxDecoration(color: const Color(0xFF0C0E16), borderRadius: BorderRadius.circular(18), border: Border.all(color: XhareColors.darkBorder, width: 1.5)),
                clipBehavior: Clip.antiAlias,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    CustomPaint(painter: _SmoothRacingPainter(carX: _carX, tilt: _tilt, items: _items, roadOffset: _roadOffset, nitro: _nitro, shield: _shield)),
                    if (!_running)
                      Container(
                        color: Colors.black54,
                        child: Center(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(_crashed ? '💥 Crashed at ${_score}m!' : 'Mini Car Racing', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900)),
                              const SizedBox(height: 4),
                              const Text('Grab 🛡 Shields & Coins · Hold Nitro!', style: TextStyle(fontSize: 11.5, color: Colors.white70)),
                              const SizedBox(height: 10),
                              FilledButton(
                                onPressed: _start,
                                style: FilledButton.styleFrom(
                                  backgroundColor: XhareColors.primary,
                                  foregroundColor: Colors.white,
                                ),
                                child: Text(_crashed ? 'Race Again' : 'Start Race', style: const TextStyle(fontWeight: FontWeight.w900)),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 12),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _DpadBtn(label: '◀', onTap: () => setState(() => _targetLane = (_targetLane - 1).clamp(0, 2))),
            const SizedBox(width: 14),
            GestureDetector(
              onTapDown: (_) => setState(() => _nitro = true),
              onTapUp: (_) => setState(() => _nitro = false),
              onTapCancel: () => setState(() => _nitro = false),
              child: Container(
                height: 54,
                alignment: Alignment.center,
                padding: const EdgeInsets.symmetric(horizontal: 24),
                decoration: BoxDecoration(
                  color: _nitro ? XhareColors.warning : const Color(0xFF1A1A26),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: XhareColors.warning, width: 1.5),
                ),
                child: Text('⚡ NITRO', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: _nitro ? Colors.black : XhareColors.warning)),
              ),
            ),
            const SizedBox(width: 14),
            _DpadBtn(label: '▶', onTap: () => setState(() => _targetLane = (_targetLane + 1).clamp(0, 2))),
          ],
        ),
      ],
    );
  }
}

class _SmoothRacingPainter extends CustomPainter {
  final double carX, tilt, roadOffset;
  final List<_RaceItem> items;
  final bool nitro, shield;
  _SmoothRacingPainter({required this.carX, required this.tilt, required this.items, required this.roadOffset, required this.nitro, required this.shield});

  @override
  void paint(Canvas canvas, Size size) {
    final lw = size.width / 3;
    canvas.drawRect(Rect.fromLTWH(0, 0, 5, size.height), Paint()..color = XhareColors.primary);
    canvas.drawRect(Rect.fromLTWH(size.width - 5, 0, 5, size.height), Paint()..color = XhareColors.accent);
    final dash = Paint()..color = Colors.white24..strokeWidth = 2.5;
    for (int l = 1; l <= 2; l++) {
      for (double y = -44 + roadOffset; y < size.height; y += 44) {
        canvas.drawLine(Offset(l * lw, y), Offset(l * lw, y + 22), dash);
      }
    }
    for (final it in items) {
      final cx = (it.lane + 0.5) * lw;
      final cy = it.y * size.height;
      if (it.kind == 'coin') {
        canvas.drawCircle(Offset(cx, cy), 12, Paint()..color = const Color(0xFFF59E0B));
        canvas.drawCircle(Offset(cx, cy), 6, Paint()..color = const Color(0xFFFEF08A));
      } else if (it.kind == 'shield') {
        canvas.drawCircle(Offset(cx, cy), 14, Paint()..color = const Color(0xFF38BDF8));
        canvas.drawCircle(Offset(cx, cy), 6, Paint()..color = Colors.white);
      } else {
        final h = it.kind == 'truck' ? 68.0 : 52.0;
        canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset(cx, cy), width: 36, height: h), const Radius.circular(8)), Paint()..color = it.color);
        canvas.drawRect(Rect.fromCenter(center: Offset(cx, cy + 6), width: 24, height: 11), Paint()..color = Colors.black45);
      }
    }

    final px = (carX + 0.5) * lw;
    final py = size.height * 0.82;
    canvas.save();
    canvas.translate(px, py);
    canvas.rotate(tilt);
    if (shield) {
      canvas.drawCircle(Offset.zero, 34, Paint()..color = const Color(0xFF38BDF8)..style = PaintingStyle.stroke..strokeWidth = 2.5);
    }
    if (nitro) {
      canvas.drawOval(Rect.fromCenter(center: const Offset(0, 34), width: 16, height: 22), Paint()..color = XhareColors.warning);
    }
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: Offset.zero, width: 38, height: 56), const Radius.circular(10)), Paint()..color = XhareColors.primary);
    canvas.drawRect(Rect.fromCenter(center: const Offset(0, -8), width: 24, height: 13), Paint()..color = XhareColors.accent);
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _SmoothRacingPainter old) => true;
}

class _DpadBtn extends StatelessWidget {
  final String label;
  final VoidCallback onTap;
  const _DpadBtn({required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        width: 64,
        height: 54,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: const Color(0xFF161620),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: XhareColors.darkBorder),
        ),
        child: Text(label, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Colors.white)),
      ),
    );
  }
}
