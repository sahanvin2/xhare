import { Body, Controller, Delete, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions, Public } from "../common/decorators";
import { P } from "../policy/permissions";
import { CommentsService } from "./comments.service";

@ApiTags("comments")
@Controller("comments")
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Public()
  @Get()
  list(
    @Query("videoId") videoId: string,
    @Query("parentId") parentId?: string,
    @Query("cursor") cursor?: string,
    @Query("sort") sort?: string,
    @Query("limit") limit?: string,
    @CurrentUser("id") viewerId?: string,
  ) {
    return this.comments.list(videoId, {
      parentId,
      cursor,
      sort,
      limit: limit ? Number(limit) : 50,
      viewerId,
    });
  }

  @Post()
  @Permissions(P.COMMENT_CREATE)
  @ApiBearerAuth()
  create(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.comments.create(userId, body);
  }

  @Post(":id/pin")
  @Permissions(P.COMMENT_PIN)
  @ApiBearerAuth()
  pin(@CurrentUser("id") userId: string, @Param("id") commentId: string) {
    return this.comments.pin(userId, commentId);
  }

  @Post(":id/like")
  @ApiBearerAuth()
  like(@CurrentUser("id") userId: string, @Param("id") commentId: string) {
    return this.comments.like(userId, commentId);
  }

  @Delete(":id")
  @ApiBearerAuth()
  delete(@CurrentUser("id") userId: string, @Param("id") commentId: string, @CurrentUser() user: { roles: string[] }) {
    const canModerate = user.roles.some(
      (r) =>
        r === "COMMUNITY_MODERATOR" ||
        r === "SENIOR_MODERATOR" ||
        r === "ADMIN" ||
        r === "SUPER_ADMIN",
    );
    return this.comments.delete(userId, commentId, canModerate);
  }

  @Public()
  @Get(":id/replies")
  replies(
    @Param("id") commentId: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
    @CurrentUser("id") viewerId?: string,
  ) {
    return this.comments.replies(commentId, {
      cursor,
      limit: limit ? Number(limit) : 50,
      viewerId,
    });
  }
}
