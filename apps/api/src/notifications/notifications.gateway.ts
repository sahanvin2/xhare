import { Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";

/**
 * Socket.IO gateway that pushes notifications to connected users. Clients
 * connect with their access token and are joined to a per-user room that the
 * API emits realtime notification events to.
 */
@WebSocketGateway({ namespace: "/notifications", cors: { origin: "*" } })
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(NotificationsGateway.name);

  constructor(private readonly jwt: JwtService) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = extractToken(client);
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      (client as Socket & { userId?: string }).userId = payload.sub;
      client.join(`user:${payload.sub}`);
    } catch {
      this.logger.warn("Rejecting unauthenticated notification socket.");
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const userId = (client as Socket & { userId?: string }).userId;
    if (userId) client.leave(`user:${userId}`);
  }

  /** Push a notification payload to a user's connected sockets. */
  pushToUser(userId: string, payload: Record<string, unknown>): void {
    this.server.to(`user:${userId}`).emit("notification:new", payload);
  }
}

function extractToken(client: Socket): string {
  const auth = client.handshake.auth?.token as string | undefined;
  if (auth) return auth;
  const cookies = (client.handshake.headers.cookie ?? "").split(";").map((c) => c.trim());
  const access = cookies.find((c) => c.startsWith("access_token="));
  return access ? access.slice("access_token=".length) : "";
}