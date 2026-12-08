import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import * as argon2 from "argon2";
import type Redis from "ioredis";
import { z } from "zod";
import { PASSWORD_MIN_LENGTH, type RoleKey as ConfigRoleKey } from "@xhare/config";
import {
  AgeGroup,
  ModerationActionType,
  Prisma,
  ReportStatus,
  RoleKey,
  StrikeSeverity,
  VideoStatus,
} from "@xhare/db";
import { MailService } from "../common/mail.service";
import { STORAGE_PROVIDER, StorageProvider } from "../common/providers/storage.provider";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS_CLIENT } from "../redis/redis.constants";
import { SUPER_ADMIN_ONLY } from "../policy/permissions";
import { TelemetryService } from "./telemetry.service";
import { AdvertisingService } from "../advertising/advertising.service";

const resolveSchema = z.object({
  action: z.string().min(1),
  reason: z.string().min(1),
});

const strikeSchema = z.object({
  severity: z.enum(["WARNING", "MINOR", "MAJOR", "CRITICAL"]),
  reason: z.string().min(1),
});

const roleAssignSchema = z.object({
  role: z.string().min(1),
  revoke: z.boolean().optional(),
});

const createOfficerSchema = z.object({
  username: z.string().min(3).max(24).regex(/^[a-z0-9._]+$/),
  displayName: z.string().min(1).max(80),
  email: z.string().email(),
  password: z.string().min(PASSWORD_MIN_LENGTH),
  role: z.string().min(1),
});

const suspendUserSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().optional(),
});

const videoStatusSchema = z.object({
  status: z.enum(["PUBLISHED", "RESTRICTED", "UNLISTED", "REMOVED", "DRAFT"]),
  reason: z.string().optional(),
});

const announcementSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1),
  kind: z.string().optional(),
  audience: z.string().optional(),
});

const flagSchema = z.object({
  key: z.string().min(1).max(100),
  enabled: z.boolean(),
  value: z.unknown().optional(),
  description: z.string().optional(),
  rolloutPercentage: z.number().min(0).max(100).optional(),
});

const geoSchema = z.object({
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  countryCode: z.string().length(2),
  reason: z.string().optional(),
});

const blocklistSchema = z.object({
  kind: z.enum(["sound", "hashtag"]),
  value: z.string().min(1),
});

const ACTION_MAP: Record<string, ModerationActionType> = {
  approve: ModerationActionType.APPROVE_VIDEO,
  remove: ModerationActionType.REMOVE_VIDEO,
  restrict: ModerationActionType.RESTRICT_VIDEO,
  age_restrict: ModerationActionType.RESTRICT_VIDEO,
  unlist: ModerationActionType.UNLIST_VIDEO,
  reinstate: ModerationActionType.REINSTATE_VIDEO,
  remove_comment: ModerationActionType.REMOVE_COMMENT,
  suspend: ModerationActionType.SUSPEND_USER,
  ban: ModerationActionType.BAN_USER,
  warn: ModerationActionType.WARN_USER,
  strike: ModerationActionType.OTHER,
  escalate: ModerationActionType.OTHER,
};

