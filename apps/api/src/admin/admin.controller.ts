import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { RoleKey } from "@xhare/config";
import { Audit, CurrentUser, Permissions, Roles } from "../common/decorators";
import { P } from "../policy/permissions";
import { AdminService } from "./admin.service";

const STAFF_ROLES: RoleKey[] = [
  RoleKey.SUPER_ADMIN,
  RoleKey.ADMIN,
  RoleKey.SENIOR_MODERATOR,
  RoleKey.COMMUNITY_MODERATOR,
  RoleKey.COPYRIGHT_AGENT,
  RoleKey.SUPPORT_AGENT,
  RoleKey.LIVE_MODERATOR,
];

@ApiTags("admin")
@Roles(...STAFF_ROLES)
@Controller("admin")
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  // Comprehensive analytics & real-time telemetry
  @Get("analytics/comprehensive")
  @ApiBearerAuth()
  comprehensiveOverview() {
    return this.admin.comprehensiveOverview();
  }

  @Get("telemetry/visitors")
  @ApiBearerAuth()
  liveVisitors() {
    return this.admin.getLiveVisitors();
  }

  // Videos moderation & metrics
  @Get("videos")
  @ApiBearerAuth()
  listVideos(@Query("q") q?: string, @Query("status") status?: string) {
    return this.admin.listVideos(q, status);
  }

  @Post("videos/sync-b2")
  @Audit("video:sync-b2")
  @ApiBearerAuth()
  syncB2Videos() {
    return this.admin.syncMissingB2Videos();
  }

  @Patch("videos/:id/status")
  @Audit("video:status:update")
  @ApiBearerAuth()
  updateVideoStatus(
    @CurrentUser("id") moderatorId: string,
    @Param("id") id: string,
    @Body() body: unknown,
  ) {
    return this.admin.updateVideoStatus(moderatorId, id, body);
  }

  // Finance, PayHere orders & Transactional Email Logs
  @Get("finance")
  @ApiBearerAuth()
  financeOverview() {
    return this.admin.financeOverview();
  }

  @Get("emails")
  @ApiBearerAuth()
  listEmails() {
    return this.admin.listEmailLogs();
  }

  @Post("emails/test")
  @Audit("email:test")
  @ApiBearerAuth()
  sendTestEmail(@Body() body: { toEmail: string; template?: "WELCOME" | "INVOICE" }) {
    return this.admin.sendTestEmail(body.toEmail, body.template);
  }

  // Moderation & Governance queues
  @Get("moderation/reports")
  @ApiBearerAuth()
  moderationQueue(@Query("status") status?: string, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.admin.moderationQueue(status, cursor, limit ? Number(limit) : 50);
  }

  @Post("moderation/reports/:id/resolve")
  @Audit("report:resolve")
  @ApiBearerAuth()
  resolveReport(@CurrentUser("id") moderatorId: string, @Param("id") id: string, @Body() body: unknown) {
    return this.admin.resolveReport(moderatorId, id, body);
  }

  @Get("appeals")
  @ApiBearerAuth()
  listAppeals() {
    return this.admin.listAppeals();
  }

  @Get("dmca")
  @ApiBearerAuth()
  listDmca() {
    return this.admin.listDmcaClaims();
  }

  @Get("live")
  @ApiBearerAuth()
  listLive() {
    return this.admin.listLiveStreams();
  }

  @Post("live/:id/end")
  @Audit("live:end")
  @ApiBearerAuth()
  endLive(@Param("id") id: string) {
    return this.admin.endAdminLiveStream(id);
  }

  @Get("audit-logs")
  @ApiBearerAuth()
  listAuditLogs() {
    return this.admin.listAuditLogs();
  }

  // Users & Officers
  @Get("users")
  @ApiBearerAuth()
  searchUsers(@Query("q") query = "", @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    return this.admin.searchUsers(query, cursor, limit ? Number(limit) : 50);
  }

  @Post("users")
  @Permissions(P.USER_ROLE_ASSIGN)
  @Audit("user:officer:create")
  @ApiBearerAuth()
  createOfficer(@CurrentUser("id") actorId: string, @Body() body: unknown) {
    return this.admin.createOfficerOrUser(actorId, body);
  }

  @Get("users/:id")
  @ApiBearerAuth()
  userDetail(@Param("id") id: string) {
    return this.admin.userDetail(id);
  }

  @Patch("users/:id/roles")
  @Permissions(P.USER_ROLE_ASSIGN)
  @Audit("user:role:assign")
  @ApiBearerAuth()
  assignRole(@CurrentUser("id") actorId: string, @Param("id") id: string, @Body() body: unknown) {
    return this.admin.assignRole(actorId, id, body);
  }

  @Patch("users/:id/suspend")
  @Audit("user:suspend")
  @ApiBearerAuth()
  suspendUser(@CurrentUser("id") actorId: string, @Param("id") id: string, @Body() body: unknown) {
    return this.admin.suspendUser(actorId, id, body);
  }

  @Post("users/:id/sessions/kill")
  @Audit("user:session:kill")
  @ApiBearerAuth()
  killSessions(@Param("id") id: string) {
    return this.admin.killSessions(id);
  }

  @Post("users/:id/strikes")
  @Audit("strike:issue")
  @ApiBearerAuth()
  issueStrike(@CurrentUser("id") moderatorId: string, @Param("id") id: string, @Body() body: unknown) {
    return this.admin.issueStrike(moderatorId, id, body);
  }

  // Announcements
  @Get("announcements")
  @ApiBearerAuth()
  listAnnouncements() {
    return this.admin.listAnnouncements();
  }

  @Post("announcements")
  @Permissions(P.ANNOUNCEMENT_MANAGE)
  @Audit("announcement:create")
  @ApiBearerAuth()
  createAnnouncement(@CurrentUser("id") userId: string, @Body() body: unknown) {
    return this.admin.createAnnouncement(userId, body);
  }

  // Feature flags
  @Get("feature-flags")
  @ApiBearerAuth()
  listFlags() {
    return this.admin.listFlags();
  }

  @Post("feature-flags")
  @Permissions(P.FEATURE_FLAG_MANAGE)
  @Audit("feature-flag:upsert")
  @ApiBearerAuth()
  upsertFlag(@Body() body: unknown) {
    return this.admin.upsertFlag(body);
  }

  // Geo restrictions & blocklists
  @Get("geo-restrictions")
  @ApiBearerAuth()
  listGeoRestrictions() {
    return this.admin.listGeoRestrictions();
  }

  @Post("geo-restrictions")
  @Permissions(P.GEO_RESTRICTION_MANAGE)
  @Audit("geo-restriction:add")
  @ApiBearerAuth()
  addGeoRestriction(@Body() body: unknown) {
    return this.admin.addGeoRestriction(body);
  }

  @Delete("geo-restrictions/:id")
  @Permissions(P.GEO_RESTRICTION_MANAGE)
  @Audit("geo-restriction:delete")
  @ApiBearerAuth()
  deleteGeoRestriction(@Param("id") id: string) {
    return this.admin.deleteGeoRestriction(id);
  }

  @Get("hashtags")
  @ApiBearerAuth()
  listAdminHashtags() {
    return this.admin.listAdminHashtags();
  }

  @Get("sounds")
  @ApiBearerAuth()
  listAdminSounds() {
    return this.admin.listAdminSounds();
  }

  @Post("sounds")
  @Audit("sound:create")
  @ApiBearerAuth()
  createAdminSound(@CurrentUser("id") actorId: string, @Body() body: any) {
    return this.admin.createAdminSound({ ...body, actorId });
  }

  @Delete("sounds/:id")
  @Audit("sound:delete")
  @ApiBearerAuth()
  deleteAdminSound(@Param("id") id: string) {
    return this.admin.deleteAdminSound(id);
  }

  @Post("blocklists")
  @Permissions(P.BLOCKLIST_MANAGE)
  @Audit("blocklist:add")
  @ApiBearerAuth()
  addBlocklist(@Body() body: unknown) {
    return this.admin.addBlocklist(body);
  }

  @Post("blocklists/remove")
  @Permissions(P.BLOCKLIST_MANAGE)
  @Audit("blocklist:remove")
  @ApiBearerAuth()
  removeBlocklist(@Body() body: unknown) {
    return this.admin.removeBlocklist(body);
  }

  @Get("blocklists/:kind")
  @ApiBearerAuth()
  listBlocklist(@Param("kind") kind: "sound" | "hashtag") {
    return this.admin.listBlocklist(kind);
  }

  // Advertising & SmartLinks
  @Get("ads/overview")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @ApiBearerAuth()
  getAdsOverview() {
    return this.admin.getAdsOverview();
  }

  @Post("ads/campaigns")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @Audit("ad:campaign:create")
  @ApiBearerAuth()
  createAdCampaign(@Body() body: unknown) {
    return this.admin.createAdCampaign(body);
  }

  @Patch("ads/campaigns/:id")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @Audit("ad:campaign:update")
  @ApiBearerAuth()
  updateAdCampaign(@Param("id") id: string, @Body() body: unknown) {
    return this.admin.updateAdCampaign(id, body);
  }

  @Delete("ads/campaigns/:id")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @Audit("ad:campaign:delete")
  @ApiBearerAuth()
  deleteAdCampaign(@Param("id") id: string) {
    return this.admin.deleteAdCampaign(id);
  }

  @Post("ads/campaigns/:id/duplicate")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @Audit("ad:campaign:duplicate")
  @ApiBearerAuth()
  duplicateAdCampaign(@Param("id") id: string) {
    return this.admin.duplicateAdCampaign(id);
  }

  @Patch("ads/campaigns/:id/status")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @Audit("ad:campaign:status")
  @ApiBearerAuth()
  updateAdCampaignStatus(@Param("id") id: string, @Body("status") status: string) {
    return this.admin.updateAdCampaignStatus(id, status);
  }

  @Get("ads/campaigns/:id/report")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @ApiBearerAuth()
  getAdCampaignReport(@Param("id") id: string) {
    return this.admin.getAdCampaignReport(id);
  }

  @Get("ads/campaigns/:id/report.csv")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @ApiBearerAuth()
  async getAdCampaignReportCsv(@Param("id") id: string, @Res() res: Response) {
    const { filename, csv } = await this.admin.getAdCampaignReportCsv(id);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(csv);
  }

  @Post("ads/vast/resolve")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @ApiBearerAuth()
  resolveVastTag(@Body() body: unknown) {
    return this.admin.resolveVastTag(body);
  }

  @Get("ads/media-kit")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @ApiBearerAuth()
  getAdsMediaKit() {
    return this.admin.getAdsMediaKit();
  }

  @Post("ads/smartlinks")
  @Roles(RoleKey.SUPER_ADMIN, RoleKey.ADMIN)
  @Audit("ad:smartlinks:config")
  @ApiBearerAuth()
  updateSmartLinksConfig(@Body() body: unknown) {
    return this.admin.updateSmartLinksConfig(body);
  }

  @Post("ads/campaigns/:id/reports")
  @Roles(RoleKey.SUPER_ADMIN)
  @Permissions(P.SYSTEM_CONFIG)
  @Audit("ad:provider-report:reconcile")
  @ApiBearerAuth()
  recordAdReport(@Param("id") id: string, @Body() body: unknown) {
    return this.admin.recordAdReport(id, body);
  }

  // Transparency & health
  @Get("transparency/export")
  @ApiBearerAuth()
  transparencyExport() {
    return this.admin.transparencyExport();
  }

  @Get("health")
  @ApiBearerAuth()
  systemHealth() {
    return this.admin.systemHealth();
  }
}
