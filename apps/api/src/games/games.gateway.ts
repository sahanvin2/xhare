import { Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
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
}

@WebSocketGateway({ namespace: "/games", cors: { origin: "*" } })
export class GamesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(GamesGateway.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly games: GamesService,
  ) {}

  async handleConnection(client: GameSocket): Promise<void> {
    const token =
      (client.handshake.auth?.token as string | undefined) ||
      (client.handshake.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "");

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
          return;
        }
      } catch {
        // Fall through to guest profile cleanly so casual guests can also play!
      }
    }

    const guestName = ((client.handshake.auth?.displayName as string) || "").trim().slice(0, 32);
    const shortId = client.id.slice(0, 5).toLowerCase();
    client.playerId = `guest_${client.id}`;
    client.playerUsername = guestName
      ? guestName.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 18) || `guest_${shortId}`
      : `guest_${shortId}`;
    client.playerDisplayName = guestName || `Player ${shortId.toUpperCase()}`;
    client.playerAvatar = "";
  }

  handleDisconnect(client: GameSocket): void {
    const affected = this.games.removeSocket(client.id);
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
    };
  }

  @SubscribeMessage("room:create")
  handleCreate(
    @ConnectedSocket() client: GameSocket,
    @MessageBody()
    body: { gameId: string; mode?: "1v1" | "2v2" | "party"; isPublic?: boolean; displayName?: string },
  ) {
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

  @SubscribeMessage("room:quickmatch")
  handleQuickMatch(
    @ConnectedSocket() client: GameSocket,
    @MessageBody() body: { gameId: string; mode?: "1v1" | "2v2" | "party"; displayName?: string },
  ) {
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
    const affected = this.games.removeSocket(client.id);
    if (client.roomCode) {
      client.leave(`room:${client.roomCode}`);
      client.roomCode = undefined;
    }
    for (const { code, room } of affected) {
      this.server.to(`room:${code}`).emit("room:update", room);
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
    const code = body?.code || client.roomCode || "";
    const room = this.games.startMatch(code, body?.initialState);
    if (room) {
      this.server.to(`room:${room.code}`).emit("room:update", room);
      this.server.to(`room:${room.code}`).emit("room:started", room);
    }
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
    const room = this.games.updateRoomState(code, {
      state: body?.state,
      turnSeat: body?.turnSeat,
      status: body?.status,
      winnerText: body?.winnerText,
      scoresByUserId: body?.scoresByUserId,
    });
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
