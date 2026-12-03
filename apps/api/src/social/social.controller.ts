import { Body, Controller, Delete, Get, Header, Ip, Param, Patch, Post, Query, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Public } from "../common/decorators/public.decorator";
import { SocialService } from "./social.service";

@ApiTags("posts & communities")
@Controller()
export class SocialController {
  constructor(private readonly social: SocialService) {}

  /* -------------------------------------------------------------------------
   * INDEPENDENT POSTS & ARTICLES (/api/v1/posts)
   * ----------------------------------------------------------------------- */

  @Get("posts")
  @Public()
  @Header("Cache-Control", "private, no-store")
  listPosts(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("filter") filter?: string,
    @Query("category") category?: string,
    @Query("topic") topic?: string,
    @Query("authorId") authorId?: string,
    @Query("q") q?: string,
  ) {
    return this.social.listIndependentPosts({
      viewerId,
      filter,
      category,
      topic,
      authorId,
      q,
    });
  }

  @Get("posts/video-picker")
  @Public()
  videoPicker(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("scope") scope?: string,
    @Query("q") q?: string,
  ) {
    return this.social.videoPicker({
      scope,
      q,
      userId: viewerId,
    });
  }

  @Get("posts/studio-summary")
  studioSummary(@CurrentUser("id") userId: string) {
    return this.social.getStudioPostsSummary(userId);
  }

  @Get("posts/:id")
  @Public()
  @Header("Cache-Control", "private, no-store")
  getPost(
    @Param("id") id: string,
    @CurrentUser("id") viewerId: string | undefined,
  ) {
    return this.social.getPostById(id, viewerId);
  }

  @Post("posts")
  createPost(@CurrentUser("id") userId: string, @Body() body: any) {
    return this.social.createPost(userId, { ...body, communityId: null });
  }

  @Patch("posts/:id")
  updatePost(
    @Param("id") id: string,
    @CurrentUser("id") actorId: string,
    @Body() body: any,
  ) {
    return this.social.updatePost(id, body, actorId);
  }

  @Post("posts/:id/archive")
  archivePost(
    @Param("id") id: string,
    @CurrentUser("id") actorId: string,
  ) {
    return this.social.archivePost(id, actorId);
  }

  @Post("posts/:id/restore")
  restorePost(
    @Param("id") id: string,
    @CurrentUser("id") actorId: string,
  ) {
    return this.social.restorePost(id, actorId);
  }

  @Patch("posts/:id/comments-toggle")
  togglePostComments(
    @Param("id") id: string,
    @CurrentUser("id") actorId: string,
    @Body() body: { disabled: boolean },
  ) {
    return this.social.togglePostComments(id, actorId, Boolean(body?.disabled));
  }

  @Delete("posts/:id")
  deletePost(
    @Param("id") id: string,
    @CurrentUser("id") actorId: string,
  ) {
    return this.social.deletePost(id, actorId);
  }

  @Post("posts/:id/view")
  @Public()
  recordView(@Param("id") id: string, @Body() body: { readSeconds?: number; completed?: boolean }) {
    return this.social.recordPostView(id, body?.readSeconds, body?.completed);
  }

  @Post("posts/:id/like")
  toggleLike(@Param("id") id: string, @CurrentUser("id") userId: string) {
    return this.social.togglePostLike(id, userId);
  }

  @Post("posts/:id/save")
  toggleSave(@Param("id") id: string, @CurrentUser("id") userId: string) {
    return this.social.togglePostSave(id, userId);
  }

  @Post("posts/:id/share")
  @Public()
  recordShare(@Param("id") id: string) {
    return this.social.recordPostShare(id);
  }

  @Post("posts/:id/attachments/:attachmentId/download")
  @Public()
  recordAttachmentDownload(
    @Param("id") id: string,
    @Param("attachmentId") attachmentId: string,
    @CurrentUser("id") userId: string | undefined,
    @Ip() ip: string,
    @Req() req: Request,
  ) {
    return this.social.recordAttachmentDownload(id, attachmentId, {
      userId,
      ip,
      userAgent: req.get("user-agent"),
    });
  }

  @Get("posts/:id/comments")
  @Public()
  listComments(
    @Param("id") id: string,
    @CurrentUser("id") viewerId: string | undefined,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
    @Query("sort") sort?: "newest" | "top",
  ) {
    return this.social.listPostComments(id, {
      viewerId,
      cursor,
      limit: limit ? Number(limit) : 20,
      sort: sort || "newest",
    });
  }

  @Post("posts/:id/comments")
  addComment(
    @Param("id") id: string,
    @CurrentUser("id") userId: string,
    @Body() body: { body?: string; parentId?: string | null },
  ) {
    return this.social.addPostComment(id, userId, body);
  }

  @Patch("posts/:id/comments/:commentId")
  editComment(
    @Param("id") postId: string,
    @Param("commentId") commentId: string,
    @CurrentUser("id") actorId: string,
    @Body() body: { body?: string },
  ) {
    return this.social.editPostComment(postId, commentId, actorId, body?.body || "");
  }

  @Delete("posts/:id/comments/:commentId")
  deleteComment(
    @Param("id") postId: string,
    @Param("commentId") commentId: string,
    @CurrentUser("id") actorId: string,
  ) {
    return this.social.deletePostComment(postId, commentId, actorId);
  }

  @Post("posts/:id/comments/:commentId/like")
  likeComment(
    @Param("id") postId: string,
    @Param("commentId") commentId: string,
    @CurrentUser("id") userId: string,
  ) {
    return this.social.togglePostCommentLike(postId, commentId, userId);
  }

