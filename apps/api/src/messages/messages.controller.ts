import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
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

  @Get("conversations")
  @ApiBearerAuth()
  listConversations(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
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
    return this.messages.listMessages(userId, conversationId, cursor, limit ? Number(limit) : 20);
  }

  @Post("conversations/:id/messages")
  @ApiBearerAuth()
  async sendMessage(@CurrentUser("id") userId: string, @Param("id") conversationId: string, @Body() body: unknown) {
    const message = await this.messages.sendMessage(userId, conversationId, body);
    await this.gateway.broadcastNewMessage(conversationId, message);
    return message;
  }

  @Post("conversations/:id/read")
  @ApiBearerAuth()
  markRead(@CurrentUser("id") userId: string, @Param("id") conversationId: string) {
    return this.messages.markRead(userId, conversationId);
  }
}