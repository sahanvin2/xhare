import { Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { PrismaService } from "../prisma/prisma.service";
import { GamesService, type GameId } from "./games.service";

interface GameSocket extends Socket {
  playerId?: string;
  playerUsername?: string;
  playerDisplayName?: string;
  playerAvatar?: string;
  roomCode?: string;
  sessionKey?: string;
}

@WebSocketGateway({ namespace: "/games", cors: { origin: "*" } })
export class GamesGateway implements OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(GamesGateway.name);
  private readonly pendingRemovals = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly games: GamesService,
  ) {}

  afterInit(server: Server): void {
    // Authenticate BEFORE any connection handler runs so room:create/join never
    // observes a socket-id guest for a valid logged-in token.
    server.use((socket, next) => {
      const client = socket as GameSocket;
      void this.authenticateSocket(client)
        .then(() => next())
        .catch(() => next());
    });
  }

  async handleConnection(client: GameSocket): Promise<void> {
    await this.authenticateSocket(client);
  }

  private async authenticateSocket(client: GameSocket): Promise<void> {
    if (client.playerId) return;

    const auth = (client.handshake.auth ?? {}) as Record<string, unknown>;
    const token =
      (typeof auth.token === "string" ? auth.token : undefined) ||
      (client.handshake.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "");
    const rawSession = (typeof auth.sessionId === "string" ? auth.sessionId : "").trim().slice(0, 64);
    const cleanSession = rawSession.replace(/[^a-zA-Z0-9_-]/g, "");

    if (token) {
      try {
        const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
        const user = await this.prisma.client.user.findUnique({
          where: { id: payload.sub },
          select: { id: true, username: true, displayName: true, avatarKey: true },
        });
        if (user) {
          client.playerId = user.id;
          client.playerUsername = user.username;
          client.playerDisplayName = user.displayName;
          client.playerAvatar = user.avatarKey || "";
          client.sessionKey = cleanSession || user.id;
          return;
        }
      } catch {
        // Fall through to guest profile cleanly so casual guests can also play!
      }
    }

    const guestName = ((typeof auth.displayName === "string" ? auth.displayName : "") || "").trim().slice(0, 32);
    const guestKey = cleanSession || client.id;
    const shortId = guestKey.slice(-6).toLowerCase();
    const baseName = guestName
      ? guestName.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 12)
      : "guest";
    client.sessionKey = guestKey;
    client.playerId = `guest_${guestKey}`;
    client.playerUsername = `${baseName || "guest"}_${shortId}`.slice(0, 24);
    client.playerDisplayName = guestName || `Guest ${shortId.slice(-4).toUpperCase()}`;
    client.playerAvatar = "";
  }

  handleDisconnect(client: GameSocket): void {
    // Delay removal so transient transport drops can reconnect and rejoin the
    // same seat/team/host instead of being kicked from the room.
    const key = this.sessionKeyOf(client);
    const socketId = client.id;
    const existing = this.pendingRemovals.get(key);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.pendingRemovals.delete(key);
      this.removeSocketAndBroadcast(socketId);
    }, 15_000);
    timer.unref?.();
    this.pendingRemovals.set(key, timer);
  }

  private sessionKeyOf(client: GameSocket): string {
    return client.sessionKey || client.playerId || client.id;
  }

  private cancelPendingRemoval(client: GameSocket): void {
    const key = this.sessionKeyOf(client);
    const pending = this.pendingRemovals.get(key);
    if (pending) {
      clearTimeout(pending);
      this.pendingRemovals.delete(key);
    }
  }

  private removeSocketAndBroadcast(socketId: string): void {
    const affected = this.games.removeSocket(socketId);
    for (const { code, room } of affected) {
      this.server.to(`room:${code}`).emit("room:update", room);
    }
  }

  private playerOf(client: GameSocket, overrideName?: string) {
    const cleanOverride = (overrideName || "").trim().slice(0, 32);
    if (cleanOverride && client.playerId?.startsWith("guest_")) {
      client.playerDisplayName = cleanOverride;
    }
    return {
      socketId: client.id,
      userId: client.playerId || `guest_${client.id}`,
      username: client.playerUsername || "player",
      displayName: client.playerDisplayName || "Player",
      avatarUrl: client.playerAvatar || "",
      sessionKey: client.sessionKey,
    };
  }

  @SubscribeMessage("room:create")
  handleCreate(
    @ConnectedSocket() client: GameSocket,
    @MessageBody()
    body: { gameId: string; mode?: "1v1" | "2v2" | "party"; isPublic?: boolean; displayName?: string },
  ) {
    this.cancelPendingRemoval(client);
    const gameId: GameId = this.games.isValidGameId(body?.gameId) ? body.gameId : "tictactoe";
    const room = this.games.createRoom({
      gameId,
      mode: body?.mode,
      isPublic: body?.isPublic,
      host: this.playerOf(client, body?.displayName),
    });
    if (client.roomCode) client.leave(`room:${client.roomCode}`);
    client.roomCode = room.code;
    client.join(`room:${room.code}`);
    client.emit("room:joined", room);
    this.server.to(`room:${room.code}`).emit("room:update", room);
    return { ok: true, room };
  }

  @SubscribeMessage("room:join")
  handleJoin(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { code: string; team?: "ALPHA" | "BRAVO"; displayName?: string },
  ) {
    this.cancelPendingRemoval(client);
    const res = this.games.joinRoom(
      body?.code || "",
      this.playerOf(client, body?.displayName),
      body?.team,
    );
    if (res.error || !res.room) {
      client.emit("room:error", { message: res.error || "Could not join room." });
      return { ok: false, error: res.error };
    }
    if (client.roomCode && client.roomCode !== res.room.code) {
      client.leave(`room:${client.roomCode}`);
    }
    client.roomCode = res.room.code;
    client.join(`room:${res.room.code}`);
    client.emit("room:joined", res.room);
    this.server.to(`room:${res.room.code}`).emit("room:update", res.room);
    return { ok: true, room: res.room };
  }

  @SubscribeMessage("room:rejoin")
  handleRejoin(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { code?: string; sessionId?: string },
  ) {
    this.cancelPendingRemoval(client);
    const code = (body?.code || client.roomCode || "").trim().toUpperCase();
    if (!code) return { ok: false, error: "No room code supplied." };
    const res = this.games.rejoinRoom(
      code,
      this.playerOf(client),
      body?.sessionId || client.sessionKey,
    );
    if (res.error || !res.room) {
      client.emit("room:error", { message: res.error || "Could not rejoin room." });
      return { ok: false, error: res.error };
    }
    if (client.roomCode && client.roomCode !== res.room.code) {
      client.leave(`room:${client.roomCode}`);
    }
    client.roomCode = res.room.code;
    client.join(`room:${res.room.code}`);
    client.emit("room:joined", res.room);
    this.server.to(`room:${res.room.code}`).emit("room:update", res.room);
    return { ok: true, room: res.room };
  }

  @SubscribeMessage("room:quickmatch")
  handleQuickMatch(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { gameId: string; mode?: "1v1" | "2v2" | "party"; displayName?: string },
  ) {
    this.cancelPendingRemoval(client);
    const gameId: GameId = this.games.isValidGameId(body?.gameId) ? body.gameId : "tictactoe";
    const room = this.games.quickMatch(
      gameId,
      this.playerOf(client, body?.displayName),
      body?.mode || "1v1",
    );
    if (client.roomCode && client.roomCode !== room.code) {
      client.leave(`room:${client.roomCode}`);
    }
    client.roomCode = room.code;
    client.join(`room:${room.code}`);
    client.emit("room:joined", room);
    this.server.to(`room:${room.code}`).emit("room:update", room);
    return { ok: true, room };
  }

  @SubscribeMessage("room:leave")
  handleLeave(@ConnectedSocket() client: GameSocket) {
    this.cancelPendingRemoval(client);
    this.removeSocketAndBroadcast(client.id);
    if (client.roomCode) {
      client.leave(`room:${client.roomCode}`);
      client.roomCode = undefined;
    }
    return { ok: true };
  }

  @SubscribeMessage("room:team")
  handleTeam(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { code: string; team: "ALPHA" | "BRAVO" },
  ) {
    const code = body?.code || client.roomCode || "";
    const team = body?.team === "BRAVO" ? "BRAVO" : "ALPHA";
    const room = this.games.switchTeam(code, client.playerId || `guest_${client.id}`, team);
    if (room) {
      this.server.to(`room:${room.code}`).emit("room:update", room);
    }
  }

  @SubscribeMessage("room:start")
  handleStart(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { code?: string; initialState?: Record<string, unknown> },
  ) {
    this.cancelPendingRemoval(client);
    const code = body?.code || client.roomCode || "";
    const res = this.games.startMatch(
      code,
      client.playerId || `guest_${client.id}`,
      body?.initialState,
    );
    if (res.error || !res.room) {
      client.emit("room:error", { message: res.error || "Could not start the match." });
      return { ok: false, error: res.error };
    }
    const room = res.room;
    this.server.to(`room:${room.code}`).emit("room:update", room);
    this.server.to(`room:${room.code}`).emit("room:started", room);
    return { ok: true, room };
  }

  @SubscribeMessage("room:chat")
  handleChat(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { code?: string; text: string },
  ) {
    const code = body?.code || client.roomCode || "";
    const res = this.games.addChatMessage(code, client.playerId || `guest_${client.id}`, body?.text || "");
    if (res) {
      this.server.to(`room:${res.room.code}`).emit("room:chat", res.msg);
    }
  }

  @SubscribeMessage("room:state")
  handleState(
    @ConnectedSocket() client: GameSocket,
    @MessageBody()
    body: {
      code?: string;
      state?: Record<string, unknown>;
      turnSeat?: number;
      status?: "WAITING" | "PLAYING" | "FINISHED";
      winnerText?: string | null;
      scoresByUserId?: Record<string, number>;
    },
  ) {
    const code = body?.code || client.roomCode || "";
    const room = this.games.updateRoomState(
      code,
      {
        state: body?.state,
        turnSeat: body?.turnSeat,
        status: body?.status,
        winnerText: body?.winnerText,
        scoresByUserId: body?.scoresByUserId,
      },
      client.playerId || `guest_${client.id}`,
    );
    if (room) {
      this.server.to(`room:${room.code}`).emit("room:update", room);
    }
  }

  @SubscribeMessage("room:score")
  handleScore(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { code?: string; score: number },
  ) {
    const code = body?.code || client.roomCode || "";
    const room = this.games.updatePlayerScore(
      code,
      client.playerId || `guest_${client.id}`,
      Number(body?.score) || 0,
    );
    if (room) {
      this.server.to(`room:${room.code}`).emit("room:update", room);
    }
  }

  @SubscribeMessage("room:action")
  handleAction(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { code?: string; action: Record<string, unknown> },
  ) {
    const code = body?.code || client.roomCode || "";
    if (!code) return;
    client.to(`room:${code.toUpperCase()}`).emit("room:action", {
      fromUserId: client.playerId,
      fromName: client.playerDisplayName,
      action: body?.action ?? {},
    });
  }
}