  /* -------------------------------------------------------------------------
   * COMMUNITIES (/api/v1/communities)
   * ----------------------------------------------------------------------- */

  @Get("communities/:id/avatar")
  @Public()
  communityAvatar(@Param("id") id: string, @Res() res: Response) {
    return this.social.streamCommunityImage(id, "avatar", res);
  }

  @Get("communities/:id/banner")
  @Public()
  communityBanner(@Param("id") id: string, @Res() res: Response) {
    return this.social.streamCommunityImage(id, "banner", res);
  }

  @Get("communities")
  @Public()
  listCommunities(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("q") q?: string,
  ) {
    return this.social.listCommunities(viewerId, { q });
  }

  @Get("communities/admin/all")
  listAllCommunitiesForOfficers(@CurrentUser("id") viewerId: string) {
    return this.social.listCommunities(viewerId, { includeAll: true });
  }

  @Post("communities")
  createCommunity(@CurrentUser("id") userId: string, @Body() body: any) {
    return this.social.createCommunity(userId, body);
  }

  @Patch("communities/:id")
  updateCommunity(
    @Param("id") id: string,
    @CurrentUser("id") userId: string,
    @Body() body: any,
  ) {
    return this.social.updateCommunity(id, userId, body);
  }

  @Delete("communities/:id")
  deleteCommunity(
    @Param("id") id: string,
    @CurrentUser("id") userId: string,
  ) {
    return this.social.deleteCommunity(id, userId);
  }

  @Patch("communities/:id/approval")
  setCommunityApproval(
    @Param("id") id: string,
    @CurrentUser("id") userId: string,
    @Body() body: { status?: string },
  ) {
    return this.social.setCommunityApproval(
      id,
      userId,
      body?.status || "APPROVED",
    );
  }

  @Post("communities/:id/join")
  toggleJoin(
    @Param("id") id: string,
    @CurrentUser("id") userId: string,
    @Body() body: { rulesAccepted?: boolean },
  ) {
    return this.social.toggleJoinCommunity(id, userId, {
      rulesAccepted: body?.rulesAccepted,
    });
  }

  @Get("communities/:id/members")
  listMembers(
    @Param("id") id: string,
    @CurrentUser("id") userId: string | undefined,
  ) {
    return this.social.listCommunityMembersForModerator(id, userId);
  }

  @Patch("communities/:id/members/:targetUserId")
  manageMember(
    @Param("id") id: string,
    @Param("targetUserId") targetUserId: string,
    @CurrentUser("id") userId: string,
    @Body() body: { action?: string },
  ) {
    return this.social.manageCommunityMember(
      id,
      userId,
      targetUserId,
      body?.action || "",
    );
  }

  @Get("communities/:id/analytics")
  communityAnalytics(
    @Param("id") id: string,
    @CurrentUser("id") userId: string | undefined,
  ) {
    return this.social.getCommunityAnalyticsForModerator(id, userId);
  }

  @Get("communities/:id/posts")
  @Public()
  @Header("Cache-Control", "private, no-store")
  listCommunityPosts(
    @Param("id") id: string,
    @CurrentUser("id") viewerId: string | undefined,
    @Query("sort") sort?: "latest" | "top",
  ) {
    return this.social.listCommunityPosts(id, viewerId, sort || "latest");
  }

  @Get("communities/:id/feed")
  @Public()
  @Header("Cache-Control", "private, no-store")
  getCommunityFeed(
    @Param("id") id: string,
    @CurrentUser("id") viewerId: string | undefined,
    @Query("sort") sort?: "latest" | "top",
  ) {
    return this.social.listCommunityPosts(id, viewerId, sort || "latest");
  }

  @Post("communities/:id/posts")
  createCommunityPost(
    @Param("id") communityId: string,
    @CurrentUser("id") userId: string,
    @Body() body: any,
  ) {
    return this.social.createCommunityPostWithApproval(communityId, userId, body);
  }

  @Patch("communities/:id/posts/:postId/moderate")
  moderatePost(
    @Param("id") communityId: string,
    @Param("postId") postId: string,
    @CurrentUser("id") userId: string,
    @Body() body: { action?: string },
  ) {
    return this.social.moderateCommunityPost(
      communityId,
      postId,
      userId,
      body?.action || "",
    );
  }

  @Post("communities/:id/posts/:postId/collab")
  contributeCollab(
    @Param("id") communityId: string,
    @Param("postId") postId: string,
    @CurrentUser("id") userId: string,
    @Body() body: { role?: string; content?: string; videoUrl?: string },
  ) {
    return this.social.contributeToCollab(communityId, postId, userId, body);
  }

  @Get("communities/:id/chat")
  @Public()
  listChat(@Param("id") communityId: string) {
    return this.social.listCommunityChat(communityId);
  }

  @Post("communities/:id/chat")
  postChat(
    @Param("id") communityId: string,
    @CurrentUser("id") userId: string,
    @Body() body: { body?: string; topicTag?: string },
  ) {
    return this.social.postCommunityChat(communityId, userId, body);
  }

  /* -------------------------------------------------------------------------
   * REAL OUTBOUND LINK TRACKING & STUDIO LINK/VIDEO/POST ANALYTICS
   * ----------------------------------------------------------------------- */

  @Post("analytics/link-click")
  @Public()
  recordLinkClick(@CurrentUser("id") viewerId: string | undefined, @Body() body: any) {
    return this.social.recordOutboundLinkClick(viewerId, body);
  }

  @Get("studio/link-analytics")
  studioLinkAnalytics(@CurrentUser("id") userId: string) {
    return this.social.getStudioLinkAnalytics(userId);
  }
}
