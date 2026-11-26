import { Controller, Delete, Get, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions } from "../common/decorators";
import { P } from "../policy/permissions";
import { FollowsService } from "./follows.service";

@ApiTags("follows")
@Controller("follows")
export class FollowsController {
  constructor(private readonly follows: FollowsService) {}

  @Post(":targetId")
  @Permissions(P.FOLLOW_CREATE)
  @ApiBearerAuth()
  follow(@CurrentUser("id") userId: string, @Param("targetId") targetId: string) {
    return this.follows.follow(userId, targetId);
  }

  @Delete(":targetId")
  @ApiBearerAuth()
  unfollow(@CurrentUser("id") userId: string, @Param("targetId") targetId: string) {
    return this.follows.unfollow(userId, targetId);
  }

  @Get(":userId/followers")
  @ApiBearerAuth()
  followers(@Param("userId") userId: string) {
    return this.follows.followers(userId);
  }

  @Get(":userId/following")
  @ApiBearerAuth()
  following(@Param("userId") userId: string) {
    return this.follows.following(userId);
  }

  @Delete("me/followers/:followerId")
  @ApiBearerAuth()
  removeFollower(@CurrentUser("id") userId: string, @Param("followerId") followerId: string) {
    return this.follows.removeFollower(userId, followerId);
  }
}