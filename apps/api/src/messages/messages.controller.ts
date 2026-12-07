import { Body, Controller, Delete, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../common/decorators";
import { MessagesGateway } from "./messages.gateway";
import { MessagesService } from "./messages.service";

@ApiTags("messages")
@Controller("messages")
export class MessagesController {
  constructor(
    private readonly messages: MessagesService,
    private readonly gateway: MessagesGateway,
  ) {}

  @Get("contacts")
  @ApiBearerAuth()
  listContacts(@CurrentUser("id") userId: string, @Query("q") q?: string) {
    return this.messages.listContacts(userId, q);
  }

  @Get("unread-count")
  @ApiBearerAuth()
  unreadCount(@CurrentUser("id") userId: string) {
    return this.messages.getTotalUnreadCount(userId);
  }

  @Post("media")
  @ApiBearerAuth()
  uploadMedia(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.messages.uploadChatMedia(userId, body);
  }

  @Get("quick-share")
  @ApiBearerAuth()
  quickShare(@Query("q") q?: string) {
    return this.messages.quickShareCatalog(q);
  }

  @Get("conversations")
  @ApiBearerAuth()
  listConversations(
    @CurrentUser("id") userId: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    return this.messages.listConversations(userId, cursor, limit ? Number(limit) : 20);
  }

  @Post("conversations")
  @ApiBearerAuth()
  createConversation(@CurrentUser("id") userId: string, @Body() body: { otherUserId: string }) {
    return this.messages.getOrCreateDirectConversation(userId, body.otherUserId);
  }

  @Get("conversations/:id/messages")
  @ApiBearerAuth()
  listMessages(
    @CurrentUser("id") userId: string,
    @Param("id") conversationId: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    return this.messages.listMessages(userId, conversationId, cursor, limit ? Number(limit) : 30);
  }

  @Post("conversations/:id/messages")
  @ApiBearerAuth()
  async sendMessage(
    @CurrentUser("id") userId: string,
    @Param("id") conversationId: string,
    @Body() body: unknown,
  ) {
    const message = await this.messages.sendMessage(userId, conversationId, body);
    await this.gateway.broadcastNewMessage(conversationId, message);
    return message;
  }

  @Post("conversations/:id/messages/:messageId/reactions")
  @ApiBearerAuth()
  async toggleReaction(
    @CurrentUser("id") userId: string,
    @Param("id") conversationId: string,
    @Param("messageId") messageId: string,
    @Body() body: unknown,
  ) {
    const result = await this.messages.toggleReaction(userId, conversationId, messageId, body);
    await this.gateway.broadcastReaction(conversationId, result);
    return result;
  }

  @Delete("conversations/:id/messages/:messageId")
  @ApiBearerAuth()
  async deleteMessage(
    @CurrentUser("id") userId: string,
    @Param("id") conversationId: string,
    @Param("messageId") messageId: string,
  ) {
    const result = await this.messages.deleteMessage(userId, conversationId, messageId);
    await this.gateway.broadcastDeleted(conversationId, result);
    return result;
  }

  @Post("conversations/:id/read")
  @ApiBearerAuth()
  async markRead(@CurrentUser("id") userId: string, @Param("id") conversationId: string) {
    const result = await this.messages.markRead(userId, conversationId);
    await this.gateway.broadcastRead(conversationId, userId);
    return result;
  }
}
