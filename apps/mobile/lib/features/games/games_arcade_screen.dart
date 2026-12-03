import 'dart:async';
import 'dart:math';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import '../../core/config/app_config.dart';
import '../../core/network/token_store.dart';
import '../../core/theme/xhare_icons.dart';
import '../../core/theme/xhare_theme.dart';
import '../../services/xhare_repository.dart';
import '../../services/xhare_telemetry_service.dart';
import '../../state/app_state.dart';
import '../../widgets/xhare_widgets.dart';
import 'game_engines.dart';
import 'game_result_overlay.dart';

String xhareGameLogoAsset(String gameId) {
  switch (gameId) {
    case 'ludo':
      return 'assets/logos/game_ludo.webp';
    case 'connect4':
      return 'assets/logos/game_connect4.webp';
    case 'tictactoe':
      return 'assets/logos/game_tictactoe.webp';
    case 'snake':
      return 'assets/logos/game_snake.webp';
    case '2048':
      return 'assets/logos/game_2048.webp';
    case 'pong':
      return 'assets/logos/game_pong.webp';
    case 'memory':
      return 'assets/logos/game_memory.webp';
    case 'checkers':
      return 'assets/logos/game_checkers.webp';
    case 'racing':
      return 'assets/logos/game_racing.webp';
    default:
      return 'assets/logos/hub_games.webp';
  }
}

IconData xhareGameIcon(String gameId) {
  switch (gameId) {
    case 'ludo':
      return XhareIcons.dice;
    case 'tictactoe':
      return XhareIcons.grid;
    case 'connect4':
      return XhareIcons.apps;
    case 'snake':
      return XhareIcons.bolt;
    case '2048':
      return XhareIcons.sparkles;
    case 'pong':
      return XhareIcons.gamepad;
    case 'memory':
      return XhareIcons.brain;
    case 'checkers':
      return XhareIcons.chess;
    case 'racing':
      return XhareIcons.car;
    default:
      return XhareIcons.gamepad;
  }
}

Color xhareGameAccent(String gameId) {
  switch (gameId) {
    case 'ludo':
      return const Color(0xFFFE2C55);
    case 'tictactoe':
      return const Color(0xFF25F4EE);
    case 'connect4':
      return const Color(0xFF6366F1);
    case 'snake':
      return const Color(0xFF22C55E);
    case '2048':
      return const Color(0xFFF59E0B);
    case 'pong':
      return const Color(0xFFEC4899);
    case 'memory':
      return const Color(0xFFA855F7);
    case 'checkers':
      return const Color(0xFF06B6D4);
    case 'racing':
      return const Color(0xFFF97316);
    default:
      return XhareColors.primary;
  }
}

/// Mobile XHARE Multiplayer Games Hub — 9 Mini-Games with Room Codes, Teams & In-Game Text Chat.
class GamesHubScreen extends StatefulWidget {
  const GamesHubScreen({super.key});

  @override
  State<GamesHubScreen> createState() => _GamesHubScreenState();
}

class _GamesHubScreenState extends State<GamesHubScreen> {
  final _repo = XhareRepository.instance;
  final _codeCtrl = TextEditingController();
  bool _loading = true;
  List<Map<String, dynamic>> _catalog = [];
  List<Map<String, dynamic>> _rooms = [];

  @override
  void initState() {
    super.initState();
    XhareTelemetryService.instance.trackPage('/mobile/games');
    _load();
  }

