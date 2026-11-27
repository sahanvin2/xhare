import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions, Public } from "../common/decorators";
import type { AuthenticatedUser } from "../auth/auth.types";
import { FollowsService } from "../follows/follows.service";
import { P } from "../policy/permissions";
import { UsersService } from "./users.service";

@ApiTags("users")
@Controller("users")
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly follows: FollowsService,
  ) {}

  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Return the authenticated user's own account." })
  me(@CurrentUser("id") userId: string) {
    return this.users.me(userId);
  }

  @Patch("me")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Update the authenticated user's profile." })
  updateProfile(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.users.updateProfile(userId, body);
  }

  @Public()
  @Get("username-availability")
  @ApiOperation({ summary: "Check whether a username is available." })
  usernameAvailability(@Query("username") username: string) {
    return this.users.usernameAvailability(username);
  }

  @Post("block/:id")
  @ApiBearerAuth()
  block(@CurrentUser("id") userId: string, @Param("id") targetId: string, @Body() body?: { reason?: string }) {
    return this.users.block(userId, targetId, body?.reason);
  }

  @Delete("block/:id")
  @ApiBearerAuth()
  unblock(@CurrentUser("id") userId: string, @Param("id") targetId: string) {
    return this.users.unblock(userId, targetId);
  }

  @Post("mute/:id")
  @ApiBearerAuth()
  mute(@CurrentUser("id") userId: string, @Param("id") targetId: string) {
    return this.users.mute(userId, targetId);
  }

  @Delete("mute/:id")
  @ApiBearerAuth()
  unmute(@CurrentUser("id") userId: string, @Param("id") targetId: string) {
    return this.users.unmute(userId, targetId);
  }

  @Get("me/sessions")
  @ApiBearerAuth()
  sessions(@CurrentUser("id") userId: string) {
    return this.users.sessions(userId);
  }

  @Get("me/activity")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Return the user's complete personal activity log: watch history, reports, likes, saves, comments, game records, blocked users, and active sessions." })
  myActivity(@CurrentUser("id") userId: string) {
    return this.users.getMyActivity(userId);
  }

  @Post("me/history")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Record or update a video in the authenticated user's synced watch history." })
  recordWatchHistory(
    @CurrentUser("id") userId: string,
    @Body() body: { videoId: string; watchDurationMs?: number; progress?: number; completed?: boolean },
  ) {
    return this.users.recordWatchHistory(userId, body);
  }

  @Delete("me/history")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Clear all watch history for the authenticated user." })
  clearWatchHistory(@CurrentUser("id") userId: string) {
    return this.users.clearWatchHistory(userId);
  }

  @Delete("me/history/:videoId")
  @ApiBearerAuth()
  @ApiOperation({ summary: "Remove a single video from the authenticated user's watch history." })
  removeWatchHistoryItem(@CurrentUser("id") userId: string, @Param("videoId") videoId: string) {
    return this.users.removeWatchHistoryItem(userId, videoId);
  }

  @Delete("me/sessions")
  @ApiBearerAuth()
  revokeOtherSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.users.revokeOtherSessions(user.id, user.sessionId);
  }

  @Delete("me/sessions/:id")
  @ApiBearerAuth()
  revokeSession(@CurrentUser("id") userId: string, @Param("id") sessionId: string) {
    return this.users.revokeSession(userId, sessionId);
  }

  @Get("me/linked-accounts")
  @ApiBearerAuth()
  linkedAccounts(@CurrentUser("id") userId: string) {
    return this.users.linkedAccounts(userId);
  }

  @Post("me/linked-accounts")
  @ApiBearerAuth()
  linkAccount(
    @CurrentUser("id") userId: string,
    @Body() body: { provider: string; account: string },
  ) {
    return this.users.linkAccount(userId, body.provider, body.account);
  }

  @Delete("me/linked-accounts/:provider")
  @ApiBearerAuth()
  unlinkAccount(@CurrentUser("id") userId: string, @Param("provider") provider: string) {
    return this.users.unlinkAccount(userId, provider);
  }

  @Post("me/delete-account")
  @ApiBearerAuth()
  deleteAccount(@CurrentUser("id") userId: string, @Body() body: { reason?: string }) {
    return this.users.deleteAccount(userId, body?.reason);
  }

  @Post(":id/follow")
  @Permissions(P.FOLLOW_CREATE)
  @ApiBearerAuth()
  followUser(@CurrentUser("id") userId: string, @Param("id") targetId: string) {
    return this.follows.follow(userId, targetId);
  }

  @Delete(":id/follow")
  @ApiBearerAuth()
  unfollowUser(@CurrentUser("id") userId: string, @Param("id") targetId: string) {
    return this.follows.unfollow(userId, targetId);
  }

  @Public()
  @Get(":id")
  @ApiOperation({ summary: "Return a public profile." })
  publicProfile(@Param("id") identifier: string, @CurrentUser("id") viewerId?: string) {
    return this.users.publicProfile(identifier, viewerId);
  }
}