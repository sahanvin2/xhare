import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";

export type GameId =
  | "ludo"
  | "tictactoe"
  | "connect4"
  | "snake"
  | "2048"
  | "pong"
  | "memory"
  | "checkers"
  | "racing";

export interface GameCatalogItem {
  id: GameId;
  name: string;
  tagline: string;
  category: string;
  supportsSolo: boolean;
  supportsBots: boolean;
  supportsMultiplayer: boolean;
  supportsTeams: boolean;
  minPlayers: number;
  maxPlayers: number;
  playTime: string;
  accentColor: string;
  iconKey: string;
  playCount: number;
  activeRooms: number;
  onlinePlayers: number;
}

export interface RoomPlayer {
  socketId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  sessionKey?: string;
  team: "ALPHA" | "BRAVO";
  seat: number;
  score: number;
  ready: boolean;
  isHost: boolean;
}

export interface RoomChatMessage {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  team: "ALPHA" | "BRAVO";
  text: string;
  createdAt: string;
}

export interface GameRoom {
  code: string;
  gameId: GameId;
  mode: "1v1" | "2v2" | "party";
  isPublic: boolean;
  status: "WAITING" | "PLAYING" | "FINISHED";
  maxPlayers: number;
  minPlayers: number;
  players: RoomPlayer[];
  chat: RoomChatMessage[];
  state: Record<string, unknown>;
  turnSeat: number;
  winnerText: string | null;
  createdAt: string;
  updatedAt: number;
}

const CATALOG_SEED: ReadonlyArray<Omit<GameCatalogItem, "playCount" | "activeRooms" | "onlinePlayers">> = [
  {
    id: "ludo",
    name: "Ludo Royale",
    tagline: "Classic 2–4P board + 2v2 Team Alliance (needs 4 players) with bots & room chat",
    category: "Board & Team",
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: true,
    minPlayers: 2,
    maxPlayers: 4,
    playTime: "10–25 min",
    accentColor: "#FE2C55",
    iconKey: "dice",
  },
  {
    id: "connect4",
    name: "Connect Four",
    tagline: "Drop discs, build 4-in-a-row traps in 1v1 duels vs friends or smart AI",
    category: "Strategy",
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    minPlayers: 2,
    maxPlayers: 2,
    playTime: "2–5 min",
    accentColor: "#F59E0B",
    iconKey: "grid",
  },
  {
    id: "tictactoe",
    name: "Tic-Tac-Toe Blitz",
    tagline: "Instant 3×3 Classic & 5×5 Pro 1v1 duels with smart AI & rematches",
    category: "Quick Duel",
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    minPlayers: 2,
    maxPlayers: 2,
    playTime: "1–2 min",
    accentColor: "#25F4EE",
    iconKey: "gamepad",
  },
  {
    id: "snake",
    name: "Neon Snake Arena",
    tagline: "2–8 player shared-arena neon battle, tail-bite elimination, levels & rank skins",
    category: "Arcade",
    supportsSolo: true,
    supportsBots: false,
    supportsMultiplayer: true,
    supportsTeams: false,
    minPlayers: 1,
    maxPlayers: 8,
    playTime: "1–5 min",
    accentColor: "#10B981",
    iconKey: "bolt",
  },
  {
    id: "2048",
    name: "2048 Arena",
    tagline: "Merge tiles to 2048 solo or compete live in a multiplayer score race",
    category: "Puzzle",
    supportsSolo: true,
    supportsBots: false,
    supportsMultiplayer: true,
    supportsTeams: false,
    minPlayers: 1,
    maxPlayers: 4,
    playTime: "2–10 min",
    accentColor: "#A855F7",
    iconKey: "sparkles",
  },
  {
    id: "pong",
    name: "Ping Pong Duel",
    tagline: "Fast rally paddle physics vs AI or real-time 1v1 friends",
    category: "Sports",
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    minPlayers: 2,
    maxPlayers: 2,
    playTime: "2–5 min",
    accentColor: "#38BDF8",
    iconKey: "trophy",
  },
  {
    id: "memory",
    name: "Memory Match",
    tagline: "Flip matching pairs solo or in a live multiplayer score race (no teams)",
    category: "Brain",
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    minPlayers: 2,
    maxPlayers: 4,
    playTime: "1–5 min",
    accentColor: "#EC4899",
    iconKey: "brain",
  },
  {
    id: "checkers",
    name: "Checkers Pro",
    tagline: "8×8 diagonal captures, multi-jumps & King crowns in 1v1 vs friends or AI",
    category: "Board",
    supportsSolo: true,
    supportsBots: true,
    supportsMultiplayer: true,
    supportsTeams: false,
    minPlayers: 2,
    maxPlayers: 2,
    playTime: "5–15 min",
    accentColor: "#F97316",
    iconKey: "chess",
  },
  {
    id: "racing",
    name: "Mini Car Racing",
    tagline: "3-lane turbo dodge with nitro boosts & a live multiplayer distance race",
    category: "Racing",
    supportsSolo: true,
    supportsBots: false,
    supportsMultiplayer: true,
    supportsTeams: false,
    minPlayers: 1,
    maxPlayers: 4,
    playTime: "1–5 min",
    accentColor: "#EF4444",
    iconKey: "car",
  },
];