  @override
  void dispose() {
    _codeCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await Future.wait([
        _repo.fetchGamesCatalog(),
        _repo.fetchOpenGameRooms(),
      ]);
      if (mounted) {
        setState(() {
          _catalog = res[0];
          _rooms = res[1];
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _openGame(Map<String, dynamic> game, {String? joinRoomCode, bool openLobby = false}) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => GameArenaScreen(
          game: game,
          initialRoomCode: joinRoomCode,
          autoOpenMultiplayer: openLobby || (joinRoomCode != null && joinRoomCode.isNotEmpty),
        ),
      ),
    ).then((_) => _load());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.asset('assets/logos/hub_games.webp', width: 26, height: 26, fit: BoxFit.cover),
            ),
            const SizedBox(width: 8),
            const Text('XHARE Games', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 17)),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(XhareIcons.refresh, size: 17),
            onPressed: _load,
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(14, 8, 14, 48),
          children: [
            // Hero Banner + Join By Room Code
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                gradient: const LinearGradient(colors: [Color(0xFF230E1C), Color(0xFF0C1826)]),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Row(
                    children: [
                      Icon(XhareIcons.trophy, size: 16, color: XhareColors.warning),
                      SizedBox(width: 6),
                      Text(
                        'PLAY SOLO · 1V1 · LIVE SCORE RACES · TEXT CHAT ONLY',
                        style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: XhareColors.accent),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Play Web ↔ Mobile together with instant room codes & in-game text chat.',
                    style: TextStyle(fontSize: 12.5, color: Colors.white70),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _codeCtrl,
                          textCapitalization: TextCapitalization.characters,
                          decoration: const InputDecoration(
                            hintText: 'Enter 6-letter Room Code...',
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: XhareColors.primary,
                          foregroundColor: Colors.white,
                        ),
                        onPressed: () async {
                          final code = _codeCtrl.text.trim().toUpperCase();
                          if (code.length < 4) {
                            showXhareToast(context, 'Enter a valid 6-letter Room or Team Code', isError: true);
                            return;
                          }
                          final lookup = await _repo.lookupGameRoom(code);
                          if (!context.mounted) return;
                          if (lookup == null) {
                            showXhareToast(context, 'Room / Team code "$code" not found or ended.', isError: true);
                            return;
                          }
                          final gameId = (lookup['gameId'] ?? 'ludo').toString();
                          final gameObj = _catalog.firstWhere(
                            (g) => g['id'] == gameId,
                            orElse: () => {'id': gameId, 'name': gameId.toUpperCase(), 'supportsTeams': true},
                          );
                          _openGame(gameObj, joinRoomCode: code);
                        },
                        child: const Text('Join', style: TextStyle(fontWeight: FontWeight.w800)),
                      ),
                    ],
                  ),
                ],
              ),
            ),

            if (_rooms.isNotEmpty) ...[
              const SizedBox(height: 16),
              const Text('Live Open Rooms', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900)),
              const SizedBox(height: 8),
              SizedBox(
                height: 82,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: _rooms.length,
                  separatorBuilder: (_, _) => const SizedBox(width: 10),
                  itemBuilder: (_, i) {
                    final r = _rooms[i];
                    final gid = (r['gameId'] ?? 'ludo').toString();
                    final accent = xhareGameAccent(gid);
                    final gameObj = _catalog.firstWhere(
                      (g) => g['id'] == gid,
                      orElse: () => {'id': gid, 'name': gid.toUpperCase(), 'supportsTeams': gid == 'ludo'},
                    );
                    return InkWell(
                      onTap: () => _openGame(gameObj, joinRoomCode: (r['code'] ?? '').toString()),
                      borderRadius: BorderRadius.circular(14),
                      child: Container(
                        width: 188,
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: const Color(0xFF12121A),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: accent.withValues(alpha: 0.45)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                Icon(xhareGameIcon(gid), size: 15, color: accent),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    (gameObj['name'] ?? gameObj['title'] ?? gid).toString(),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                                  ),
                                ),
                              ],
                            ),
                            Row(
                              children: [
                                Text('Code: ${r['code']}',
                                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: accent)),
                                const Spacer(),
                                Text('${r['playerCount'] ?? 1}/${r['maxPlayers'] ?? 4}',
                                    style: const TextStyle(fontSize: 11, color: XhareColors.darkTextMuted)),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],

            const SizedBox(height: 16),
            const Text('9 Mini-Games Arcade', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
            const SizedBox(height: 10),

            if (_loading)
              const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()))
            else
              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 3,
                  childAspectRatio: 0.84,
                  crossAxisSpacing: 12,
                  mainAxisSpacing: 16,
                ),
                itemCount: _catalog.length,
                itemBuilder: (_, i) {
                  final g = _catalog[i];
                  final id = (g['id'] ?? '').toString();
                  return InkWell(
                    onTap: () => _openGame(g),
                    borderRadius: BorderRadius.circular(20),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        ClipRRect(
                          borderRadius: BorderRadius.circular(20),
                          child: Image.asset(
                            xhareGameLogoAsset(id),
                            width: 80,
                            height: 80,
                            fit: BoxFit.cover,
                          ),
                        ),
                        const SizedBox(height: 9),
                        Text(
                          (g['name'] ?? g['title'] ?? id).toString(),
                          maxLines: 2,
                          textAlign: TextAlign.center,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13, height: 1.15),
                        ),
                      ],
                    ),
                  );
                },
              ),
          ],
        ),
      ),
    );
  }
}

/// Interactive Game Arena Screen with Real-Time Socket.IO `/games` Rooms, Teams, Text Chat & Leaderboards.
class GameArenaScreen extends StatefulWidget {
  final Map<String, dynamic> game;
  final String? initialRoomCode;
  final bool autoOpenMultiplayer;

  const GameArenaScreen({
    super.key,
    required this.game,
    this.initialRoomCode,
    this.autoOpenMultiplayer = false,
  });

  @override
  State<GameArenaScreen> createState() => _GameArenaScreenState();
}

class _GameArenaScreenState extends State<GameArenaScreen> {
  final _repo = XhareRepository.instance;
  final _chatCtrl = TextEditingController();
  final _joinCodeCtrl = TextEditingController();

  io.Socket? _socket;
  bool _socketReady = false;
  bool _multiplayerMode = false;
  bool _teamMode = false;
  Map<String, dynamic>? _room;
  Map<String, dynamic>? _remoteState;
  List<Map<String, dynamic>> _chat = [];
  List<Map<String, dynamic>> _leaderboard = [];
  int _unreadChat = 0;
  bool _chatOpen = false;
  String _mySocketId = '';
  String? _overrideGameId;
  String? _overrideGameTitle;
  VoidCallback? _pendingSocketAction;
  String _sessionId = '';
  int _gameLevel = 1;
  String _selectedSnakeSkin = 'emerald';
  List<String> _unlockedSkins = ['emerald'];
  String _rankName = 'Bronze Rookie';
  int _rankPts = 0;
  int _rankWins = 0;
  Map<String, dynamic>? _roomActionSignal;
  int _actionSeq = 0;
  int _gameResetNonce = 0;
  _GameOverlayData? _resultOverlay;
  final List<({int id, String label})> _midCheers = [];
  int _cheerSeq = 0;

  String get _gameId => _overrideGameId ?? (widget.game['id'] ?? 'ludo').toString();
  String get _gameTitle => _overrideGameTitle ?? (widget.game['name'] ?? widget.game['title'] ?? 'XHARE Game').toString();
  bool get _teamSupported => _gameId == 'ludo';
  bool get _scoreRace => const {'snake', '2048', 'memory', 'racing'}.contains(_gameId);
  bool get _roomWaiting => _room != null && (_room!['status'] ?? 'WAITING').toString() == 'WAITING';
  bool get _roomStarted => !_roomWaiting;
  int get _roomMinPlayers {
    final minPlayers = (_room?['minPlayers'] as num?)?.toInt();
    return minPlayers ?? (_teamMode ? 4 : 2);
  }

  bool get _isHost {
    final room = _room;
    if (room == null) return false;
    final players = room['players'] is List ? room['players'] as List : const [];
    final meId = mounted ? XhareStateScope.of(context).me?.id : null;
    for (final p in players) {
      if (p is! Map) continue;
      if (p['socketId'] == _mySocketId || (meId != null && p['userId'] == meId)) {
        return p['isHost'] == true;
      }
    }
    return false;
  }

