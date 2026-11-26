import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Permissions } from "../common/decorators";
import { P } from "../policy/permissions";
import { StudioService } from "./studio.service";

@ApiTags("studio")
@Controller("studio")
export class StudioController {
  constructor(private readonly studio: StudioService) {}

  @Get("dashboard")
  @Permissions(P.STUDIO_VIEW)
  @ApiBearerAuth()
  dashboard(@CurrentUser("id") userId: string, @Query("days") days?: string) {
    return this.studio.dashboard(userId, days ? Number(days) : 28);
  }

  @Get("analytics/:videoId")
  @Permissions(P.STUDIO_ANALYTICS)
  @ApiBearerAuth()
  videoAnalytics(
    @CurrentUser("id") userId: string,
    @Param("videoId") videoId: string,
    @Query("days") days?: string,
  ) {
    return this.studio.videoAnalytics(userId, videoId, days ? Number(days) : 28);
  }

  @Post("analytics/reset")
  @Permissions(P.STUDIO_VIEW)
  @ApiBearerAuth()
  resetTrafficStats(@CurrentUser("id") userId: string, @Body() body?: { videoId?: string }) {
    return this.studio.resetTrafficStats(userId, body?.videoId);
  }

  @Get("content")
  @Permissions(P.CONTENT_BULK_MANAGE)
  @ApiBearerAuth()
  contentManager(@CurrentUser("id") userId: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.studio.contentManager(userId, cursor, limit ? Number(limit) : 20);
  }

  @Post("content/bulk")
  @Permissions(P.CONTENT_BULK_MANAGE)
  @ApiBearerAuth()
  bulkOperation(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.studio.bulkOperation(userId, body);
  }

  @Get("comments")
  @Permissions(P.STUDIO_VIEW)
  @ApiBearerAuth()
  commentsManager(
    @CurrentUser("id") userId: string,
    @Query("videoId") videoId?: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    return this.studio.commentsManager(userId, videoId, cursor, limit ? Number(limit) : 20);
  }

  @Get("copyright")
  @Permissions(P.COPYRIGHT_DASHBOARD)
  @ApiBearerAuth()
  copyrightDashboard(@CurrentUser("id") userId: string) {
    return this.studio.copyrightDashboard(userId);
  }
}