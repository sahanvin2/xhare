import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Public } from "../common/decorators";
import { PrismaService } from "../prisma/prisma.service";
import { ContentClassificationService } from "./content-classification.service";
import { DiscoveryEngineService } from "./discovery-engine.service";
import { feedbackSchema, updatePreferencesSchema } from "./discovery.types";
import { EventIngestionService } from "./event-ingestion.service";
import { TaxonomyService } from "./taxonomy.service";
import { UserInterestService } from "./user-interest.service";

@ApiTags("discovery")
@Controller()
export class DiscoveryController {
  constructor(
    private readonly engine: DiscoveryEngineService,
    private readonly taxonomy: TaxonomyService,
    private readonly classifier: ContentClassificationService,
    private readonly events: EventIngestionService,
    private readonly interests: UserInterestService,
    private readonly prisma: PrismaService,
  ) {}

  private async assertOfficer(userId: string | undefined) {
    if (!userId) throw new ForbiddenException("Administrator authentication required.");
    const roles = await this.prisma.client.userRole.findMany({
      where: { userId, deletedAt: null },
      include: { role: { select: { key: true } } },
    });
    const allowed = roles.some((r) =>
      ["SUPER_ADMIN", "ADMIN", "SENIOR_MODERATOR"].includes(r.role.key),
    );
    if (!allowed) throw new ForbiddenException("Only platform administrators may manage discovery configuration.");
  }

  /* -------------------------------------------------------------------------
   * UNIFIED DISCOVERY FEEDS (/api/v1/feed/for-you, following-unified, explore-unified)
   * ----------------------------------------------------------------------- */

  @Public()
  @Get("feed/for-you")
  @Header("Cache-Control", "private, no-store")
  forYouUnified(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("format") format?: "all" | "video" | "article" | "community",
    @Query("topic") topic?: string,
    @Query("cursor") cursor?: string,
    @Query("requestId") requestId?: string,
    @Query("limit") limit?: string,
  ) {
    return this.engine.getUnifiedForYou({
      viewerId,
      format: format || "all",
      topic,
      cursor,
      requestId,
      limit: limit ? Number(limit) : 12,
    });
  }

  @Public()
  @Get("feed/following-unified")
  @Header("Cache-Control", "private, no-store")
  followingUnified(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("format") format?: "all" | "video" | "article",
    @Query("mode") mode?: "chronological" | "relevant",
    @Query("authorId") authorId?: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    return this.engine.getUnifiedFollowing({
      viewerId,
      format: format || "all",
      mode: mode || "chronological",
      authorId,
      cursor,
      limit: limit ? Number(limit) : 16,
    });
  }

  @Public()
  @Get("feed/explore-unified")
  @Header("Cache-Control", "private, no-store")
  exploreUnified(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("topic") topic?: string,
    @Query("language") language?: string,
    @Query("limit") limit?: string,
  ) {
    return this.engine.getUnifiedExplore({
      viewerId,
      topic,
      language,
      limit: limit ? Number(limit) : 12,
    });
  }

  /* -------------------------------------------------------------------------
   * EXTENSIBLE HIERARCHICAL TAXONOMY (/api/v1/topics)
   * ----------------------------------------------------------------------- */

  @Public()
  @Get("topics")
  getTopics(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("lang") lang?: string,
  ) {
    return this.taxonomy.getDynamicFilterTopics(viewerId, lang || "en");
  }

  @Public()
  @Get("topics/:slug/content")
  @Header("Cache-Control", "private, no-store")
  getTopicContent(
    @Param("slug") slug: string,
    @CurrentUser("id") viewerId: string | undefined,
    @Query("limit") limit?: string,
  ) {
    return this.engine.getTopicContent(slug, viewerId, limit ? Number(limit) : 24);
  }

  /* -------------------------------------------------------------------------
   * RECOMMENDATION EVENTS, FEEDBACK, PREFERENCES & EXPLANATIONS
   * ----------------------------------------------------------------------- */

  @Public()
  @Post("recommendations/events/batch")
  ingestEventsBatch(
    @CurrentUser("id") viewerId: string | undefined,
    @Body() body: unknown,
  ) {
    return this.events.ingestBatch(viewerId, body);
  }