const STAFF_ROLE_KEYS: RoleKey[] = [
  RoleKey.SUPER_ADMIN,
  RoleKey.ADMIN,
  RoleKey.SENIOR_MODERATOR,
  RoleKey.COMMUNITY_MODERATOR,
  RoleKey.COPYRIGHT_AGENT,
  RoleKey.SUPPORT_AGENT,
  RoleKey.LIVE_MODERATOR,
];

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly telemetry: TelemetryService,
    private readonly mail: MailService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly advertising: AdvertisingService,
  ) {}

  // -------------------------------------------------------------------------
  // Comprehensive Analytics & Platform Overview
  // -------------------------------------------------------------------------

  async comprehensiveOverview() {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 86_400_000);
    const onlineCutoff = new Date(now.getTime() - 120_000);

    const [
      totalUsers,
      newUsers7d,
      usersWithRoles,
      videos,
      views14d,
      uploads14d,
      signups14d,
      reports14d,
      ratings,
      paidOrders,
      giftEarnEntries,
      platformFeeEntries,
      openReports,
      openAppeals,
      openDmca,
      onlineVisitors,
      recentAudit,
    ] = await Promise.all([
      this.prisma.client.user.count({ where: { deletedAt: null } }),
      this.prisma.client.user.count({ where: { deletedAt: null, createdAt: { gte: sevenDaysAgo } } }),
      this.prisma.client.user.findMany({
        where: { deletedAt: null },
        include: {
          roles: { where: { deletedAt: null }, include: { role: true } },
          wallet: true,
          _count: {
            select: {
              videos: true,
              followers: true,
              moderationActions: true,
              reportsHandled: true,
            },
          },
        },
      }),
      this.prisma.client.video.findMany({
        where: { deletedAt: null },
        include: {
          author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
          stats: true,
          category: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.client.view.findMany({
        where: { watchedAt: { gte: fourteenDaysAgo } },
        select: { watchedAt: true },
      }),
      this.prisma.client.video.findMany({
        where: { createdAt: { gte: fourteenDaysAgo }, deletedAt: null },
        select: { createdAt: true },
      }),
      this.prisma.client.user.findMany({
        where: { createdAt: { gte: fourteenDaysAgo }, deletedAt: null },
        select: { createdAt: true },
      }),
      this.prisma.client.report.findMany({
        where: { createdAt: { gte: fourteenDaysAgo } },
        select: { createdAt: true },
      }),
      this.prisma.client.videoRating.findMany({ select: { videoId: true, rating: true } }),
      this.prisma.client.paymentOrder.findMany({
        where: { status: "PAID" },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      this.prisma.client.coinLedgerEntry.aggregate({
        where: { type: "EARN" },
        _sum: { amount: true },
      }),
      this.prisma.client.coinLedgerEntry.aggregate({
        where: { type: "PLATFORM_FEE" },
        _sum: { amount: true },
      }),
      this.prisma.client.report.count({ where: { status: { in: [ReportStatus.PENDING, ReportStatus.UNDER_REVIEW] } } }),
      this.prisma.client.appeal.count({ where: { status: "PENDING" } }),
      this.prisma.client.copyrightClaim.count({ where: { status: { in: ["PENDING", "DISPUTED"] } } }),
      this.prisma.client.visitorSession.count({ where: { isOnline: true, lastSeenAt: { gte: onlineCutoff } } }),
      this.prisma.client.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 15,
        include: { actor: { select: { username: true, displayName: true } } },
      }),
    ]);

    const publishedVideos = videos.filter((v) => v.status === VideoStatus.PUBLISHED).length;
    const totalViews = videos.reduce((acc, v) => acc + (v.stats?.viewCount ?? 0), 0);
    const totalWatchMs = videos.reduce((acc, v) => acc + (v.stats?.totalWatchTimeMs ?? 0), 0);
    const totalWatchHours = Number((totalWatchMs / 3_600_000).toFixed(2));
    const avgCompletionRate =
      videos.length > 0
        ? Number((videos.reduce((acc, v) => acc + (v.stats?.completionRate ?? 0), 0) / videos.length).toFixed(1))
        : 0;

    // Ratings map per video + histogram 1..5
    const ratingBuckets: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const ratingByVideo = new Map<string, { sum: number; count: number }>();
    for (const r of ratings) {
      ratingBuckets[r.rating] = (ratingBuckets[r.rating] ?? 0) + 1;
      const cur = ratingByVideo.get(r.videoId) ?? { sum: 0, count: 0 };
      cur.sum += r.rating;
      cur.count += 1;
      ratingByVideo.set(r.videoId, cur);
    }
    const totalRatings = ratings.length;
    const avgRating =
      totalRatings > 0
        ? Number((ratings.reduce((acc, r) => acc + r.rating, 0) / totalRatings).toFixed(2))
        : 0;

    // Daily 14-day series
    const dayKeys: string[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 86_400_000);
      dayKeys.push(d.toISOString().slice(0, 10));
    }
    const dailyMap = new Map<
      string,
      { date: string; views: number; uploads: number; signups: number; reports: number; revenueCoins: number }
    >(
      dayKeys.map((date) => [date, { date, views: 0, uploads: 0, signups: 0, reports: 0, revenueCoins: 0 }]),
    );

    for (const row of views14d) {
      const b = dailyMap.get(row.watchedAt.toISOString().slice(0, 10));
      if (b) b.views += 1;
    }
    for (const row of uploads14d) {
      const b = dailyMap.get(row.createdAt.toISOString().slice(0, 10));
      if (b) b.uploads += 1;
    }
    for (const row of signups14d) {
      const b = dailyMap.get(row.createdAt.toISOString().slice(0, 10));
      if (b) b.signups += 1;
    }
    for (const row of reports14d) {
      const b = dailyMap.get(row.createdAt.toISOString().slice(0, 10));
      if (b) b.reports += 1;
    }
    for (const order of paidOrders) {
      const b = dailyMap.get(order.createdAt.toISOString().slice(0, 10));
      if (b) b.revenueCoins += order.coins;
    }

    const mappedVideos = videos.map((v) => {
      const vr = ratingByVideo.get(v.id);
      const averageRating = vr && vr.count > 0 ? Number((vr.sum / vr.count).toFixed(2)) : 0;
      return {
        id: v.id,
        title: v.title || "Untitled Video",
        caption: v.caption || "",
        status: v.status,
        visibility: v.visibility,
        kind: v.kind,
        thumbUrl: v.thumbKey || "/images/og-image.jpg",
        author: v.author,
        category: v.category?.name ?? "Featured",
        viewCount: v.stats?.viewCount ?? 0,
        likeCount: v.stats?.likeCount ?? 0,
        commentCount: v.stats?.commentCount ?? 0,
        shareCount: v.stats?.shareCount ?? 0,
        saveCount: v.stats?.saveCount ?? 0,
        completionRate: v.stats?.completionRate ?? 0,
        totalWatchTimeMs: v.stats?.totalWatchTimeMs ?? 0,
        averageRating,
        ratingCount: vr?.count ?? 0,
        createdAt: v.createdAt.toISOString(),
      };
    });

    const mostWatchedVideos = [...mappedVideos]
      .sort((a, b) => b.viewCount - a.viewCount || b.likeCount - a.likeCount)
      .slice(0, 10);

    const topRatedVideos = [...mappedVideos]
      .sort((a, b) => b.averageRating - a.averageRating || b.ratingCount - a.ratingCount || b.viewCount - a.viewCount)
      .slice(0, 10);

    // Uploaders leaderboard
    const uploaderStats = new Map<
      string,
      { videos: number; views: number; likes: number; shares: number }
    >();
    for (const v of mappedVideos) {
      const cur = uploaderStats.get(v.author.id) ?? { videos: 0, views: 0, likes: 0, shares: 0 };
      cur.videos += 1;
      cur.views += v.viewCount;
      cur.likes += v.likeCount;
      cur.shares += v.shareCount;
      uploaderStats.set(v.author.id, cur);
    }

    const uploaders = usersWithRoles
      .map((u) => {
        const st = uploaderStats.get(u.id) ?? { videos: u._count.videos, views: 0, likes: 0, shares: 0 };
        const roleKeys = u.roles.map((r) => r.role.key);
        return {
          id: u.id,
          username: u.username,
          displayName: u.displayName,
          verified: u.isVerified,
          role: roleKeys[0] ?? "USER",
          roles: roleKeys,
          videoCount: Math.max(u._count.videos, st.videos),
          followerCount: u._count.followers,
          totalViews: st.views,
          totalLikes: st.likes,
          earnedCoins70: u.wallet?.totalEarnedCoins ?? 0,
          balanceCoins: u.wallet?.balanceCoins ?? 0,
        };
      })
      .sort((a, b) => b.videoCount - a.videoCount || b.totalViews - a.totalViews);

    const officers = usersWithRoles
      .filter((u) => u.roles.some((ur) => STAFF_ROLE_KEYS.includes(ur.role.key)))
      .map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        email: maskEmail(u.email),
        roles: u.roles.map((r) => r.role.key),
        reportsHandled: u._count.reportsHandled,
        moderationActions: u._count.moderationActions,
        isSuspended: u.isSuspended,
      }));

    const totalCoinsCirculating = usersWithRoles.reduce((acc, u) => acc + (u.wallet?.balanceCoins ?? 0), 0);
    const grossUsd = Number(
      paidOrders.filter((o) => o.currency === "USD").reduce((acc, o) => acc + o.amount, 0).toFixed(2),
    );
    const grossLkr = Number(
      paidOrders.filter((o) => o.currency === "LKR").reduce((acc, o) => acc + o.amount, 0).toFixed(2),
    );

    // Search query, live geographic breakdown, 24h device/platform telemetry, and user download events
    const [recentSearches, countryViews, cityViews, liveTelemetry, recentDownloadRows, recentUsersRows] = await Promise.all([
      this.prisma.client.searchQueryLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      this.prisma.client.view.groupBy({
        by: ["country"],
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 25,
      }),
      this.prisma.client.view.groupBy({
        by: ["city"],
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 25,
      }),
      this.telemetry.getLiveTelemetry().catch(() => null),
      this.prisma.client
        .$queryRawUnsafe<
          Array<{
            id: string;
            target_type: string;
            target_id: string;
            title: string;
            label: string;
            provider: string;
            username: string;
            display_name: string;
            device_type: string;
            created_at: Date;
          }>
        >(
          `SELECT id, target_type, target_id, title, label, provider, username, display_name, device_type, created_at
           FROM xhare_download_events
           ORDER BY created_at DESC LIMIT 25`,
        )
        .catch(() => []),
      this.prisma.client.user.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 15,
        select: {
          id: true,
          username: true,
          displayName: true,
          email: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    const totalArticleDownloads = await this.prisma.client
      .$queryRawUnsafe<Array<{ total: number }>>(
        `SELECT COUNT(*)::int AS total FROM xhare_download_events WHERE target_type = 'ARTICLE_FILE'`,
      )
      .then((r) => Number(r[0]?.total) || 0)
      .catch(() => 0);
    const totalVideoDownloads = await this.prisma.client
      .$queryRawUnsafe<Array<{ total: number }>>(
        `SELECT COUNT(*)::int AS total FROM xhare_download_events WHERE target_type = 'VIDEO'`,
      )
      .then((r) => Number(r[0]?.total) || 0)
      .catch(() => 0);

    return {
      kpis: {
        totalUsers,
        newUsers7d,
        staffOfficersCount: officers.length,
        totalVideos: videos.length,
        publishedVideos,
        totalViews,
        totalWatchHours,
        avgCompletionRate,
        avgRating,
        totalRatings,
        totalCoinsCirculating,
        paidOrdersCount: paidOrders.length,
        grossUsd,
        grossLkr,
        creatorShareCoins: giftEarnEntries._sum.amount ?? 0,
        platformShareCoins: platformFeeEntries._sum.amount ?? 0,
        openReports,
        openAppeals,
        openDmca,
        onlineVisitors,
        totalArticleDownloads,
        totalVideoDownloads,
      },
      recentDownloads: recentDownloadRows.map((d) => ({
        id: d.id,
        type: d.target_type,
        targetId: d.target_id,
        title: d.title,
        label: d.label,
        provider: d.provider,
        username: d.username,
        displayName: d.display_name,
        deviceType: d.device_type,
        createdAt: d.created_at instanceof Date ? d.created_at.toISOString() : String(d.created_at),
      })),
      recentSignups: recentUsersRows.map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        email: maskEmail(u.email),
        location: "Sri Lanka",
        createdAt: u.createdAt.toISOString(),
        lastLoginAt: u.updatedAt ? u.updatedAt.toISOString() : null,
      })),
      visitorTelemetry: liveTelemetry
        ? {
            mobileAppCount: liveTelemetry.summary.mobileAppCount ?? 0,
            mobileWebCount: liveTelemetry.summary.mobileWebCount ?? 0,
            desktopCount: liveTelemetry.summary.desktopCount ?? 0,
            platforms: liveTelemetry.summary.platforms ?? [],
            topCities: liveTelemetry.summary.topCities ?? [],
            topCountries: liveTelemetry.summary.topCountries ?? [],
            recentVisitors: liveTelemetry.items.slice(0, 8).map((v) => ({
              sessionId: v.sessionId,
              userDisplayName: v.userDisplayName || "Guest Visitor",
              city: (v.city || "Unknown").replace(/\s*\(Localhost Dev\)/i, ""),
              country: v.country || "Unknown",
              deviceModel: v.deviceModel || v.deviceCategory,
              osName: v.osName || "Unknown",
              browserName: v.browserName || "Client",
              clientPlatform: v.clientPlatform || v.deviceCategory,
              activePage: v.activePage,
              online: v.online,
              lastSeenAt: v.lastSeenAt,
            })),
          }
        : null,
      countryTraffic: countryViews.map((c) => ({
        name: c.country || "Sri Lanka (LK)",
        views: c._count.id,
      })),
      cityTraffic: cityViews.map((c) => ({
        name: (c.city || "Colombo").replace(/\s*\(Localhost Dev\)/i, " (Local)"),
        views: c._count.id,
      })),
      dailySeries: [...dailyMap.values()],
      ratingHistogram: ratingBuckets,
      mostWatchedVideos,
      topRatedVideos,
      uploaders,
      officers,
      recentSearches,
      recentAudit: recentAudit.map((a) => ({
        id: a.id,
        actor: a.actor?.username ?? "system",
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        ip: a.ip,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  getLiveVisitors() {
    return this.telemetry.getLiveTelemetry();
  }

  /**
   * Synchronizes all videos from Bunny Stream Library (`817612` / `vz-06af7a96-1ff.b-cdn.net`)
   * into PostgreSQL with full multi-resolution HLS playlists (`1080p`, `720p`, `480p`, `360p`, `240p`),
   * thumbnails, and animated WebP previews, while disconnecting legacy Backblaze B2 records.
   */
  async syncMissingB2Videos() {
    const bunnyVideos = await this.storage.listBunnyVideos(1, 100);
    const cdnHost = this.storage.getCdnHostname();
    const author =
      (await this.prisma.client.user.findUnique({
        where: { id: "usr_vindula" },
        select: { id: true, displayName: true, username: true },
      })) ??
      (await this.prisma.client.user.findFirst({
        select: { id: true, displayName: true, username: true },
      }));

    const recovered: Array<{ id: string; guid: string; title: string; resolutions: string }> = [];
    const repairedDurations: Array<{ id: string; durationMs: number; kind: string }> = [];

    if (author) {
      for (const bVid of bunnyVideos) {
        if (!bVid.guid) continue;
        const guid = bVid.guid.trim();
        const hlsUrl = `https://${cdnHost}/${guid}/playlist.m3u8`;
        const thumbUrl = `https://${cdnHost}/${guid}/${bVid.thumbnailFileName || "thumbnail.jpg"}`;
        const durMs = Math.max(1000, Math.round((bVid.length || 10) * 1000));
        const nextKind = durMs >= 60_000 ? "LONG" : "SHORT";
        const cleanTitle =
          bVid.title
            .replace(/\.[^.]+$/, "")
            .replace(/_[0-9a-f]{8}_1080p$/i, "")
            .replace(/[_]+/g, " ")
            .trim() || "Xhare Video";

        const qualityAssets = this.storage.buildQualityAssets(guid, bVid.availableResolutions);

        // Match existing video by Bunny GUID or known title/id
        let existing = await this.prisma.client.video.findFirst({
          where: {
            OR: [
              { hlsKey: { contains: guid } },
              { assets: { some: { key: guid } } },
              ...(guid === "1649290e-50b7-4502-a885-3ac464a4d5f6"
                ? [{ id: "cmwqm_crochet_handbag_1080p" }]
                : []),
              ...(guid === "86f70a6b-5bda-4deb-a323-795170272ba5"
                ? [{ id: "bunny_86f70a6b" }]
                : []),
            ],
          },
        });

        if (existing) {
          const userSetTitle = existing.title || existing.caption?.slice(0, 80);
          if (userSetTitle && userSetTitle !== bVid.title && !bVid.title.includes(userSetTitle)) {
            await this.storage.updateBunnyVideoTitle(guid, userSetTitle).catch(() => {});
          }
          await this.prisma.client.video.update({
            where: { id: existing.id },
            data: {
              deletedAt: null,
              status: "PUBLISHED",
              visibility: "PUBLIC",
              durationMs: durMs,
              kind: nextKind,
              width: bVid.width || existing.width || 1080,
              height: bVid.height || existing.height || 1920,
              hlsKey: hlsUrl,
              thumbKey: thumbUrl,
            },
          });

          await this.prisma.client.videoAsset.deleteMany({
            where: { videoId: existing.id },
          });
          await this.prisma.client.videoAsset.createMany({
            data: qualityAssets.map((qa) => ({
              videoId: existing.id,
              type: qa.type,
              key: qa.key,
              url: qa.url,
              width: qa.width,
              height: qa.height,
            })),
          });

          repairedDurations.push({ id: existing.id, durationMs: durMs, kind: nextKind });
        } else {
          const customId = `bunny_${guid.split("-")[0]}`;
          const sound = await this.prisma.client.sound.create({
            data: {
              creatorId: author.id,
              title: `Original sound — ${cleanTitle}`,
              artist: author.displayName || author.username,
              audioKey: hlsUrl,
              durationMs: durMs,
              licenseType: "ORIGINAL",
              isOriginal: true,
            },
          });

          const created = await this.prisma.client.video.create({
            data: {
              id: customId,
              authorId: author.id,
              soundId: sound.id,
              kind: nextKind,
              title: cleanTitle,
              caption: `${cleanTitle} #xhare #stream`,
              status: "PUBLISHED",
              visibility: "PUBLIC",
              durationMs: durMs,
              width: bVid.width || 1920,
              height: bVid.height || 1080,
              hlsKey: hlsUrl,
              thumbKey: thumbUrl,
              publishedAt: bVid.dateUploaded ? new Date(bVid.dateUploaded) : new Date(),
              stats: { create: {} },
              assets: {
                create: qualityAssets.map((qa) => ({
                  type: qa.type,
                  key: qa.key,
                  url: qa.url,
                  width: qa.width,
                  height: qa.height,
                })),
              },
            },
          });

          recovered.push({
            id: created.id,
            guid,
            title: cleanTitle,
            resolutions: bVid.availableResolutions || "auto",
          });
        }
      }
    }

    // Soft-remove any legacy video that does not stream from Bunny Stream CDN (`b-cdn.net`)
    const b2OnlyVideos = await this.prisma.client.video.findMany({
      where: {
        deletedAt: null,
        OR: [
          { hlsKey: null },
          { NOT: { hlsKey: { contains: "b-cdn.net" } } },
          { assets: { some: { url: { contains: "backblazeb2.com" } } } },
        ],
      },
      select: { id: true },
    });
    for (const oldVid of b2OnlyVideos) {
      await this.prisma.client.video.update({
        where: { id: oldVid.id },
        data: { deletedAt: new Date(), status: "REMOVED" },
      });
      await this.prisma.client.videoAsset.deleteMany({
        where: { videoId: oldVid.id },
      });
    }

    // Update any legacy Sound rows with Backblaze B2 keys to point to clean Bunny Stream audio
    await this.prisma.client.sound.updateMany({
      where: {
        OR: [
          { audioKey: { startsWith: "users/" } },
          { audioKey: { contains: "backblazeb2.com" } },
        ],
      },
      data: {
        audioKey: `https://${cdnHost}/1649290e-50b7-4502-a885-3ac464a4d5f6/playlist.m3u8`,
      },
    });

    return {
      ok: true,
      provider: "bunny-stream",
      libraryId: this.storage.getLibraryId(),
      cdnHostname: cdnHost,
      recoveredCount: recovered.length,
      recovered,
      repairedDurations,
    };
  }

  // -------------------------------------------------------------------------
  // Videos Catalog & Moderation
  // -------------------------------------------------------------------------

  async listVideos(q?: string, status?: string) {
    const videos = await this.prisma.client.video.findMany({
      where: {
        deletedAt: null,
        ...(status && status !== "ALL" ? { status: status as VideoStatus } : {}),
        ...(q?.trim()
          ? {
              OR: [
                { title: { contains: q.trim(), mode: "insensitive" } },
                { caption: { contains: q.trim(), mode: "insensitive" } },
                { author: { username: { contains: q.trim(), mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      include: {
        author: { select: { id: true, username: true, displayName: true, isVerified: true } },
        stats: true,
        category: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const ratings = await this.prisma.client.videoRating.findMany({
      where: { videoId: { in: videos.map((v) => v.id) } },
    });
    const ratingMap = new Map<string, { sum: number; count: number }>();
    for (const r of ratings) {
      const c = ratingMap.get(r.videoId) ?? { sum: 0, count: 0 };
      c.sum += r.rating;
      c.count += 1;
      ratingMap.set(r.videoId, c);
    }

    const reports = await this.prisma.client.report.groupBy({
      by: ["targetId"],
      where: { targetType: "video", targetId: { in: videos.map((v) => v.id) } },
      _count: { id: true },
    });
    const reportMap = new Map(reports.map((r) => [r.targetId, r._count.id]));

    return {
      items: videos.map((v) => {
        const vr = ratingMap.get(v.id);
        return {
          id: v.id,
          title: v.title || "Untitled Video",
          caption: v.caption || "",
          status: v.status,
          visibility: v.visibility,
          kind: v.kind,
          thumbUrl: v.thumbKey || "/images/og-image.jpg",
          videoUrl: v.hlsKey || "",
          author: v.author,
          category: v.category?.name ?? "Featured",
          viewCount: v.stats?.viewCount ?? 0,
          likeCount: v.stats?.likeCount ?? 0,
          commentCount: v.stats?.commentCount ?? 0,
          completionRate: v.stats?.completionRate ?? 0,
          avgRating: vr && vr.count > 0 ? Number((vr.sum / vr.count).toFixed(2)) : 0,
          ratingCount: vr?.count ?? 0,
          reportCount: reportMap.get(v.id) ?? 0,
          createdAt: v.createdAt.toISOString(),
        };
      }),
    };
  }

  async updateVideoStatus(moderatorId: string, videoId: string, raw: unknown) {
    const input = videoStatusSchema.parse(raw);
    const video = await this.prisma.client.video.findUnique({ where: { id: videoId } });
    if (!video) throw new NotFoundException("Video not found.");

    const actionType =
      input.status === "REMOVED"
        ? ModerationActionType.REMOVE_VIDEO
        : input.status === "RESTRICTED"
          ? ModerationActionType.RESTRICT_VIDEO
          : input.status === "UNLISTED"
            ? ModerationActionType.UNLIST_VIDEO
            : ModerationActionType.APPROVE_VIDEO;

    await this.prisma.client.$transaction([
      this.prisma.client.video.update({
        where: { id: videoId },
        data: { status: input.status as VideoStatus },
      }),
      this.prisma.client.moderationAction.create({
        data: {
          moderatorId,
          actionType,
          targetType: "video",
          targetId: videoId,
          reason: input.reason || `Status updated to ${input.status}`,
        },
      }),
    ]);

    return { ok: true, id: videoId, status: input.status };
  }

  // -------------------------------------------------------------------------
  // Finance, PayHere Orders & Transactional Email Logs
  // -------------------------------------------------------------------------

  async financeOverview() {
    const [orders, ledger, payouts, giftEarns, platformFees] = await Promise.all([
      this.prisma.client.paymentOrder.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      this.prisma.client.coinLedgerEntry.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { user: { select: { username: true, displayName: true } } },
      }),
      this.prisma.client.payout.findMany({
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { user: { select: { username: true, displayName: true } } },
      }),
      this.prisma.client.coinLedgerEntry.aggregate({ where: { type: "EARN" }, _sum: { amount: true } }),
      this.prisma.client.coinLedgerEntry.aggregate({ where: { type: "PLATFORM_FEE" }, _sum: { amount: true } }),
    ]);

    const userIds = [...new Set(orders.map((o) => o.userId))];
    const users = await this.prisma.client.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, username: true, displayName: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));

    return {
      summary: {
        totalOrders: orders.length,
        paidOrders: orders.filter((o) => o.status === "PAID").length,
        activeAutoRenews: orders.filter((o) => o.kind === "RECURRING_PASS" && o.status === "PAID").length,
        creatorShareCoins: giftEarns._sum.amount ?? 0,
        platformShareCoins: platformFees._sum.amount ?? 0,
      },
      orders: orders.map((o) => ({
        ...o,
        user: userMap.get(o.userId) ?? { username: o.userId, displayName: o.userId },
      })),
      ledger,
      payouts,
    };
  }

  async listEmailLogs() {
    const items = await this.prisma.client.emailLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
    });
    return {
      smtpConfigured: this.mail.isConfigured,
      items,
    };
  }

  async sendTestEmail(toEmail: string, template: "WELCOME" | "INVOICE" = "WELCOME") {
    if (!toEmail) throw new BadRequestException("Recipient email required.");
    if (template === "INVOICE") {
      return this.mail.sendPurchaseInvoiceEmail({
        to: toEmail,
        customerName: "Xhare Admin Test",
        invoiceNumber: `TEST-${Date.now().toString().slice(-6)}`,
        orderId: `XH-TEST-${Date.now()}`,
        itemName: "Rocket Gift to @vindula (100 Coins)",
        paymentMethod: "PayHere Sandbox Visa ****1292",
        amountDisplay: "USD 1.00",
        coins: 100,
        creatorUsername: "vindula",
        creatorCoins: 60,
        platformCoins: 40,
      });
    }
    return this.mail.sendWelcomeEmail({
      to: toEmail,
      displayName: "Xhare Team",
      username: "xhare_test",
      provider: "email",
    });
  }

  // -------------------------------------------------------------------------
  // Moderation queue, Appeals, DMCA & Live Monitor
  // -------------------------------------------------------------------------

  async moderationQueue(status?: string, cursor?: string, limit = 50) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.report.findMany({
      where:
        status === "ALL"
          ? undefined
          : status
            ? { status: status as ReportStatus }
            : { status: { in: [ReportStatus.PENDING, ReportStatus.UNDER_REVIEW] } },
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        reportedBy: { select: { id: true, username: true, displayName: true } },
        handledBy: { select: { id: true, username: true } },
      },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async resolveReport(moderatorId: string, reportId: string, raw: unknown) {
    const input = resolveSchema.parse(raw);
    const report = await this.prisma.client.report.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException("Report not found.");

    const actionType = ACTION_MAP[input.action] ?? ModerationActionType.OTHER;
    await this.prisma.client.$transaction([
      this.prisma.client.report.update({
        where: { id: reportId },
        data: {
          status: input.action === "escalate" ? ReportStatus.ESCALATED : ReportStatus.RESOLVED,
          handledById: moderatorId,
          resolvedAt: new Date(),
          resolutionNote: input.reason,
        },
      }),
      this.prisma.client.moderationAction.create({
        data: {
          moderatorId,
          actionType,
          targetType: report.targetType,
          targetId: report.targetId,
          reason: input.reason,
        },
      }),
    ]);

    if (input.action === "remove" && report.targetType === "video") {
      await this.prisma.client.video.updateMany({
        where: { id: report.targetId },
        data: { status: "REMOVED" },
      });
    } else if ((input.action === "restrict" || input.action === "age_restrict") && report.targetType === "video") {
      await this.prisma.client.video.updateMany({
        where: { id: report.targetId },
        data: { status: "RESTRICTED" },
      });
    } else if (input.action === "strike") {
      const targetUserId = await this.resolveTargetUser(report.targetType, report.targetId);
      if (targetUserId) {
        await this.issueStrike(moderatorId, targetUserId, { severity: "MINOR", reason: input.reason });
      }
    } else if (input.action === "ban") {
      const targetUserId = await this.resolveTargetUser(report.targetType, report.targetId);
      if (targetUserId) {
        await this.prisma.client.user.update({ where: { id: targetUserId }, data: { isSuspended: true } });
      }
    }
    return { ok: true };
  }

  private async resolveTargetUser(targetType: string, targetId: string): Promise<string | null> {
    if (targetType === "user") return targetId;
    if (targetType === "video") {
      const v = await this.prisma.client.video.findUnique({ where: { id: targetId }, select: { authorId: true } });
      return v?.authorId ?? null;
    }
    if (targetType === "comment") {
      const c = await this.prisma.client.comment.findUnique({ where: { id: targetId }, select: { authorId: true } });
      return c?.authorId ?? null;
    }
    return null;
  }

  async listAppeals() {
    const items = await this.prisma.client.appeal.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        user: { select: { id: true, username: true, displayName: true } },
        report: { select: { id: true, category: true, targetType: true, targetId: true } },
      },
    });
    return { items };
  }

  async listDmcaClaims() {
    const items = await this.prisma.client.copyrightClaim.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        claimant: { select: { id: true, username: true, displayName: true } },
        video: { select: { id: true, title: true } },
      },
    });
    return { items };
  }

  async listLiveStreams() {
    const items = await this.prisma.client.liveStream.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        user: { select: { id: true, username: true, displayName: true } },
      },
    });
    return { items };
  }

  async listAuditLogs() {
    const [audits, modActions] = await Promise.all([
      this.prisma.client.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 40,
        include: { actor: { select: { username: true, displayName: true } } },
      }),
      this.prisma.client.moderationAction.findMany({
        orderBy: { createdAt: "desc" },
        take: 40,
        include: { moderator: { select: { username: true, displayName: true } } },
      }),
    ]);
    return { audits, modActions };
  }

  // -------------------------------------------------------------------------
  // User & Officer Administration
  // -------------------------------------------------------------------------

  async searchUsers(query = "", cursor?: string, limit = 50) {
    const take = Math.min(limit, 100);
    const term = query.trim();
    const items = await this.prisma.client.user.findMany({
      where: {
        deletedAt: null,
        ...(term
          ? {
              OR: [
                { username: { contains: term, mode: "insensitive" } },
                { email: { contains: term, mode: "insensitive" } },
                { displayName: { contains: term, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        roles: { where: { deletedAt: null }, include: { role: true } },
        _count: { select: { videos: true, strikesReceived: true, followers: true } },
      },
      orderBy: { createdAt: "asc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    const [total, withAvatar, verified] = await Promise.all([
      this.prisma.client.user.count({ where: { deletedAt: null } }),
      this.prisma.client.user.count({ where: { deletedAt: null, avatarKey: { not: null } } }),
      this.prisma.client.user.count({ where: { deletedAt: null, isVerified: true } }),
    ]);
    return {
      total,
      stats: { total, withAvatar, verified },
      items: slice.map((u) => ({
        ...maskUser(u),
        role: u.roles[0]?.role.key ?? "USER",
        roles: u.roles.map((r) => r.role.key),
        strikes: u._count.strikesReceived,
        videoCount: u._count.videos,
        followerCount: u._count.followers,
      })),
      nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null,
      hasMore,
    };
  }

  async createOfficerOrUser(actorId: string, raw: unknown) {
    const input = createOfficerSchema.parse(raw);
    const exists = await this.prisma.client.user.findFirst({
      where: { OR: [{ username: input.username.toLowerCase() }, { email: input.email.toLowerCase() }] },
    });
    if (exists) throw new ConflictException("Username or email already exists.");

    const role = await this.prisma.client.role.findUnique({ where: { key: input.role as RoleKey } });
    if (!role) throw new BadRequestException("Unknown role key.");

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const created = await this.prisma.client.user.create({
      data: {
        username: input.username.toLowerCase(),
        displayName: input.displayName,
        email: input.email.toLowerCase(),
        passwordHash,
        ageGroup: AgeGroup.ADULT,
        isVerified: true,
        profile: { create: { bio: `Xhare ${role.name}`, location: "Sri Lanka" } },
        wallet: { create: { currency: "USD" } },
        roles: { create: [{ roleId: role.id, grantedBy: actorId }] },
      },
    });

    await this.mail
      .sendWelcomeEmail({
        to: created.email,
        displayName: created.displayName,
        username: created.username,
        provider: "admin_invite",
      })
      .catch(() => {});

    return { ok: true, id: created.id, username: created.username, role: role.key };
  }

  async suspendUser(actorId: string, targetUserId: string, raw: unknown) {
    const input = suspendUserSchema.parse(raw);
    if (actorId === targetUserId) throw new BadRequestException("Cannot suspend yourself.");
    await this.prisma.client.$transaction([
      this.prisma.client.user.update({
        where: { id: targetUserId },
        data: { isSuspended: input.suspended },
      }),
      this.prisma.client.session.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.client.moderationAction.create({
        data: {
          moderatorId: actorId,
          actionType: input.suspended ? ModerationActionType.SUSPEND_USER : ModerationActionType.REINSTATE_VIDEO,
          targetType: "user",
          targetId: targetUserId,
          reason: input.reason || (input.suspended ? "Suspended by Admin" : "Reinstated by Admin"),
        },
      }),
    ]);
    return { ok: true, isSuspended: input.suspended };
  }

  async userDetail(userId: string) {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      include: {
        roles: { where: { deletedAt: null }, include: { role: true } },
        strikesReceived: { where: { active: true }, orderBy: { createdAt: "desc" } },
        auditLogs: { orderBy: { createdAt: "desc" }, take: 20 },
        _count: { select: { videos: true, followers: true, reportsMade: true } },
      },
    });
    if (!user) throw new NotFoundException("User not found.");
    return {
      ...maskUser(user),
      role: user.roles[0]?.role.key ?? "USER",
      roles: user.roles.map((r) => r.role.key),
    };
  }

  async assignRole(actorId: string, targetUserId: string, raw: unknown) {
    const input = roleAssignSchema.parse(raw);
    const actor = await this.prisma.client.user.findUnique({
      where: { id: actorId },
      include: { roles: { include: { role: true } } },
    });
    const actorRoles = actor?.roles.map((r) => r.role.key) ?? [];
    const isSuperAdmin = actorRoles.includes(RoleKey.SUPER_ADMIN);

    const requested = input.role as ConfigRoleKey;
    if (SUPER_ADMIN_ONLY.includes(requested) && requested !== "SUPER_ADMIN") {
      throw new ForbiddenException("Reserved permission.");
    }
    if (requested === "SUPER_ADMIN" && !isSuperAdmin) {
      throw new ForbiddenException("Only a Super Admin can grant Super Admin.");
    }

    const role = await this.prisma.client.role.findUnique({ where: { key: requested as RoleKey } });
    if (!role) throw new BadRequestException("Unknown role.");

    if (input.revoke) {
      await this.prisma.client.userRole.deleteMany({ where: { userId: targetUserId, roleId: role.id } });
      return { ok: true };
    }

    // Replace existing primary role assignment cleanly unless explicitly additive
    await this.prisma.client.userRole.deleteMany({ where: { userId: targetUserId } });
    await this.prisma.client.userRole.create({
      data: { userId: targetUserId, roleId: role.id, grantedBy: actorId },
    });
    return { ok: true, role: requested };
  }

  async killSessions(targetUserId: string) {
    await this.prisma.client.session.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async issueStrike(moderatorId: string, targetUserId: string, raw: unknown) {
    const input = strikeSchema.parse(raw);
    const severityMap: Record<string, StrikeSeverity> = {
      WARNING: StrikeSeverity.WARNING,
      MINOR: StrikeSeverity.MINOR,
      MAJOR: StrikeSeverity.MAJOR,
      CRITICAL: StrikeSeverity.CRITICAL,
    };
    const strike = await this.prisma.client.strike.create({
      data: {
        userId: targetUserId,
        moderatorId,
        severity: severityMap[input.severity] ?? StrikeSeverity.WARNING,
        reason: input.reason,
      },
    });
    await this.prisma.client.repeatInfringerRecord.upsert({
      where: { userId: targetUserId },
      create: { userId: targetUserId, currentStrikes: 1 },
      update: { currentStrikes: { increment: 1 } },
    });
    return strike;
  }

  // -------------------------------------------------------------------------
  // Announcements / flags / geo / blocklists
  // -------------------------------------------------------------------------

  async listAnnouncements() {
    return this.prisma.client.announcement.findMany({ orderBy: { createdAt: "desc" } });
  }

  async createAnnouncement(createdById: string | undefined, raw: unknown) {
    const input = announcementSchema.parse(raw);
    return this.prisma.client.announcement.create({
      data: {
        title: input.title,
        body: input.body,
        kind: input.kind ?? "INFO",
        audience: input.audience ?? "ALL",
        createdById: createdById ?? null,
      },
    });
  }

  async listFlags() {
    return this.prisma.client.featureFlag.findMany({ orderBy: { key: "asc" } });
  }

  async upsertFlag(raw: unknown) {
    const input = flagSchema.parse(raw);
    const value = input.value === undefined ? undefined : (input.value as Prisma.InputJsonValue);
    return this.prisma.client.featureFlag.upsert({
      where: { key: input.key },
      create: {
        key: input.key,
        enabled: input.enabled,
        value,
        description: input.description,
        rolloutPercentage: input.rolloutPercentage ?? 100,
      },
      update: {
        enabled: input.enabled,
        value,
        description: input.description,
        rolloutPercentage: input.rolloutPercentage ?? 100,
      },
    });
  }

  async listGeoRestrictions() {
    const [restrictions, countryViews, cityViews] = await Promise.all([
      this.prisma.client.geoRestriction.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
      this.prisma.client.view.groupBy({
        by: ["country"],
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 25,
      }),
      this.prisma.client.view.groupBy({
        by: ["city"],
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 25,
      }),
    ]);
    return {
      restrictions,
      countryTraffic: countryViews.map((c) => ({
        country: c.country || "Unknown",
        views: c._count.id,
      })),
      cityTraffic: cityViews.map((c) => ({
        city: (c.city || "Colombo").replace(/\s*\(Localhost Dev\)/i, " (Local)"),
        views: c._count.id,
      })),
    };
  }

  async deleteGeoRestriction(id: string) {
    await this.prisma.client.geoRestriction.deleteMany({ where: { id } });
    return { ok: true };
  }

  async addGeoRestriction(raw: unknown) {
    const input = geoSchema.parse(raw);
    return this.prisma.client.geoRestriction.create({
      data: {
        entityType: input.entityType,
        entityId: input.entityId,
        countryCode: input.countryCode.toUpperCase(),
        reason: input.reason ?? null,
      },
    });
  }

  async addBlocklist(raw: unknown) {
    const input = blocklistSchema.parse(raw);
    const key = `blocklist:${input.kind}`;
    await this.redis.sadd(key, input.value.toLowerCase());
    return { ok: true };
  }

  async removeBlocklist(raw: unknown) {
    const input = blocklistSchema.parse(raw);
    const key = `blocklist:${input.kind}`;
    await this.redis.srem(key, input.value.toLowerCase());
    return { ok: true };
  }

  async listBlocklist(kind: "sound" | "hashtag") {
    const values = await this.redis.smembers(`blocklist:${kind}`);
    return { items: values };
  }

  async listAdminHashtags() {
    const [tags, blocked] = await Promise.all([
      this.prisma.client.hashtag.findMany({
        orderBy: { postCount: "desc" },
        take: 100,
        include: { _count: { select: { videos: true } } },
      }),
      this.redis.smembers("blocklist:hashtag"),
    ]);
    const blockedSet = new Set(blocked.map((b) => b.toLowerCase()));
    return {
      items: tags.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        videoCount: Math.max(t.postCount, t._count.videos),
        isBlocked: blockedSet.has(t.name.toLowerCase()),
      })),
      blocked: Array.from(blockedSet),
    };
  }

  async listAdminSounds() {
    const [sounds, muted] = await Promise.all([
      this.prisma.client.sound.findMany({
        where: { deletedAt: null },
        orderBy: [{ licenseType: "desc" }, { createdAt: "desc" }],
        take: 100,
        include: {
          creator: { select: { username: true, displayName: true } },
          _count: { select: { videos: true } },
        },
      }),
      this.redis.smembers("blocklist:sound"),
    ]);
    const mutedSet = new Set(muted.map((m) => m.toLowerCase()));
    return {
      items: sounds.map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist || s.creator?.displayName || s.creator?.username || "Xhare Creator",
        creatorUsername: s.creator?.username || null,
        isOriginal: s.isOriginal,
        isSystem: s.licenseType === "SYSTEM_ROYALTY_FREE" || !s.isOriginal,
        licenseType: s.licenseType || (s.isOriginal ? "ORIGINAL" : "SYSTEM_ROYALTY_FREE"),
        audioUrl: s.audioKey || null,
        coverUrl: s.coverKey || null,
        durationMs: s.durationMs,
        useCount: s._count.videos,
        isMuted: mutedSet.has(s.id.toLowerCase()),
        createdAt: s.createdAt.toISOString(),
      })),
    };
  }

  async createAdminSound(input: {
    title: string;
    artist?: string;
    audioUrl: string;
    coverUrl?: string;
    durationMs?: number;
    genre?: string;
    actorId?: string;
  }) {
    if (!input.title?.trim() || !input.audioUrl?.trim()) {
      throw new BadRequestException("Track title and audio URL are required.");
    }
    const adminUser = input.actorId
      ? await this.prisma.client.user.findUnique({ where: { id: input.actorId } })
      : await this.prisma.client.user.findFirst({
          where: { roles: { some: { role: { key: "SUPER_ADMIN" } } } },
        });
    if (!adminUser) throw new BadRequestException("No administrator found to assign system sound.");

    const sound = await this.prisma.client.sound.create({
      data: {
        creatorId: adminUser.id,
        title: input.title.trim(),
        artist: input.artist?.trim() || "XHARE Official Music",
        audioKey: input.audioUrl.trim(),
        coverKey: input.coverUrl?.trim() || "/images/logo.png",
        durationMs: typeof input.durationMs === "number" ? Math.max(1000, input.durationMs) : 30000,
        licenseType: "SYSTEM_ROYALTY_FREE",
        isOriginal: false,
      },
      include: {
        creator: { select: { username: true, displayName: true } },
      },
    });

    return {
      id: sound.id,
      title: sound.title,
      artist: sound.artist,
      creatorUsername: sound.creator?.username || null,
      isOriginal: false,
      isSystem: true,
      licenseType: "SYSTEM_ROYALTY_FREE",
      audioUrl: sound.audioKey,
      coverUrl: sound.coverKey,
      durationMs: sound.durationMs,
      useCount: 0,
      isMuted: false,
      createdAt: sound.createdAt.toISOString(),
    };
  }

  async deleteAdminSound(id: string) {
    await this.prisma.client.sound.updateMany({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  async endAdminLiveStream(id: string) {
    await this.prisma.client.liveStream.updateMany({
      where: { id },
      data: { status: "ENDED", endedAt: new Date() },
    });
    return { ok: true };
  }

  async transparencyExport() {
    const [users, videos, reports, strikes, bans] = await Promise.all([
      this.prisma.client.user.count(),
      this.prisma.client.video.count(),
      this.prisma.client.report.count(),
      this.prisma.client.strike.count(),
      this.prisma.client.user.count({ where: { isSuspended: true } }),
    ]);
    return {
      generatedAt: new Date().toISOString(),
      users,
      videos,
      reports,
      strikes,
      suspendedAccounts: bans,
    };
  }

  async systemHealth() {
    const t0 = Date.now();
    const db = await this.prisma.client.$queryRaw`SELECT 1`.then(() => "up").catch(() => "down");
    const dbLatencyMs = Math.max(1, Date.now() - t0);

    const t1 = Date.now();
    const redis = await this.redis.ping().then(() => "up").catch(() => "down");
    const redisLatencyMs = Math.max(1, Date.now() - t1);

    const t2 = Date.now();
    let bunnyStatus: "up" | "down" = "down";
    let bunnyVideoCount = 0;
    let bunnyStorageBytes = 0;
    try {
      const bVids = await this.storage.listBunnyVideos(1, 100);
      bunnyStatus = "up";
      bunnyVideoCount = bVids.length;
      bunnyStorageBytes = bVids.reduce((acc, v) => acc + (Number(v.storageSize) || 0), 0);
    } catch {
      bunnyStatus = "down";
    }
    const bunnyLatencyMs = Math.max(1, Date.now() - t2);

    const [emailsSent, onlineVisitors, totalVideos, totalUsers] = await Promise.all([
      this.prisma.client.emailLog.count(),
      this.prisma.client.visitorSession.count({ where: { isOnline: true } }),
      this.prisma.client.video.count({ where: { deletedAt: null } }),
      this.prisma.client.user.count({ where: { deletedAt: null } }),
    ]);
    return {
      status: db === "up" && redis === "up" && bunnyStatus === "up" ? "ok" : "degraded",
      database: db,
      dbLatencyMs,
      redis,
      redisLatencyMs,
      bunnyStatus,
      bunnyLatencyMs,
      bunnyLibraryId: this.storage.getLibraryId(),
      bunnyCdnHostname: this.storage.getCdnHostname(),
      bunnyVideoCount,
      bunnyStorageMb: Number((bunnyStorageBytes / (1024 * 1024)).toFixed(2)),
      apiUptimeSeconds: Math.round(process.uptime()),
      smtpConfigured: this.mail.isConfigured,
      emailsSent,
      onlineVisitors,
      totalVideos,
      totalUsers,
      checkedAt: new Date().toISOString(),
    };
  }

  getAdsOverview() { return this.advertising.overview(); }

  createAdCampaign(input: unknown) { return this.advertising.create(input); }

  updateAdCampaign(id: string, input: unknown) { return this.advertising.updateCampaign(id, input); }

  deleteAdCampaign(id: string) { return this.advertising.deleteCampaign(id); }

  duplicateAdCampaign(id: string) { return this.advertising.duplicateCampaign(id); }

  updateAdCampaignStatus(id: string, status: string) { return this.advertising.status(id, status); }

  getAdCampaignReport(id: string) { return this.advertising.getCampaignReport(id); }

  getAdCampaignReportCsv(id: string) { return this.advertising.getCampaignReportCsv(id); }

  resolveVastTag(input: unknown) { return this.advertising.resolveVastTag(input); }

  getAdsMediaKit() { return this.advertising.getMediaKit(); }

  updateSmartLinksConfig(input: unknown) { return this.advertising.saveSettings(input); }

  recordAdReport(id: string, input: unknown) { return this.advertising.recordReport(id, input); }

}

type MaskedUser<T> = Omit<T, "email" | "phone" | "passwordHash"> & {
  email: string | null;
  phone: string | null;
};

function maskUser<T extends { email?: string | null; phone?: string | null; passwordHash?: string }>(user: T): MaskedUser<T> {
  const { passwordHash: _pw, ...rest } = user;
  return {
    ...rest,
    email: user.email ? maskEmail(user.email) : null,
    phone: user.phone ? maskPhone(user.phone) : null,
  } as MaskedUser<T>;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  const visible = (local ?? "").slice(0, 2);
  return `${visible}***@${domain ?? ""}`;
}

function maskPhone(phone: string): string {
  if (phone.length <= 4) return "****";
  return `****${phone.slice(-4)}`;
}
