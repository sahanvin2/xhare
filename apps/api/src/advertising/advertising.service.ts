import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { lookup as dnsLookup } from "node:dns/promises";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import type Redis from "ioredis";
import { z } from "zod";
import { ALL_SRI_LANKA_TOWNS } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS_CLIENT } from "../redis/redis.constants";
import { MonetizationPolicyService } from "../wallet/monetization-policy.service";
import {
  AD_FORMATS,
  AD_SCHEMA,
  adCampaignSchema,
  adEventSchema,
  adRecallSchema,
  adReportSchema,
  adStatusSchema,
  isPrivateOrReservedIp,
  isPublicHttpsUrl,
  smartLinksSchema,
  splitAdRevenue,
  vastResolveSchema,
} from "./advertising.types";
import { countryCode, districtFor, matchesAudience } from "./audience-targeting";

type Row = Record<string, any>;
const n = (value: unknown) => Number(value || 0);
const usd = (value: unknown) => n(value) / 1_000_000;
const formats: Record<string, string> = {
  VAST_PREROLL: "VAST Video Pre-roll",
  VAST_MIDROLL: "VAST Video Mid-roll",
  SMARTLINK: "Article SmartLinks (Outbound)",
  DISPLAY_BANNER: "Display Banners",
};

/** Default delivery guard rails (per viewer session / per network address). */
const DEFAULT_FREQUENCY_CAP_PER_HOUR = 3;
const IP_IMPRESSION_CAP_PER_HOUR = 40;
const TOKEN_TTL_SEC = 3600;
const MAX_VAST_BYTES = 512 * 1024;
const EPHEMERAL_REPORT_SECRET = randomBytes(32).toString("hex");

/** Neutral, generic distractor labels for blind aided Brand Recall surveys (no fake advertisers billed). */
const RECALL_DISTRACTORS = [
  "Serendib Cloud",
  "LankaWave Telecom",
  "CeylonPay",
  "IslandMart",
  "KandyRoast Co.",
  "ColomboGo",
  "GalleGrid Energy",
  "NovaByte LK",
];

const deviceFromUa = (ua = "") =>
  /ipad|tablet|kindle|silk/i.test(ua) ? "TABLET" : /mobi|android|iphone|ipod/i.test(ua) ? "MOBILE" : "DESKTOP";
const osFromUa = (ua = "") =>
  /android/i.test(ua)
    ? "Android"
    : /iphone|ipad|ipod/i.test(ua)
      ? "iOS"
      : /windows/i.test(ua)
        ? "Windows"
        : /mac os|macintosh/i.test(ua)
          ? "macOS"
          : /linux|cros/i.test(ua)
            ? "Linux"
            : undefined;

export const creativeKind = (url: string, format: string): "video" | "image" | "link" | "vast" => {
  const path = url.split("?")[0]!.toLowerCase();
  if (format === "SMARTLINK") return "link";
  if (/\.(xml)$/.test(path) || /[?&](vast|tag)=/i.test(url)) return "vast";
  if (/\.(mp4|webm|m4v|mov|m3u8)$/.test(path) || (path.includes("/media/view") && /post-videos|video|\.(mp4|webm|mov|m3u8)/i.test(url))) {
    return "video";
  }
  if (/\.(png|jpe?g|webp|gif|avif|svg)$/.test(path) || (path.includes("/media/view") && /\.(png|jpe?g|webp|gif|avif)/i.test(url))) {
    return "image";
  }
  if (format === "DISPLAY_BANNER") return url ? "image" : "link";
  return url ? "video" : "link";
};