  @Post("recommendations/feedback")
  @ApiBearerAuth()
  submitFeedback(@CurrentUser("id") viewerId: string, @Body() body: unknown) {
    const parsed = feedbackSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Invalid feedback payload.");
    return this.interests.recordFeedback(viewerId, parsed.data);
  }

  @Get("recommendations/preferences")
  @ApiBearerAuth()
  getPreferences(@CurrentUser("id") viewerId: string) {
    return this.interests.getPreferencesForUI(viewerId);
  }

  @Patch("recommendations/preferences")
  @ApiBearerAuth()
  updatePreferences(@CurrentUser("id") viewerId: string, @Body() body: unknown) {
    const parsed = updatePreferencesSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Invalid preferences payload.");
    return this.interests.updatePreferences(viewerId, parsed.data);
  }

  @Post("recommendations/reset")
  @ApiBearerAuth()
  resetPersonalization(@CurrentUser("id") viewerId: string) {
    return this.interests.resetPersonalization(viewerId);
  }

  @Public()
  @Get("recommendations/explanation")
  getExplanation(
    @CurrentUser("id") viewerId: string | undefined,
    @Query("contentKey") contentKey: string,
  ) {
    if (!contentKey) throw new BadRequestException("contentKey is required.");
    return this.engine.getExplanation(viewerId, contentKey);
  }

  /* -------------------------------------------------------------------------
   * CREATOR STUDIO DISCOVERY ANALYTICS (/api/v1/studio/discovery-analytics)
   * ----------------------------------------------------------------------- */

  @Get("studio/discovery-analytics")
  @ApiBearerAuth()
  studioDiscoveryAnalytics(@CurrentUser("id") creatorId: string) {
    return this.engine.getStudioDiscoveryAnalytics(creatorId);
  }

  /* -------------------------------------------------------------------------
   * ADMIN DISCOVERY ENGINE CONSOLE (/api/v1/admin/discovery/*)
   * ----------------------------------------------------------------------- */

  @Get("admin/discovery/overview")
  @ApiBearerAuth()
  async adminOverview(@CurrentUser("id") userId: string) {
    await this.assertOfficer(userId);
    return this.engine.getAdminOverview();
  }

  @Patch("admin/discovery/config")
  @ApiBearerAuth()
  async updateConfig(@CurrentUser("id") userId: string, @Body() body: unknown) {
    await this.assertOfficer(userId);
    return this.engine.updateRankingConfig(userId, body);
  }

  @Post("admin/discovery/config/rollback")
  @ApiBearerAuth()
  async rollbackConfig(@CurrentUser("id") userId: string, @Body() body: { version: number }) {
    await this.assertOfficer(userId);
    if (!body?.version || !Number.isInteger(Number(body.version))) {
      throw new BadRequestException("Valid version number is required.");
    }
    return this.engine.rollbackRankingConfig(Number(body.version), userId);
  }

  @Post("admin/discovery/reindex")
  @ApiBearerAuth()
  async triggerReindex(@CurrentUser("id") userId: string) {
    await this.assertOfficer(userId);
    await this.classifier.syncAllContent();
    return { ok: true, syncedAt: new Date().toISOString() };
  }

  @Post("admin/discovery/topics")
  @ApiBearerAuth()
  async createTopic(@CurrentUser("id") userId: string, @Body() body: any) {
    await this.assertOfficer(userId);
    return this.taxonomy.createTopic(body);
  }

  @Patch("admin/discovery/topics/:id")
  @ApiBearerAuth()
  async updateTopic(
    @CurrentUser("id") userId: string,
    @Param("id") topicId: string,
    @Body() body: any,
  ) {
    await this.assertOfficer(userId);
    return this.taxonomy.updateTopic(topicId, body);
  }

  @Post("admin/discovery/topics/merge")
  @ApiBearerAuth()
  async mergeTopics(
    @CurrentUser("id") userId: string,
    @Body() body: { sourceTopicId: string; targetTopicId: string },
  ) {
    await this.assertOfficer(userId);
    return this.taxonomy.mergeTopics(body?.sourceTopicId, body?.targetTopicId);
  }
}