  String get _guestDisplayName => _sessionId.isEmpty
      ? 'Guest Player'
      : 'Guest ${_sessionId.substring(0, min(4, _sessionId.length)).toUpperCase()}';

  String _preferredMode({bool? asTeam}) {
    if ((asTeam ?? _teamMode) && _teamSupported) return '2v2';
    return _scoreRace ? 'party' : '1v1';
  }

  void _runWithSocket(VoidCallback action) {
    if (_socket != null && _socket!.connected) {
      action();
      return;
    }
    _pendingSocketAction = action;
    if (_socket == null) {
      _connectSocket();
    } else {
      _socket!.connect();
    }
    showXhareToast(context, 'Connecting to live game server...');
  }

  void _createRoom({bool? asTeam}) {
    final me = XhareStateScope.of(context).me;
    final useTeam = (asTeam ?? _teamMode) && _teamSupported;
    setState(() {
      _teamMode = useTeam;
      _multiplayerMode = true;
    });
    _runWithSocket(() {
      _socket!.emit('room:create', {
        'gameId': _gameId,
        'mode': _preferredMode(asTeam: asTeam),
        'isPublic': true,
        'displayName': me?.displayName ?? _guestDisplayName,
      });
    });
  }

  @override
  void initState() {
    super.initState();
    _multiplayerMode = widget.autoOpenMultiplayer;
    if (widget.initialRoomCode != null) {
      _joinCodeCtrl.text = widget.initialRoomCode!;
    }
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    await _loadSession();
    await _loadPlayerProfile();
    await _loadLeaderboard();
    await _connectSocket();
  }

