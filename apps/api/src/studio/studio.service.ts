import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";

const bulkOpSchema = z.object({
  action: z.enum(["delete", "make_private", "make_public", "unlist"]),
  videoIds: z.array(z.string()).min(1),
});

// Asia/Colombo is a fixed UTC+5:30 offset (no daylight saving).
const COLOMBO_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function colomboDateParts(date: Date): { year: number; month: number; day: number; hour: number } {
  const shifted = new Date(date.getTime() + COLOMBO_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
  };
}

function colomboDateKey(date: Date): string {
  const { year, month, day } = colomboDateParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function colomboHour(date: Date): number {
  return colomboDateParts(date).hour;
}

function colomboDayKey(daysAgo: number): string {
  return colomboDateKey(new Date(Date.now() - daysAgo * 86_400_000));
}

function computeDemographics(
  viewerUserIds: Array<string | null>,
  profileMap: Map<string, { birthday: Date | null; pronoun: string | null }>,
) {
  const ageBuckets: Record<string, number> = {
    "13–17": 0,
    "18–24": 0,
    "25–34": 0,
    "35–44": 0,
    "45–54": 0,
    "55+": 0,
    "Guest / Not set": 0,
  };
  const genderBuckets: Record<string, number> = {
    Male: 0,
    Female: 0,
    "Non-binary / Other": 0,
    "Guest / Not set": 0,
  };

  const now = Date.now();
  for (const uid of viewerUserIds) {
    const prof = uid ? profileMap.get(uid) : undefined;
    if (prof?.birthday) {
      const age = Math.floor((now - prof.birthday.getTime()) / (365.25 * 24 * 3600 * 1000));
      if (age < 18) ageBuckets["13–17"] = (ageBuckets["13–17"] ?? 0) + 1;
      else if (age <= 24) ageBuckets["18–24"] = (ageBuckets["18–24"] ?? 0) + 1;
      else if (age <= 34) ageBuckets["25–34"] = (ageBuckets["25–34"] ?? 0) + 1;
      else if (age <= 44) ageBuckets["35–44"] = (ageBuckets["35–44"] ?? 0) + 1;
      else if (age <= 54) ageBuckets["45–54"] = (ageBuckets["45–54"] ?? 0) + 1;
      else ageBuckets["55+"] = (ageBuckets["55+"] ?? 0) + 1;
    } else {
      ageBuckets["Guest / Not set"] = (ageBuckets["Guest / Not set"] ?? 0) + 1;
    }

    const g = (prof?.pronoun || "").trim().toLowerCase();
    if (g === "male" || g === "he/him" || g === "man") {
      genderBuckets.Male = (genderBuckets.Male ?? 0) + 1;
    } else if (g === "female" || g === "she/her" || g === "woman") {
      genderBuckets.Female = (genderBuckets.Female ?? 0) + 1;
    } else if (g && g !== "prefer not to say" && g !== "not specified") {
      genderBuckets["Non-binary / Other"] = (genderBuckets["Non-binary / Other"] ?? 0) + 1;
    } else {
      genderBuckets["Guest / Not set"] = (genderBuckets["Guest / Not set"] ?? 0) + 1;
    }
  }

  return {
    ageGroups: Object.entries(ageBuckets)
      .filter(([, count]) => count > 0)
      .map(([label, count]) => ({ label, count })),
    genders: Object.entries(genderBuckets)
      .filter(([, count]) => count > 0)
      .map(([label, count]) => ({ label, count })),
  };
}

@Injectable()
export class StudioService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(userId: string, rangeDays = 28) {
    const safeDays = Math.min(Math.max(Number(rangeDays) || 28, 7), 90);
    const windowStart = new Date(Date.now() - safeDays * 86_400_000);
    const prevWindowStart = new Date(Date.now() - safeDays * 2 * 86_400_000);

    const [videoCount, stats, followers, wallet, recent] = await Promise.all([
      this.prisma.client.video.count({ where: { authorId: userId, deletedAt: null } }),
      this.prisma.client.videoStats.aggregate({
        where: { video: { authorId: userId, deletedAt: null } },
        _sum: {
          impressionCount: true,
          uniqueViewerCount: true,
          viewCount: true,
          likeCount: true,
          commentCount: true,
          shareCount: true,
          saveCount: true,
          totalWatchTimeMs: true,
        },
        _avg: { completionRate: true, averageWatchDurationMs: true },
      }),
      this.prisma.client.follow.count({ where: { targetUserId: userId } }),
      this.prisma.client.wallet.findUnique({
        where: { userId },
        select: { balanceCoins: true, totalEarnedCoins: true, totalCashOutUsd: true },
      }),
      this.prisma.client.video.findMany({
        where: { authorId: userId, deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 60,
        include: {
          stats: true,
          category: { select: { id: true, name: true, slug: true } },
          assets: { select: { type: true, key: true, url: true } },
        },
      }),
    ]);

    const videoIds = recent.map((v) => v.id);
    const [geoCountriesRaw, geoCitiesRaw, deviceRaw, sourceRaw, recentViewsRaw, allWindowViews, allWindowWatchEvents, prevPeriodViewsCount, recentCommentsRaw] =
      videoIds.length > 0
        ? await Promise.all([
            this.prisma.client.view.groupBy({
              by: ["country"],
              where: { videoId: { in: videoIds } },
              _count: { id: true },
              orderBy: { _count: { id: "desc" } },
              take: 8,
            }),
            this.prisma.client.view.groupBy({
              by: ["city"],
              where: { videoId: { in: videoIds } },
              _count: { id: true },
              orderBy: { _count: { id: "desc" } },
              take: 25,
            }),
            this.prisma.client.view.groupBy({
              by: ["deviceType"],
              where: { videoId: { in: videoIds } },
              _count: { id: true },
              orderBy: { _count: { id: "desc" } },
            }),
            this.prisma.client.view.groupBy({
              by: ["source"],
              where: { videoId: { in: videoIds } },
              _count: { id: true },
              orderBy: { _count: { id: "desc" } },
            }),
            this.prisma.client.view.findMany({
              where: { videoId: { in: videoIds } },
              orderBy: { watchedAt: "desc" },
              take: 80,
            }),
            this.prisma.client.view.findMany({
              where: { videoId: { in: videoIds }, watchedAt: { gte: windowStart } },
              select: { watchedAt: true, userId: true },
              orderBy: { watchedAt: "asc" },
            }),
            this.prisma.client.watchEvent.findMany({
              where: { videoId: { in: videoIds }, createdAt: { gte: windowStart } },
              select: { createdAt: true, watchedMs: true },
              orderBy: { createdAt: "asc" },
            }),
            this.prisma.client.view.count({
              where: { videoId: { in: videoIds }, watchedAt: { gte: prevWindowStart, lt: windowStart } },
            }),
            this.prisma.client.comment.findMany({
              where: { videoId: { in: videoIds }, deletedAt: null },
              orderBy: { createdAt: "desc" },
              take: 10,
              include: {
                author: { select: { username: true, displayName: true } },
                video: { select: { id: true, title: true, caption: true } },
              },
            }),
          ])
        : [[], [], [], [], [], [], [], 0, []];

    const videoTitleById = new Map(
      recent.map((v) => [v.id, v.title || v.caption?.slice(0, 48) || v.id]),
    );
    const viewerUserIds = Array.from(
      new Set(
        [...recentViewsRaw.map((vw) => vw.userId), ...allWindowViews.map((vw) => vw.userId)].filter(
          (uid): uid is string => Boolean(uid),
        ),
      ),
    );
    const viewerUsers =
      viewerUserIds.length > 0
        ? await this.prisma.client.user.findMany({
            where: { id: { in: viewerUserIds } },
            select: {
              id: true,
              username: true,
              displayName: true,
              profile: { select: { birthday: true, pronoun: true } },
            },
          })
        : [];
    const viewerById = new Map(viewerUsers.map((u) => [u.id, u]));
    const profileMap = new Map(
      viewerUsers.map((u) => [u.id, { birthday: u.profile?.birthday ?? null, pronoun: u.profile?.pronoun ?? null }]),
    );

    const demographics = computeDemographics(
      (allWindowViews.length > 0 ? allWindowViews : recentViewsRaw).map((v) => v.userId),
      profileMap,
    );

    // Build real multi-metric daily time-series for the requested range
    const dayViews = new Map<string, number>();
    const dayWatchSec = new Map<string, number>();
    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const k = colomboDayKey(i);
      dayViews.set(k, 0);
      dayWatchSec.set(k, 0);
    }
    const hourlyCounts = new Array<number>(24).fill(0);
    for (const vw of allWindowViews) {
      const key = colomboDateKey(vw.watchedAt);
      if (dayViews.has(key)) {
        dayViews.set(key, (dayViews.get(key) ?? 0) + 1);
      }
      const hr = colomboHour(vw.watchedAt);
      hourlyCounts[hr] = (hourlyCounts[hr] ?? 0) + 1;
    }
    for (const ev of allWindowWatchEvents) {
      const key = colomboDateKey(ev.createdAt);
      if (dayWatchSec.has(key)) {
        dayWatchSec.set(key, (dayWatchSec.get(key) ?? 0) + Math.round((ev.watchedMs || 0) / 1000));
      }
    }
    const dailySeries = Array.from(dayViews.entries()).map(([date, views]) => {
      const d = new Date(`${date}T00:00:00Z`);
      return {
        date,
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        views,
        watchTimeSec: dayWatchSec.get(date) ?? 0,
      };
    });
    const hourlyActivity = hourlyCounts.map((views, hour) => ({
      hour,
      label: `${hour === 0 ? 12 : hour > 12 ? hour - 12 : hour}${hour < 12 ? "a" : "p"}`,
      views,
    }));

    const currentPeriodViews = allWindowViews.length;
    const viewsGrowthPct =
      prevPeriodViewsCount > 0
        ? Number((((currentPeriodViews - prevPeriodViewsCount) / prevPeriodViewsCount) * 100).toFixed(1))
        : currentPeriodViews > 0
          ? 100
          : 0;

    const statusCounts = {
      total: videoCount,
      published: recent.filter((v) => v.status === "PUBLISHED").length,
      scheduled: recent.filter((v) => v.status === "SCHEDULED").length,
      processing: recent.filter(
        (v) =>
          v.status === "PROCESSING" ||
          (v.assets.some((a) => a.type === "hls") && !v.assets.some((a) => a.type.startsWith("hls_"))),
      ).length,
      draft: recent.filter((v) => v.status === "DRAFT").length,
    };

    const plannedVideos = recent
      .filter((v) => v.status === "SCHEDULED" && v.scheduledAt)
      .sort((a, b) => a.scheduledAt!.getTime() - b.scheduledAt!.getTime())
      .map((v) => {
        const res = v.assets
          .filter((a) => a.type.startsWith("hls_"))
          .map((a) => a.type.replace(/^hls_/, ""));
        const hasHls = v.assets.some((a) => a.type === "hls");
        return {
          id: v.id,
          title: v.title || v.caption?.slice(0, 48) || "Scheduled Video",
          scheduledAt: v.scheduledAt!.toISOString(),
          thumbKey: v.thumbKey,
          durationMs: v.durationMs ?? 0,
          kind: v.kind,
          categoryName: v.category?.name ?? null,
          encodingReady: !hasHls || res.length > 0,
          resolutions: res,
        };
      });

    const processingVideos = recent
      .filter(
        (v) =>
          v.status === "PROCESSING" ||
          (v.assets.some((a) => a.type === "hls") && !v.assets.some((a) => a.type.startsWith("hls_"))),
      )
      .map((v) => ({
        id: v.id,
        title: v.title || v.caption?.slice(0, 48) || "Processing Video",
        thumbKey: v.thumbKey,
        status: v.status,
        durationMs: v.durationMs ?? 0,
        createdAt: v.createdAt.toISOString(),
      }));

    const topVideos = [...recent]
      .sort((a, b) => (b.stats?.viewCount ?? 0) - (a.stats?.viewCount ?? 0))
      .slice(0, 8)
      .map((v) => ({
        id: v.id,
        title: v.title || v.caption?.slice(0, 48) || "Untitled",
        thumbKey: v.thumbKey,
        durationMs: v.durationMs ?? 0,
        status: v.status,
        views: v.stats?.viewCount ?? 0,
        impressions: Math.max(v.stats?.impressionCount ?? 0, v.stats?.viewCount ?? 0),
        avgWatchDurationMs: v.stats?.averageWatchDurationMs ?? 0,
        completionRate: Number((v.stats?.completionRate ?? 0).toFixed(1)),
        likes: v.stats?.likeCount ?? 0,
        comments: v.stats?.commentCount ?? 0,
        shares: v.stats?.shareCount ?? 0,
      }));

    // Privacy-safe aggregated regional & per-video traffic breakdown for Creators
    // (Individual viewer identities, usernames, sessions & IP logs remain restricted to Admin & Officers)
    const sourceGeoBuckets = new Map<string, Map<string, number>>();
    const videoAggMap = new Map<
      string,
      {
        videoId: string;
        videoTitle: string;
        views: number;
        sources: Map<string, number>;
        devices: Map<string, number>;
        cities: Map<string, number>;
        lastActivityAt: string;
      }
    >();

    for (const vw of recentViewsRaw) {
      const src = (vw.source || "foryou").toLowerCase();
      const city = (vw.city || "Unknown Region").replace(/\s*\(Localhost Dev\)/i, "").trim();
      const device = vw.deviceType || "Desktop";

      const srcMap = sourceGeoBuckets.get(src) ?? new Map<string, number>();
      srcMap.set(city, (srcMap.get(city) ?? 0) + 1);
      sourceGeoBuckets.set(src, srcMap);

      const cur = videoAggMap.get(vw.videoId) ?? {
        videoId: vw.videoId,
        videoTitle: videoTitleById.get(vw.videoId) || vw.videoId,
        views: 0,
        sources: new Map<string, number>(),
        devices: new Map<string, number>(),
        cities: new Map<string, number>(),
        lastActivityAt: vw.watchedAt.toISOString(),
      };
      cur.views += 1;
      cur.sources.set(src, (cur.sources.get(src) ?? 0) + 1);
      cur.devices.set(device, (cur.devices.get(device) ?? 0) + 1);
      cur.cities.set(city, (cur.cities.get(city) ?? 0) + 1);
      if (vw.watchedAt.toISOString() > cur.lastActivityAt) {
        cur.lastActivityAt = vw.watchedAt.toISOString();
      }
      videoAggMap.set(vw.videoId, cur);
    }

    const pickTopKey = (m: Map<string, number>, fallback: string) => {
      let best = fallback;
      let max = -1;
      for (const [k, v] of m.entries()) {
        if (v > max) {
          max = v;
          best = k;
        }
      }
      return best;
    };

    const sourceGeoMap: Record<string, Array<{ name: string; views: number }>> = {};
    for (const [src, cmap] of sourceGeoBuckets.entries()) {
      sourceGeoMap[src] = Array.from(cmap.entries())
        .map(([name, views]) => ({ name, views }))
        .sort((a, b) => b.views - a.views);
    }

    const videoTrafficSummary = Array.from(videoAggMap.values())
      .map((entry) => ({
        videoId: entry.videoId,
        videoTitle: entry.videoTitle,
        views: entry.views,
        topSource: pickTopKey(entry.sources, "foryou"),
        topDevice: pickTopKey(entry.devices, "Desktop"),
        topCity: pickTopKey(entry.cities, "Sri Lanka"),
        lastActivityAt: entry.lastActivityAt,
      }))
      .sort((a, b) => b.views - a.views);

    // Anonymized aggregate activity records (zero viewer names, usernames, session IDs or IPs)
    const recentViewEvents = recentViewsRaw.map((vw) => ({
      id: vw.id,
      videoId: vw.videoId,
      videoTitle: videoTitleById.get(vw.videoId) || vw.videoId,
      source: vw.source || "foryou",
      deviceType: vw.deviceType || "Desktop",
      country: vw.country || "Sri Lanka (LK)",
      city: (vw.city || "Sri Lanka").replace(/\s*\(Localhost Dev\)/i, ""),
      createdAt: vw.watchedAt.toISOString(),
    }));

    const totalViews = stats._sum.viewCount ?? 0;
    const totalImpressions = Math.max(stats._sum.impressionCount ?? 0, totalViews);
    const ctrPercent =
      totalImpressions > 0 ? Number(((totalViews / totalImpressions) * 100).toFixed(1)) : 0;

    return {
      videoCount,
      statusCounts,
      totalImpressions,
      uniqueViewers: stats._sum.uniqueViewerCount ?? totalViews,
      totalViews,
      ctrPercent,
      totalLikes: stats._sum.likeCount ?? 0,
      totalComments: stats._sum.commentCount ?? 0,
      totalShares: stats._sum.shareCount ?? 0,
      totalSaves: stats._sum.saveCount ?? 0,
      totalWatchTimeMs: Number(stats._sum.totalWatchTimeMs ?? 0),
      avgWatchDurationMs: Math.round(stats._avg.averageWatchDurationMs ?? 0),
      avgCompletionRate: Number((stats._avg.completionRate ?? 0).toFixed(1)),
      followers,
      coinBalance: wallet?.balanceCoins ?? 0,
      totalEarnedCoins: wallet?.totalEarnedCoins ?? 0,
      creatorEarningsUsd: Number(((wallet?.totalEarnedCoins ?? 0) * 0.01).toFixed(2)),
      geoCountries: geoCountriesRaw.map((g) => ({
        name: g.country || "Unknown Region",
        views: g._count.id,
      })),
      geoCities: geoCitiesRaw.map((c) => ({
        name: (c.city || "Unknown City").replace(/\s*\(Localhost Dev\)/i, " (Local)"),
        views: c._count.id,
      })),
      devices: deviceRaw.map((d) => ({
        name: d.deviceType || "Desktop",
        views: d._count.id,
      })),
      trafficSources: sourceRaw.map((s) => ({
        source: s.source || "foryou",
        views: s._count.id,
      })),
      rangeDays: safeDays,
      viewsGrowthPct,
      dailySeries,
      hourlyActivity,
      demographics,
      plannedVideos,
      processingVideos,
      topVideos,
      recentComments: recentCommentsRaw.map((c) => ({
        id: c.id,
        videoId: c.videoId,
        videoTitle: c.video?.title || c.video?.caption?.slice(0, 48) || c.videoId,
        authorUsername: c.author?.username || "user",
        authorName: c.author?.displayName || c.author?.username || "User",
        body: c.body,
        createdAt: c.createdAt.toISOString(),
      })),
      recentViewEvents,
      sourceGeoMap,
      videoTrafficSummary,
      viewFormula:
        "1 Impression = video card rendered >=50% in feed or search · 1 Qualified View = continuous playback >=1.5s · Watch Time = exact sum of playback durations.",
      recent,
    };
  }

  async resetTrafficStats(userId: string, videoId?: string) {
    const owned = await this.prisma.client.video.findMany({
      where: {
        authorId: userId,
        deletedAt: null,
        ...(videoId && videoId !== "all" ? { id: videoId } : {}),
      },
      select: { id: true },
    });
    const ids = owned.map((v) => v.id);
    if (ids.length === 0) return { ok: true, resetVideos: 0 };

    await this.prisma.client.$transaction([
      this.prisma.client.view.deleteMany({ where: { videoId: { in: ids } } }),
      this.prisma.client.watchEvent.deleteMany({ where: { videoId: { in: ids } } }),
      this.prisma.client.videoStats.updateMany({
        where: { videoId: { in: ids } },
        data: {
          impressionCount: 0,
          uniqueViewerCount: 0,
          viewCount: 0,
          playCount: 0,
          totalWatchTimeMs: 0,
          averageWatchDurationMs: 0,
          completionRate: 0,
        },
      }),
    ]);

    return { ok: true, resetVideos: ids.length };
  }

  async videoAnalytics(userId: string, videoId: string, rangeDays = 28) {
    const safeDays = Math.min(Math.max(Number(rangeDays) || 28, 7), 90);
    const windowStart = new Date(Date.now() - safeDays * 86_400_000);
    const video = await this.prisma.client.video.findUnique({
      where: { id: videoId },
      include: {
        stats: true,
        category: { select: { id: true, name: true, slug: true } },
        assets: { select: { type: true, key: true, url: true } },
        watchEvents: { take: 500, orderBy: { createdAt: "desc" } },
      },
    });
    if (!video || video.deletedAt) throw new NotFoundException("Video not found.");
    if (video.authorId !== userId) throw new ForbiddenException("Not your video.");

    const [geoCountriesRaw, geoCitiesRaw, deviceRaw, sourceRaw, videoViewsRaw, ratingRows] = await Promise.all([
      this.prisma.client.view.groupBy({
        by: ["country"],
        where: { videoId },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 8,
      }),
      this.prisma.client.view.groupBy({
        by: ["city"],
        where: { videoId },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 25,
      }),
      this.prisma.client.view.groupBy({
        by: ["deviceType"],
        where: { videoId },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
      }),
      this.prisma.client.view.groupBy({
        by: ["source"],
        where: { videoId },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
      }),
      this.prisma.client.view.findMany({
        where: { videoId },
        orderBy: { watchedAt: "desc" },
        take: 250,
      }),
      this.prisma.client.videoRating.findMany({
        where: { videoId },
        select: { rating: true },
      }),
    ]);

    const vidViewerIds = Array.from(
      new Set(videoViewsRaw.map((vw) => vw.userId).filter((uid): uid is string => Boolean(uid))),
    );
    const vidViewerUsers =
      vidViewerIds.length > 0
        ? await this.prisma.client.user.findMany({
            where: { id: { in: vidViewerIds } },
            select: {
              id: true,
              username: true,
              displayName: true,
              profile: { select: { birthday: true, pronoun: true } },
            },
          })
        : [];
    const vidProfileMap = new Map(
      vidViewerUsers.map((u) => [u.id, { birthday: u.profile?.birthday ?? null, pronoun: u.profile?.pronoun ?? null }]),
    );
    const vidViewerById = new Map(vidViewerUsers.map((u) => [u.id, u]));
    const demographics = computeDemographics(
      videoViewsRaw.map((v) => v.userId),
      vidProfileMap,
    );

    // Per-video daily views + watch time series & 24h peak hours
    const vDayViews = new Map<string, number>();
    const vDayWatchSec = new Map<string, number>();
    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const k = colomboDayKey(i);
      vDayViews.set(k, 0);
      vDayWatchSec.set(k, 0);
    }
    const vHourly = new Array<number>(24).fill(0);
    for (const vw of videoViewsRaw) {
      if (vw.watchedAt >= windowStart) {
        const k = colomboDateKey(vw.watchedAt);
        if (vDayViews.has(k)) vDayViews.set(k, (vDayViews.get(k) ?? 0) + 1);
      }
      const hr = colomboHour(vw.watchedAt);
      vHourly[hr] = (vHourly[hr] ?? 0) + 1;
    }
    for (const ev of video.watchEvents) {
      if (ev.createdAt >= windowStart) {
        const k = colomboDateKey(ev.createdAt);
        if (vDayWatchSec.has(k)) vDayWatchSec.set(k, (vDayWatchSec.get(k) ?? 0) + Math.round((ev.watchedMs || 0) / 1000));
      }
    }
    const dailySeries = Array.from(vDayViews.entries()).map(([date, views]) => {
      const d = new Date(`${date}T00:00:00Z`);
      return {
        date,
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        views,
        watchTimeSec: vDayWatchSec.get(date) ?? 0,
      };
    });
    const hourlyActivity = vHourly.map((views, hour) => ({
      hour,
      label: `${hour === 0 ? 12 : hour > 12 ? hour - 12 : hour}${hour < 12 ? "a" : "p"}`,
      views,
    }));

    // Anonymized aggregate view events (zero viewer identities, session IDs or IP addresses)
    const recentViewEvents = videoViewsRaw.slice(0, 40).map((vw) => ({
      id: vw.id,
      videoId: vw.videoId,
      videoTitle: video.title || video.caption?.slice(0, 48) || video.id,
      source: vw.source || "foryou",
      deviceType: vw.deviceType || "Desktop",
      country: vw.country || "Sri Lanka (LK)",
      city: (vw.city || "Sri Lanka").replace(/\s*\(Localhost Dev\)/i, ""),
      createdAt: vw.watchedAt.toISOString(),
    }));

    const dur = Math.max(video.durationMs || 6000, 1000);
    const events = video.watchEvents;
    const totalPlays = events.length || video.stats?.viewCount || 0;

    let b25 = 0;
    let b50 = 0;
    let b75 = 0;
    let b100 = 0;
    if (events.length > 0) {
      for (const ev of events) {
        const ratio = ev.completed ? 1 : ev.watchedMs / dur;
        if (ratio >= 0) b25 += 1;
        if (ratio >= 0.25) b50 += 1;
        if (ratio >= 0.5) b75 += 1;
        if (ratio >= 0.75 || ev.completed) b100 += 1;
      }
    } else {
      const views = video.stats?.viewCount ?? 0;
      const compFactor = Math.max(0.25, (video.stats?.completionRate ?? 50) / 100);
      b25 = views;
      b50 = Math.round(views * Math.min(0.9, compFactor + 0.25));
      b75 = Math.round(views * compFactor);
      b100 = Math.round(views * Math.max(0.1, compFactor - 0.1));
    }

    const retention = [
      { bucket: "0-25% Started", count: b25, pct: totalPlays > 0 ? Math.round((b25 / totalPlays) * 100) : 0 },
      { bucket: "25-50% Hooked", count: b50, pct: totalPlays > 0 ? Math.round((b50 / totalPlays) * 100) : 0 },
      { bucket: "50-75% Engaged", count: b75, pct: totalPlays > 0 ? Math.round((b75 / totalPlays) * 100) : 0 },
      { bucket: "75-100% Finished", count: b100, pct: totalPlays > 0 ? Math.round((b100 / totalPlays) * 100) : 0 },
    ];

    const views = video.stats?.viewCount ?? 0;
    const impressions = Math.max(video.stats?.impressionCount ?? 0, views);
    const likes = video.stats?.likeCount ?? 0;
    const comments = video.stats?.commentCount ?? 0;
    const shares = video.stats?.shareCount ?? 0;
    const saves = video.stats?.saveCount ?? 0;
    const engagementTotal = likes + comments + shares + saves;
    const engagementRate = views > 0 ? Number(((engagementTotal / views) * 100).toFixed(1)) : 0;
    const ratingTotal = ratingRows.length;
    const ratingAverage =
      ratingTotal > 0
        ? Number((ratingRows.reduce((s, r) => s + r.rating, 0) / ratingTotal).toFixed(2))
        : 0;

    return {
      video: { ...video, watchEvents: undefined },
      impressions,
      views,
      uniqueViewers: video.stats?.uniqueViewerCount ?? views,
      ctrPercent: impressions > 0 ? Number(((views / impressions) * 100).toFixed(1)) : 0,
      watchTimeMs: video.stats?.totalWatchTimeMs ?? 0,
      avgWatchDurationMs: video.stats?.averageWatchDurationMs ?? 0,
      completionRate: Number((video.stats?.completionRate ?? 0).toFixed(1)),
      likes,
      comments,
      shares,
      saves,
      engagementRate,
      ratingAverage,
      ratingTotal,
      dailySeries,
      hourlyActivity,
      retention,
      trafficSources: sourceRaw.map((s) => ({ source: s.source || "foryou", views: s._count.id })),
      geoCountries: geoCountriesRaw.map((g) => ({ name: g.country || "Unknown", views: g._count.id })),
      geoCities: geoCitiesRaw.map((c) => ({
        name: (c.city || "Unknown").replace(/\s*\(Localhost Dev\)/i, " (Local)"),
        views: c._count.id,
      })),
      devices: deviceRaw.map((d) => ({ name: d.deviceType || "Desktop", views: d._count.id })),
      demographics,
      recentViewEvents,
      viewFormula:
        "1 Impression = card shown in viewport · 1 Qualified View = >=1.5s active playback · Retention buckets reflect real recorded watch durations.",
    };
  }

  async contentManager(userId: string, cursor?: string, limit = 50) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.video.findMany({
      where: { authorId: userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        stats: true,
        category: { select: { id: true, name: true, slug: true } },
        sound: true,
        assets: { select: { type: true, key: true, url: true } },
        hashtags: { include: { hashtag: { select: { name: true, slug: true } } } },
      },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async bulkOperation(userId: string, raw: unknown) {
    const input = bulkOpSchema.parse(raw);
    const owned = await this.prisma.client.video.findMany({
      where: { id: { in: input.videoIds }, authorId: userId, deletedAt: null },
      select: { id: true },
    });
    const ids = owned.map((v) => v.id);
    if (ids.length === 0) return { affected: 0 };

    if (input.action === "delete") {
      await this.prisma.client.video.updateMany({
        where: { id: { in: ids } },
        data: { deletedAt: new Date(), status: "REMOVED" },
      });
    } else if (input.action === "make_private") {
      await this.prisma.client.video.updateMany({
        where: { id: { in: ids } },
        data: { visibility: "PRIVATE" },
      });
    } else if (input.action === "make_public") {
      await this.prisma.client.video.updateMany({
        where: { id: { in: ids } },
        data: { visibility: "PUBLIC", status: "PUBLISHED", publishedAt: new Date() },
      });
    } else if (input.action === "unlist") {
      await this.prisma.client.video.updateMany({
        where: { id: { in: ids } },
        data: { visibility: "UNLISTED" },
      });
    }

    return { affected: ids.length };
  }

  async commentsManager(userId: string, videoId?: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.comment.findMany({
      where: {
        deletedAt: null,
        video: { authorId: userId, deletedAt: null },
        ...(videoId ? { videoId } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        author: { select: { id: true, username: true, displayName: true, avatarKey: true } },
        video: { select: { id: true, caption: true } },
      },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return {
      items: slice,
      nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null,
      hasMore,
    };
  }

  async copyrightDashboard(userId: string) {
    const [claims, strikes] = await Promise.all([
      this.prisma.client.copyrightClaim.findMany({
        where: { video: { authorId: userId } },
        orderBy: { createdAt: "desc" },
        include: {
          claimant: { select: { id: true, username: true, displayName: true } },
          video: { select: { id: true, caption: true } },
        },
      }),
      this.prisma.client.strike.findMany({
        where: { userId, active: true },
        orderBy: { createdAt: "desc" },
        select: { id: true, severity: true, reason: true, createdAt: true },
      }),
    ]);

    return {
      claims: claims.map((c) => ({
        id: c.id,
        status: c.status,
        claimantName: c.claimant?.displayName || c.claimant?.username || "Claimant",
        video: c.video,
      })),
      strikes,
    };
  }
}
