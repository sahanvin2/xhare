'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Badge, Button, Icon, useToast, type IconName } from '@xhare/ui';
import { PageShell } from '@/components/PageShell';
import {
  CarRacingGame,
  CheckersGame,
  ConnectFourGame,
  Game2048,
  LudoGame,
  MemoryMatchGame,
  PongGame,
  SnakeGame,
  TicTacToeGame,
} from '@/components/games/ArcadeGames';
import { ARCADE_RANKS, GAME_LEVELS, SNAKE_SKINS, snakeSkinById, type SnakeSkinId } from '@/components/games/ArcadeMeta';
import { GameResultOverlay } from '@/components/games/GameResultOverlay';
import { getApiBase } from '@/lib/api-base';
import { useAuth, useUI } from '@/lib/store';
import { cn, formatCount } from '@/lib/utils';

interface CatalogGame {
  id: string;
  name: string;
  tagline: string;
  category: string;
  supportsSolo: boolean;
  supportsBots: boolean;
  supportsMultiplayer: boolean;
  supportsTeams: boolean;
  minPlayers?: number;
  maxPlayers: number;
  playTime: string;
  accentColor: string;
  iconKey: string;
  playCount: number;
  activeRooms: number;
  onlinePlayers: number;
}

interface RoomPlayer {
  socketId: string;
  userId: string;
  username: string;
  displayName: string;
  team: 'ALPHA' | 'BRAVO';
  seat: number;
  score: number;
  isHost: boolean;
}

interface RoomChatMessage {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  team: 'ALPHA' | 'BRAVO';
  text: string;
  createdAt: string;
}

interface GameRoom {
  code: string;
  gameId: string;
  mode: '1v1' | '2v2' | 'party';
  status: 'WAITING' | 'PLAYING' | 'FINISHED';
  maxPlayers: number;
  minPlayers: number;
  players: RoomPlayer[];
  chat: RoomChatMessage[];
  state: Record<string, unknown>;
  turnSeat: number;
  winnerText: string | null;
}

interface LeaderboardEntry {
  rank: number;
  username: string;
  displayName: string;
  bestScore: number;
  wins: number;
  matches: number;
}

const QUICK_EMOJIS = ['🔥', '😂', '👏', 'GG!', 'Nice move!', 'Team up!'];

const GAME_LOGOS: Record<string, string> = {
  ludo: '/logos/game_ludo.webp',
  connect4: '/logos/game_connect4.webp',
  tictactoe: '/logos/game_tictactoe.webp',
  snake: '/logos/game_snake.webp',
  '2048': '/logos/game_2048.webp',
  pong: '/logos/game_pong.webp',
  memory: '/logos/game_memory.webp',
  checkers: '/logos/game_checkers.webp',
  racing: '/logos/game_racing.webp',
};

function gameLogoFor(id: string): string {
  return GAME_LOGOS[id] || '/logos/hub_games.webp';
}