  Future<void> _loadPlayerProfile() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final savedSkin = prefs.getString('xhare_snake_skin') ?? 'emerald';
      if (mounted) setState(() => _selectedSnakeSkin = savedSkin);
      final me = mounted ? XhareStateScope.of(context).me : null;
      final prof = await _repo.fetchGameProfile(
        displayName: me?.displayName,
      );
      if (!mounted || prof.isEmpty) return;
      final skinsRaw = prof['unlockedSkins'] is List
          ? (prof['unlockedSkins'] as List).map((e) => e.toString()).toList()
          : <String>['emerald'];
      setState(() {
        _rankName = (prof['rankName'] ?? 'Bronze Rookie').toString();
        _rankPts = (prof['totalScore'] as num?)?.toInt() ?? 0;
        _rankWins = (prof['wins'] as num?)?.toInt() ?? 0;
        _unlockedSkins = skinsRaw.isNotEmpty ? skinsRaw : ['emerald'];
        if (!_unlockedSkins.contains(_selectedSnakeSkin)) {
          _selectedSnakeSkin = _unlockedSkins.last;
        }
      });
    } catch (_) {}
  }

  Future<void> _selectSnakeSkin(String skinId) async {
    setState(() => _selectedSnakeSkin = skinId);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('xhare_snake_skin', skinId);
    } catch (_) {}
  }

  void _spawnMidCheer(String label) {
    if (!mounted) return;
    final id = ++_cheerSeq;
    setState(() => _midCheers.add((id: id, label: label)));
    Future.delayed(const Duration(milliseconds: 2200), () {
      if (mounted) {
        setState(() => _midCheers.removeWhere((c) => c.id == id));
      }
    });
  }

  void _sendQuickCheer(String emoji) {
    final me = mounted ? XhareStateScope.of(context).me : null;
    final name = me?.displayName ?? 'You';
    _spawnMidCheer('$emoji $name');
    if (_room != null) {
      _socket?.emit('room:action', {
        'code': _room!['code'],
        'action': {'type': 'cheer', 'text': emoji},
      });
      _sendChat(emoji);
    }
  }

  Future<void> _loadSession() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      var sid = prefs.getString('xhare_guest_session') ?? '';
      if (sid.isEmpty) {
        sid = '${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}'
            '${Random().nextInt(0xFFFFFF).toRadixString(36)}';
        await prefs.setString('xhare_guest_session', sid);
      }
      if (mounted) setState(() => _sessionId = sid);
    } catch (_) {
      if (mounted) {
        setState(() => _sessionId = DateTime.now().millisecondsSinceEpoch.toRadixString(36));
      }
    }
  }

  @override
  void dispose() {
    if (_room != null) {
      _socket?.emit('room:leave', {'code': _room!['code']});
    }
    _socket?.dispose();
    _chatCtrl.dispose();
    _joinCodeCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadLeaderboard() async {
    try {
      final list = await _repo.fetchGameLeaderboard(_gameId, limit: 15);
      if (mounted) setState(() => _leaderboard = list);
    } catch (_) {}
  }

  Future<void> _connectSocket() async {
    final token = await TokenStore.instance.getAccessToken();
    final me = mounted ? XhareStateScope.of(context).me : null;
    final sock = io.io(
      '${AppConfig.apiOrigin}/games',
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .enableAutoConnect()
          .setAuth({
            if (token != null && token.isNotEmpty) 'token': token,
            if (me != null) 'displayName': me.displayName,
            if (me == null && _sessionId.isNotEmpty) 'displayName': _guestDisplayName,
            if (me != null) 'username': me.username,
            if (_sessionId.isNotEmpty) 'sessionId': _sessionId,
          })
          .build(),
    );

    sock.onConnect((_) {
      if (!mounted) return;
      setState(() {
        _socketReady = true;
        _mySocketId = sock.id ?? '';
      });
      final pending = _pendingSocketAction;
      _pendingSocketAction = null;
      if (pending != null) {
        pending();
      } else if (_room != null) {
        final code = (_room!['code'] ?? '').toString();
        if (code.isNotEmpty) {
          sock.emit('room:rejoin', {'code': code, 'sessionId': _sessionId});
        }
      } else if (widget.initialRoomCode != null && widget.initialRoomCode!.isNotEmpty) {
        _joinRoom(widget.initialRoomCode!);
      }
    });

    sock.onDisconnect((_) {
      if (mounted) setState(() => _socketReady = false);
    });

    void applyRoomPayload(dynamic data) {
      if (!mounted || data is! Map) return;
      final rm = Map<String, dynamic>.from(data);
      final rGameId = (rm['gameId'] ?? '').toString();
      final previousOverride = _overrideGameId;
      setState(() {
        _room = rm;
        _multiplayerMode = true;
        _teamMode = rm['mode'] == '2v2' || rm['teamMode'] == true;
        if (rGameId.isNotEmpty && rGameId != _gameId) {
          _overrideGameId = rGameId;
          const names = {
            'ludo': 'Ludo Royale',
            'checkers': 'Checkers Pro',
            'connect4': 'Connect Four',
            'tictactoe': 'Tic-Tac-Toe Blitz',
            'snake': 'Neon Snake Arena',
            '2048': '2048 Arena',
            'pong': 'Ping Pong Duel',
            'memory': 'Memory Match',
            'racing': 'Mini Car Racing',
          };
          _overrideGameTitle = names[rGameId] ?? rGameId;
        }
        if (rm['state'] is Map) {
          _remoteState = Map<String, dynamic>.from(rm['state'] as Map);
        }
        if (rm['chat'] is List) {
          _chat = (rm['chat'] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        }
      });
      if (_overrideGameId != previousOverride) {
        unawaited(_loadLeaderboard());
      }
    }

    sock.on('room:joined', applyRoomPayload);
    sock.on('room:update', applyRoomPayload);

    sock.on('room:started', applyRoomPayload);

    sock.on('room:chat', (msg) {
      if (!mounted || msg is! Map) return;
      final m = Map<String, dynamic>.from(msg);
      final txt = (m['text'] ?? '').toString();
      if (const {'🔥', 'GG!', '👏', '😂', '🎯', '🏆'}.contains(txt)) {
        _spawnMidCheer('$txt ${(m['displayName'] ?? 'Player').toString()}');
      }
      setState(() {
        _chat.add(m);
        if (!_chatOpen) _unreadChat++;
      });
    });

    sock.on('room:action', (payload) {
      if (!mounted || payload is! Map) return;
      final map = Map<String, dynamic>.from(payload);
      final action = map['action'];
      if (action is Map) {
        if (action['type'] == 'cheer' && action['text'] != null) {
          _spawnMidCheer(
            '${action['text']} ${(map['fromName'] ?? 'Player').toString()}',
          );
          return;
        }
        setState(() {
          _actionSeq++;
          _roomActionSignal = {...map, 'seq': _actionSeq};
        });
      }
    });

    sock.on('room:error', (err) {
      if (!mounted) return;
      final text = err is Map ? (err['message'] ?? 'Room error').toString() : err.toString();
      showXhareToast(context, text, isError: true);
    });

    _socket = sock;
  }

  void _quickMatch() {
    final me = XhareStateScope.of(context).me;
    setState(() => _multiplayerMode = true);
    _runWithSocket(() {
      _socket!.emit('room:quickmatch', {
        'gameId': _gameId,
        'mode': _preferredMode(),
        'displayName': me?.displayName ?? _guestDisplayName,
      });
    });
  }

  void _joinRoom(String code) {
    final clean = code.trim().toUpperCase();
    if (clean.isEmpty) {
      showXhareToast(context, 'Enter a friend\'s Room / Team code first.', isError: true);
      return;
    }
    final me = XhareStateScope.of(context).me;
    setState(() => _multiplayerMode = true);
    _runWithSocket(() {
      _socket!.emit('room:join', {
        'code': clean,
        'displayName': me?.displayName ?? _guestDisplayName,
        'username': me?.username ?? 'guest',
      });
    });
  }

  void _leaveRoom() {
    if (_room != null) {
      _socket?.emit('room:leave', {'code': _room!['code']});
    }
    setState(() {
      _room = null;
      _remoteState = null;
      _chat.clear();
      _multiplayerMode = false;
      _teamMode = false;
      _overrideGameId = null;
      _overrideGameTitle = null;
    });
    unawaited(_loadLeaderboard());
  }

  void _startRoom() {
    if (_room == null || !_isHost) return;
    _socket?.emit('room:start', {'code': _room!['code']});
  }

  void _sendChat(String text) {
    final clean = text.trim();
    if (clean.isEmpty || _room == null) return;
    _socket?.emit('room:chat', {'code': _room!['code'], 'text': clean});
    _chatCtrl.clear();
  }

  int _myPlayerIndex() {
    final players = (_room?['players'] is List) ? _room!['players'] as List : const [];
    final meId = XhareStateScope.of(context).me?.id;
    for (int i = 0; i < players.length; i++) {
      final p = players[i];
      if (p is Map && (p['socketId'] == _mySocketId || (meId != null && p['userId'] == meId))) {
        return (p['seat'] as num?)?.toInt() ?? i;
      }
    }
    return 0;
  }

  void _showLeaderboardSheet() {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF101018),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (_) => Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(XhareIcons.trophy, color: XhareColors.warning, size: 18),
                const SizedBox(width: 8),
                Text('$_gameTitle Leaderboard', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
              ],
            ),
            const SizedBox(height: 12),
            if (_leaderboard.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 20),
                child: Text('Finish a round to post the first high score!', style: TextStyle(color: XhareColors.darkTextMuted)),
              )
            else
              ..._leaderboard.take(8).toList().asMap().entries.map((entry) {
                final rank = entry.key + 1;
                final row = entry.value;
                return ListTile(
                  dense: true,
                  leading: CircleAvatar(
                    radius: 13,
                    backgroundColor: rank <= 3 ? XhareColors.warning : XhareColors.darkSurface2,
                    child: Text('$rank', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: rank <= 3 ? Colors.black : Colors.white)),
                  ),
                  title: Text((row['displayName'] ?? row['playerName'] ?? row['username'] ?? 'Player').toString(),
                      style: const TextStyle(fontWeight: FontWeight.w800)),
                  subtitle: Text('${row['wins'] ?? 0} wins · ${row['matches'] ?? 1} matches'),
                  trailing: Text('${row['bestScore'] ?? row['score'] ?? 0} pts',
                      style: const TextStyle(fontWeight: FontWeight.w900, color: XhareColors.accent)),
                );
              }),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final players = (_room?['players'] is List) ? (_room!['players'] as List).whereType<Map>().toList() : const <Map>[];
    final roomCode = (_room?['code'] ?? '').toString();

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(XhareIcons.angleLeft, size: 19),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.asset(xhareGameLogoAsset(_gameId), width: 26, height: 26, fit: BoxFit.cover),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(_gameTitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16)),
            ),
          ],
        ),
        actions: [
          if (_room != null)
            Stack(
              clipBehavior: Clip.none,
              children: [
                IconButton(
                  tooltip: 'In-Game Text Chat',
                  icon: Icon(XhareIcons.comments, size: 19, color: _chatOpen ? XhareColors.primary : Colors.white),
                  onPressed: () => setState(() {
                    _chatOpen = !_chatOpen;
                    if (_chatOpen) _unreadChat = 0;
                  }),
                ),
                if (_unreadChat > 0)
                  Positioned(
                    right: 6,
                    top: 6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                      decoration: BoxDecoration(color: XhareColors.primary, borderRadius: BorderRadius.circular(10)),
                      child: Text('$_unreadChat', style: const TextStyle(fontSize: 9.5, fontWeight: FontWeight.w900)),
                    ),
                  ),
              ],
            ),
          IconButton(
            tooltip: 'Leaderboard',
            icon: const Icon(XhareIcons.trophy, size: 18, color: XhareColors.warning),
            onPressed: _showLeaderboardSheet,
          ),
        ],
      ),
      body: Stack(
        children: [
          ListView(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 36),
            children: [
          // Mode Switcher (Solo vs Multiplayer Room)
          Row(
            children: [
              Expanded(
                child: ChoiceChip(
                  label: Center(
                    child: Text(
                      'Solo / AI Bot',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                  ),
                  selected: !_multiplayerMode,
                  selectedColor: XhareColors.primary,
                  backgroundColor: const Color(0xFF1A1A20),
                  checkmarkColor: Colors.white,
                  onSelected: (_) {
                    if (_room != null) _leaveRoom();
                    setState(() => _multiplayerMode = false);
                  },
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: ChoiceChip(
                  label: Center(
                    child: Text(
                      _room != null ? 'Room $roomCode (${players.length})' : 'Multiplayer & Chat',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        color: Colors.white,
                      ),
                    ),
                  ),
                  selected: _multiplayerMode,
                  selectedColor: XhareColors.primary,
                  backgroundColor: const Color(0xFF1A1A20),
                  checkmarkColor: Colors.white,
                  onSelected: (_) => setState(() => _multiplayerMode = true),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),

          // Player Rank + Interactive Level Selector (Lv.1 - Lv.5)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFF12131B),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Colors.white12),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(
                      '🏅 $_rankName',
                      style: const TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFFFBBF24),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '$_rankPts pts · $_rankWins wins',
                      style: const TextStyle(
                        fontSize: 11,
                        color: Colors.white54,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const Spacer(),
                    Text(
                      (kGameLevels[_gameId] ?? kGameLevels['snake']!)
                          .firstWhere(
                            (l) => l.level == _gameLevel,
                            orElse: () => kGameLevels['snake']!.first,
                          )
                          .subtitle,
                      style: const TextStyle(
                        fontSize: 10.5,
                        color: Color(0xFF25F4EE),
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 7),
                SizedBox(
                  height: 30,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: 5,
                    separatorBuilder: (_, _) => const SizedBox(width: 6),
                    itemBuilder: (_, idx) {
                      final lvl = idx + 1;
                      final meta = (kGameLevels[_gameId] ??
                              kGameLevels['snake']!)
                          .firstWhere(
                            (m) => m.level == lvl,
                            orElse: () => ArcadeLevelMeta(
                              level: lvl,
                              label: 'Lv.$lvl',
                              subtitle: '',
                            ),
                          );
                      final active = _gameLevel == lvl;
                      return GestureDetector(
                        onTap: () => setState(() => _gameLevel = lvl),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: active
                                ? XhareColors.primary
                                : Colors.white10,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: active
                                  ? XhareColors.primary
                                  : Colors.white24,
                            ),
                          ),
                          child: Text(
                            meta.label,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: active
                                  ? FontWeight.w900
                                  : FontWeight.w700,
                              color: active ? Colors.white : Colors.white70,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),

          // Multiplayer Lobby / Room Roster Panel
          if (_multiplayerMode)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFF101018),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: _room == null
                  ? Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Icon(
                              XhareIcons.globe,
                              size: 14,
                              color: _socketReady ? XhareColors.success : XhareColors.warning,
                            ),
                            const SizedBox(width: 6),
                            Text(
                              _socketReady ? 'Live Multiplayer Ready (Web ↔ Mobile)' : 'Connecting to Arena...',
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
                            ),
                          ],
                        ),
                        if (_teamSupported) ...[
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              const Text('Enable 2v2 Team Alliance (Alpha vs Bravo)', style: TextStyle(fontSize: 12)),
                              const Spacer(),
                              Switch(
                                value: _teamMode,
                                activeThumbColor: XhareColors.accent,
                                onChanged: (v) => setState(() => _teamMode = v),
                              ),
                            ],
                          ),
                        ],
                        const SizedBox(height: 10),
                        const Text(
                          '1. CREATE A ROOM & SHARE CODE',
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: XhareColors.accent, letterSpacing: 0.6),
                        ),
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            if (_teamSupported) ...[
                              Expanded(
                                child: FilledButton.icon(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: XhareColors.primary,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(vertical: 10),
                                  ),
                                  onPressed: () => _createRoom(asTeam: true),
                                  icon: const Icon(XhareIcons.users, size: 15),
                                  label: const Text('Create Team', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: OutlinedButton.icon(
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: Colors.white,
                                    backgroundColor: const Color(0xFF1B1B22),
                                    padding: const EdgeInsets.symmetric(vertical: 10),
                                  ),
                                  onPressed: () => _createRoom(asTeam: false),
                                  icon: const Icon(XhareIcons.gamepad, size: 15),
                                  label: const Text('Create 1v1', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5)),
                                ),
                              ),
                            ] else
                              Expanded(
                                child: FilledButton.icon(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: XhareColors.primary,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(vertical: 10),
                                  ),
                                  onPressed: () => _createRoom(asTeam: false),
                                  icon: Icon(_scoreRace ? XhareIcons.bolt : XhareIcons.gamepad, size: 15),
                                  label: Text(
                                    _scoreRace ? 'Create Score Race' : 'Create 1v1',
                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                                  ),
                                ),
                              ),
                            const SizedBox(width: 8),
                            IconButton.outlined(
                              tooltip: 'Quick Match',
                              onPressed: _quickMatch,
                              icon: const Icon(XhareIcons.bolt, size: 16, color: XhareColors.accent),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        const Text(
                          '2. OR JOIN A FRIEND\'S CODE',
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, color: XhareColors.darkTextMuted, letterSpacing: 0.6),
                        ),
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _joinCodeCtrl,
                                textCapitalization: TextCapitalization.characters,
                                decoration: const InputDecoration(
                                  hintText: 'Enter Friend Team / Room Code',
                                  prefixIcon: Icon(XhareIcons.link, size: 15),
                                  isDense: true,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            FilledButton(
                              style: FilledButton.styleFrom(
                                backgroundColor: XhareColors.darkSurface2,
                                foregroundColor: Colors.white,
                              ),
                              onPressed: () => _joinRoom(_joinCodeCtrl.text),
                              child: const Text('Join', style: TextStyle(fontWeight: FontWeight.w800)),
                            ),
                          ],
                        ),
                      ],
                    )
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: XhareColors.primary.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text('${_teamMode ? 'TEAM CODE' : 'ROOM CODE'}: $roomCode',
                                  style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12.5, color: XhareColors.primary)),
                            ),
                            const SizedBox(width: 8),
                            InkWell(
                              onTap: () {
                                Clipboard.setData(ClipboardData(text: roomCode));
                                showXhareToast(context, 'Room code $roomCode copied!');
                              },
                              child: const Row(
                                children: [
                                  Icon(XhareIcons.copy, size: 13, color: XhareColors.accent),
                                  SizedBox(width: 4),
                                  Text('Copy', style: TextStyle(fontSize: 12, color: XhareColors.accent, fontWeight: FontWeight.w800)),
                                ],
                              ),
                            ),
                            const SizedBox(width: 10),
                            InkWell(
                              onTap: () => showXhareShareSheet(
                                context,
                                title: 'Join my $_gameTitle match on XHARE! Code: $roomCode',
                                url: xhareWebLink('/games?room=$roomCode'),
                                heading: 'Invite friends to play',
                              ),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(
                                  color: XhareColors.accent.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: XhareColors.accent.withValues(alpha: 0.4)),
                                ),
                                child: const Row(
                                  children: [
                                    Icon(XhareIcons.share, size: 12, color: XhareColors.accent),
                                    SizedBox(width: 4),
                                    Text('Invite', style: TextStyle(fontSize: 11.5, color: XhareColors.accent, fontWeight: FontWeight.w800)),
                                  ],
                                ),
                              ),
                            ),
                            const Spacer(),
                            TextButton(
                              onPressed: _leaveRoom,
                              child: const Text('Leave', style: TextStyle(color: XhareColors.danger, fontSize: 12)),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: players.map((p) {
                            final team = (p['team'] ?? 'ALPHA').toString();
                            final col = team == 'ALPHA' ? XhareColors.primary : XhareColors.accent;
                            return Container(
                              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                              decoration: BoxDecoration(
                                color: col.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: col.withValues(alpha: 0.4)),
                              ),
                              child: Text(
                                '${p['displayName']} (${_teamMode ? '$team · ' : ''}${p['score'] ?? 0})',
                                style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800),
                              ),
                            );
                          }).toList(),
                        ),
                        if (_roomWaiting) ...[
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'Seated: ${players.length}/${_room?['maxPlayers'] ?? (_gameId == 'snake' ? 8 : 4)} (min $_roomMinPlayers)'
                                  '${_room?['mode'] == '2v2' ? ' · 2v2 needs 4' : ''}',
                                  style: const TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted),
                                ),
                              ),
                              if (_isHost)
                                FilledButton(
                                  onPressed: players.length >= _roomMinPlayers ? _startRoom : null,
                                  child: const Text('Start Match', style: TextStyle(fontWeight: FontWeight.w800)),
                                )
                              else
                                const Text('Waiting for host...', style: TextStyle(fontSize: 11.5, color: XhareColors.warning)),
                            ],
                          ),
                        ],
                        if (_teamSupported && _room?['mode'] == '2v2') ...[
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              const Text('Switch Team:', style: TextStyle(fontSize: 11.5, color: XhareColors.darkTextMuted)),
                              const SizedBox(width: 8),
                              ActionChip(
                                label: const Text('Team Alpha', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
                                onPressed: () => _socket?.emit('room:team', {'code': roomCode, 'team': 'ALPHA'}),
                              ),
                              const SizedBox(width: 6),
                              ActionChip(
                                label: const Text('Team Bravo', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800)),
                                onPressed: () => _socket?.emit('room:team', {'code': roomCode, 'team': 'BRAVO'}),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),
            ),

          // Collapsible In-Game Text Chat Panel (NO calling / pure lightweight chat)
          if (_room != null && _chatOpen)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFF0E0E16),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: XhareColors.primary.withValues(alpha: 0.45)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('In-Game Room Text Chat',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: XhareColors.accent)),
                  const SizedBox(height: 6),
                  SizedBox(
                    height: 120,
                    child: _chat.isEmpty
                        ? const Center(child: Text('Say hi to your teammates!', style: TextStyle(fontSize: 12, color: XhareColors.darkTextMuted)))
                        : ListView.builder(
                            itemCount: _chat.length,
                            itemBuilder: (_, i) {
                              final m = _chat[i];
                              return Padding(
                                padding: const EdgeInsets.symmetric(vertical: 2),
                                child: Text.rich(
                                  TextSpan(
                                    children: [
                                      TextSpan(
                                        text: '${m['displayName'] ?? m['senderName'] ?? 'Player'}: ',
                                        style: const TextStyle(fontWeight: FontWeight.w800, color: XhareColors.accent, fontSize: 12),
                                      ),
                                      TextSpan(
                                        text: (m['text'] ?? '').toString(),
                                        style: const TextStyle(fontSize: 12, color: Colors.white),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    children: ['🔥', 'GG!', '👏', '😂', '🎯', '🏆'].map((e) {
                      return InkWell(
                        onTap: () => _sendChat(e),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(color: Colors.white10, borderRadius: BorderRadius.circular(10)),
                          child: Text(e, style: const TextStyle(fontSize: 12)),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _chatCtrl,
                          onSubmitted: _sendChat,
                          decoration: const InputDecoration(hintText: 'Type message...', isDense: true),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(XhareIcons.paperPlane, size: 17, color: XhareColors.primary),
                        onPressed: () => _sendChat(_chatCtrl.text),
                      ),
                    ],
                  ),
                ],
              ),
            ),

          // Main Native 60fps Game Canvas
          if (_roomWaiting)
            Container(
              padding: const EdgeInsets.symmetric(vertical: 38, horizontal: 18),
              decoration: BoxDecoration(
                color: const Color(0xFF101018),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: XhareColors.darkBorder),
              ),
              child: Column(
                children: [
                  const Icon(XhareIcons.trophy, size: 34, color: XhareColors.warning),
                  const SizedBox(height: 10),
                  const Text('Waiting for the match to start', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900)),
                  const SizedBox(height: 6),
                  Text(
                    _isHost ? 'Press Start Match when enough players are seated.' : 'The host will start the match shortly.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 12, color: XhareColors.darkTextMuted),
                  ),
                ],
              ),
            )
          else
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_room != null) ...[
                  Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(11),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [
                          Color(0xFF1A0D18),
                          Color(0xFF141520),
                          Color(0xFF0C1A22),
                        ],
                      ),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: XhareColors.primary.withValues(alpha: 0.42),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: XhareColors.success.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                '● LIVE · ${players.length}/${_room?['maxPlayers'] ?? (_gameId == 'snake' ? 8 : 4)}',
                                style: const TextStyle(
                                  color: Color(0xFF6EE7B7),
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.white10,
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Text(
                                'ROOM $roomCode · Lv.$_gameLevel',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            const Spacer(),
                            if (!_scoreRace && _gameId != 'pong') ...[
                              Builder(
                                builder: (_) {
                                  final turnSeat =
                                      (_room?['turnSeat'] as num?)?.toInt() ??
                                      0;
                                  final turnPlayer = players.firstWhere(
                                    (p) =>
                                        ((p['seat'] as num?)?.toInt() ?? 0) ==
                                        turnSeat,
                                    orElse: () => const {},
                                  );
                                  final turnName =
                                      (turnPlayer['displayName'] ??
                                              'Seat ${turnSeat + 1}')
                                          .toString();
                                  final isMyTurn = turnSeat == _myPlayerIndex();
                                  return Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 3,
                                    ),
                                    decoration: BoxDecoration(
                                      color: isMyTurn
                                          ? XhareColors.primary
                                          : const Color(0xFF1F2937),
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Text(
                                      isMyTurn
                                          ? '⚡ YOUR TURN'
                                          : 'Turn: $turnName',
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w900,
                                      ),
                                    ),
                                  );
                                },
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 8),
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          child: Row(
                            children: [
                              const Text(
                                'CHEER ',
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: Colors.white54,
                                  letterSpacing: 0.6,
                                ),
                              ),
                              ...const ['🔥', 'GG!', '👏', '😂', '🎯', '🏆'].map(
                                (em) => Padding(
                                  padding: const EdgeInsets.only(right: 6),
                                  child: InkWell(
                                    onTap: () => _sendQuickCheer(em),
                                    borderRadius: BorderRadius.circular(14),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 10,
                                        vertical: 4,
                                      ),
                                      decoration: BoxDecoration(
                                        color: Colors.white.withValues(
                                          alpha: 0.08,
                                        ),
                                        borderRadius: BorderRadius.circular(14),
                                        border: Border.all(
                                          color: Colors.white24,
                                        ),
                                      ),
                                      child: Text(
                                        em,
                                        style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w800,
                                          color: Colors.white,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                KeyedSubtree(
                  key: ValueKey('canvas-$_gameId-$_gameResetNonce'),
                  child: XhareGameCanvas(
                    gameId: _gameId,
                    isMultiplayer: _room != null,
                    teamMode: _teamMode,
                    isHost: _isHost,
                    started: _roomStarted,
                    level: _gameLevel,
                    myPlayerIndex: _myPlayerIndex(),
                    myUserId:
                        XhareStateScope.of(context).me?.id ?? _mySocketId,
                    roomSeats: players
                        .map((p) => (p['seat'] as num?)?.toInt() ?? 0)
                        .toList(),
                    playerNames: players
                        .map((p) => (p['displayName'] ?? 'Player').toString())
                        .toList(),
                    roomPlayers: players
                        .map((p) => Map<String, dynamic>.from(p))
                        .toList(),
                    selectedSnakeSkin: _selectedSnakeSkin,
                    unlockedSkins: _unlockedSkins,
                    playerRankName: _rankName,
                    onSelectSnakeSkin: _selectSnakeSkin,
                    remoteState: _remoteState,
                    roomActionSignal: _roomActionSignal,
                    onEmitAction: (action) {
                      if (_room != null) {
                        _socket?.emit('room:action', {
                          'code': _room!['code'],
                          'action': action,
                        });
                      }
                    },
                    onScore: (score) {
                      if (_room != null) {
                        _socket?.emit('room:score', {
                          'code': _room!['code'],
                          'score': score,
                        });
                      }
                    },
                    onPushState: (payload) {
                      if (_room != null) {
                        _socket?.emit('room:state', {
                          'code': _room!['code'],
                          ...payload,
                        });
                      }
                    },
                    onFinishRich: (
                      score,
                      won, {
                      isDraw = false,
                      winnerLabel,
                    }) {
                      _handleMatchFinish(
                        score,
                        won,
                        isDraw: isDraw,
                        winnerLabel: winnerLabel,
                      );
                    },
                    onFinish: (score, won) {
                      if (_resultOverlay == null) {
                        _handleMatchFinish(score, won);
                      }
                    },
                  ),
                ),
              ],
            ),
            ],
          ),

          // Mid-Screen Animated Cheers Overlay
          if (_midCheers.isNotEmpty)
            IgnorePointer(
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: _midCheers
                      .map(
                        (c) => _MidScreenCheerToast(
                          key: ValueKey('cheer-${c.id}'),
                          label: c.label,
                        ),
                      )
                      .toList(),
                ),
              ),
            ),

          // Full-Screen Blurred Trophy / Maybe Next Time Result Overlay
          if (_resultOverlay != null)
            XhareGameResultOverlay(
              outcome: _resultOverlay!.outcome,
              gameName: _gameTitle,
              winnerLabel: _resultOverlay!.winnerLabel,
              score: _resultOverlay!.score,
              level: _gameLevel,
              rankName: _rankName,
              onPlayAgain: () {
                setState(() {
                  _resultOverlay = null;
                  _gameResetNonce++;
                });
              },
              onNextLevel: _gameLevel < 5
                  ? () {
                      setState(() {
                        _gameLevel++;
                        _resultOverlay = null;
                        _gameResetNonce++;
                      });
                    }
                  : null,
              onAllGames: () => Navigator.of(context).pop(),
              onDismiss: () => setState(() => _resultOverlay = null),
            ),
        ],
      ),
    );
  }

  void _handleMatchFinish(
    int score,
    bool won, {
    bool isDraw = false,
    String? winnerLabel,
  }) {
    final me = XhareStateScope.of(context).me;
    unawaited(
      _repo
          .recordGameScore(
            gameId: _gameId,
            score: score,
            won: won,
            mode: _room != null ? (_teamMode ? 'team' : 'multiplayer') : 'solo',
            level: _gameLevel,
            playerName: me?.displayName ?? _guestDisplayName,
          )
          .then((_) {
            _loadLeaderboard();
            _loadPlayerProfile();
          }),
    );
    if (!mounted) return;
    setState(() {
      _resultOverlay = _GameOverlayData(
        outcome: isDraw
            ? GameMatchOutcome.draw
            : (won ? GameMatchOutcome.win : GameMatchOutcome.lose),
        winnerLabel:
            winnerLabel ??
            (won
                ? (me?.displayName ?? 'You')
                : (_room != null ? 'Opponent' : 'AI Rival')),
        score: score,
      );
    });
  }
}