@Injectable()
export class GamesService implements OnModuleInit {
  private readonly logger = new Logger(GamesService.name);
  private readonly rooms = new Map<string, GameRoom>();
  private schemaReady = false;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureSchema();
    // Periodically clean up inactive rooms older than 45 minutes
    setInterval(() => {
      const cutoff = Date.now() - 45 * 60_000;
      for (const [code, room] of this.rooms.entries()) {
        if (room.updatedAt < cutoff || room.players.length === 0) {
          this.rooms.delete(code);
        }
      }
    }, 5 * 60_000).unref();
  }

  async ensureSchema() {
    if (this.schemaReady) return;
    try {
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_game_stats (
          game_id TEXT PRIMARY KEY,
          play_count INTEGER NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_game_scores (
          id TEXT PRIMARY KEY,
          game_id TEXT NOT NULL,
          user_id TEXT,
          username TEXT NOT NULL,
          display_name TEXT NOT NULL,
          avatar_url TEXT NOT NULL DEFAULT '',
          score INTEGER NOT NULL DEFAULT 0,
          won BOOLEAN NOT NULL DEFAULT FALSE,
          mode TEXT NOT NULL DEFAULT 'solo',
          team TEXT,
          level INTEGER NOT NULL DEFAULT 1,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.prisma.client.$executeRawUnsafe(`
        ALTER TABLE xhare_game_scores ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 1;
      `);
      await this.prisma.client.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS idx_xhare_game_scores_game_score
        ON xhare_game_scores (game_id, score DESC, created_at DESC);
      `);

      for (const item of CATALOG_SEED) {
        await this.prisma.client.$executeRawUnsafe(
          `INSERT INTO xhare_game_stats (game_id, play_count) VALUES ($1, 0) ON CONFLICT (game_id) DO NOTHING`,
          item.id,
        );
      }
      this.schemaReady = true;
    } catch (err) {
      this.logger.warn(`Games schema init warning: ${(err as Error)?.message}`);
    }
  }

  isValidGameId(id: string): id is GameId {
    return CATALOG_SEED.some((g) => g.id === id);
  }

  async getCatalog(): Promise<GameCatalogItem[]> {
    await this.ensureSchema();
    const rows = await this.prisma.client
      .$queryRawUnsafe<Array<{ game_id: string; play_count: number }>>(
        `SELECT game_id, play_count FROM xhare_game_stats`,
      )
      .catch(() => [] as Array<{ game_id: string; play_count: number }>);

    const countMap = new Map<string, number>();
    for (const r of rows) {
      countMap.set(r.game_id, Number(r.play_count) || 0);
    }

    const activeByGame = new Map<string, { rooms: number; players: number }>();
    for (const room of this.rooms.values()) {
      if (room.players.length === 0) continue;
      const cur = activeByGame.get(room.gameId) ?? { rooms: 0, players: 0 };
      cur.rooms += 1;
      cur.players += room.players.length;
      activeByGame.set(room.gameId, cur);
    }

    return CATALOG_SEED.map((g) => ({
      ...g,
      playCount: countMap.get(g.id) ?? 0,
      activeRooms: activeByGame.get(g.id)?.rooms ?? 0,
      onlinePlayers: activeByGame.get(g.id)?.players ?? 0,
    })).sort((a, b) => b.playCount - a.playCount || b.onlinePlayers - a.onlinePlayers);
  }

  async incrementPlayCount(gameId: string) {
    if (!this.isValidGameId(gameId)) return;
    await this.ensureSchema();
    await this.prisma.client
      .$executeRawUnsafe(
        `INSERT INTO xhare_game_stats (game_id, play_count, updated_at)
         VALUES ($1, 1, NOW())
         ON CONFLICT (game_id) DO UPDATE SET play_count = xhare_game_stats.play_count + 1, updated_at = NOW()`,
        gameId,
      )
      .catch(() => {});
  }

  async recordScore(input: {
    gameId: string;
    userId?: string | null;
    username?: string;
    displayName?: string;
    avatarUrl?: string;
    score: number;
    won?: boolean;
    mode?: string;
    team?: string | null;
    level?: number;
  }) {
    await this.ensureSchema();
    const gameId = this.isValidGameId(input.gameId) ? input.gameId : "tictactoe";
    const safeScore = Math.max(0, Math.min(Math.round(Number(input.score) || 0), 9_999_999));
    const safeLevel = Math.max(1, Math.min(Math.round(Number(input.level) || 1), 99));
    const id = `gsc_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;

    let username = (input.username || (input.userId ? "player" : input.displayName || "guest")).slice(0, 32);
    let displayName = (input.displayName || username).slice(0, 64);
    let avatarUrl = (input.avatarUrl || "").slice(0, 400);

    if (input.userId) {
      const user = await this.prisma.client.user
        .findUnique({
          where: { id: input.userId },
          select: { username: true, displayName: true, avatarKey: true },
        })
        .catch(() => null);
      if (user) {
        username = user.username;
        displayName = user.displayName;
        avatarUrl = user.avatarKey || avatarUrl;
      }
    }

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_game_scores (id, game_id, user_id, username, display_name, avatar_url, score, won, mode, team, level)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      id,
      gameId,
      input.userId || null,
      username,
      displayName,
      avatarUrl,
      safeScore,
      Boolean(input.won),
      (input.mode || "solo").slice(0, 24),
      input.team || null,
      safeLevel,
    );
    await this.incrementPlayCount(gameId);

    return { ok: true, id, gameId, score: safeScore, level: safeLevel };
  }

  async getPlayerProfile(userId?: string | null, displayName?: string) {
    await this.ensureSchema();
    const cleanName = (displayName || "").trim();
    let rows: Array<{ total_score: number; best_score: number; wins: number; matches: number; max_level: number }> = [];
    if (userId) {
      rows = await this.prisma.client
        .$queryRawUnsafe<typeof rows>(
          `SELECT
             COALESCE(SUM(score), 0)::int AS total_score,
             COALESCE(MAX(score), 0)::int AS best_score,
             COALESCE(SUM(CASE WHEN won THEN 1 ELSE 0 END), 0)::int AS wins,
             COUNT(*)::int AS matches,
             COALESCE(MAX(level), 1)::int AS max_level
           FROM xhare_game_scores
           WHERE user_id = $1`,
          userId,
        )
        .catch(() => []);
    } else if (cleanName) {
      rows = await this.prisma.client
        .$queryRawUnsafe<typeof rows>(
          `SELECT
             COALESCE(SUM(score), 0)::int AS total_score,
             COALESCE(MAX(score), 0)::int AS best_score,
             COALESCE(SUM(CASE WHEN won THEN 1 ELSE 0 END), 0)::int AS wins,
             COUNT(*)::int AS matches,
             COALESCE(MAX(level), 1)::int AS max_level
           FROM xhare_game_scores
           WHERE LOWER(display_name) = LOWER($1)`,
          cleanName,
        )
        .catch(() => []);
    }

    const r = rows[0] ?? { total_score: 0, best_score: 0, wins: 0, matches: 0, max_level: 1 };
    const totalScore = Number(r.total_score) || 0;
    const wins = Number(r.wins) || 0;
    const tiers = [
      { id: "bronze", name: "Bronze Rookie", minPts: 0, minWins: 0, skin: "emerald" },
      { id: "silver", name: "Silver Challenger", minPts: 150, minWins: 1, skin: "crimson" },
      { id: "gold", name: "Gold Striker", minPts: 500, minWins: 3, skin: "gold" },
      { id: "platinum", name: "Platinum Viper", minPts: 1200, minWins: 6, skin: "cyan" },
      { id: "diamond", name: "Diamond Master", minPts: 2500, minWins: 10, skin: "amethyst" },
      { id: "grandmaster", name: "Grandmaster Legend", minPts: 5000, minWins: 18, skin: "mythic" },
    ];
    let rankIndex = 0;
    for (let i = 0; i < tiers.length; i++) {
      if (totalScore >= tiers[i]!.minPts || wins >= tiers[i]!.minWins) {
        rankIndex = i;
      }
    }
    const unlockedSkins = tiers.slice(0, rankIndex + 1).map((t) => t.skin);
    const nextTier = tiers[rankIndex + 1] ?? null;
    return {
      totalScore,
      bestScore: Number(r.best_score) || 0,
      wins,
      matches: Number(r.matches) || 0,
      maxLevel: Math.max(1, Number(r.max_level) || 1),
      rankIndex,
      rankId: tiers[rankIndex]!.id,
      rankName: tiers[rankIndex]!.name,
      nextRankName: nextTier?.name ?? null,
      nextRankPts: nextTier?.minPts ?? null,
      unlockedSkins,
    };
  }

  async getLeaderboard(gameId?: string, limit = 20) {
    await this.ensureSchema();
    const take = Math.min(Math.max(Number(limit) || 20, 5), 50);

    if (gameId && this.isValidGameId(gameId)) {
      const rows = await this.prisma.client.$queryRawUnsafe<
        Array<{
          username: string;
          display_name: string;
          avatar_url: string;
          best_score: number;
          wins: number;
          matches: number;
        }>
      >(
        `SELECT
           MAX(username) AS username,
           MAX(display_name) AS display_name,
           MAX(avatar_url) AS avatar_url,
           MAX(score)::int AS best_score,
           SUM(CASE WHEN won THEN 1 ELSE 0 END)::int AS wins,
           COUNT(*)::int AS matches
         FROM xhare_game_scores
         WHERE game_id = $1
         GROUP BY COALESCE(user_id, display_name)
         ORDER BY best_score DESC, wins DESC
         LIMIT $2`,
        gameId,
        take,
      );
      return rows.map((r, i) => ({
        rank: i + 1,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        bestScore: Number(r.best_score) || 0,
        wins: Number(r.wins) || 0,
        matches: Number(r.matches) || 0,
      }));
    }

    const rows = await this.prisma.client.$queryRawUnsafe<
      Array<{
        username: string;
        display_name: string;
        avatar_url: string;
        total_score: number;
        wins: number;
        matches: number;
      }>
    >(
      `SELECT
         MAX(username) AS username,
         MAX(display_name) AS display_name,
         MAX(avatar_url) AS avatar_url,
         SUM(score)::int AS total_score,
         SUM(CASE WHEN won THEN 1 ELSE 0 END)::int AS wins,
         COUNT(*)::int AS matches
       FROM xhare_game_scores
       GROUP BY COALESCE(user_id, display_name)
       ORDER BY wins DESC, total_score DESC
       LIMIT $1`,
      take,
    );
    return rows.map((r, i) => ({
      rank: i + 1,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      bestScore: Number(r.total_score) || 0,
      wins: Number(r.wins) || 0,
      matches: Number(r.matches) || 0,
    }));
  }

  // ---------------------------------------------------------------------------
  // REAL-TIME MULTIPLAYER ROOM MANAGEMENT (Web + Mobile Cross-Platform)
  // ---------------------------------------------------------------------------

  private generateCode(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = "";
      const bytes = randomBytes(6);
      for (let i = 0; i < 6; i++) {
        code += chars[bytes[i]! % chars.length];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `XH${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  listOpenRooms(gameId?: string) {
    const out: Array<{
      code: string;
      gameId: GameId;
      mode: string;
      status: string;
      playerCount: number;
      maxPlayers: number;
      hostName: string;
    }> = [];
    for (const room of this.rooms.values()) {
      if (!room.isPublic || room.players.length === 0) continue;
      if (room.status !== "WAITING") continue;
      if (gameId && room.gameId !== gameId) continue;
      const host = room.players.find((p) => p.isHost) ?? room.players[0]!;
      out.push({
        code: room.code,
        gameId: room.gameId,
        mode: room.mode,
        status: room.status,
        playerCount: room.players.length,
        maxPlayers: room.maxPlayers,
        hostName: host.displayName,
      });
    }
    return out;
  }

  createRoom(params: {
    gameId: GameId;
    mode?: "1v1" | "2v2" | "party";
    isPublic?: boolean;
    host: Omit<RoomPlayer, "seat" | "score" | "ready" | "isHost" | "team">;
  }): GameRoom {
    const meta = CATALOG_SEED.find((g) => g.id === params.gameId) ?? CATALOG_SEED[0]!;
    const supportsTeams = Boolean(meta.supportsTeams) && meta.maxPlayers >= 4;
    let mode: GameRoom["mode"] = params.mode || (supportsTeams ? "1v1" : meta.maxPlayers > 2 ? "party" : "1v1");
    if (mode === "2v2" && !supportsTeams) mode = "1v1";
    if (!supportsTeams && mode === "1v1" && meta.maxPlayers > 2) mode = "party";
    const maxPlayers = mode === "2v2" ? 4 : mode === "1v1" ? 2 : meta.maxPlayers;
    const minPlayers = mode === "2v2" ? 4 : Math.max(2, meta.minPlayers);
    const code = this.generateCode();

    const room: GameRoom = {
      code,
      gameId: params.gameId,
      mode,
      isPublic: params.isPublic !== false,
      status: "WAITING",
      maxPlayers,
      minPlayers,
      players: [
        {
          ...params.host,
          team: "ALPHA",
          seat: 0,
          score: 0,
          ready: true,
          isHost: true,
        },
      ],
      chat: [
        {
          id: `sys_${Date.now()}`,
          userId: "system",
          username: "xhare_arcade",
          displayName: "XHARE Arcade",
          team: "ALPHA",
          text: `Room ${code} created! Share the code or invite friends from Chat to start.`,
          createdAt: new Date().toISOString(),
        },
      ],
      state: {},
      turnSeat: 0,
      winnerText: null,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
    };

    this.rooms.set(code, room);
    void this.incrementPlayCount(params.gameId);
    return room;
  }

  getRoom(code: string): GameRoom | null {
    return this.rooms.get(code.trim().toUpperCase()) ?? null;
  }

  joinRoom(
    rawCode: string,
    player: Omit<RoomPlayer, "seat" | "score" | "ready" | "isHost" | "team">,
    preferredTeam?: "ALPHA" | "BRAVO",
  ): { room?: GameRoom; error?: string } {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { error: `Room "${code}" not found or has ended.` };

    // Reconnect same user/session cleanly and preserve seat, team and host.
    const existing = room.players.find(
      (p) => p.userId === player.userId || (player.sessionKey && p.sessionKey === player.sessionKey),
    );
    if (existing) {
      existing.socketId = player.socketId;
      existing.userId = player.userId;
      existing.username = player.username;
      existing.displayName = player.displayName;
      existing.avatarUrl = player.avatarUrl;
      existing.sessionKey = player.sessionKey;
      room.updatedAt = Date.now();
      return { room };
    }

    if (room.status !== "WAITING") return { error: "This match has already started." };
    if (room.players.length >= room.maxPlayers) {
      return { error: "This room is already full." };
    }

    const usedSeats = new Set(room.players.map((p) => p.seat));
    const freeSeats: number[] = [];
    for (let seat = 0; seat < room.maxPlayers; seat++) {
      if (!usedSeats.has(seat)) freeSeats.push(seat);
    }
    if (freeSeats.length === 0) return { error: "This room is already full." };

    const teamForSeat = (seat: number): "ALPHA" | "BRAVO" => (seat % 2 === 0 ? "ALPHA" : "BRAVO");
    let seat = freeSeats[0]!;
    if (preferredTeam) {
      const preferredSeat = freeSeats.find((s) => teamForSeat(s) === preferredTeam);
      if (preferredSeat !== undefined) seat = preferredSeat;
    }
    const assignedTeam = teamForSeat(seat);

    room.players.push({
      ...player,
      team: assignedTeam,
      seat,
      score: 0,
      ready: true,
      isHost: false,
    });
    room.chat.push({
      id: `sys_${Date.now()}_${seat}`,
      userId: "system",
      username: "xhare_arcade",
      displayName: "XHARE Arcade",
      team: assignedTeam,
      text: `${player.displayName} joined Team ${assignedTeam === "ALPHA" ? "Alpha" : "Bravo"}!`,
      createdAt: new Date().toISOString(),
    });
    room.chat = room.chat.slice(-80);
    room.updatedAt = Date.now();
    return { room };
  }

  quickMatch(
    gameId: GameId,
    player: Omit<RoomPlayer, "seat" | "score" | "ready" | "isHost" | "team">,
    mode: "1v1" | "2v2" | "party" = "1v1",
  ): GameRoom {
    for (const room of this.rooms.values()) {
      if (
        room.isPublic &&
        room.gameId === gameId &&
        room.mode === mode &&
        room.status === "WAITING" &&
        room.players.length > 0 &&
        room.players.length < room.maxPlayers &&
        !room.players.some((p) => p.userId === player.userId)
      ) {
        const joined = this.joinRoom(room.code, player);
        if (joined.room) return joined.room;
      }
    }
    return this.createRoom({ gameId, mode, isPublic: true, host: player });
  }

  rejoinRoom(
    code: string,
    player: Omit<RoomPlayer, "seat" | "score" | "ready" | "isHost" | "team">,
    sessionKey?: string,
  ): { room?: GameRoom; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { error: `Room "${code.trim().toUpperCase()}" was not found or has ended.` };
    const found = room.players.find(
      (p) => p.userId === player.userId || (sessionKey && p.sessionKey === sessionKey),
    );
    if (!found) return { error: "You are not seated in this room." };
    found.socketId = player.socketId;
    found.userId = player.userId;
    found.username = player.username;
    found.displayName = player.displayName;
    found.avatarUrl = player.avatarUrl;
    found.sessionKey = sessionKey ?? found.sessionKey;
    room.updatedAt = Date.now();
    return { room };
  }

  switchTeam(code: string, userId: string, team: "ALPHA" | "BRAVO"): GameRoom | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const meta = CATALOG_SEED.find((g) => g.id === room.gameId);
    if (!meta?.supportsTeams || room.status !== "WAITING") return null;
    const p = room.players.find((pl) => pl.userId === userId);
    if (!p || p.team === team) return room;

    // Keep seat parity aligned with team: ALPHA = even seats, BRAVO = odd seats.
    const usedSeats = new Set(room.players.filter((pl) => pl.userId !== userId).map((pl) => pl.seat));
    const targetSeat = Array.from({ length: room.maxPlayers }, (_, seat) => seat).find(
      (seat) => !usedSeats.has(seat) && (seat % 2 === 0 ? "ALPHA" : "BRAVO") === team,
    );
    if (targetSeat === undefined) return null;

    p.seat = targetSeat;
    p.team = team;
    room.updatedAt = Date.now();
    return room;
  }

  addChatMessage(code: string, userId: string, text: string): { room: GameRoom; msg: RoomChatMessage } | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const clean = text.trim().slice(0, 280);
    if (!clean) return null;
    const sender = room.players.find((p) => p.userId === userId);
    const msg: RoomChatMessage = {
      id: `chat_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`,
      userId,
      username: sender?.username || "player",
      displayName: sender?.displayName || "Player",
      team: sender?.team || "ALPHA",
      text: clean,
      createdAt: new Date().toISOString(),
    };
    room.chat.push(msg);
    room.chat = room.chat.slice(-100);
    room.updatedAt = Date.now();
    return { room, msg };
  }

  startMatch(
    code: string,
    requesterUserId: string,
    initialState?: Record<string, unknown>,
  ): { room?: GameRoom; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { error: "Room was not found or has ended." };
    const host = room.players.find((p) => p.isHost);
    if (!host || host.userId !== requesterUserId) {
      return { error: "Only the room host can start the match." };
    }
    if (room.status !== "WAITING") return { error: "This match has already started." };
    if (room.players.length < room.minPlayers) {
      return { error: `Need at least ${room.minPlayers} players to start this match.` };
    }
    if (room.gameId === "ludo" && room.mode === "2v2" && room.players.length !== 4) {
      return { error: "Ludo 2v2 requires exactly 4 players." };
    }
    if (room.gameId === "ludo") {
      // Turns follow seat order, so seats must be contiguous from 0.
      const seats = room.players.map((p) => p.seat).sort((a, b) => a - b);
      if (seats.some((seat, index) => seat !== index)) {
        return { error: "Seat order is invalid. Please rejoin the room." };
      }
    }
    if (
      (room.gameId === "tictactoe" ||
        room.gameId === "connect4" ||
        room.gameId === "checkers" ||
        room.gameId === "pong") &&
      room.players.length !== 2
    ) {
      return { error: "This game requires exactly 2 players." };
    }
    room.status = "PLAYING";
    room.turnSeat = 0;
    room.winnerText = null;
    for (const p of room.players) p.score = 0;
    room.state = initialState ?? {};
    room.updatedAt = Date.now();
    void this.incrementPlayCount(room.gameId);
    return { room };
  }

  updateRoomState(
    code: string,
    patch: {
      state?: Record<string, unknown>;
      turnSeat?: number;
      status?: "WAITING" | "PLAYING" | "FINISHED";
      winnerText?: string | null;
      scoresByUserId?: Record<string, number>;
    },
    senderUserId?: string,
  ): GameRoom | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const sender = senderUserId ? room.players.find((p) => p.userId === senderUserId) : undefined;
    if (!sender) return null;
    if (patch.status && patch.status !== "PLAYING" && patch.status !== "FINISHED") return null;

    // Gameplay only happens after the host has started the match.
    if (room.status === "WAITING") return null;

    if (room.status === "FINISHED") {
      // Only the host may reset a finished match back to PLAYING.
      if (!sender.isHost || patch.status !== "PLAYING") return null;
    } else if (!sender.isHost) {
      if (room.gameId === "pong") {
        // Non-host Pong clients may only move their own paddle.
        const p1x = patch.state?.p1x;
        if (typeof p1x !== "number" || !Number.isFinite(p1x)) return null;
        room.state = { ...room.state, p1x: Math.max(0, Math.min(400, Math.round(p1x))) };
        room.updatedAt = Date.now();
        return room;
      }
      const turnBased =
        room.gameId === "ludo" ||
        room.gameId === "tictactoe" ||
        room.gameId === "connect4" ||
        room.gameId === "checkers";
      // Minimum authority: only the player whose turn it is (or the host) may push state.
      if (!turnBased || sender.seat !== room.turnSeat) return null;
    }

    if (patch.state !== undefined) room.state = patch.state;
    if (typeof patch.turnSeat === "number") {
      room.turnSeat = Math.max(0, Math.min(7, Math.floor(patch.turnSeat)));
    }
    if (patch.status) room.status = patch.status;
    if (patch.winnerText !== undefined) {
      room.winnerText = patch.winnerText === null ? null : String(patch.winnerText).slice(0, 120);
    }
    if (patch.scoresByUserId && sender.isHost) {
      for (const p of room.players) {
        const value = patch.scoresByUserId[p.userId];
        if (typeof value === "number" && Number.isFinite(value)) {
          p.score = Math.max(0, Math.min(9_999_999, Math.round(value)));
        }
      }
    }
    room.updatedAt = Date.now();
    return room;
  }

  updatePlayerScore(code: string, userId: string, score: number): GameRoom | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const p = room.players.find((pl) => pl.userId === userId);
    if (p) {
      p.score = Math.max(0, Math.min(9_999_999, Math.round(Number(score) || 0)));
      room.updatedAt = Date.now();
    }
    return room;
  }

  removeSocket(socketId: string): Array<{ code: string; room: GameRoom }> {
    const affected: Array<{ code: string; room: GameRoom }> = [];
    for (const [code, room] of this.rooms.entries()) {
      const idx = room.players.findIndex((p) => p.socketId === socketId);
      if (idx !== -1) {
        const [removed] = room.players.splice(idx, 1);
        if (room.players.length === 0) {
          this.rooms.delete(code);
        } else {
          if (removed?.isHost && room.players[0]) {
            room.players[0].isHost = true;
          }
          room.chat.push({
            id: `sys_${Date.now()}_left`,
            userId: "system",
            username: "xhare_arcade",
            displayName: "XHARE Arcade",
            team: removed?.team ?? "ALPHA",
            text: `${removed?.displayName || "A player"} left the room.`,
            createdAt: new Date().toISOString(),
          });
          room.updatedAt = Date.now();
          affected.push({ code, room });
        }
      }
    }
    return affected;
  }
}