function getGuestSessionId(): string {
  if (typeof window === 'undefined') return '';
  const key = 'xhare_guest_session';
  try {
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const created = (
      globalThis.crypto?.randomUUID?.() ||
      `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    )
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 24);
    window.localStorage.setItem(key, created);
    return created;
  } catch {
    return '';
  }
}

const CATALOG_FALLBACK: CatalogGame[] = [
  {
    id: 'ludo',
    name: 'Ludo Royale',
    tagline: 'Classic 2–4P board + 2v2 Team Alliance (needs 4 players) with bots & room chat',
    category: 'Board & Team',
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: true,
    maxPlayers: 4,
    playTime: '10–25 min',
    accentColor: '#FE2C55',
    iconKey: 'dice',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
  {
    id: 'connect4',
    name: 'Connect Four',
    tagline: 'Drop discs, build 4-in-a-row traps in 1v1 duels vs friends or smart AI',
    category: 'Strategy',
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    maxPlayers: 2,
    playTime: '2–5 min',
    accentColor: '#F59E0B',
    iconKey: 'grid',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
  {
    id: 'tictactoe',
    name: 'Tic-Tac-Toe Blitz',
    tagline: 'Instant 3×3 Classic & 5×5 Pro 1v1 duels with smart AI & rematches',
    category: 'Quick Duel',
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    maxPlayers: 2,
    playTime: '1–2 min',
    accentColor: '#25F4EE',
    iconKey: 'gamepad',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
  {
    id: 'snake',
    name: 'Neon Snake Arena',
    tagline: '2–8 player shared-arena neon battle, tail-bite elimination, levels & rank skins',
    category: 'Arcade',
    supportsSolo: true,
    supportsBots: false,
    supportsMultiplayer: true,
    supportsTeams: false,
    maxPlayers: 8,
    playTime: '1–5 min',
    accentColor: '#10B981',
    iconKey: 'bolt',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
  {
    id: '2048',
    name: '2048 Arena',
    tagline: 'Merge tiles to 2048 solo or compete live in a multiplayer score race',
    category: 'Puzzle',
    supportsSolo: true,
    supportsBots: false,
    supportsMultiplayer: true,
    supportsTeams: false,
    maxPlayers: 4,
    playTime: '2–10 min',
    accentColor: '#A855F7',
    iconKey: 'sparkles',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
  {
    id: 'pong',
    name: 'Ping Pong Duel',
    tagline: 'Fast rally paddle physics vs AI or real-time 1v1 friends',
    category: 'Sports',
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    maxPlayers: 2,
    playTime: '2–5 min',
    accentColor: '#38BDF8',
    iconKey: 'trophy',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
  {
    id: 'memory',
    name: 'Memory Match',
    tagline: 'Flip matching pairs solo or in a live multiplayer score race (no teams)',
    category: 'Brain',
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    maxPlayers: 4,
    playTime: '1–5 min',
    accentColor: '#EC4899',
    iconKey: 'brain',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
  {
    id: 'checkers',
    name: 'Checkers Pro',
    tagline: '8×8 diagonal captures, multi-jumps & King crowns in 1v1 vs friends or AI',
    category: 'Board',
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    maxPlayers: 2,
    playTime: '5–15 min',
    accentColor: '#F97316',
    iconKey: 'chess',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
  {
    id: 'racing',
    name: 'Mini Car Racing',
    tagline: '3-lane turbo dodge with nitro boosts & a live multiplayer distance race',
    category: 'Racing',
    supportsSolo: true,
    supportsBots: false,
    supportsMultiplayer: true,
    supportsTeams: false,
    maxPlayers: 4,
    playTime: '1–5 min',
    accentColor: '#EF4444',
    iconKey: 'car',
    playCount: 0,
    activeRooms: 0,
    onlinePlayers: 0,
  },
];

export default function GamesArcadePage() {
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const socketRef = useRef<Socket | null>(null);
  const roomCodeRef = useRef<string>('');
  const authKeyRef = useRef<string>('');

  const [guestSessionId, setGuestSessionId] = useState('');
  const [catalog, setCatalog] = useState<CatalogGame[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [openRooms, setOpenRooms] = useState<Array<{ code: string; gameId: string; mode: string; playerCount: number; maxPlayers: number; hostName: string }>>([]);

  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [playMode, setPlayMode] = useState<'solo' | '1v1' | '2v2'>('solo');
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [gameLevel, setGameLevel] = useState<number>(1);
  const [gameResetKey, setGameResetKey] = useState<number>(0);
  const [selectedSnakeSkin, setSelectedSnakeSkin] = useState<SnakeSkinId>('emerald');
  const [playerProfile, setPlayerProfile] = useState<{
    totalScore: number;
    wins: number;
    matches: number;
    rankName: string;
    unlockedSkins: string[];
  }>({ totalScore: 0, wins: 0, matches: 0, rankName: 'Bronze Rookie', unlockedSkins: ['emerald'] });
  const [lastRoomAction, setLastRoomAction] = useState<{
    fromUserId?: string;
    fromName?: string;
    action: Record<string, unknown>;
    seq: number;
  } | null>(null);
  const [cheerBurst, setCheerBurst] = useState<{ id: number; text: string } | null>(null);
  const [matchResult, setMatchResult] = useState<{
    open: boolean;
    outcome: 'win' | 'lose' | 'draw';
    score: number;
    level: number;
    summary: string;
  }>({ open: false, outcome: 'win', score: 0, level: 1, summary: '' });

  const guestDisplayName = guestSessionId ? `Guest ${guestSessionId.slice(0, 4).toUpperCase()}` : 'Guest Player';
  const guestUsername = guestSessionId ? `guest_${guestSessionId.slice(0, 12)}` : 'guest';
  const myDisplayName = me?.displayName || guestDisplayName;
  const myUsername = me?.username || guestUsername;

  const triggerCheerBanner = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setCheerBurst({ id, text });
    window.setTimeout(() => {
      setCheerBurst((cur) => (cur?.id === id ? null : cur));
    }, 2600);
  }, []);

  const loadMeta = useCallback(async (selectedGame?: string | null) => {
    try {
      const profileQs = myDisplayName ? `?displayName=${encodeURIComponent(myDisplayName)}` : '';
      const [cRes, rRes, lRes, pRes] = await Promise.all([
        fetch(`${getApiBase()}/games/catalog`),
        fetch(`${getApiBase()}/games/rooms`),
        fetch(`${getApiBase()}/games/leaderboard${selectedGame ? `?gameId=${encodeURIComponent(selectedGame)}` : ''}`),
        fetch(`${getApiBase()}/games/profile${profileQs}`, {
          credentials: 'include',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        }).catch(() => null),
      ]);
      const cJson = cRes.ok ? await cRes.json() : [];
      const rJson = rRes.ok ? await rRes.json() : [];
      const lJson = lRes.ok ? await lRes.json() : [];
      const catalogRows: CatalogGame[] = Array.isArray(cJson?.data ?? cJson) ? (cJson?.data ?? cJson) : [];
      const mergedCatalog = [
        ...catalogRows,
        ...CATALOG_FALLBACK.filter((fallbackGame) => !catalogRows.some((row) => row?.id === fallbackGame.id)),
      ];
      setCatalog(mergedCatalog);
      setOpenRooms(Array.isArray(rJson?.data ?? rJson) ? (rJson?.data ?? rJson) : []);
      setLeaderboard(Array.isArray(lJson?.data ?? lJson) ? (lJson?.data ?? lJson) : []);
      if (pRes?.ok) {
        const pJson = await pRes.json();
        const prof = pJson?.data ?? pJson;
        if (prof && typeof prof.rankName === 'string') {
          setPlayerProfile({
            totalScore: Number(prof.totalScore ?? 0),
            wins: Number(prof.wins ?? 0),
            matches: Number(prof.matches ?? 0),
            rankName: prof.rankName,
            unlockedSkins: Array.isArray(prof.unlockedSkins) ? prof.unlockedSkins : ['emerald'],
          });
        }
      }
    } catch {}
  }, [accessToken, myDisplayName]);

  useEffect(() => {
    void loadMeta(activeGameId);
  }, [activeGameId, loadMeta]);

  useEffect(() => {
    setGuestSessionId(getGuestSessionId());
  }, []);

  useEffect(() => {
    roomCodeRef.current = room?.code ?? '';
  }, [room?.code]);

  useEffect(() => {
    const key = `${accessToken || ''}|${me?.id || ''}|${guestSessionId}`;
    if (!authKeyRef.current) {
      authKeyRef.current = key;
      return;
    }
    if (authKeyRef.current === key) return;
    authKeyRef.current = key;
    // Reconnect with the newly hydrated/live identity; the connect handler
    // automatically rejoins the active room with the updated auth.
    socketRef.current?.disconnect();
    socketRef.current = null;
  }, [accessToken, guestSessionId, me?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const gameParam = params.get('game')?.trim().toLowerCase();
    if (gameParam && CATALOG_FALLBACK.some((g) => g.id === gameParam)) {
      setActiveGameId(gameParam);
    }
    const code = params.get('room')?.trim().toUpperCase();
    if (code && code.length >= 4) {
      setJoinCodeInput(code);
      void joinRoomByCode(code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureSocket = useCallback((): Socket => {
    if (socketRef.current?.connected) return socketRef.current;
    socketRef.current?.disconnect();
    const origin = getApiBase().replace(/\/api\/v1\/?$/, '');
    const sid = guestSessionId || getGuestSessionId();
    const guestName = sid ? `Guest ${sid.slice(0, 4).toUpperCase()}` : 'Guest Player';
    const sock = io(`${origin}/games`, {
      transports: ['websocket', 'polling'],
      auth: {
        token: accessToken || undefined,
        displayName: me?.displayName || guestName,
        sessionId: sid || undefined,
      },
    });
    sock.on('connect', () => {
      const code = roomCodeRef.current;
      if (code) sock.emit('room:rejoin', { code, sessionId: sid || undefined });
    });
    sock.on('room:joined', (r: GameRoom) => {
      setRoom(r);
      setActiveGameId(r.gameId);
      setPlayMode(r.mode === '2v2' ? '2v2' : '1v1');
    });
    sock.on('room:update', (r: GameRoom) => setRoom(r));
    sock.on('room:started', (r: GameRoom) => setRoom(r));
    sock.on('room:chat', (msg: RoomChatMessage) => {
      setRoom((prev) => (prev ? { ...prev, chat: [...prev.chat.slice(-80), msg] } : prev));
      if (QUICK_EMOJIS.includes(msg.text)) {
        triggerCheerBanner(`${msg.text} ${msg.displayName}`);
      }
    });
    sock.on('room:action', (payload: { fromUserId?: string; fromName?: string; action?: Record<string, unknown> }) => {
      if (payload?.action) {
        if (payload.action.type === 'cheer' && typeof payload.action.text === 'string') {
          triggerCheerBanner(`${payload.action.text} ${payload.fromName || 'Player'}`);
        }
        setLastRoomAction({
          fromUserId: payload.fromUserId,
          fromName: payload.fromName,
          action: payload.action,
          seq: Date.now() + Math.random(),
        });
      }
    });
    sock.on('room:error', (err: { message?: string }) => {
      toast.error(err?.message || 'Could not join room');
    });
    socketRef.current = sock;
    return sock;
  }, [accessToken, guestSessionId, me?.displayName, toast, triggerCheerBanner]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, []);

  const createMultiplayerRoom = (gameId: string, mode: '1v1' | '2v2' | 'party') => {
    const sock = ensureSocket();
    sock.emit('room:create', {
      gameId,
      mode,
      isPublic: true,
      displayName: me?.displayName || (guestSessionId ? `Guest ${guestSessionId.slice(0, 4).toUpperCase()}` : undefined),
    });
    toast.success(`Opening ${mode.toUpperCase()} room — share code with friends!`);
  };

  const quickMatchRoom = (gameId: string, mode: '1v1' | '2v2' | 'party') => {
    const sock = ensureSocket();
    sock.emit('room:quickmatch', {
      gameId,
      mode,
      displayName: me?.displayName || (guestSessionId ? `Guest ${guestSessionId.slice(0, 4).toUpperCase()}` : undefined),
    });
  };

  const joinRoomByCode = async (codeRaw: string) => {
    const clean = codeRaw.trim().toUpperCase();
    if (clean.length < 4) {
      toast.error('Enter a valid 6-character Room or Team Code.');
      return;
    }
    try {
      const res = await fetch(`${getApiBase()}/games/rooms/${encodeURIComponent(clean)}`, { credentials: 'include' });
      if (!res.ok) {
        toast.error(`Room / Team code "${clean}" was not found or has ended.`);
        return;
      }
      const raw = await res.json();
      const info = raw?.data ?? raw;
      if (info?.gameId) {
        setActiveGameId(info.gameId);
        setPlayMode(info.mode === '2v2' ? '2v2' : '1v1');
      }
    } catch {
      // Fall through to socket join attempt
    }
    const sock = ensureSocket();
    sock.emit('room:join', {
      code: clean,
      displayName: me?.displayName || (guestSessionId ? `Guest ${guestSessionId.slice(0, 4).toUpperCase()}` : undefined),
    });
  };

  const leaveRoom = () => {
    socketRef.current?.emit('room:leave');
    roomCodeRef.current = '';
    setRoom(null);
    setActiveGameId(null);
    void loadMeta(null);
  };

  const sendRoomChat = (text: string) => {
    if (!room || !text.trim()) return;
    ensureSocket().emit('room:chat', { code: room.code, text: text.trim() });
    setChatDraft('');
  };

  const handleGameEnd = useCallback(
    (score: number, won: boolean, summary: string) => {
      if (!activeGameId) return;
      const isDraw = /\bdraw\b|\btie\b/i.test(summary);
      const outcome: 'win' | 'lose' | 'draw' = isDraw ? 'draw' : won ? 'win' : 'lose';
      setMatchResult({
        open: true,
        outcome,
        score,
        level: gameLevel,
        summary,
      });
      fetch(`${getApiBase()}/games/score`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          gameId: activeGameId,
          score,
          won,
          level: gameLevel,
          mode: room ? room.mode : 'solo',
          username: myUsername,
          displayName: myDisplayName,
        }),
      })
        .then(() => loadMeta(activeGameId))
        .catch(() => {});
    },
    [accessToken, activeGameId, gameLevel, loadMeta, myDisplayName, myUsername, room],
  );

  const guestUserId = guestSessionId ? `guest_${guestSessionId}` : '';
  const myPlayer = room?.players.find(
    (p) =>
      p.socketId === socketRef.current?.id ||
      (me?.id && p.userId === me.id) ||
      (guestUserId && p.userId === guestUserId),
  );
  const activeGameMeta = catalog.find((g) => g.id === activeGameId);
  const canStartRoom = Boolean(
    room && myPlayer?.isHost && room.players.length >= (room.minPlayers ?? 2),
  );

  const renderActiveGame = () => {
    if (!activeGameId) return null;
    if (room && room.status === 'WAITING') {
      const minimum = room.minPlayers ?? 2;
      return (
        <div className="flex w-full max-w-[520px] flex-col items-center gap-3 rounded-2xl border border-line bg-surface-2/60 px-6 py-10 text-center">
          <p className="text-lg font-black text-fg">Waiting for players</p>
          <p className="text-xs text-muted">
            Share code <span className="font-mono font-black text-accent">{room.code}</span> ·{' '}
            {room.players.length}/{minimum} seated
            {room.mode === '2v2' ? ' · Ludo 2v2 needs exactly 4 players' : ''}
          </p>
          {myPlayer?.isHost ? (
            <Button
              variant="primary"
              className="rounded-full px-7 py-2.5 text-sm font-black"
              disabled={!canStartRoom}
              onClick={() => ensureSocket().emit('room:start', { code: room.code })}
            >
              Start Match
            </Button>
          ) : (
            <span className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white/80">
              Waiting for host to start...
            </span>
          )}
        </div>
      );
    }
    const commonProps = {
      multiplayer: Boolean(room),
      isHost: Boolean(myPlayer?.isHost),
      started: room ? room.status !== 'WAITING' : true,
      mySeat: myPlayer?.seat ?? 0,
      myTeam: myPlayer?.team ?? ('ALPHA' as const),
      is2v2: playMode === '2v2' || room?.mode === '2v2',
      roomState: room?.state ?? {},
      turnSeat: room?.turnSeat ?? 0,
      roomSeats: room?.players.map((p) => p.seat) ?? [0],
      roomPlayers:
        room?.players.map((p) => ({
          userId: p.userId,
          seat: p.seat,
          displayName: p.displayName,
          team: p.team,
          score: p.score,
          isHost: p.isHost,
        })) ?? [],
      myUserId: myPlayer?.userId || me?.id || guestUserId || 'local',
      playerNames: room?.players.map((p) => p.displayName) ?? [myDisplayName, 'Bot'],
      level: gameLevel,
      onLevelChange: (lv: number) => {
        setGameLevel(lv);
        setGameResetKey((k) => k + 1);
      },
      selectedSnakeSkin,
      unlockedSkins: playerProfile.unlockedSkins,
      playerRankName: playerProfile.rankName,
      onSelectSnakeSkin: (skinId: SnakeSkinId) => setSelectedSnakeSkin(skinId),
      roomActionSignal: lastRoomAction,
      onEmitAction: (action: Record<string, unknown>) => {
        if (!room) return;
        ensureSocket().emit('room:action', { code: room.code, action });
      },
      onSyncState: (patch: { state: Record<string, unknown>; turnSeat?: number; status?: 'PLAYING' | 'FINISHED'; winnerText?: string | null }) => {
        if (!room) return;
        ensureSocket().emit('room:state', { code: room.code, ...patch });
      },
      onScoreUpdate: (score: number) => {
        if (room) ensureSocket().emit('room:score', { code: room.code, score });
      },
      onGameEnd: handleGameEnd,
    };

    const k = `${activeGameId}-${gameResetKey}-${gameLevel}-${room?.code ?? 'solo'}`;
    switch (activeGameId) {
      case 'ludo': return <LudoGame key={k} {...commonProps} />;
      case 'tictactoe': return <TicTacToeGame key={k} {...commonProps} />;
      case 'connect4': return <ConnectFourGame key={k} {...commonProps} />;
      case 'snake': return <SnakeGame key={k} {...commonProps} />;
      case '2048': return <Game2048 key={k} {...commonProps} />;
      case 'pong': return <PongGame key={k} {...commonProps} />;
      case 'memory': return <MemoryMatchGame key={k} {...commonProps} />;
      case 'checkers': return <CheckersGame key={k} {...commonProps} />;
      case 'racing': return <CarRacingGame key={k} {...commonProps} />;
      default: return null;
    }
  };

  return (
    <PageShell className={cn('max-w-[1400px]', activeGameId ? 'pb-16 md:pt-14' : 'pb-28 md:pt-16')}>
      {/* Header — Hidden during active gameplay so the full game board & dice fit 100% inside one screen! */}
      {!activeGameId && (
        <div className="rounded-2xl border border-line bg-gradient-to-br from-[#141724] via-[#10121c] to-[#0a0b10] p-4 sm:p-5">
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center gap-3.5">
              <img
                src="/logos/hub_games.webp"
                alt="XHARE Arcade"
                width={56}
                height={56}
                className="h-12 w-12 shrink-0 rounded-2xl object-cover shadow-lg ring-1 ring-white/15 sm:h-14 sm:w-14"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-black text-fg sm:text-2xl">XHARE Games</h1>
                  <span className="rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-accent">
                    Solo · 1v1 · Races
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-snug text-muted sm:text-sm">
                  Play Web ↔ Mobile together with instant room codes &amp; in-game text chat.
                </p>
              </div>
            </div>

            {/* Join by Room Code */}
            <div className="flex items-center gap-2">
              <input
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') joinRoomByCode(joinCodeInput);
                }}
                placeholder="Enter 6-letter Room Code..."
                maxLength={8}
                className="h-10 min-w-0 flex-1 rounded-full border border-line bg-black/50 px-4 text-xs font-bold uppercase tracking-wider text-fg placeholder:normal-case placeholder:tracking-normal placeholder:text-muted focus:border-primary focus:outline-none sm:max-w-sm sm:text-sm"
              />
              <Button
                size="sm"
                variant="primary"
                className="h-10 shrink-0 rounded-full px-5 font-black"
                onClick={() => joinRoomByCode(joinCodeInput)}
              >
                Join
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE GAME ARENA + MULTIPLAYER ROOM & IN-GAME CHAT */}
      {activeGameId && activeGameMeta ? (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface-1 p-2.5 sm:p-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <div className="flex items-center gap-2.5">
                <Button size="sm" variant="secondary" leftIcon="back" className="rounded-full" onClick={leaveRoom}>
                  All Games
                </Button>
                <img
                  src={gameLogoFor(activeGameId)}
                  alt={activeGameMeta.name}
                  width={32}
                  height={32}
                  className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-white/15"
                />
                <h2 className="text-base font-black text-fg">{activeGameMeta.name}</h2>
                {room && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(room.code).catch(() => {});
                        toast.success(`Copied Team / Room Code: ${room.code}`);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-3 py-1 font-mono text-xs font-black text-primary hover:bg-primary/25"
                    >
                      <Icon name="copy" size={12} />
                      <span>{room.mode === '2v2' ? 'TEAM CODE' : 'ROOM CODE'}: {room.code}</span>
                    </button>
                    <button
                      onClick={() => {
                        const inviteUrl = `${window.location.origin}/games?room=${encodeURIComponent(room.code)}&game=${encodeURIComponent(activeGameMeta.id)}`;
                        useUI.getState().openShareSheet({
                          kind: 'game',
                          id: room.code,
                          url: inviteUrl,
                          title: `Join my ${activeGameMeta.name} match on XHARE! Code: ${room.code}`,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary px-3 py-1 text-xs font-black text-white shadow-sm hover:brightness-110"
                    >
                      <Icon name="send" size={12} />
                      <span>Send in Chat</span>
                    </button>
                    <button
                      onClick={() => {
                        const inviteUrl = `${window.location.origin}/games?room=${encodeURIComponent(room.code)}&game=${encodeURIComponent(activeGameMeta.id)}`;
                        navigator.clipboard?.writeText(inviteUrl).catch(() => {});
                        if (typeof navigator !== 'undefined' && navigator.share) {
                          void navigator.share({
                            title: `Play ${activeGameMeta.name} on XHARE`,
                            text: `Join my ${activeGameMeta.name} room! Code: ${room.code}`,
                            url: inviteUrl,
                          }).catch(() => {});
                        } else {
                          toast.success(`Invite link copied! Share with friends: ${inviteUrl}`);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-xs font-black text-accent hover:bg-accent/25"
                    >
                      <Icon name="share" size={12} />
                      <span>Share Invite</span>
                    </button>
                  </div>
                )}
              </div>

              {!room && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-1 rounded-full border border-line bg-black/45 p-0.5 pl-3">
                    <input
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void joinRoomByCode(joinCodeInput);
                      }}
                      placeholder="Team / Room code"
                      maxLength={8}
                      className="h-7 w-28 bg-transparent font-mono text-[11px] font-bold uppercase tracking-wider text-fg placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-muted focus:outline-none"
                    />
                    <Button size="sm" variant="secondary" className="h-7 rounded-full px-3 text-[11px]" onClick={() => void joinRoomByCode(joinCodeInput)}>
                      Join
                    </Button>
                  </div>
                  {activeGameMeta.supportsTeams ? (
                    <>
                      <Button size="sm" variant="secondary" leftIcon="friends" className="rounded-full" onClick={() => createMultiplayerRoom(activeGameId, '1v1')}>
                        1v1 Room
                      </Button>
                      <Button size="sm" variant="primary" leftIcon="communities" className="rounded-full" onClick={() => createMultiplayerRoom(activeGameId, '2v2')}>
                        Team Room
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      leftIcon={activeGameMeta.maxPlayers > 2 ? 'communities' : 'friends'}
                      className="rounded-full"
                      onClick={() => createMultiplayerRoom(activeGameId, activeGameMeta.maxPlayers > 2 ? 'party' : '1v1')}
                    >
                      {activeGameMeta.maxPlayers > 2 ? 'Score Race Room' : '1v1 Room'}
                    </Button>
                  )}
                </div>
              )}
            </div>

            {room?.winnerText && (
              <div className="mb-3 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2.5 text-center text-sm font-black text-amber-300 shadow-lg">
                🏆 {room.winnerText}
              </div>
            )}

            {/* High-Visibility Live Match HUD + Cheers Strip (Web & Mobile Responsive) */}
            {room && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/35 bg-gradient-to-r from-[#190c18] via-surface-2 to-[#0b1922] px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-black', room.status === 'PLAYING' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300')}>
                    <span className={cn('h-2 w-2 rounded-full', room.status === 'PLAYING' ? 'bg-emerald-400 animate-ping' : 'bg-amber-400')} />
                    {room.status === 'PLAYING' ? 'LIVE MATCH' : room.status === 'FINISHED' ? 'FINISHED' : `LOBBY ${room.players.length}/${room.maxPlayers}`}
                  </span>
                  {room.status === 'PLAYING' && activeGameId !== 'snake' && activeGameId !== 'pong' && (
                    <span className="rounded-full border border-primary/40 bg-primary/15 px-3 py-1 font-black text-primary">
                      {myPlayer?.seat === room.turnSeat ? '⚡ YOUR TURN' : `⏳ ${room.players.find((p) => p.seat === room.turnSeat)?.displayName || 'Player'}'s Turn`}
                    </span>
                  )}
                  {activeGameId === 'snake' && (
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 font-black text-emerald-300">
                      🐍 {room.players.length}/{room.maxPlayers} Snakes Shared Arena
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {['🔥', '👏', '🎉', '🏆'].map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        ensureSocket().emit('room:action', { code: room.code, action: { type: 'cheer', text: em } });
                        sendRoomChat(em);
                        triggerCheerBanner(`${em} ${myDisplayName}`);
                      }}
                      className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-xs hover:border-primary hover:bg-primary/20 active:scale-95"
                      title="Send live mid-screen cheer"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Shared Level Picker + Player Rank Badge */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-muted mr-1">Level:</span>
                {(GAME_LEVELS[activeGameId] ?? []).map((lv) => (
                  <button
                    key={lv.level}
                    type="button"
                    disabled={Boolean(room && !myPlayer?.isHost)}
                    onClick={() => {
                      setGameLevel(lv.level);
                      setGameResetKey((k) => k + 1);
                    }}
                    title={lv.subtitle}
                    className={cn(
                      'rounded-full px-2.5 py-1 text-[11px] font-extrabold transition-all disabled:opacity-50',
                      gameLevel === lv.level
                        ? 'bg-primary text-white shadow'
                        : 'border border-line bg-surface-1 text-muted hover:text-fg',
                    )}
                  >
                    Lv.{lv.level}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-bold">
                <span className="rounded-full border border-amber-400/35 bg-amber-400/10 px-2.5 py-0.5 text-amber-300">
                  🏅 {playerProfile.rankName} · {playerProfile.totalScore} pts
                </span>
              </div>
            </div>

            <div className="relative flex justify-center py-2">
              {cheerBurst && (
                <div className="pointer-events-none fixed left-1/2 top-1/2 z-[220] -translate-x-1/2 -translate-y-1/2 animate-bounce rounded-full border-2 border-amber-300/70 bg-black/80 px-6 py-3 text-xl font-black text-white shadow-[0_0_40px_rgba(251,191,36,0.55)] backdrop-blur-md">
                  ✨ {cheerBurst.text} ✨
                </div>
              )}
              {renderActiveGame()}
            </div>
          </div>

          {/* Right Sidebar: Team Roster + Live In-Game Text Chat OR Leaderboard */}
          <div className="flex flex-col gap-4">
            {room ? (
              <>
                <div className="rounded-2xl border border-line bg-surface-1 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                      Players ({room.players.length}/{room.maxPlayers})
                    </h3>
                    <div className="flex gap-1">
                      {activeGameMeta.supportsTeams && room.mode === '2v2' && (
                        <>
                          <button
                            onClick={() => ensureSocket().emit('room:team', { code: room.code, team: 'ALPHA' })}
                            className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary"
                          >
                            Join Alpha
                          </button>
                          <button
                            onClick={() => ensureSocket().emit('room:team', { code: room.code, team: 'BRAVO' })}
                            className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent"
                          >
                            Join Bravo
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {room.players.map((p) => {
                      const isTurn = room.status === 'PLAYING' && activeGameId !== 'snake' && activeGameId !== 'pong' && room.turnSeat === p.seat;
                      return (
                        <div
                          key={p.socketId}
                          className={cn(
                            'flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition-all',
                            isTurn ? 'border-primary bg-primary/15 shadow-sm' : 'border-transparent bg-surface-2',
                          )}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={cn('h-2 w-2 shrink-0 rounded-full', isTurn ? 'bg-primary animate-pulse' : 'bg-emerald-400')} />
                            <span className="truncate font-bold text-fg">{p.displayName}</span>
                            {p.isHost && <span className="shrink-0 text-[10px] text-amber-400">★ Host</span>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold', p.team === 'ALPHA' ? 'bg-primary/20 text-primary' : 'bg-accent/20 text-accent')}>
                              {room.mode === '2v2' ? p.team : `P${p.seat + 1}`}
                            </span>
                            <span className="font-mono font-bold text-fg">{p.score}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live In-Game Text Chat (No Calling Needed!) */}
                <div className="flex h-[360px] flex-col rounded-2xl border border-line bg-surface-1 p-4">
                  <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-accent">
                    In-Game Team &amp; Room Chat
                  </h3>
                  <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
                    {room.chat.map((c) => (
                      <div key={c.id} className="rounded-xl bg-surface-2/80 px-3 py-2">
                        <span className={cn('font-extrabold', c.userId === 'system' ? 'text-amber-400' : c.team === 'ALPHA' ? 'text-primary' : 'text-accent')}>
                          {c.displayName}:{' '}
                        </span>
                        <span className="text-fg/90">{c.text}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        onClick={() => sendRoomChat(em)}
                        className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] hover:border-primary"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendRoomChat(chatDraft);
                    }}
                    className="mt-2 flex gap-1.5"
                  >
                    <input
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      placeholder="Message room..."
                      className="h-9 flex-1 rounded-full border border-line bg-black/40 px-3 text-xs text-fg"
                    />
                    <Button size="sm" variant="primary" type="submit" className="rounded-full px-3.5">
                      Send
                    </Button>
                  </form>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <h3 className="mb-3 text-sm font-extrabold text-fg">Top {activeGameMeta.name} Players</h3>
                <div className="space-y-2">
                  {leaderboard.length === 0 ? (
                    <p className="text-xs text-muted">Finish a match to claim #1 on the leaderboard!</p>
                  ) : (
                    leaderboard.slice(0, 8).map((row) => (
                      <div key={row.username} className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs">
                        <span className="font-bold text-fg">
                          #{row.rank} {row.displayName}
                        </span>
                        <span className="font-mono font-extrabold text-accent">{row.bestScore} pts</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* 9-GAME CATALOG + LIVE OPEN ROOMS + LEADERBOARD */
        <div className="mt-6 space-y-6">
          {openRooms.length > 0 && (
            <section className="rounded-2xl border border-accent/30 bg-accent/5 p-4">
              <h2 className="mb-2.5 text-sm font-extrabold text-accent">Live Open Multiplayer Rooms ({openRooms.length})</h2>
              <div className="flex flex-wrap gap-2">
                {openRooms.map((r) => (
                  <button
                    key={r.code}
                    onClick={() => joinRoomByCode(r.code)}
                    className="flex items-center gap-2 rounded-full border border-line bg-surface-1 px-3.5 py-1.5 text-xs font-bold hover:border-primary"
                  >
                    <span className="text-primary">{r.gameId.toUpperCase()}</span>
                    <span>· {r.hostName}</span>
                    <span className="text-muted">({r.playerCount}/{r.maxPlayers})</span>
                    <span className="font-mono text-accent">{r.code}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Clean Borderless 3x3 Arcade Grid — Big Glossy Logo + Bold Game Name (Web & Mobile Parity) */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-6">
            {catalog.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setRoom(null);
                  setPlayMode('solo');
                  setActiveGameId(g.id);
                }}
                className="group relative flex cursor-pointer flex-col items-center justify-start rounded-2xl px-1.5 py-2.5 text-center transition-all hover:scale-[1.03] hover:bg-surface-2/60 active:scale-95 sm:px-3 sm:py-4"
              >
                <img
                  src={gameLogoFor(g.id)}
                  alt={g.name}
                  width={96}
                  height={96}
                  loading="eager"
                  className="h-[74px] w-[74px] shrink-0 rounded-[20px] object-cover shadow-2xl transition-transform group-hover:scale-105 sm:h-[96px] sm:w-[96px] sm:rounded-[24px]"
                />
                <h2 className="mt-2 line-clamp-2 text-[12px] font-black leading-tight tracking-tight text-fg sm:mt-3 sm:text-[15px]">
                  {g.name}
                </h2>
              </button>
            ))}
          </div>
          {/* Bottom Overlay + Clean Ending */}
        </div>
      )}

      <GameResultOverlay
        open={matchResult.open}
        outcome={matchResult.outcome}
        gameName={activeGameMeta?.name || 'XHARE Arcade'}
        score={matchResult.score}
        level={matchResult.level}
        summary={matchResult.summary}
        rankName={playerProfile.rankName}
        hasNextLevel={matchResult.outcome === 'win' && gameLevel < 5}
        onNextLevel={() => {
          setMatchResult((m) => ({ ...m, open: false }));
          setGameLevel((lv) => Math.min(5, lv + 1));
          setGameResetKey((k) => k + 1);
        }}
        onPlayAgain={() => {
          setMatchResult((m) => ({ ...m, open: false }));
          setGameResetKey((k) => k + 1);
        }}
        onClose={() => setMatchResult((m) => ({ ...m, open: false }))}
        onExit={() => {
          setMatchResult((m) => ({ ...m, open: false }));
          leaveRoom();
        }}
      />
    </PageShell>
  );
}
