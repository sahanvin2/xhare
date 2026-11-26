import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, OnModuleInit } from "@nestjs/common";
import type Redis from "ioredis";
import { z } from "zod";
import { ALL_SRI_LANKA_TOWNS } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS_CLIENT } from "../redis/redis.constants";
import { MonetizationPolicyService } from "../wallet/monetization-policy.service";
import { AD_SCHEMA, adCampaignSchema, adReportSchema, adStatusSchema, smartLinksSchema, splitAdRevenue } from "./advertising.types";
import { matchesAudience } from "./audience-targeting";

type Row = Record<string, any>;
const n = (value: unknown) => Number(value || 0);
const usd = (value: unknown) => n(value) / 1_000_000;
const formats: Record<string, string> = { VAST_PREROLL: "VAST Video Pre-roll", VAST_MIDROLL: "VAST Video Mid-roll", SMARTLINK: "Article SmartLinks (Outbound)", DISPLAY_BANNER: "Display Banners" };

@Injectable()
export class AdvertisingService implements OnModuleInit {
  private ready?: Promise<void>;
  constructor(private readonly prisma: PrismaService, private readonly policy: MonetizationPolicyService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis) {}
  async onModuleInit() { await this.ensureSchema(); }
  ensureSchema(): Promise<void> {
    return this.ready ??= (async () => {
      for (const sql of AD_SCHEMA) await this.prisma.client.$executeRawUnsafe(sql);
      // Preserve authored legacy campaign configurations; never import seeded fake campaigns or fake metrics.
      const legacy = await this.redis.get("admin:ads:campaigns").catch(() => null);
      if (legacy) {
        let items: unknown;
        try { items = JSON.parse(legacy); } catch { items = []; }
        if (Array.isArray(items)) for (const item of items) {
          if (["camp_vast_01", "camp_smartlink_02", "camp_banner_03"].includes(item?.id)) continue;
          const parsed = adCampaignSchema.safeParse(item && {
            name: item.name, advertiser: item.advertiser, format: item.format, budgetUsd: item.budgetUsd,
            cpmUsd: item.cpmUsd, creativeUrl: item.creativeUrl, destinationUrl: item.destinationUrl, targeting: item.targeting,
          });
          if (parsed.success && typeof item.id === "string") await this.insertCampaign(item.id, parsed.data, "PAUSED");
        }
      }
    })().catch((error) => { this.ready = undefined; throw error; });
  }
  private parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.output<T> {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
    return parsed.data;
  }
  private async insertCampaign(id: string, config: z.infer<typeof adCampaignSchema>, status: string) {
    await this.prisma.client.$executeRaw`
      INSERT INTO xhare_ad_campaigns(id,config,status,budget_micros,cpm_micros)
      VALUES (${id},${JSON.stringify(config)}::jsonb,${status},${Math.round(config.budgetUsd * 1e6)},${Math.round(config.cpmUsd * 1e6)}) ON CONFLICT(id) DO NOTHING`;
  }
  private campaign(row: Row) {
    const impressions = n(row.impressions), clicks = n(row.clicks);
    return { ...row.config, id: row.id, status: row.status, budgetUsd: usd(row.budget_micros), spentUsd: usd(row.spent_micros),
      cpmUsd: usd(row.cpm_micros), impressions, clicks, ctr: impressions ? clicks / impressions * 100 : 0,
      avgWatchTimeSec: impressions ? n(row.watch_ms) / impressions / 1000 : 0,
      skipRatePct: impressions ? n(row.skips) / impressions * 100 : 0, createdAt: row.created_at };
  }
  async settings() {
    await this.ensureSchema();
    const [row] = await this.prisma.client.$queryRaw<Row[]>`SELECT config FROM xhare_ad_settings WHERE id='smartlinks'`;
    const config = row?.config || { enabled: false, provider: "Monetag Direct / XHARE Ad Engine", fallbackProvider: "Adsterra SmartLink",
      revenueSharePercent: 60, antiAdblockBypass: false, targetingGeo: ["LK"] };
    return { ...config, platformSharePercent: 100 - config.revenueSharePercent,
      minPayoutLkr: 3000, minPayoutUsd: this.policy.summary().minimumUsd };
  }
  async overview() {
    await this.ensureSchema();
    const db = this.prisma.client;
    const [campaigns, totals, formatRows, geoRows, deviceRows, smartlinksConfig] = await Promise.all([
      db.$queryRaw<Row[]>`SELECT c.*,COALESCE(SUM(r.impressions),0)::text impressions,COALESCE(SUM(r.clicks),0)::text clicks,
        COALESCE(SUM(r.watch_time_ms),0)::text watch_ms,COALESCE(SUM(r.skips),0)::text skips
        FROM xhare_ad_campaigns c LEFT JOIN xhare_ad_reports r ON r.campaign_id=c.id GROUP BY c.id ORDER BY c.created_at DESC`,
      db.$queryRaw<Row[]>`SELECT COALESCE(SUM(impressions) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text impressions,
        COALESCE(SUM(clicks) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text clicks,
        COALESCE(SUM(revenue_micros) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text revenue,
        COALESCE(SUM(revenue_micros) FILTER(WHERE occurred_at < NOW()-INTERVAL '30 days'),0)::text previous_revenue,
        COALESCE(SUM(watch_time_ms) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text watch_ms,
        COALESCE(SUM(skips) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text skips,
        COALESCE(SUM(completions) FILTER(WHERE occurred_at >= NOW()-INTERVAL '30 days'),0)::text completions
        FROM xhare_ad_reports WHERE occurred_at >= NOW()-INTERVAL '60 days'`,
      db.$queryRaw<Row[]>`SELECT c.config->>'format' format,SUM(r.impressions)::text impressions,SUM(r.revenue_micros)::text revenue
        FROM xhare_ad_reports r JOIN xhare_ad_campaigns c ON c.id=r.campaign_id WHERE r.occurred_at >= NOW()-INTERVAL '30 days' GROUP BY c.config->>'format'`,
      db.$queryRaw<Row[]>`SELECT country,SUM(impressions)::text impressions FROM xhare_ad_reports WHERE occurred_at >= NOW()-INTERVAL '30 days' GROUP BY country ORDER BY SUM(impressions) DESC`,
      db.$queryRaw<Row[]>`SELECT device,SUM(impressions)::text impressions FROM xhare_ad_reports WHERE occurred_at >= NOW()-INTERVAL '30 days' GROUP BY device ORDER BY SUM(impressions) DESC`,
      this.settings(),
    ]);
    const total = totals[0] || {}, impressions = n(total.impressions), revenue = usd(total.revenue);
    const percentage = (count: unknown) => impressions ? n(count) / impressions * 100 : 0;
    const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    return { metrics: {
      totalImpressions: impressions, totalClicks: n(total.clicks), ctr: percentage(total.clicks),
      avgEcpm: impressions ? revenue / impressions * 1000 : 0, totalRevenueUsd: revenue,
      avgWatchTimeSec: impressions ? n(total.watch_ms) / impressions / 1000 : 0,
      skipRatePct: percentage(total.skips), completionRatePct: percentage(total.completions),
      revenueChangePct: n(total.previous_revenue) ? (n(total.revenue) / n(total.previous_revenue) - 1) * 100 : null,
    }, formatBreakdown: formatRows.map((row) => ({ format: formats[row.format] || row.format,
      impressions: n(row.impressions), share: percentage(row.impressions), ecpm: n(row.impressions) ? usd(row.revenue) / n(row.impressions) * 1000 : 0 })),
    geoDistribution: geoRows.map((row) => ({ country: regionNames.of(row.country) || row.country, code: row.country, sharePct: percentage(row.impressions), impressions: n(row.impressions) })),
    deviceBreakdown: deviceRows.map((row) => ({ device: row.device, sharePct: percentage(row.impressions) })),
    campaigns: campaigns.map((row) => this.campaign(row)), smartlinksConfig,
    source: "verified-provider-reports", currency: "USD", timezone: "Asia/Colombo" };
  }
  async create(raw: unknown) {
    const config = this.parse(adCampaignSchema, raw);
    await this.ensureSchema();
    const status = config.creativeUrl || config.format === "SMARTLINK" ? "ACTIVE" : "PAUSED";
    const id = `camp_${randomUUID()}`;
    await this.insertCampaign(id, config, status);
    return { ...config, id, status, spentUsd: 0, impressions: 0, clicks: 0, ctr: 0 };
  }
  async status(id: string, raw: unknown) {
    const status = this.parse(adStatusSchema, raw);
    await this.ensureSchema();
    return this.prisma.client.$transaction(async (tx) => {
      const [campaign] = await tx.$queryRaw<Row[]>`SELECT * FROM xhare_ad_campaigns WHERE id=${id} FOR UPDATE`;
      if (!campaign) throw new NotFoundException("Campaign not found.");
      if (campaign.status === "ENDED" && status !== "ENDED") throw new ConflictException("Ended campaigns cannot be restarted.");
      if (status === "ACTIVE" && (n(campaign.spent_micros) >= n(campaign.budget_micros) ||
          (!campaign.config.creativeUrl && campaign.config.format !== "SMARTLINK"))) throw new ConflictException("This campaign needs an available budget and a creative before activation.");
      await tx.$executeRaw`UPDATE xhare_ad_campaigns SET status=${status},updated_at=NOW() WHERE id=${id}`;
      return { ok: true, status };
    });
  }
  async saveSettings(raw: unknown) {
    const config = this.parse(smartLinksSchema, raw);
    await this.ensureSchema();
    const { minPayoutUsd: _ignored, ...saved } = config;
    await this.prisma.client.$executeRaw`INSERT INTO xhare_ad_settings(id,config) VALUES ('smartlinks',${JSON.stringify(saved)}::jsonb)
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
      const [previous] = await tx.$queryRaw<Row[]>`SELECT id,campaign_id,payload FROM xhare_ad_reports WHERE provider=${report.provider} AND report_id=${report.reportId}`;
      if (previous) {
        if (previous.campaign_id !== campaignId || JSON.stringify(previous.payload) !== JSON.stringify(JSON.parse(JSON.stringify(report)))) {
          // JSONB key order differs from JavaScript; compare canonical key order.
          const canonical = (value: Row) => JSON.stringify(Object.keys(value).sort().map((key) => [key,value[key]]));
          if (previous.campaign_id !== campaignId || canonical(previous.payload) !== canonical(report)) throw new ConflictException("This provider report ID has already been used with different data.");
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
      if (targeting.gender && targeting.gender !== "ALL" && report.gender !== targeting.gender) throw new BadRequestException("Report gender does not match targeting.");
      if (report.ageMin !== undefined && report.ageMin < targeting.ageMin || report.ageMax !== undefined && report.ageMax > targeting.ageMax) {
        throw new BadRequestException("Report ages do not match targeting.");
      }
      if (report.country === "LK" && targeting.districts?.length && (!report.district || !targeting.districts.includes(report.district))) {
        throw new BadRequestException("Report district does not match targeting.");
      }
      const localTowns = targeting.cities?.filter((town: string) => !targeting.districts?.length ||
        ALL_SRI_LANKA_TOWNS.some((item) => item.town === town && item.district === report.district)) || [];
      if (report.country === "LK" && localTowns.length && (!report.city || !localTowns.includes(report.city))) {
        throw new BadRequestException("Report town does not match targeting.");
      }
      const model = campaign.config.pricingModel || "CPM";
      const cost = model === "CPC" ? Math.round(campaign.config.cpcUsd * 1e6) * report.clicks :
        model === "CPV" ? Math.round(campaign.config.cpvUsd * 1e6) * report.completions :
        Math.round(n(campaign.cpm_micros) / 1000) * report.impressions;
      if (n(campaign.spent_micros) + cost > n(campaign.budget_micros)) throw new ConflictException("Report exceeds the campaign budget; reconcile the campaign before importing.");
      const [settings] = await tx.$queryRaw<Row[]>`SELECT config FROM xhare_ad_settings WHERE id='smartlinks'`;
      const creatorPercent = settings?.config?.revenueSharePercent ?? 60;
      const revenue = Math.round(report.verifiedRevenueUsd * 1e6);
      const split = splitAdRevenue(revenue, creatorPercent);
      await tx.$executeRaw`INSERT INTO xhare_ad_reports(id,campaign_id,provider,report_id,payload,impressions,clicks,completions,skips,watch_time_ms,
        revenue_micros,creator_micros,platform_micros,creator_percent,country,device,occurred_at)
        VALUES (${id},${campaignId},${report.provider},${report.reportId},${JSON.stringify(report)}::jsonb,${report.impressions},${report.clicks},${report.completions},${report.skips},${report.watchTimeMs},
          ${revenue},${split.creatorMicros},${split.platformMicros},${creatorPercent},${report.country},${report.device},${new Date(report.occurredAt)})`;
      await tx.$executeRaw`UPDATE xhare_ad_campaigns SET spent_micros=spent_micros+${cost},
        status=CASE WHEN spent_micros+${cost}>=budget_micros THEN 'EXHAUSTED' ELSE status END,updated_at=NOW() WHERE id=${campaignId}`;
      let creditedCoins = 0;
      if (report.creatorId && split.creatorMicros > 0) {
        const creator = await tx.user.findUnique({ where: { id: report.creatorId }, select: { isSuspended: true } });
        if (!creator || creator.isSuspended) throw new BadRequestException("Creator is unavailable for settlement.");
        await tx.$executeRaw`INSERT INTO xhare_ad_creator_earnings(user_id) VALUES (${report.creatorId}) ON CONFLICT DO NOTHING`;
        const [earnings] = await tx.$queryRaw<Row[]>`SELECT * FROM xhare_ad_creator_earnings WHERE user_id=${report.creatorId} FOR UPDATE`;
        const nextMicros = n(earnings.total_micros) + split.creatorMicros;
        creditedCoins = Math.floor(nextMicros / 10000) - n(earnings.credited_coins);
        await tx.$executeRaw`UPDATE xhare_ad_creator_earnings SET total_micros=${nextMicros},credited_coins=credited_coins+${creditedCoins} WHERE user_id=${report.creatorId}`;
        if (creditedCoins > 0) {
          const wallet = await tx.wallet.upsert({ where: { userId: report.creatorId },
            create: { userId: report.creatorId, balanceCoins: creditedCoins, totalEarnedCoins: creditedCoins },
            update: { balanceCoins: { increment: creditedCoins }, totalEarnedCoins: { increment: creditedCoins } } });
          await tx.coinLedgerEntry.create({ data: { id: `ad_${id}`, userId: report.creatorId, type: "AD_REVENUE", amount: creditedCoins,
            balanceAfter: wallet.balanceCoins, relatedId: id, reason: `Verified advertising settlement (${creatorPercent}% creator share)` } });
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
  }) {
    await this.ensureSchema();
    const rows = await this.prisma.client.$queryRaw<Row[]>`
      SELECT * FROM xhare_ad_campaigns
      WHERE status = 'ACTIVE' AND spent_micros < budget_micros
      ORDER BY cpm_micros DESC
    `;

    const format = context.format || "VAST_PREROLL";
    // Unknown signals never satisfy constrained targeting. Use the same rules as the audience preview.
    const eligible = rows.filter((r) => {
      const cfg = r.config;
      if (!cfg || cfg.format !== format) return false;
      return matchesAudience(cfg.targeting, {
        country: context.country?.toUpperCase() || null, district: context.district?.trim() || null,
        city: context.city?.trim() || null, device: context.device?.toUpperCase() || "",
        age: typeof context.age === "number" && Number.isFinite(context.age) ? context.age : null,
        gender: context.gender?.toUpperCase() || null, os: context.os || null,
        languages: context.languages, interests: context.interests || [],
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
        },
      };
    }

    // Rotate eligible sponsors by their configured CPM weight. Actual spend is reconciled separately.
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
        format: selected.config.format,
        creativeUrl: selected.config.creativeUrl,
        destinationUrl: selected.config.destinationUrl,
        pricingModel: selected.config.pricingModel || "CPM",
        cpmUsd: usd(selected.cpm_micros),
      },
      fallback: null,
    };
  }
}