function xmlEscape(input: string): string {
  return String(input || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function csvCell(value: unknown): string {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

function stripCdata(raw: string): string {
  return raw.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/i, "$1").trim();
}

function buildRecallOptions(advertiser: string, seed: string): Array<{ label: string; value: "RECALLED" | "OTHER" }> {
  const cleanAdv = advertiser.trim().toLowerCase();
  const pool = RECALL_DISTRACTORS.filter((d) => d.toLowerCase() !== cleanAdv);
  const hash = createHash("sha256").update(seed).digest();
  const firstIdx = hash[0]! % pool.length;
  let secondIdx = hash[1]! % pool.length;
  if (secondIdx === firstIdx) secondIdx = (firstIdx + 1) % pool.length;
  const items: Array<{ label: string; value: "RECALLED" | "OTHER" }> = [
    { label: advertiser.trim(), value: "RECALLED" },
    { label: pool[firstIdx]!, value: "OTHER" },
    { label: pool[secondIdx]!, value: "OTHER" },
  ];
  const order = hash[2]! % 6;
  const perms: [number, number, number][] = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  const [a, b, c] = perms[order]!;
  return [items[a]!, items[b]!, items[c]!];
}

function wilsonBounds(successes: number, total: number): { lowPct: number; highPct: number } | null {
  if (total <= 0) return null;
  const zScore = 1.96;
  const p = successes / total;
  const denom = 1 + (zScore * zScore) / total;
  const center = (p + (zScore * zScore) / (2 * total)) / denom;
  const margin = (zScore * Math.sqrt((p * (1 - p) + (zScore * zScore) / (4 * total)) / total)) / denom;
  return {
    lowPct: Math.max(0, Number(((center - margin) * 100).toFixed(1))),
    highPct: Math.min(100, Number(((center + margin) * 100).toFixed(1))),
  };
}

interface ImpressionToken {
  c: string;
  cr: string | null;
  country: string;
  district: string;
  device: string;
  ts: number;
  sid: string;
  preview?: boolean;
}

@Injectable()
export class AdvertisingService implements OnModuleInit {
  private ready?: Promise<void>;
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: MonetizationPolicyService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async onModuleInit() {
    await this.ensureSchema();
  }

  ensureSchema(): Promise<void> {
    return (this.ready ??= (async () => {
      for (const sql of AD_SCHEMA) await this.prisma.client.$executeRawUnsafe(sql);
      // Preserve authored legacy campaign configurations; never import seeded fake campaigns or fake metrics.
      const legacy = await this.redis.get("admin:ads:campaigns").catch(() => null);
      if (legacy) {
        let items: unknown;
        try {
          items = JSON.parse(legacy);
        } catch {
          items = [];
        }
        if (Array.isArray(items)) {
          for (const item of items) {
            if (["camp_vast_01", "camp_smartlink_02", "camp_banner_03"].includes(item?.id)) continue;
            const parsed = adCampaignSchema.safeParse(
              item && {
                name: item.name,
                advertiser: item.advertiser,
                format: item.format,
                budgetUsd: item.budgetUsd,
                cpmUsd: item.cpmUsd,
                creativeUrl: item.creativeUrl,
                destinationUrl: item.destinationUrl,
                targeting: item.targeting,
              },
            );
            if (parsed.success && typeof item.id === "string") await this.insertCampaign(item.id, parsed.data, "PAUSED");
          }
        }
      }
    })().catch((error) => {
      this.ready = undefined;
      throw error;
    }));
  }

  private parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
    }
    return parsed.data;
  }

  private reportSecret(): string {
    return (
      process.env.AD_REPORT_SECRET ||
      process.env.JWT_ACCESS_SECRET ||
      process.env.JWT_SECRET ||
      EPHEMERAL_REPORT_SECRET
    );
  }

  shareTokenFor(campaignId: string): string {
    return createHmac("sha256", this.reportSecret())
      .update(`xhare:ad-report:v1:${campaignId}`)
      .digest("base64url")
      .slice(0, 32);
  }

  verifyShareToken(campaignId: string, providedKey?: string): boolean {
    if (!providedKey || typeof providedKey !== "string") return false;
    const expected = Buffer.from(this.shareTokenFor(campaignId), "utf8");
    const actual = Buffer.from(providedKey.trim(), "utf8");
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(expected, actual);
  }

  private async insertCampaign(id: string, config: z.infer<typeof adCampaignSchema>, status: string) {
    await this.prisma.client.$executeRaw`
      INSERT INTO xhare_ad_campaigns(id,config,status,budget_micros,cpm_micros)
      VALUES (${id},${JSON.stringify(config)}::jsonb,${status},${Math.round(config.budgetUsd * 1e6)},${Math.round(config.cpmUsd * 1e6)})
      ON CONFLICT(id) DO NOTHING`;
  }

  private campaign(row: Row) {
    const impressions = n(row.impressions);
    const clicks = n(row.clicks);
    const completions = n(row.completions);
    const skips = n(row.skips);
    const q25 = n(row.q25);
    const q50 = n(row.q50);
    const q75 = n(row.q75);
    const recallResponses = n(row.recall_responses);
    const recalledCount = n(row.recalled_count);
    const shareKey = this.shareTokenFor(row.id);
    return {
      ...row.config,
      headline: row.config?.headline || "",
      ctaLabel: row.config?.ctaLabel || "",
      skipAfterSec: row.config?.skipAfterSec ?? 5,
      recallEnabled: row.config?.recallEnabled !== false,
      id: row.id,
      status: row.status,
      budgetUsd: usd(row.budget_micros),
      spentUsd: usd(row.spent_micros),
      cpmUsd: usd(row.cpm_micros),
      pricingModel: row.config?.pricingModel || "CPM",
      impressions,
      clicks,
      completions,
      skips,
      q25,
      q50,
      q75,
      vtrPct: impressions ? (completions / impressions) * 100 : 0,
      ecpmUsd: impressions ? (usd(row.spent_micros) / impressions) * 1000 : 0,
      ctr: impressions ? (clicks / impressions) * 100 : 0,
      avgWatchTimeSec: impressions ? n(row.watch_ms) / impressions / 1000 : 0,
      skipRatePct: impressions ? (skips / impressions) * 100 : 0,
      recallResponses,
      recalledCount,
      recallRatePct: recallResponses ? (recalledCount / recallResponses) * 100 : null,
      shareKey,
      sharePath: `/ads/report/${encodeURIComponent(row.id)}?key=${shareKey}`,
      smartlinkPath: `/api/v1/ads/go/${encodeURIComponent(row.id)}`,
      vastXmlPath: `/api/v1/ads/vast/${encodeURIComponent(row.id)}.xml`,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async settings() {
    await this.ensureSchema();
    const [row] = await this.prisma.client.$queryRaw<Row[]>`SELECT config FROM xhare_ad_settings WHERE id='smartlinks'`;
    const stored = row?.config || {};
    const revenueSharePercent = typeof stored.revenueSharePercent === "number" ? stored.revenueSharePercent : 60;
    const minPayoutUsd = typeof this.policy?.summary === "function" ? this.policy.summary().minimumUsd : 10;
    return {
      enabled: Boolean(stored.enabled ?? false),
      provider: stored.provider || "Monetag Direct / XHARE Ad Engine",
      fallbackProvider: stored.fallbackProvider ?? "Adsterra SmartLink",
      revenueSharePercent,
      antiAdblockBypass: Boolean(stored.antiAdblockBypass ?? false),
      targetingGeo: Array.isArray(stored.targetingGeo) && stored.targetingGeo.length ? stored.targetingGeo : ["LK"],
      directSmartlinkUrl: typeof stored.directSmartlinkUrl === "string" ? stored.directSmartlinkUrl : "",
      vastTagUrl: typeof stored.vastTagUrl === "string" ? stored.vastTagUrl : "",
      skipAfterSec: typeof stored.skipAfterSec === "number" ? stored.skipAfterSec : 5,
      frequencyCapPerHour: typeof stored.frequencyCapPerHour === "number" ? stored.frequencyCapPerHour : DEFAULT_FREQUENCY_CAP_PER_HOUR,
      usdToLkrRate: typeof stored.usdToLkrRate === "number" ? stored.usdToLkrRate : 300,
      platformSharePercent: 100 - revenueSharePercent,
      minPayoutLkr: 3000,
      minPayoutUsd,
    };
  }

  async overview() {
    await this.ensureSchema();
    const db = this.prisma.client;
    const [campaigns, totals, recallTotals, formatRows, geoRows, deviceRows, smartlinksConfig, dailyRows, providerRows] =
      await Promise.all([
        db.$queryRaw<Row[]>`
          WITH rep AS (
            SELECT campaign_id,
              SUM(impressions) AS impressions, SUM(clicks) AS clicks, SUM(completions) AS completions,
              SUM(watch_time_ms) AS watch_ms, SUM(skips) AS skips,
              SUM(q25) AS q25, SUM(q50) AS q50, SUM(q75) AS q75
            FROM xhare_ad_reports GROUP BY campaign_id
          ),
          rec AS (
            SELECT campaign_id,
              COUNT(*) AS recall_responses,
              COUNT(*) FILTER (WHERE recalled) AS recalled_count
            FROM xhare_ad_recall GROUP BY campaign_id
          )
          SELECT c.*,
            COALESCE(rep.impressions,0)::text AS impressions,
            COALESCE(rep.clicks,0)::text AS clicks,
            COALESCE(rep.completions,0)::text AS completions,
            COALESCE(rep.watch_ms,0)::text AS watch_ms,
            COALESCE(rep.skips,0)::text AS skips,
            COALESCE(rep.q25,0)::text AS q25,
            COALESCE(rep.q50,0)::text AS q50,
            COALESCE(rep.q75,0)::text AS q75,
            COALESCE(rec.recall_responses,0)::text AS recall_responses,
            COALESCE(rec.recalled_count,0)::text AS recalled_count
          FROM xhare_ad_campaigns c
          LEFT JOIN rep ON rep.campaign_id = c.id
          LEFT JOIN rec ON rec.campaign_id = c.id
          ORDER BY c.created_at DESC`,
        db.$queryRaw<Row[]>`
          SELECT
            COALESCE(SUM(impressions) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text impressions,
            COALESCE(SUM(clicks) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text clicks,
            COALESCE(SUM(revenue_micros) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text revenue,
            COALESCE(SUM(creator_micros) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text creator_revenue,
            COALESCE(SUM(platform_micros) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text platform_revenue,
            COALESCE(SUM(revenue_micros) FILTER(WHERE occurred_at < NOW()-INTERVAL '30 days'),0)::text previous_revenue,
            COALESCE(SUM(watch_time_ms) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text watch_ms,
            COALESCE(SUM(skips) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text skips,
            COALESCE(SUM(completions) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text completions,
            COALESCE(SUM(q25) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text q25,
            COALESCE(SUM(q50) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text q50,
            COALESCE(SUM(q75) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text q75
          FROM xhare_ad_reports WHERE occurred_at >= NOW()-INTERVAL '60 days'`,
        db.$queryRaw<Row[]>`
          SELECT
            COUNT(*)::text AS total_responses,
            COUNT(*) FILTER (WHERE recalled)::text AS recalled_count,
            COUNT(*) FILTER (WHERE response = 'OTHER')::text AS other_count,
            COUNT(*) FILTER (WHERE response = 'UNSURE')::text AS unsure_count
          FROM xhare_ad_recall WHERE created_at >= NOW()-INTERVAL '30 days'`,
        db.$queryRaw<Row[]>`
          SELECT c.config->>'format' format, SUM(r.impressions)::text impressions, SUM(r.clicks)::text clicks, SUM(r.revenue_micros)::text revenue
          FROM xhare_ad_reports r JOIN xhare_ad_campaigns c ON c.id=r.campaign_id
          WHERE r.occurred_at >= NOW()-INTERVAL '30 days' GROUP BY c.config->>'format'`,
        db.$queryRaw<Row[]>`
          SELECT country, SUM(impressions)::text impressions, SUM(clicks)::text clicks
          FROM xhare_ad_reports WHERE occurred_at >= NOW()-INTERVAL '30 days'
          GROUP BY country ORDER BY SUM(impressions) DESC`,
        db.$queryRaw<Row[]>`
          SELECT device, SUM(impressions)::text impressions, SUM(clicks)::text clicks
          FROM xhare_ad_reports WHERE occurred_at >= NOW()-INTERVAL '30 days'
          GROUP BY device ORDER BY SUM(impressions) DESC`,
        this.settings(),
        db.$queryRaw<Row[]>`
          SELECT (occurred_at AT TIME ZONE 'Asia/Colombo')::date::text day,
            SUM(impressions)::text impressions, SUM(clicks)::text clicks,
            SUM(completions)::text completions, SUM(skips)::text skips,
            SUM(revenue_micros)::text revenue
          FROM xhare_ad_reports
          WHERE occurred_at >= NOW()-INTERVAL '14 days' GROUP BY 1 ORDER BY 1`,
        db.$queryRaw<Row[]>`
          SELECT provider, SUM(impressions)::text impressions, SUM(clicks)::text clicks,
            SUM(revenue_micros)::text revenue, SUM(creator_micros)::text creator, SUM(platform_micros)::text platform
          FROM xhare_ad_reports
          WHERE occurred_at >= NOW()-INTERVAL '30 days' GROUP BY provider ORDER BY SUM(revenue_micros) DESC`,
      ]);

    const total = totals[0] || {};
    const rec = recallTotals[0] || {};
    const impressions = n(total.impressions);
    const revenue = usd(total.revenue);
    const recallResponses = n(rec.total_responses);
    const recalledCount = n(rec.recalled_count);
    const percentage = (count: unknown) => (impressions ? (n(count) / impressions) * 100 : 0);
    const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    const mappedCampaigns = campaigns.map((row) => this.campaign(row));
    const totalBudgetUsd = mappedCampaigns.reduce((acc, c) => acc + c.budgetUsd, 0);
    const totalSpentUsd = mappedCampaigns.reduce((acc, c) => acc + c.spentUsd, 0);
    const activeCampaigns = mappedCampaigns.filter((c) => c.status === "ACTIVE").length;

    return {
      metrics: {
        totalImpressions: impressions,
        totalClicks: n(total.clicks),
        totalCompletions: n(total.completions),
        totalSkips: n(total.skips),
        q25: n(total.q25),
        q50: n(total.q50),
        q75: n(total.q75),
        ctr: percentage(total.clicks),
        avgEcpm: impressions ? (revenue / impressions) * 1000 : 0,
        totalRevenueUsd: revenue,
        totalCreatorUsd: usd(total.creator_revenue),
        totalPlatformUsd: usd(total.platform_revenue),
        avgWatchTimeSec: impressions ? n(total.watch_ms) / impressions / 1000 : 0,
        skipRatePct: percentage(total.skips),
        completionRatePct: percentage(total.completions),
        revenueChangePct: n(total.previous_revenue) ? (n(total.revenue) / n(total.previous_revenue) - 1) * 100 : null,
        recallResponses,
        recalledCount,
        recallRatePct: recallResponses ? (recalledCount / recallResponses) * 100 : null,
        usdToLkrRate: smartlinksConfig.usdToLkrRate,
        activeCampaigns,
        totalBudgetUsd,
        totalSpentUsd,
      },
      formatBreakdown: formatRows.map((row) => ({
        formatKey: row.format,
        format: formats[row.format] || row.format,
        impressions: n(row.impressions),
        clicks: n(row.clicks),
        revenueUsd: usd(row.revenue),
        share: percentage(row.impressions),
        ecpm: n(row.impressions) ? (usd(row.revenue) / n(row.impressions)) * 1000 : 0,
      })),
      geoDistribution: geoRows.map((row) => ({
        country: /^[A-Z]{2}$/.test(row.country) && row.country !== "ZZ" ? regionNames.of(row.country) || row.country : "Unknown Region",
        code: row.country,
        sharePct: percentage(row.impressions),
        impressions: n(row.impressions),
        clicks: n(row.clicks),
      })),
      deviceBreakdown: deviceRows.map((row) => ({
        device: row.device,
        impressions: n(row.impressions),
        clicks: n(row.clicks),
        sharePct: percentage(row.impressions),
      })),
      campaigns: mappedCampaigns,
      smartlinksConfig,
      daily: dailyRows.map((row) => ({
        day: row.day,
        impressions: n(row.impressions),
        clicks: n(row.clicks),
        completions: n(row.completions),
        skips: n(row.skips),
        revenueUsd: usd(row.revenue),
      })),
      providers: providerRows.map((row) => ({
        provider: row.provider,
        label: row.provider === "xhare-direct" ? "XHARE Direct Delivery (First-Party)" : row.provider,
        impressions: n(row.impressions),
        clicks: n(row.clicks),
        revenueUsd: usd(row.revenue),
        creatorUsd: usd(row.creator),
        platformUsd: usd(row.platform),
      })),
      source: "first-party-delivery-and-verified-provider-reports",
      currency: "USD",
      timezone: "Asia/Colombo",
    };
  }

  async create(raw: unknown) {
    const config = this.parse(adCampaignSchema, raw);
    await this.ensureSchema();
    const status = config.creativeUrl || config.format === "SMARTLINK" ? "ACTIVE" : "PAUSED";
    const id = `camp_${randomUUID()}`;
    await this.insertCampaign(id, config, status);
    const shareKey = this.shareTokenFor(id);
    return {
      ...config,
      id,
      status,
      spentUsd: 0,
      impressions: 0,
      clicks: 0,
      completions: 0,
      ctr: 0,
      recallResponses: 0,
      recalledCount: 0,
      recallRatePct: null,
      shareKey,
      sharePath: `/ads/report/${encodeURIComponent(id)}?key=${shareKey}`,
      smartlinkPath: `/api/v1/ads/go/${encodeURIComponent(id)}`,
      vastXmlPath: `/api/v1/ads/vast/${encodeURIComponent(id)}.xml`,
    };
  }

  async updateCampaign(id: string, raw: unknown) {
    const config = this.parse(adCampaignSchema, raw);
    await this.ensureSchema();
    const budgetMicros = Math.round(config.budgetUsd * 1e6);
    const cpmMicros = Math.round(config.cpmUsd * 1e6);
    return this.prisma.client.$transaction(async (tx) => {
      const [existing] = await tx.$queryRaw<Row[]>`SELECT * FROM xhare_ad_campaigns WHERE id=${id} FOR UPDATE`;
      if (!existing) throw new NotFoundException("Campaign not found.");
      const spent = n(existing.spent_micros);
      if (budgetMicros < spent) {
        throw new ConflictException(`Budget cannot be lower than already spent amount ($${(spent / 1e6).toFixed(2)}).`);
      }
      let nextStatus = existing.status;
      if (existing.status === "EXHAUSTED" && budgetMicros > spent) nextStatus = "PAUSED";
      if (existing.status === "ACTIVE" && !config.creativeUrl && config.format !== "SMARTLINK") nextStatus = "PAUSED";
      await tx.$executeRaw`
        UPDATE xhare_ad_campaigns
        SET config=${JSON.stringify(config)}::jsonb, budget_micros=${budgetMicros}, cpm_micros=${cpmMicros},
            status=${nextStatus}, updated_at=NOW()
        WHERE id=${id}`;
      return { ok: true, id, status: nextStatus, ...config, spentUsd: usd(spent) };
    });
  }

  async deleteCampaign(id: string) {
    await this.ensureSchema();
    return this.prisma.client.$transaction(async (tx) => {
      const [existing] = await tx.$queryRaw<Row[]>`SELECT id FROM xhare_ad_campaigns WHERE id=${id} FOR UPDATE`;
      if (!existing) throw new NotFoundException("Campaign not found.");
      await tx.$executeRaw`DELETE FROM xhare_ad_recall WHERE campaign_id=${id}`;
      await tx.$executeRaw`DELETE FROM xhare_ad_reports WHERE campaign_id=${id}`;
      await tx.$executeRaw`DELETE FROM xhare_ad_campaigns WHERE id=${id}`;
      return { ok: true, id };
    });
  }

  async duplicateCampaign(id: string) {
    await this.ensureSchema();
    const [existing] = await this.prisma.client.$queryRaw<Row[]>`SELECT * FROM xhare_ad_campaigns WHERE id=${id}`;
    if (!existing) throw new NotFoundException("Campaign not found.");
    const copyName = `${String(existing.config?.name || "Campaign").slice(0, 150)} (Copy)`;
    const parsed = this.parse(adCampaignSchema, { ...existing.config, name: copyName });
    const newId = `camp_${randomUUID()}`;
    await this.insertCampaign(newId, parsed, "PAUSED");
    return { ok: true, id: newId, status: "PAUSED", ...parsed };
  }

  async status(id: string, raw: unknown) {
    const status = this.parse(adStatusSchema, raw);
    await this.ensureSchema();
    return this.prisma.client.$transaction(async (tx) => {
      const [campaign] = await tx.$queryRaw<Row[]>`SELECT * FROM xhare_ad_campaigns WHERE id=${id} FOR UPDATE`;
      if (!campaign) throw new NotFoundException("Campaign not found.");
      if (campaign.status === "ENDED" && status !== "ENDED") throw new ConflictException("Ended campaigns cannot be restarted.");
      if (
        status === "ACTIVE" &&
        (n(campaign.spent_micros) >= n(campaign.budget_micros) || (!campaign.config.creativeUrl && campaign.config.format !== "SMARTLINK"))
      ) {
        throw new ConflictException("This campaign needs an available budget and a creative before activation.");
      }
      await tx.$executeRaw`UPDATE xhare_ad_campaigns SET status=${status},updated_at=NOW() WHERE id=${id}`;
      return { ok: true, status };
    });
  }

  async saveSettings(raw: unknown) {
    const config = this.parse(smartLinksSchema, raw);
    await this.ensureSchema();
    const { minPayoutUsd: _ignored, ...saved } = config;
    await this.prisma.client.$executeRaw`
      INSERT INTO xhare_ad_settings(id,config) VALUES ('smartlinks',${JSON.stringify(saved)}::jsonb)
      ON CONFLICT(id) DO UPDATE SET config=EXCLUDED.config,updated_at=NOW()`;
    return this.settings();
  }

  /** Only trusted administrators can reconcile provider reports; no public endpoint can mint revenue. */
  async recordReport(campaignId: string, raw: unknown) {
    const report = this.parse(adReportSchema, raw);
    await this.ensureSchema();
    const id = randomUUID();
    return this.prisma.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${report.provider}:${report.reportId}`},0))`;
      const [previous] = await tx.$queryRaw<Row[]>`
        SELECT id,campaign_id,payload FROM xhare_ad_reports WHERE provider=${report.provider} AND report_id=${report.reportId}`;
      if (previous) {
        if (previous.campaign_id !== campaignId || JSON.stringify(previous.payload) !== JSON.stringify(JSON.parse(JSON.stringify(report)))) {
          const canonical = (value: Row) => JSON.stringify(Object.keys(value).sort().map((key) => [key, value[key]]));
          if (previous.campaign_id !== campaignId || canonical(previous.payload) !== canonical(report)) {
            throw new ConflictException("This provider report ID has already been used with different data.");
          }
        }
        return { ok: true, duplicate: true, id: previous.id };
      }
      const [campaign] = await tx.$queryRaw<Row[]>`SELECT * FROM xhare_ad_campaigns WHERE id=${campaignId} FOR UPDATE`;
      if (!campaign) throw new NotFoundException("Campaign not found.");
      if (!campaign.config.targeting.countries.includes(report.country) || !campaign.config.targeting.devices.includes(report.device)) {
        throw new BadRequestException("Report targeting does not match this campaign.");
      }
      const targeting = campaign.config.targeting;
      if ((targeting.ageMin > 18 || targeting.ageMax < 65) && (report.ageMin === undefined || report.ageMax === undefined)) {
        throw new BadRequestException("Age-restricted campaigns require the report's age range.");
      }
      if (targeting.gender && targeting.gender !== "ALL" && report.gender !== targeting.gender) {
        throw new BadRequestException("Report gender does not match targeting.");
      }
      if ((report.ageMin !== undefined && report.ageMin < targeting.ageMin) || (report.ageMax !== undefined && report.ageMax > targeting.ageMax)) {
        throw new BadRequestException("Report ages do not match targeting.");
      }
      if (report.country === "LK" && targeting.districts?.length && (!report.district || !targeting.districts.includes(report.district))) {
        throw new BadRequestException("Report district does not match targeting.");
      }
      const localTowns =
        targeting.cities?.filter(
          (town: string) =>
            !targeting.districts?.length || ALL_SRI_LANKA_TOWNS.some((item) => item.town === town && item.district === report.district),
        ) || [];
      if (report.country === "LK" && localTowns.length && (!report.city || !localTowns.includes(report.city))) {
        throw new BadRequestException("Report town does not match targeting.");
      }
      const model = campaign.config.pricingModel || "CPM";
      const cost =
        model === "CPC"
          ? Math.round(campaign.config.cpcUsd * 1e6) * report.clicks
          : model === "CPV"
            ? Math.round(campaign.config.cpvUsd * 1e6) * report.completions
            : Math.round(n(campaign.cpm_micros) / 1000) * report.impressions;
      if (n(campaign.spent_micros) + cost > n(campaign.budget_micros)) {
        throw new ConflictException("Report exceeds the campaign budget; reconcile the campaign before importing.");
      }
      const [settings] = await tx.$queryRaw<Row[]>`SELECT config FROM xhare_ad_settings WHERE id='smartlinks'`;
      const creatorPercent = settings?.config?.revenueSharePercent ?? 60;
      const revenue = Math.round(report.verifiedRevenueUsd * 1e6);
      const split = splitAdRevenue(revenue, creatorPercent);
      const reportDistrict = report.district || (report.country === "LK" ? districtFor(report.city ?? null, null) || "" : "");
      await tx.$executeRaw`
        INSERT INTO xhare_ad_reports(id,campaign_id,provider,report_id,payload,impressions,clicks,completions,skips,watch_time_ms,
          revenue_micros,creator_micros,platform_micros,creator_percent,country,district,device,occurred_at)
        VALUES (${id},${campaignId},${report.provider},${report.reportId},${JSON.stringify(report)}::jsonb,
          ${report.impressions},${report.clicks},${report.completions},${report.skips},${report.watchTimeMs},
          ${revenue},${split.creatorMicros},${split.platformMicros},${creatorPercent},${report.country},${reportDistrict},
          ${report.device},${new Date(report.occurredAt)})`;
      await tx.$executeRaw`
        UPDATE xhare_ad_campaigns SET spent_micros=spent_micros+${cost},
          status=CASE WHEN spent_micros+${cost}>=budget_micros THEN 'EXHAUSTED' ELSE status END,updated_at=NOW()
        WHERE id=${campaignId}`;
      let creditedCoins = 0;
      if (report.creatorId && split.creatorMicros > 0) {
        const creator = await tx.user.findUnique({ where: { id: report.creatorId }, select: { isSuspended: true } });
        if (!creator || creator.isSuspended) throw new BadRequestException("Creator is unavailable for settlement.");
        await tx.$executeRaw`INSERT INTO xhare_ad_creator_earnings(user_id) VALUES (${report.creatorId}) ON CONFLICT DO NOTHING`;
        const [earnings] = await tx.$queryRaw<Row[]>`SELECT * FROM xhare_ad_creator_earnings WHERE user_id=${report.creatorId} FOR UPDATE`;
        const nextMicros = n(earnings.total_micros) + split.creatorMicros;
        creditedCoins = Math.floor(nextMicros / 10000) - n(earnings.credited_coins);
        await tx.$executeRaw`
          UPDATE xhare_ad_creator_earnings SET total_micros=${nextMicros},credited_coins=credited_coins+${creditedCoins}
          WHERE user_id=${report.creatorId}`;
        if (creditedCoins > 0) {
          const wallet = await tx.wallet.upsert({
            where: { userId: report.creatorId },
            create: { userId: report.creatorId, balanceCoins: creditedCoins, totalEarnedCoins: creditedCoins },
            update: { balanceCoins: { increment: creditedCoins }, totalEarnedCoins: { increment: creditedCoins } },
          });
          await tx.coinLedgerEntry.create({
            data: {
              id: `ad_${id}`,
              userId: report.creatorId,
              type: "AD_REVENUE",
              amount: creditedCoins,
              balanceAfter: wallet.balanceCoins,
              relatedId: id,
              reason: `Verified advertising settlement (${creatorPercent}% creator share)`,
            },
          });
        }
      }
      return { ok: true, duplicate: false, id, creditedCoins, creatorPercent, ...split };
    });
  }

  /** Select a matching campaign using supplied signals; selection does not record delivery or revenue. */
  async serveAd(context: {
    format: string;
    country?: string;
    district?: string;
    city?: string;
    device?: string;
    interests?: string[];
    age?: number;
    gender?: string;
    os?: string;
    languages?: string[];
    minutesPerDay?: number;
    personalization?: boolean;
    excludeCampaignIds?: string[];
  }) {
    await this.ensureSchema();
    const rows = await this.prisma.client.$queryRaw<Row[]>`
      SELECT * FROM xhare_ad_campaigns
      WHERE status = 'ACTIVE' AND spent_micros < budget_micros
      ORDER BY cpm_micros DESC
    `;

    const format = context.format || "VAST_PREROLL";
    const excluded = new Set(context.excludeCampaignIds || []);
    const eligible = rows.filter((r) => {
      const cfg = r.config;
      if (!cfg || cfg.format !== format || excluded.has(r.id)) return false;
      return matchesAudience(cfg.targeting, {
        country: context.country?.toUpperCase() || null,
        district: context.district?.trim() || null,
        city: context.city?.trim() || null,
        device: context.device?.toUpperCase() || "",
        age: typeof context.age === "number" && Number.isFinite(context.age) ? context.age : null,
        gender: context.gender?.toUpperCase() || null,
        os: context.os || null,
        languages: context.languages,
        interests: context.interests || [],
        minutesPerDay: typeof context.minutesPerDay === "number" && Number.isFinite(context.minutesPerDay) ? context.minutesPerDay : null,
        personalization: context.personalization === true,
      });
    });

    if (!eligible.length) {
      const [settings] = await this.prisma.client.$queryRaw<Row[]>`SELECT config FROM xhare_ad_settings WHERE id='smartlinks'`;
      return {
        matched: false,
        ad: null,
        fallback: {
          provider: settings?.config?.provider || "Monetag VAST",
          fallbackProvider: settings?.config?.fallbackProvider || "Adsterra SmartLink",
          directSmartlinkUrl: settings?.config?.directSmartlinkUrl || "",
          vastTagUrl: settings?.config?.vastTagUrl || "",
        },
      };
    }

    // Rotate eligible sponsors by configured CPM weight.
    const totalWeight = eligible.reduce((acc, c) => acc + Math.max(1, n(c.cpm_micros) / 1e4), 0);
    let rand = Math.random() * totalWeight;
    let selected = eligible[0];
    for (const c of eligible) {
      const weight = Math.max(1, n(c.cpm_micros) / 1e4);
      if (rand <= weight) {
        selected = c;
        break;
      }
      rand -= weight;
    }

    return {
      matched: true,
      ad: {
        campaignId: selected.id,
        advertiser: selected.config.advertiser,
        name: selected.config.name,
        headline: selected.config.headline || "",
        ctaLabel: selected.config.ctaLabel || "",
        skipAfterSec: selected.config.skipAfterSec ?? 5,
        recallEnabled: selected.config.recallEnabled !== false,
        format: selected.config.format,
        creativeUrl: selected.config.creativeUrl,
        destinationUrl: selected.config.destinationUrl,
        pricingModel: selected.config.pricingModel || "CPM",
        cpmUsd: usd(selected.cpm_micros),
      },
      fallback: null,
    };
  }

  private async resolveViewerGeo(input: { country?: string; region?: string; city?: string; ip?: string }) {
    const rawCountry = (input.country || "").trim().toUpperCase();
    let country = /^[A-Z]{2}$/.test(rawCountry) && !["XX", "T1", "ZZ"].includes(rawCountry) ? rawCountry : undefined;
    let region = input.region?.trim() || undefined;
    let city = input.city?.trim() || undefined;

    if ((!country || (country === "LK" && !region && !city)) && input.ip && !isPrivateOrReservedIp(input.ip)) {
      const rows = await this.prisma.client
        .$queryRaw<Row[]>`
          SELECT country, region, city FROM visitor_sessions
          WHERE ip_address = ${input.ip} AND last_seen_at >= NOW() - INTERVAL '7 days'
          ORDER BY last_seen_at DESC LIMIT 1`
        .catch(() => []);
      const row = rows[0];
      if (row) {
        if (!country && row.country) {
          country = countryCode(String(row.country), ["LK", "US", "GB", "AU", "CA", "AE", "IN", "SG", "JP", "KR", "DE", "FR", "IT"]) || undefined;
        }
        if (!region && row.region) region = String(row.region).trim();
        if (!city && row.city) city = String(row.city).trim();
      }
    }

    const district = country === "LK" ? districtFor(city ?? null, region ?? null) || undefined : undefined;
    return { country, region, city, district };
  }

  private async resolveContentOwner(videoId?: string, postId?: string): Promise<string | null> {
    if (videoId) {
      const [owner] = await this.prisma.client
        .$queryRaw<Row[]>`SELECT author_id FROM videos WHERE id=${videoId} AND deleted_at IS NULL`
        .catch(() => []);
      return owner?.author_id ?? null;
    }
    if (postId) {
      const [owner] = await this.prisma.client
        .$queryRaw<Row[]>`SELECT author_id FROM xhare_posts WHERE id=${postId} AND deleted_at IS NULL`
        .catch(() => []);
      return owner?.author_id ?? null;
    }
    return null;
  }

  /**
   * Public delivery entry point. Supports non-billable `previewCampaignId` for vendor/investor demos.
   */
  async serveForViewer(input: {
    format: string;
    country?: string;
    region?: string;
    city?: string;
    ua?: string;
    sid?: string;
    ip?: string;
    videoId?: string;
    postId?: string;
    previewCampaignId?: string;
  }) {
    await this.ensureSchema();
    const settings = await this.settings();
    const device = deviceFromUa(input.ua);
    const ipHash = createHash("sha256").update(input.ip || "unknown").digest("hex").slice(0, 16);
    const sid = (input.sid || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || ipHash;

    // Live investor/vendor preview mode — returns requested campaign with a zero-spend token.
    if (input.previewCampaignId) {
      const [row] = await this.prisma.client.$queryRaw<Row[]>`
        SELECT * FROM xhare_ad_campaigns WHERE id=${input.previewCampaignId.slice(0, 120)}`;
      if (!row?.config) return { matched: false, reason: "preview_not_found", ad: null };
      const cfg = row.config;
      const impressionId = randomUUID();
      const token: ImpressionToken = {
        c: row.id,
        cr: null,
        country: "LK",
        district: "",
        device,
        ts: Date.now(),
        sid,
        preview: true,
      };
      await this.redis.set(`ads:imp:${impressionId}`, JSON.stringify(token), "EX", TOKEN_TTL_SEC);
      const clickTarget = cfg.format === "SMARTLINK" && isPublicHttpsUrl(cfg.creativeUrl || "") ? cfg.creativeUrl : cfg.destinationUrl;
      const recallEnabled = cfg.recallEnabled !== false;
      return {
        matched: true,
        reason: "preview",
        ad: {
          impressionId,
          campaignId: row.id,
          advertiser: cfg.advertiser,
          name: cfg.name,
          headline: cfg.headline || cfg.name,
          ctaLabel: cfg.ctaLabel || (cfg.format === "SMARTLINK" ? "Open resource" : "Visit advertiser"),
          format: cfg.format,
          kind: creativeKind(cfg.creativeUrl || "", cfg.format),
          creativeUrl: cfg.format === "SMARTLINK" ? "" : cfg.creativeUrl || "",
          clickUrl: clickTarget,
          smartlinkGoUrl: `/api/v1/ads/go/${encodeURIComponent(row.id)}?preview=1`,
          skipAfterSec: cfg.skipAfterSec ?? settings.skipAfterSec ?? 5,
          recallEnabled,
          recallOptions: recallEnabled ? buildRecallOptions(cfg.advertiser, impressionId) : [],
          preview: true,
        },
      };
    }

    const format = z.enum(AD_FORMATS).safeParse(input.format);
    if (!format.success) throw new BadRequestException("Unknown ad format.");
    const none = (reason: string) => ({ matched: false, reason, ad: null });

    const hour = Math.floor(Date.now() / 3_600_000);
    const ipKey = `ads:ip:${ipHash}:${hour}`;
    const ipCount = await this.redis.incr(ipKey);
    if (ipCount === 1) await this.redis.expire(ipKey, TOKEN_TTL_SEC);
    if (ipCount > IP_IMPRESSION_CAP_PER_HOUR) return none("rate_limited");

    if (format.data === "SMARTLINK" && !settings.enabled) return none("smartlinks_disabled");

    const geo = await this.resolveViewerGeo({
      country: input.country,
      region: input.region,
      city: input.city,
      ip: input.ip,
    });
    const freqCap = Math.max(1, Math.min(20, settings.frequencyCapPerHour || DEFAULT_FREQUENCY_CAP_PER_HOUR));
    const excluded: string[] = [];
    let served: Awaited<ReturnType<AdvertisingService["serveAd"]>> | undefined;
    for (let attempt = 0; attempt < 6; attempt++) {
      const attemptResult = await this.serveAd({
        format: format.data,
        country: geo.country,
        district: geo.district,
        city: geo.city,
        device,
        os: osFromUa(input.ua),
        excludeCampaignIds: excluded,
      });
      if (!attemptResult.matched || !attemptResult.ad) {
        served = attemptResult;
        break;
      }
      const seen = n(await this.redis.get(`ads:freq:${sid}:${attemptResult.ad.campaignId}`));
      if (seen >= freqCap) {
        excluded.push(attemptResult.ad.campaignId);
        continue;
      }
      served = attemptResult;
      break;
    }
    if (!served?.matched || !served.ad) {
      return { ...none("no_matching_campaign"), fallback: served?.fallback ?? null };
    }

    const creatorId = await this.resolveContentOwner(input.videoId, input.postId);
    const ad = served.ad;
    const impressionId = randomUUID();
    const token: ImpressionToken = {
      c: ad.campaignId,
      cr: creatorId,
      country: geo.country || "ZZ",
      district: geo.district || "",
      device,
      ts: Date.now(),
      sid,
      preview: false,
    };
    await this.redis.set(`ads:imp:${impressionId}`, JSON.stringify(token), "EX", TOKEN_TTL_SEC);
    const clickTarget = ad.format === "SMARTLINK" && isPublicHttpsUrl(ad.creativeUrl || "") ? ad.creativeUrl : ad.destinationUrl;
    const recallEnabled = ad.recallEnabled !== false;
    return {
      matched: true,
      reason: "matched",
      ad: {
        impressionId,
        campaignId: ad.campaignId,
        advertiser: ad.advertiser,
        name: ad.name,
        headline: ad.headline || ad.name,
        ctaLabel: ad.ctaLabel || (ad.format === "SMARTLINK" ? "Open resource" : "Visit advertiser"),
        format: ad.format,
        kind: creativeKind(ad.creativeUrl || "", ad.format),
        creativeUrl: ad.format === "SMARTLINK" ? "" : ad.creativeUrl || "",
        clickUrl: clickTarget,
        smartlinkGoUrl: `/api/v1/ads/go/${encodeURIComponent(ad.campaignId)}?imp=${impressionId}`,
        skipAfterSec: ad.skipAfterSec ?? settings.skipAfterSec ?? 5,
        recallEnabled,
        recallOptions: recallEnabled ? buildRecallOptions(ad.advertiser, impressionId) : [],
        preview: false,
      },
    };
  }

  /**
   * Records one verified delivery event against a served impression token, bills the advertiser in the same
   * transaction (budget can never be overspent), and settles the creator share into the wallet ledger.
   */
  async recordDeliveryEvent(raw: unknown) {
    const body = this.parse(adEventSchema, raw);
    await this.ensureSchema();
    const stored = await this.redis.get(`ads:imp:${body.impressionId}`);
    if (!stored) throw new BadRequestException("This ad session has expired.");
    const token = JSON.parse(stored) as ImpressionToken;

    if (token.preview) {
      return { ok: true, preview: true, duplicate: false, billedMicros: 0, billedUsd: 0, creditedCoins: 0 };
    }

    const slot = body.type === "COMPLETE" || body.type === "SKIP" ? "END" : body.type;
    if (body.type !== "IMPRESSION" && !(await this.redis.get(`ads:seen:${body.impressionId}:IMPRESSION`))) {
      throw new BadRequestException("Report the impression before other events.");
    }
    const seenKey = `ads:seen:${body.impressionId}:${slot}`;
    if (!(await this.redis.set(seenKey, "1", "EX", TOKEN_TTL_SEC, "NX"))) {
      return { ok: true, duplicate: true, billedMicros: 0, billedUsd: 0 };
    }
    // A viewer cannot claim more watch time than has elapsed since the ad was served.
    const watchMs = Math.max(0, Math.min(body.watchMs ?? 0, Date.now() - token.ts, 600_000));
    try {
      const result = await this.prisma.client.$transaction(async (tx) => {
        const [campaign] = await tx.$queryRaw<Row[]>`SELECT * FROM xhare_ad_campaigns WHERE id=${token.c} FOR UPDATE`;
        if (!campaign) throw new NotFoundException("Campaign not found.");
        if (campaign.status !== "ACTIVE") {
          return { ok: false, reason: "campaign_inactive", billedMicros: 0 };
        }
        const cfg = campaign.config;
        const model = cfg.pricingModel || "CPM";
        const cost =
          body.type === "IMPRESSION" && model === "CPM"
            ? Math.round(n(campaign.cpm_micros) / 1000)
            : body.type === "CLICK" && model === "CPC"
              ? Math.round(n(cfg.cpcUsd) * 1e6)
              : body.type === "COMPLETE" && model === "CPV"
                ? Math.round(n(cfg.cpvUsd) * 1e6)
                : 0;
        if (cost > 0 && n(campaign.spent_micros) + cost > n(campaign.budget_micros)) {
          await tx.$executeRaw`UPDATE xhare_ad_campaigns SET status='EXHAUSTED',updated_at=NOW() WHERE id=${token.c}`;
          return { ok: false, reason: "budget_exhausted", billedMicros: 0 };
        }
        const [settings] = await tx.$queryRaw<Row[]>`SELECT config FROM xhare_ad_settings WHERE id='smartlinks'`;
        const creatorPercent = settings?.config?.revenueSharePercent ?? 60;
        let creatorId = token.cr;
        if (creatorId) {
          const creator = await tx.user.findUnique({ where: { id: creatorId }, select: { isSuspended: true } });
          if (!creator || creator.isSuspended) creatorId = null;
        }
        const split = cost > 0 && creatorId ? splitAdRevenue(cost, creatorPercent) : { creatorMicros: 0, platformMicros: cost };
        const eventId = randomUUID();
        const bucket = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000);
        const district = token.district || "";
        const reportId = `direct:${token.c}:${token.country}:${district || "all"}:${token.device}:${bucket.toISOString()}`;
        const impressions = body.type === "IMPRESSION" ? 1 : 0;
        const clicks = body.type === "CLICK" ? 1 : 0;
        const completions = body.type === "COMPLETE" ? 1 : 0;
        const skips = body.type === "SKIP" ? 1 : 0;
        const q25 = body.type === "QUARTILE_25" ? 1 : 0;
        const q50 = body.type === "QUARTILE_50" ? 1 : 0;
        const q75 = body.type === "QUARTILE_75" ? 1 : 0;
        const addedWatchMs = body.type === "COMPLETE" || body.type === "SKIP" ? watchMs : 0;

        await tx.$executeRaw`
          INSERT INTO xhare_ad_reports(id,campaign_id,provider,report_id,payload,impressions,clicks,completions,skips,q25,q50,q75,watch_time_ms,
            revenue_micros,creator_micros,platform_micros,creator_percent,country,district,device,occurred_at)
          VALUES (${eventId},${token.c},'xhare-direct',${reportId},
            ${JSON.stringify({ aggregated: "hourly", source: "first-party-player-events", district: district || undefined })}::jsonb,
            ${impressions},${clicks},${completions},${skips},${q25},${q50},${q75},${addedWatchMs},
            ${cost},${split.creatorMicros},${split.platformMicros},${creatorPercent},${token.country},${district},${token.device},${bucket})
          ON CONFLICT (provider,report_id) DO UPDATE SET
            impressions=xhare_ad_reports.impressions+EXCLUDED.impressions,
            clicks=xhare_ad_reports.clicks+EXCLUDED.clicks,
            completions=xhare_ad_reports.completions+EXCLUDED.completions,
            skips=xhare_ad_reports.skips+EXCLUDED.skips,
            q25=xhare_ad_reports.q25+EXCLUDED.q25,
            q50=xhare_ad_reports.q50+EXCLUDED.q50,
            q75=xhare_ad_reports.q75+EXCLUDED.q75,
            watch_time_ms=xhare_ad_reports.watch_time_ms+EXCLUDED.watch_time_ms,
            revenue_micros=xhare_ad_reports.revenue_micros+EXCLUDED.revenue_micros,
            creator_micros=xhare_ad_reports.creator_micros+EXCLUDED.creator_micros,
            platform_micros=xhare_ad_reports.platform_micros+EXCLUDED.platform_micros`;
        if (cost > 0) {
          await tx.$executeRaw`
            UPDATE xhare_ad_campaigns SET spent_micros=spent_micros+${cost},
              status=CASE WHEN spent_micros+${cost}>=budget_micros THEN 'EXHAUSTED' ELSE status END,updated_at=NOW()
            WHERE id=${token.c}`;
        }
        let creditedCoins = 0;
        if (creatorId && split.creatorMicros > 0) {
          await tx.$executeRaw`INSERT INTO xhare_ad_creator_earnings(user_id) VALUES (${creatorId}) ON CONFLICT DO NOTHING`;
          const [earnings] = await tx.$queryRaw<Row[]>`SELECT * FROM xhare_ad_creator_earnings WHERE user_id=${creatorId} FOR UPDATE`;
          const nextMicros = n(earnings.total_micros) + split.creatorMicros;
          creditedCoins = Math.floor(nextMicros / 10000) - n(earnings.credited_coins);
          await tx.$executeRaw`
            UPDATE xhare_ad_creator_earnings SET total_micros=${nextMicros},credited_coins=credited_coins+${creditedCoins}
            WHERE user_id=${creatorId}`;
          if (creditedCoins > 0) {
            const wallet = await tx.wallet.upsert({
              where: { userId: creatorId },
              create: { userId: creatorId, balanceCoins: creditedCoins, totalEarnedCoins: creditedCoins },
              update: { balanceCoins: { increment: creditedCoins }, totalEarnedCoins: { increment: creditedCoins } },
            });
            await tx.coinLedgerEntry.create({
              data: {
                id: `ad_${eventId}`,
                userId: creatorId,
                type: "AD_REVENUE",
                amount: creditedCoins,
                balanceAfter: wallet.balanceCoins,
                relatedId: eventId,
                reason: `Advertising delivery (${creatorPercent}% creator share)`,
              },
            });
          }
        }
        return { ok: true, billedMicros: cost, creditedCoins };
      });
      if (result.ok && body.type === "IMPRESSION") {
        const freqKey = `ads:freq:${token.sid}:${token.c}`;
        if ((await this.redis.incr(freqKey)) === 1) await this.redis.expire(freqKey, TOKEN_TTL_SEC);
      }
      if (!result.ok) await this.redis.del(seenKey);
      return { ...result, duplicate: false, billedUsd: usd(result.billedMicros) };
    } catch (error) {
      await this.redis.del(seenKey);
      throw error;
    }
  }

  /** Records one blind aided Brand Recall response tied to a verified impression token. */
  async recordRecall(raw: unknown) {
    const body = this.parse(adRecallSchema, raw);
    await this.ensureSchema();
    const stored = await this.redis.get(`ads:imp:${body.impressionId}`);
    if (!stored) throw new BadRequestException("This ad session has expired.");
    const token = JSON.parse(stored) as ImpressionToken;
    const recalled = body.response === "RECALLED";
    if (token.preview) {
      return { ok: true, preview: true, duplicate: false, recalled, response: body.response };
    }
    if (!(await this.redis.get(`ads:seen:${body.impressionId}:IMPRESSION`))) {
      throw new BadRequestException("Recall requires a verified impression first.");
    }
    const id = `rec_${randomUUID()}`;
    const inserted = await this.prisma.client.$queryRaw<Row[]>`
      INSERT INTO xhare_ad_recall(id, campaign_id, impression_id, recalled, response, country, device)
      VALUES (${id}, ${token.c}, ${body.impressionId}, ${recalled}, ${body.response}, ${token.country}, ${token.device})
      ON CONFLICT (impression_id) DO NOTHING
      RETURNING id`;
    return { ok: true, duplicate: inserted.length === 0, recalled, response: body.response };
  }

  /**
   * Verified SmartLink redirect (`GET /api/v1/ads/go/:campaignId`).
   * Validates public HTTPS destination (blocks open-redirect / SSRF) and deduplicates direct clicks per IP/hour.
   */
  async resolveSmartLinkRedirect(
    campaignId: string,
    opts: { imp?: string; preview?: string; ip?: string; ua?: string; country?: string; region?: string; city?: string; postId?: string; videoId?: string },
  ): Promise<{ url: string; tracked: boolean; preview: boolean }> {
    await this.ensureSchema();
    const [row] = await this.prisma.client.$queryRaw<Row[]>`SELECT * FROM xhare_ad_campaigns WHERE id=${campaignId}`;
    if (!row?.config) throw new NotFoundException("SmartLink campaign not found.");
    const cfg = row.config;
    const dest = cfg.format === "SMARTLINK" && isPublicHttpsUrl(cfg.creativeUrl || "") ? cfg.creativeUrl : cfg.destinationUrl;
    if (!isPublicHttpsUrl(dest)) throw new BadRequestException("Campaign destination must be a public HTTPS URL.");
    if (opts.preview === "1") return { url: dest, tracked: false, preview: true };

    // Case 1: Viewer clicked from a freshly served impression token.
    if (opts.imp && z.string().uuid().safeParse(opts.imp).success) {
      const stored = await this.redis.get(`ads:imp:${opts.imp}`);
      if (stored) {
        const tok = JSON.parse(stored) as ImpressionToken;
        if (tok.c === campaignId) {
          if (tok.preview) return { url: dest, tracked: false, preview: true };
          if (!(await this.redis.get(`ads:seen:${opts.imp}:IMPRESSION`))) {
            await this.recordDeliveryEvent({ impressionId: opts.imp, type: "IMPRESSION" }).catch(() => {});
          }
          const clickRes = await this.recordDeliveryEvent({ impressionId: opts.imp, type: "CLICK" }).catch(() => null);
          return { url: dest, tracked: Boolean(clickRes?.ok && !clickRes?.duplicate), preview: false };
        }
      }
    }

    // Case 2: Direct shared SmartLink click (articles, WhatsApp, bio) — IP-deduped once per hour per campaign.
    if (row.status !== "ACTIVE" || n(row.spent_micros) >= n(row.budget_micros)) {
      return { url: dest, tracked: false, preview: false };
    }
    const ipHash = createHash("sha256").update(opts.ip || "unknown").digest("hex").slice(0, 16);
    const hour = Math.floor(Date.now() / 3_600_000);
    const ipKey = `ads:ip:${ipHash}:${hour}`;
    const ipCount = await this.redis.incr(ipKey);
    if (ipCount === 1) await this.redis.expire(ipKey, TOKEN_TTL_SEC);
    if (ipCount > IP_IMPRESSION_CAP_PER_HOUR) return { url: dest, tracked: false, preview: false };

    const dedupKey = `ads:go:${ipHash}:${campaignId}:${hour}`;
    if (!(await this.redis.set(dedupKey, "1", "EX", TOKEN_TTL_SEC, "NX"))) {
      return { url: dest, tracked: false, preview: false };
    }

    const geo = await this.resolveViewerGeo({ country: opts.country, region: opts.region, city: opts.city, ip: opts.ip });
    const device = deviceFromUa(opts.ua);
    const creatorId = await this.resolveContentOwner(opts.videoId, opts.postId);
    const syntheticImp = randomUUID();
    const token: ImpressionToken = {
      c: campaignId,
      cr: creatorId,
      country: geo.country || "ZZ",
      district: geo.district || "",
      device,
      ts: Date.now(),
      sid: ipHash,
      preview: false,
    };
    await this.redis.set(`ads:imp:${syntheticImp}`, JSON.stringify(token), "EX", TOKEN_TTL_SEC);
    await this.recordDeliveryEvent({ impressionId: syntheticImp, type: "IMPRESSION" }).catch(() => {});
    const res = await this.recordDeliveryEvent({ impressionId: syntheticImp, type: "CLICK" }).catch(() => null);
    return { url: dest, tracked: Boolean(res?.ok), preview: false };
  }

  /** Safe outbound citation SmartLink redirect (`GET /api/v1/ads/smartlink?url=...`). */
  async resolveOutboundSmartLink(rawUrl: string): Promise<string> {
    if (!rawUrl || !isPublicHttpsUrl(rawUrl)) {
      throw new BadRequestException("Outbound SmartLink requires a valid public HTTPS URL.");
    }
    const settings = await this.settings();
    if (settings.enabled && settings.directSmartlinkUrl && isPublicHttpsUrl(settings.directSmartlinkUrl)) {
      if (settings.directSmartlinkUrl.includes("{url}")) {
        return settings.directSmartlinkUrl.replace("{url}", encodeURIComponent(rawUrl));
      }
    }
    return rawUrl;
  }

  /** Generates a spec-compliant VAST 4.0 XML tag for an XHARE video campaign. */
  async buildVastXml(campaignId: string, origin: string): Promise<string> {
    await this.ensureSchema();
    const [row] = await this.prisma.client.$queryRaw<Row[]>`SELECT * FROM xhare_ad_campaigns WHERE id=${campaignId}`;
    if (!row?.config) throw new NotFoundException("Campaign not found.");
    const cfg = row.config;
    const base = /^https?:\/\//i.test(origin) ? origin.replace(/\/$/, "") : "https://xhare.cc";
    const rawCreative = String(cfg.creativeUrl || "");
    const mediaUrl = rawCreative
      ? /^https?:\/\//i.test(rawCreative)
        ? rawCreative
        : `${base}${rawCreative.startsWith("/") ? "" : "/"}${rawCreative}`
      : "";
    const skipSec = Math.max(3, Math.min(15, Number(cfg.skipAfterSec ?? 5)));
    const skipOffset = `00:00:${String(skipSec).padStart(2, "0")}`;
    const clickThrough = `${base}/api/v1/ads/go/${encodeURIComponent(row.id)}`;
    const lower = mediaUrl.split("?")[0]!.toLowerCase();
    const mimeType = lower.endsWith(".m3u8")
      ? "application/x-mpegURL"
      : lower.endsWith(".webm")
        ? "video/webm"
        : lower.endsWith(".mov")
          ? "video/quicktime"
          : "video/mp4";
    const delivery = lower.endsWith(".m3u8") ? "streaming" : "progressive";
    const hasVideo = mediaUrl && (cfg.format === "VAST_PREROLL" || cfg.format === "VAST_MIDROLL" || creativeKind(mediaUrl, cfg.format) === "video");

    if (!hasVideo) {
      return `<?xml version="1.0" encoding="UTF-8"?>\n<VAST version="4.0"/>\n`;
    }

    return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<VAST version="4.0" xmlns:xs="http://www.w3.org/2001/XMLSchema">`,
      `  <Ad id="${xmlEscape(row.id)}">`,
      `    <InLine>`,
      `      <AdSystem version="1.0">XHARE Ad Engine</AdSystem>`,
      `      <AdTitle>${xmlEscape(cfg.name)}</AdTitle>`,
      `      <Advertiser>${xmlEscape(cfg.advertiser)}</Advertiser>`,
      `      <Description>${xmlEscape(cfg.headline || cfg.name)}</Description>`,
      `      <Pricing model="${xmlEscape((cfg.pricingModel || "CPM").toLowerCase())}" currency="USD">${usd(row.cpm_micros).toFixed(3)}</Pricing>`,
      `      <Creatives>`,
      `        <Creative id="${xmlEscape(row.id)}_linear" sequence="1">`,
      `          <Linear skipoffset="${skipOffset}">`,
      `            <Duration>00:00:15</Duration>`,
      `            <VideoClicks>`,
      `              <ClickThrough id="xhare-click"><![CDATA[${clickThrough}]]></ClickThrough>`,
      `            </VideoClicks>`,
      `            <MediaFiles>`,
      `              <MediaFile id="mf_${xmlEscape(row.id)}" delivery="${delivery}" type="${mimeType}" width="1280" height="720" scalable="true" maintainAspectRatio="true"><![CDATA[${mediaUrl}]]></MediaFile>`,
      `            </MediaFiles>`,
      `          </Linear>`,
      `        </Creative>`,
      `      </Creatives>`,
      `    </InLine>`,
      `  </Ad>`,
      `</VAST>`,
      ``,
    ].join("\n");
  }

  /** SSRF-safe VAST 2.0–4.0 XML tag resolver & validator for Admin CRM. */
  async resolveVastTag(raw: unknown) {
    const { tagUrl } = this.parse(vastResolveSchema, raw);
    let currentUrl = tagUrl;
    let wrappersFollowed = 0;
    let lastXml = "";
    const visited = new Set<string>();

    for (let depth = 0; depth < 4; depth++) {
      if (!isPublicHttpsUrl(currentUrl)) throw new BadRequestException("VAST tag URL must be a public HTTPS endpoint.");
      if (visited.has(currentUrl)) throw new BadRequestException("VAST wrapper redirect loop detected.");
      visited.add(currentUrl);

      const parsed = new URL(currentUrl);
      const addrs = await dnsLookup(parsed.hostname, { all: true }).catch(() => {
        throw new BadRequestException(`Unable to resolve VAST hostname: ${parsed.hostname}`);
      });
      if (!addrs.length || addrs.some((a) => isPrivateOrReservedIp(a.address))) {
        throw new BadRequestException("Blocked non-public IP address in VAST tag resolution.");
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      let text = "";
      try {
        const res = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: { Accept: "application/xml, text/xml, */*", "User-Agent": "XHARE-VAST-Validator/1.0" },
        });
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get("location");
          if (!loc) throw new BadRequestException("VAST endpoint returned empty redirect.");
          currentUrl = new URL(loc, currentUrl).toString();
          wrappersFollowed++;
          continue;
        }
        if (!res.ok) throw new BadRequestException(`VAST endpoint returned HTTP ${res.status}.`);
        const buf = await res.arrayBuffer();
        if (buf.byteLength > MAX_VAST_BYTES) throw new BadRequestException("VAST XML response exceeds 512 KB limit.");
        text = new TextDecoder("utf-8").decode(buf);
      } catch (err: any) {
        if (err instanceof BadRequestException) throw err;
        throw new BadRequestException(err?.name === "AbortError" ? "VAST tag request timed out (6s)." : `VAST fetch failed: ${err?.message || "network error"}`);
      } finally {
        clearTimeout(timeout);
      }

      lastXml = text;
      const wrapperMatch = /<VASTAdTagURI[^>]*>([\s\S]*?)<\/VASTAdTagURI>/i.exec(text);
      if (wrapperMatch?.[1]) {
        const nextUrl = stripCdata(wrapperMatch[1]);
        if (isPublicHttpsUrl(nextUrl)) {
          currentUrl = nextUrl;
          wrappersFollowed++;
          continue;
        }
      }
      break;
    }

    const version = /<VAST[^>]*version=["']([^"']+)["']/i.exec(lastXml)?.[1] || "unknown";
    const title = stripCdata(/<AdTitle[^>]*>([\s\S]*?)<\/AdTitle>/i.exec(lastXml)?.[1] || "");
    const duration = stripCdata(/<Duration[^>]*>([\s\S]*?)<\/Duration>/i.exec(lastXml)?.[1] || "");
    const clickThroughRaw = stripCdata(/<ClickThrough[^>]*>([\s\S]*?)<\/ClickThrough>/i.exec(lastXml)?.[1] || "");
    const clickThrough = isPublicHttpsUrl(clickThroughRaw) ? clickThroughRaw : "";
    const impressionTrackers = (lastXml.match(/<Impression[^>]*>/gi) || []).length;

    const mediaFiles: Array<{ url: string; type: string; width: number | null; height: number | null }> = [];
    const mediaRegex = /<MediaFile([^>]*)>([\s\S]*?)<\/MediaFile>/gi;
    let m: RegExpExecArray | null;
    while ((m = mediaRegex.exec(lastXml)) !== null) {
      const attrs = m[1] || "";
      const url = stripCdata(m[2] || "");
      if (!isPublicHttpsUrl(url)) continue;
      const type = /type=["']([^"']+)["']/i.exec(attrs)?.[1] || "video/mp4";
      const width = Number(/width=["'](\d+)["']/i.exec(attrs)?.[1] || 0) || null;
      const height = Number(/height=["'](\d+)["']/i.exec(attrs)?.[1] || 0) || null;
      mediaFiles.push({ url, type, width, height });
    }
    const preferred =
      mediaFiles.find((f) => /mp4/i.test(f.type)) ||
      mediaFiles.find((f) => /webm/i.test(f.type)) ||
      mediaFiles.find((f) => /mpegurl|m3u8/i.test(f.type) || f.url.toLowerCase().includes(".m3u8")) ||
      mediaFiles[0] ||
      null;

    return {
      ok: Boolean(preferred),
      version,
      title,
      duration,
      mediaUrl: preferred?.url || "",
      mediaType: preferred?.type || "",
      clickThrough,
      impressionTrackers,
      wrappersFollowed,
      mediaFilesCount: mediaFiles.length,
      mediaFiles: mediaFiles.slice(0, 6),
    };
  }

  /** Full executive campaign report for Admin CRM & signed shareable vendor/investor links. */
  async getCampaignReport(campaignId: string) {
    await this.ensureSchema();
    const db = this.prisma.client;
    const [row] = await db.$queryRaw<Row[]>`
      WITH rep AS (
        SELECT campaign_id,
          SUM(impressions) AS impressions, SUM(clicks) AS clicks, SUM(completions) AS completions,
          SUM(watch_time_ms) AS watch_ms, SUM(skips) AS skips,
          SUM(q25) AS q25, SUM(q50) AS q50, SUM(q75) AS q75,
          SUM(revenue_micros) AS revenue_micros, SUM(creator_micros) AS creator_micros, SUM(platform_micros) AS platform_micros
        FROM xhare_ad_reports WHERE campaign_id=${campaignId} GROUP BY campaign_id
      ),
      rec AS (
        SELECT campaign_id,
          COUNT(*) AS recall_responses,
          COUNT(*) FILTER (WHERE recalled) AS recalled_count,
          COUNT(*) FILTER (WHERE response = 'OTHER') AS other_count,
          COUNT(*) FILTER (WHERE response = 'UNSURE') AS unsure_count
        FROM xhare_ad_recall WHERE campaign_id=${campaignId} GROUP BY campaign_id
      )
      SELECT c.*,
        COALESCE(rep.impressions,0)::text AS impressions,
        COALESCE(rep.clicks,0)::text AS clicks,
        COALESCE(rep.completions,0)::text AS completions,
        COALESCE(rep.watch_ms,0)::text AS watch_ms,
        COALESCE(rep.skips,0)::text AS skips,
        COALESCE(rep.q25,0)::text AS q25,
        COALESCE(rep.q50,0)::text AS q50,
        COALESCE(rep.q75,0)::text AS q75,
        COALESCE(rep.revenue_micros,0)::text AS revenue_micros,
        COALESCE(rep.creator_micros,0)::text AS creator_micros,
        COALESCE(rep.platform_micros,0)::text AS platform_micros,
        COALESCE(rec.recall_responses,0)::text AS recall_responses,
        COALESCE(rec.recalled_count,0)::text AS recalled_count,
        COALESCE(rec.other_count,0)::text AS other_count,
        COALESCE(rec.unsure_count,0)::text AS unsure_count
      FROM xhare_ad_campaigns c
      LEFT JOIN rep ON rep.campaign_id = c.id
      LEFT JOIN rec ON rec.campaign_id = c.id
      WHERE c.id=${campaignId}`;
    if (!row) throw new NotFoundException("Campaign not found.");

    const [dailyRows, geoRows, districtRows, deviceRows, providerRows, settings] = await Promise.all([
      db.$queryRaw<Row[]>`
        SELECT (occurred_at AT TIME ZONE 'Asia/Colombo')::date::text AS day,
          SUM(impressions)::text AS impressions, SUM(clicks)::text AS clicks,
          SUM(completions)::text AS completions, SUM(skips)::text AS skips,
          SUM(q25)::text AS q25, SUM(q50)::text AS q50, SUM(q75)::text AS q75,
          SUM(revenue_micros)::text AS revenue
        FROM xhare_ad_reports WHERE campaign_id=${campaignId} AND occurred_at >= NOW() - INTERVAL '30 days'
        GROUP BY 1 ORDER BY 1`,
      db.$queryRaw<Row[]>`
        SELECT country, SUM(impressions)::text AS impressions, SUM(clicks)::text AS clicks
        FROM xhare_ad_reports WHERE campaign_id=${campaignId}
        GROUP BY country ORDER BY SUM(impressions) DESC`,
      db.$queryRaw<Row[]>`
        SELECT NULLIF(district, '') AS district, SUM(impressions)::text AS impressions, SUM(clicks)::text AS clicks
        FROM xhare_ad_reports WHERE campaign_id=${campaignId} AND country = 'LK' AND district <> ''
        GROUP BY district ORDER BY SUM(impressions) DESC`,
      db.$queryRaw<Row[]>`
        SELECT device, SUM(impressions)::text AS impressions, SUM(clicks)::text AS clicks
        FROM xhare_ad_reports WHERE campaign_id=${campaignId}
        GROUP BY device ORDER BY SUM(impressions) DESC`,
      db.$queryRaw<Row[]>`
        SELECT provider, SUM(impressions)::text AS impressions, SUM(clicks)::text AS clicks,
          SUM(revenue_micros)::text AS revenue, SUM(creator_micros)::text AS creator, SUM(platform_micros)::text AS platform
        FROM xhare_ad_reports WHERE campaign_id=${campaignId}
        GROUP BY provider ORDER BY SUM(revenue_micros) DESC`,
      this.settings(),
    ]);

    const camp = this.campaign(row);
    const impressions = camp.impressions;
    const clicks = camp.clicks;
    const completions = camp.completions;
    const skips = camp.skips;
    const spentUsd = camp.spentUsd;
    const budgetUsd = camp.budgetUsd;
    const remainingUsd = Math.max(0, budgetUsd - spentUsd);
    const revenueUsd = usd(row.revenue_micros);
    const creatorUsd = usd(row.creator_micros);
    const platformUsd = usd(row.platform_micros);
    const fx = settings.usdToLkrRate || 300;

    const totalResponses = n(row.recall_responses);
    const recalledCount = n(row.recalled_count);
    const otherCount = n(row.other_count);
    const unsureCount = n(row.unsure_count);
    const recallRatePct = totalResponses ? (recalledCount / totalResponses) * 100 : null;
    const ci = wilsonBounds(recalledCount, totalResponses);

    const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    const pct = (v: number) => (impressions ? (v / impressions) * 100 : 0);

    return {
      campaign: camp,
      summary: {
        impressions,
        clicks,
        completions,
        skips,
        q25: camp.q25,
        q50: camp.q50,
        q75: camp.q75,
        ctrPct: pct(clicks),
        vtrPct: pct(completions),
        skipRatePct: pct(skips),
        avgWatchTimeSec: camp.avgWatchTimeSec,
        spentUsd,
        budgetUsd,
        remainingUsd,
        budgetUtilPct: budgetUsd > 0 ? Math.min(100, (spentUsd / budgetUsd) * 100) : 0,
        ecpmUsd: impressions ? (spentUsd / impressions) * 1000 : 0,
        effectiveCpcUsd: clicks ? spentUsd / clicks : 0,
        effectiveCpvUsd: completions ? spentUsd / completions : 0,
        revenueUsd,
        creatorUsd,
        platformUsd,
        creatorPercent: settings.revenueSharePercent,
        usdToLkrRate: fx,
        spentLkr: spentUsd * fx,
        budgetLkr: budgetUsd * fx,
        revenueLkr: revenueUsd * fx,
      },
      recall: {
        enabled: camp.recallEnabled,
        totalResponses,
        recalledCount,
        otherCount,
        unsureCount,
        recallRatePct,
        confidenceInterval95: ci,
        methodology: "Blind 3-option aided brand recall survey (advertiser + 2 neutral distractors + Not sure), strictly tied 1:1 to a verified impression token.",
        statusLabel:
          totalResponses === 0
            ? "Awaiting first responses"
            : totalResponses < 30
              ? `Early directional sample (n=${totalResponses})`
              : `Statistically tracked sample (n=${totalResponses})`,
      },
      funnel: [
        { stage: "Verified Impressions", count: impressions, pct: impressions ? 100 : 0 },
        { stage: "25% Watched (Q1)", count: camp.q25, pct: pct(camp.q25) },
        { stage: "50% Watched (Mid)", count: camp.q50, pct: pct(camp.q50) },
        { stage: "75% Watched (Q3)", count: camp.q75, pct: pct(camp.q75) },
        { stage: "Completed (100%)", count: completions, pct: pct(completions) },
        { stage: "Verified Clicks", count: clicks, pct: pct(clicks) },
      ],
      daily: dailyRows.map((d) => ({
        day: d.day,
        impressions: n(d.impressions),
        clicks: n(d.clicks),
        completions: n(d.completions),
        skips: n(d.skips),
        q25: n(d.q25),
        q50: n(d.q50),
        q75: n(d.q75),
        revenueUsd: usd(d.revenue),
      })),
      geo: geoRows.map((g) => ({
        code: g.country,
        country: /^[A-Z]{2}$/.test(g.country) && g.country !== "ZZ" ? regionNames.of(g.country) || g.country : "Unknown Region",
        impressions: n(g.impressions),
        clicks: n(g.clicks),
        sharePct: pct(n(g.impressions)),
      })),
      districts: districtRows.map((d) => ({
        district: d.district,
        impressions: n(d.impressions),
        clicks: n(d.clicks),
        sharePct: pct(n(d.impressions)),
      })),
      devices: deviceRows.map((d) => ({
        device: d.device,
        impressions: n(d.impressions),
        clicks: n(d.clicks),
        sharePct: pct(n(d.impressions)),
      })),
      providers: providerRows.map((p) => ({
        provider: p.provider,
        label: p.provider === "xhare-direct" ? "XHARE Direct Delivery (First-Party)" : p.provider,
        impressions: n(p.impressions),
        clicks: n(p.clicks),
        revenueUsd: usd(p.revenue),
        creatorUsd: usd(p.creator),
        platformUsd: usd(p.platform),
      })),
      verification: {
        ledger: "Atomic PostgreSQL microdollar accounting with FOR UPDATE row locks",
        dedup: "Single-use server-issued UUID impression tokens with Redis NX deduplication",
        frequencyCapPerHour: settings.frequencyCapPerHour,
        ipCapPerHour: IP_IMPRESSION_CAP_PER_HOUR,
        bannerViewability: "IAB standard: >= 50% in viewport for >= 1,000 ms",
        billingRule: `${camp.pricingModel} — ${
          camp.pricingModel === "CPC"
            ? `$${Number(camp.cpcUsd || 0).toFixed(4)} per verified click`
            : camp.pricingModel === "CPV"
              ? `$${Number(camp.cpvUsd || 0).toFixed(4)} per completed view`
              : `$${Number(camp.cpmUsd || 0).toFixed(3)} per 1,000 verified impressions`
        }`,
      },
      generatedAt: new Date().toISOString(),
      timezone: "Asia/Colombo",
      currency: "USD",
    };
  }

  async getPublicCampaignReport(campaignId: string, key?: string) {
    if (!this.verifyShareToken(campaignId, key)) {
      throw new ForbiddenException("Invalid or expired vendor report share link.");
    }
    return this.getCampaignReport(campaignId);
  }

  async getCampaignReportCsv(campaignId: string): Promise<{ filename: string; csv: string }> {
    const report = await this.getCampaignReport(campaignId);
    const lines: string[] = [
      ["XHARE Verified Campaign Performance Report", report.campaign.name].map(csvCell).join(","),
      ["Advertiser", report.campaign.advertiser, "Format", report.campaign.format, "Pricing Model", report.campaign.pricingModel, "Status", report.campaign.status].map(csvCell).join(","),
      ["Generated At (UTC)", report.generatedAt, "Timezone", report.timezone, "FX Rate (USD->LKR)", report.summary.usdToLkrRate].map(csvCell).join(","),
      "",
      ["Metric", "Value (USD / Count)", "Value (LKR / Rate)"].map(csvCell).join(","),
      ["Budget", report.summary.budgetUsd.toFixed(2), report.summary.budgetLkr.toFixed(2)].map(csvCell).join(","),
      ["Total Spend", report.summary.spentUsd.toFixed(6), report.summary.spentLkr.toFixed(2)].map(csvCell).join(","),
      ["Remaining Budget", report.summary.remainingUsd.toFixed(6), (report.summary.remainingUsd * report.summary.usdToLkrRate).toFixed(2)].map(csvCell).join(","),
      ["Verified Impressions", report.summary.impressions, `eCPM $${report.summary.ecpmUsd.toFixed(3)}`].map(csvCell).join(","),
      ["Verified Clicks", report.summary.clicks, `CTR ${report.summary.ctrPct.toFixed(2)}%`].map(csvCell).join(","),
      ["Completed Views", report.summary.completions, `VTR ${report.summary.vtrPct.toFixed(2)}%`].map(csvCell).join(","),
      ["Skipped Views", report.summary.skips, `Skip ${report.summary.skipRatePct.toFixed(2)}%`].map(csvCell).join(","),
      ["Avg Watch Time (s)", report.summary.avgWatchTimeSec.toFixed(2), ""].map(csvCell).join(","),
      ["Brand Recall Responses", report.recall.totalResponses, report.recall.recallRatePct !== null ? `${report.recall.recallRatePct.toFixed(1)}% recalled` : "N/A"].map(csvCell).join(","),
      ["Creator Revenue Share", report.summary.creatorUsd.toFixed(6), `${report.summary.creatorPercent}%`].map(csvCell).join(","),
      ["Platform Net Revenue", report.summary.platformUsd.toFixed(6), `${100 - report.summary.creatorPercent}%`].map(csvCell).join(","),
      "",
      ["Date (Asia/Colombo)", "Impressions", "Q25", "Q50", "Q75", "Completions", "Skips", "Clicks", "Revenue USD", "Revenue LKR"].map(csvCell).join(","),
      ...report.daily.map((d) =>
        [
          d.day,
          d.impressions,
          d.q25,
          d.q50,
          d.q75,
          d.completions,
          d.skips,
          d.clicks,
          d.revenueUsd.toFixed(6),
          (d.revenueUsd * report.summary.usdToLkrRate).toFixed(2),
        ]
          .map(csvCell)
          .join(","),
      ),
    ];
    const safeSlug = String(report.campaign.name || campaignId)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
    return {
      filename: `xhare-ad-report-${safeSlug || campaignId}.csv`,
      csv: `${lines.join("\r\n")}\r\n`,
    };
  }

  /** Live Investor & Vendor Media Kit powered 100% by real PostgreSQL inventory & 30-day session telemetry. */
  async getMediaKit() {
    await this.ensureSchema();
    const db = this.prisma.client;
    const [videoAgg, dubbedAgg, statsAgg, postAgg, userAgg, sessionAgg, countryRows, lkSessionRows, deviceRows, settings] =
      await Promise.all([
        db.$queryRaw<Row[]>`
          SELECT
            COUNT(*) FILTER (WHERE status = 'PUBLISHED' AND visibility = 'PUBLIC')::text AS published_videos,
            COUNT(*) FILTER (WHERE status = 'PUBLISHED' AND visibility = 'PUBLIC' AND duration_ms >= 60000)::text AS long_form_videos,
            COUNT(*) FILTER (WHERE status = 'PUBLISHED' AND visibility = 'PUBLIC' AND duration_ms < 60000)::text AS short_form_videos
          FROM videos WHERE deleted_at IS NULL`,
        db.$queryRaw<Row[]>`
          SELECT COUNT(DISTINCT video_id)::text AS dubbed_videos
          FROM video_assets
          WHERE type IN ('subtitle', 'audio', 'audio_si', 'dubbed_audio')
             OR LOWER(COALESCE(url, key, '')) LIKE '%_si.%'
             OR LOWER(COALESCE(url, key, '')) LIKE '%sinhala%'`
          .catch(() => [{ dubbed_videos: "0" }]),
        db.$queryRaw<Row[]>`
          SELECT COALESCE(SUM(view_count), 0)::text AS total_views,
                 COALESCE(SUM(play_count), 0)::text AS total_plays,
                 COALESCE(SUM(like_count), 0)::text AS total_likes
          FROM video_stats`
          .catch(() => [{ total_views: "0", total_plays: "0", total_likes: "0" }]),
        db.$queryRaw<Row[]>`
          SELECT COUNT(*)::text AS active_articles FROM xhare_posts WHERE deleted_at IS NULL`
          .catch(() => [{ active_articles: "0" }]),
        db.$queryRaw<Row[]>`
          SELECT COUNT(*)::text AS registered_users FROM users WHERE deleted_at IS NULL AND NOT is_suspended`,
        db.$queryRaw<Row[]>`
          SELECT
            COUNT(*)::text AS sessions_30d,
            COUNT(DISTINCT ip_address)::text AS unique_networks_30d,
            COUNT(DISTINCT user_id) FILTER (WHERE user_id IS NOT NULL)::text AS signed_in_30d,
            COALESCE(AVG(GREATEST(duration_sec, 0)), 0)::float AS avg_duration_sec
          FROM visitor_sessions WHERE last_seen_at >= NOW() - INTERVAL '30 days'`,
        db.$queryRaw<Row[]>`
          SELECT COALESCE(NULLIF(TRIM(country), ''), 'Unknown') AS country, COUNT(*)::text AS sessions
          FROM visitor_sessions WHERE last_seen_at >= NOW() - INTERVAL '30 days'
          GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 8`,
        db.$queryRaw<Row[]>`
          SELECT region, city, COUNT(*)::text AS sessions
          FROM visitor_sessions
          WHERE last_seen_at >= NOW() - INTERVAL '30 days'
            AND (UPPER(COALESCE(country, '')) LIKE '%LK%' OR LOWER(COALESCE(country, '')) LIKE '%sri lanka%')
          GROUP BY region, city`,
        db.$queryRaw<Row[]>`
          SELECT UPPER(COALESCE(NULLIF(TRIM(device_category), ''), 'DESKTOP')) AS device, COUNT(*)::text AS sessions
          FROM visitor_sessions WHERE last_seen_at >= NOW() - INTERVAL '30 days'
          GROUP BY 1 ORDER BY COUNT(*) DESC`,
        this.settings(),
      ]);

    const districtCounts = new Map<string, number>();
    let lkTotal = 0;
    for (const r of lkSessionRows) {
      const cnt = n(r.sessions);
      lkTotal += cnt;
      const d = districtFor(r.city ?? null, r.region ?? null);
      if (d) districtCounts.set(d, (districtCounts.get(d) || 0) + cnt);
    }
    const topDistricts = [...districtCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([district, sessions]) => ({
        district,
        sessions,
        sharePct: lkTotal ? (sessions / lkTotal) * 100 : 0,
      }));

    const sessions30d = n(sessionAgg[0]?.sessions_30d);
    const fx = settings.usdToLkrRate || 300;

    return {
      generatedAt: new Date().toISOString(),
      source: "live-postgresql-inventory-and-30d-telemetry",
      timezone: "Asia/Colombo",
      usdToLkrRate: fx,
      revenueSharePercent: settings.revenueSharePercent,
      inventory: {
        publishedVideos: n(videoAgg[0]?.published_videos),
        longFormVideos: n(videoAgg[0]?.long_form_videos),
        shortFormVideos: n(videoAgg[0]?.short_form_videos),
        sinhalaDubbedOrSubtitledVideos: n(dubbedAgg[0]?.dubbed_videos),
        totalVideoViews: n(statsAgg[0]?.total_views),
        totalVideoPlays: n(statsAgg[0]?.total_plays),
        totalVideoLikes: n(statsAgg[0]?.total_likes),
        activeArticles: n(postAgg[0]?.active_articles),
        registeredUsers: n(userAgg[0]?.registered_users),
        sessions30d,
        uniqueNetworks30d: n(sessionAgg[0]?.unique_networks_30d),
        signedInActive30d: n(sessionAgg[0]?.signed_in_30d),
        avgSessionDurationSec: Math.round(n(sessionAgg[0]?.avg_duration_sec)),
        sriLankaSessions30d: lkTotal,
        sriLankaSharePct: sessions30d ? (lkTotal / sessions30d) * 100 : 0,
      },
      topCountries: countryRows.map((c) => ({
        country: c.country,
        sessions: n(c.sessions),
        sharePct: sessions30d ? (n(c.sessions) / sessions30d) * 100 : 0,
      })),
      topDistricts,
      deviceSplit: deviceRows.map((d) => ({
        device: d.device,
        sessions: n(d.sessions),
        sharePct: sessions30d ? (n(d.sessions) / sessions30d) * 100 : 0,
      })),
      rateCard: [
        {
          format: "VAST_PREROLL",
          label: "In-Stream Video Pre-Roll (VAST 4.0)",
          placement: "Long-form HD videos (60s+) with skip countdown & Q25/Q50/Q75/100% + Brand Recall",
          suggestedModel: "CPM",
          benchmarkUsd: 2.5,
          benchmarkLkr: Math.round(2.5 * fx),
          unit: "per 1,000 impressions",
        },
        {
          format: "VAST_MIDROLL",
          label: "In-Stream Video Mid-Roll",
          placement: "High-attention mid-video placement on 3m+ movies & dubbed shows",
          suggestedModel: "CPV",
          benchmarkUsd: 0.012,
          benchmarkLkr: Number((0.012 * fx).toFixed(2)),
          unit: "per completed view",
        },
        {
          format: "DISPLAY_BANNER",
          label: "In-Feed Native Sponsored Card",
          placement: "Home feed & Watch sidebar — IAB viewable (50% visible >= 1s)",
          suggestedModel: "CPM",
          benchmarkUsd: 1.5,
          benchmarkLkr: Math.round(1.5 * fx),
          unit: "per 1,000 viewable impressions",
        },
        {
          format: "SMARTLINK",
          label: "Editorial Article SmartLink",
          placement: "Verified tracked redirect cards & contextual citations inside Articles",
          suggestedModel: "CPC",
          benchmarkUsd: 0.04,
          benchmarkLkr: Math.round(0.04 * fx),
          unit: "per verified click",
        },
      ],
      safeguards: [
        "100% server-issued single-use UUID impression tokens (never trusts client price/revenue)",
        `Per-viewer frequency cap (${settings.frequencyCapPerHour}/hr) & network anti-fraud cap (${IP_IMPRESSION_CAP_PER_HOUR}/hr)`,
        "Atomic PostgreSQL microdollar ledger with hard budget stop (EXHAUSTED auto-pause)",
        "IAB banner viewability: >= 50% in viewport for >= 1,000 ms before billing",
        "Blind 3-option aided Brand Recall post-ad micro-survey with 95% Wilson CI",
        "HMAC-signed shareable campaign reports with CSV export & printable executive PDF",
      ],
    };
  }
}
