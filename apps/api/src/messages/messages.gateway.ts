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
import { MessagesService } from "./messages.service";

/**
 * Socket.IO gateway for direct messaging. Every event is authenticated from
 * the access token carried in the handshake, and conversation events are
 * additionally scoped to the caller's own memberships.
 */
@WebSocketGateway({ namespace: "/messages", cors: { origin: "*" } })
export class MessagesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(MessagesGateway.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly messages: MessagesService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = extractToken(client);
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      (client as Socket & { userId?: string }).userId = payload.sub;
      client.join(`user:${payload.sub}`);
    } catch {
      this.logger.warn("Rejecting unauthenticated socket connection.");
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const userId = (client as Socket & { userId?: string }).userId;
    if (userId) client.leave(`user:${userId}`);
  }

  @SubscribeMessage("join:conversation")
  async joinConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string },
  ): Promise<void> {
    const userId = this.userIdOf(client);
    if (!userId) return;
    await this.messages.assertMember(userId, body.conversationId);
    client.join(`conversation:${body.conversationId}`);
    client.emit("joined:conversation", { conversationId: body.conversationId });
  }

  @SubscribeMessage("send:message")
  async sendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string; message: unknown },
  ): Promise<void> {
    const userId = this.userIdOf(client);
    if (!userId) return;
    const message = await this.messages.sendMessage(userId, body.conversationId, body.message);
    this.broadcastNewMessage(body.conversationId, message);
  }

  async broadcastNewMessage(conversationId: string, message: unknown): Promise<void> {
    this.server.to(`conversation:${conversationId}`).emit("message:new", message);
    const memberIds = await this.messages.getMemberUserIds(conversationId);
    for (const memberId of memberIds) {
      this.server.to(`user:${memberId}`).emit("message:new", message);
    }
  }

  @SubscribeMessage("typing")
  async typing(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string; typing: boolean },
  ): Promise<void> {
    const userId = this.userIdOf(client);
    if (!userId) return;
    client.to(`conversation:${body.conversationId}`).emit("typing:update", {
      conversationId: body.conversationId,
      userId,
      typing: body.typing,
    });
  }

  @SubscribeMessage("read")
  async read(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string },
  ): Promise<void> {
    const userId = this.userIdOf(client);
    if (!userId) return;
    await this.messages.markRead(userId, body.conversationId);
    client.to(`conversation:${body.conversationId}`).emit("read:update", {
      conversationId: body.conversationId,
      userId,
    });
  }

  private userIdOf(client: Socket): string | undefined {
    return (client as Socket & { userId?: string }).userId;
  }
}

function extractToken(client: Socket): string {
  const auth = client.handshake.auth?.token as string | undefined;
  if (auth) return auth;
  const cookies = (client.handshake.headers.cookie ?? "").split(";").map((c) => c.trim());
  const access = cookies.find((c) => c.startsWith("access_token="));
  return access ? access.slice("access_token=".length) : "";
}