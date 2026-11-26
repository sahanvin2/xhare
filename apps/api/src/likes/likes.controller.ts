import { Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions } from "../common/decorators";
import { P } from "../policy/permissions";
import { LikesService } from "./likes.service";

@ApiTags("likes")
@Controller("likes")
export class LikesController {
  constructor(private readonly likes: LikesService) {}

  @Post(":videoId")
  @Permissions(P.LIKE_CREATE)
  @ApiBearerAuth()
  toggle(@CurrentUser("id") userId: string, @Param("videoId") videoId: string) {
    return this.likes.toggle(userId, videoId);
  }

  @Get()
  @ApiBearerAuth()
  list(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.likes.list(userId, cursor, limit ? Number(limit) : 20);
  }
}