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
 * scoped strictly to the caller's own memberships.
 *
 * Uses multi-room `.to([...])` so sockets joined to both `conversation:<id>` and
 * `user:<id>` receive every real-time event (messages, reactions, unsend) once.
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
    if (!userId || !body?.conversationId) return;
    await this.messages.assertMember(userId, body.conversationId);
    client.join(`conversation:${body.conversationId}`);
    client.emit("joined:conversation", { conversationId: body.conversationId });
  }

  @SubscribeMessage("leave:conversation")
  leaveConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string },
  ): void {
    if (!body?.conversationId) return;
    client.leave(`conversation:${body.conversationId}`);
  }

  @SubscribeMessage("send:message")
  async sendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string; message: unknown },
  ): Promise<void> {
    const userId = this.userIdOf(client);
    if (!userId || !body?.conversationId) return;
    const message = await this.messages.sendMessage(userId, body.conversationId, body.message);
    await this.broadcastNewMessage(body.conversationId, message);
  }

  @SubscribeMessage("react:message")
  async reactMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string; messageId: string; emoji: string },
  ): Promise<void> {
    const userId = this.userIdOf(client);
    if (!userId || !body?.conversationId || !body?.messageId || !body?.emoji) return;
    const result = await this.messages.toggleReaction(userId, body.conversationId, body.messageId, {
      emoji: body.emoji,
    });
    await this.broadcastReaction(body.conversationId, result);
  }

  private async broadcastToConversation(
    conversationId: string,
    event: string,
    payload: unknown,
  ): Promise<void> {
    const memberIds = await this.messages.getMemberUserIds(conversationId);
    const rooms = [
      `conversation:${conversationId}`,
      ...memberIds.map((memberId) => `user:${memberId}`),
    ];
    this.server.to(rooms).emit(event, payload);
  }

  async broadcastNewMessage(conversationId: string, message: unknown): Promise<void> {
    await this.broadcastToConversation(conversationId, "message:new", message);
  }

  async broadcastReaction(conversationId: string, payload: unknown): Promise<void> {
    await this.broadcastToConversation(conversationId, "message:reaction", payload);
  }

  async broadcastDeleted(conversationId: string, payload: unknown): Promise<void> {
    await this.broadcastToConversation(conversationId, "message:deleted", payload);
  }

  async broadcastRead(conversationId: string, userId: string): Promise<void> {
    const rooms = [`conversation:${conversationId}`, `user:${userId}`];
    this.server.to(rooms).emit("read:update", {
      conversationId,
      userId,
    });
  }

  @SubscribeMessage("typing")
  async typing(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string; typing: boolean },
  ): Promise<void> {
    const userId = this.userIdOf(client);
    if (!userId || !body?.conversationId) return;
    try {
      await this.messages.assertMember(userId, body.conversationId);
    } catch {
      return;
    }
    client.to(`conversation:${body.conversationId}`).emit("typing:update", {
      conversationId: body.conversationId,
      userId,
      typing: Boolean(body.typing),
    });
  }

  @SubscribeMessage("read")
  async read(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { conversationId: string },
  ): Promise<void> {
    const userId = this.userIdOf(client);
    if (!userId || !body?.conversationId) return;
    await this.messages.markRead(userId, body.conversationId);
    await this.broadcastRead(body.conversationId, userId);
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