class _GameOverlayData {
  final GameMatchOutcome outcome;
  final String winnerLabel;
  final int score;

  const _GameOverlayData({
    required this.outcome,
    required this.winnerLabel,
    required this.score,
  });
}

class _MidScreenCheerToast extends StatefulWidget {
  final String label;

  const _MidScreenCheerToast({super.key, required this.label});

  @override
  State<_MidScreenCheerToast> createState() => _MidScreenCheerToastState();
}

class _MidScreenCheerToastState extends State<_MidScreenCheerToast>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2100),
    )..forward();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _ctrl,
      builder: (_, _) {
        final t = _ctrl.value;
        final opacity = t < 0.15
            ? t / 0.15
            : (t > 0.78 ? (1.0 - t) / 0.22 : 1.0);
        final scale = t < 0.2 ? 0.7 + (t / 0.2) * 0.45 : 1.15 - (t * 0.15);
        return Opacity(
          opacity: opacity.clamp(0.0, 1.0),
          child: Transform.translate(
            offset: Offset(0, -t * 54),
            child: Transform.scale(
              scale: scale,
              child: Container(
                margin: const EdgeInsets.symmetric(vertical: 4),
                padding: const EdgeInsets.symmetric(
                  horizontal: 18,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [Color(0xFFFE2C55), Color(0xFF9333EA)],
                  ),
                  borderRadius: BorderRadius.circular(28),
                  boxShadow: [
                    BoxShadow(
                      color: XhareColors.primary.withValues(alpha: 0.55),
                      blurRadius: 18,
                      spreadRadius: 2,
                    ),
                  ],
                ),
                child: Text(
                  widget.label,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 17,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.4,
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
