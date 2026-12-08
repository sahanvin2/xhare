import { isIP } from "node:net";
import { z } from "zod";
import { ALL_SRI_LANKA_DISTRICTS, ALL_SRI_LANKA_TOWNS } from "@xhare/config";

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, "").trim().toLowerCase();
  if (clean.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(clean.slice(7));
  }
  const version = isIP(clean);
  if (version === 4) {
    const parts = clean.split(".").map(Number);
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (clean === "::1" || clean === "::" || clean === "0:0:0:0:0:0:0:1") return true;
    const head = clean.split(":")[0] || "";
    if (/^(fc|fd|fe[89ab]|ff)/i.test(head.padStart(4, "0"))) return true;
    return false;
  }
  return false;
}

export function isPublicHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    if (isIP(host) && isPrivateOrReservedIp(host)) return false;
    return true;
  } catch {
    return false;
  }
}

const money = z.number().finite().min(0).max(1_000_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, "Use at most two decimal places.");
const country = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/);
const destination = z.string().url().max(2000).refine(isPublicHttpsUrl, "Use a public HTTPS URL.");
const relativeAsset = z.string().max(1000).refine(
  (value) => value.startsWith("/") && !value.startsWith("//") && /^\/[a-zA-Z0-9/_.-]+(?:\?[a-zA-Z0-9_%=&./+-]+)?$/.test(value),
  "Use a safe site-relative path or public HTTPS URL.",
);

export const adTargetingSchema = z.object({
  countries: z.array(country).min(1).max(100).default(["LK"]),
  ageMin: z.number().int().min(18).max(100).default(18),
  ageMax: z.number().int().min(18).max(100).default(65),
  devices: z.array(z.enum(["MOBILE", "DESKTOP", "TABLET"])).min(1).default(["MOBILE", "DESKTOP", "TABLET"]),
  os: z.array(z.string().trim().min(1).max(30)).min(1).max(20).default(["All"]),
  languages: z.array(z.enum(["si", "ta", "en"])).min(1).default(["si", "ta", "en"]),
  districts: z.array(z.string().refine((value) => ALL_SRI_LANKA_DISTRICTS.includes(value), "Choose a known district.")).max(25).default([]),
  cities: z.array(z.string().refine((value) => ALL_SRI_LANKA_TOWNS.some((item) => item.town === value), "Choose a known town.")).max(500).default([]),
  gender: z.enum(["ALL", "MALE", "FEMALE"]).default("ALL"),
  interests: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  timeSpentTier: z.enum(["ALL", "CASUAL", "REGULAR", "POWER"]).default("ALL"),
}).strict().superRefine((value, ctx) => {
  if (value.ageMin > value.ageMax) ctx.addIssue({ code: "custom", message: "Minimum age must not exceed maximum age." });
  if ((value.districts.length || value.cities.length) && !value.countries.includes("LK")) ctx.addIssue({ code: "custom", message: "Sri Lankan districts and towns require LK targeting." });
  if (value.districts.length && value.cities.some((town) => !ALL_SRI_LANKA_TOWNS.some((item) => item.town === town && value.districts.includes(item.district)))) {
    ctx.addIssue({ code: "custom", message: "Each selected town must belong to a selected district." });
  }
});

export const adCampaignSchema = z.object({
  name: z.string().trim().min(1).max(160),
  advertiser: z.string().trim().min(1).max(160),
  format: z.preprocess((value) => value === "ARTICLE_SMARTLINK" ? "SMARTLINK" : value,
    z.enum(["VAST_PREROLL", "VAST_MIDROLL", "SMARTLINK", "DISPLAY_BANNER"])),
  budgetUsd: money.refine((value) => value > 0, "Budget must be positive."),
  cpmUsd: z.number().finite().min(0.01).max(1000).refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-6),
  pricingModel: z.enum(["CPM", "CPC", "CPV"]).default("CPM"),
  cpcUsd: z.number().finite().min(0.001).max(100).refine((value) => Math.abs(value * 1e6 - Math.round(value * 1e6)) < 1e-6, "Use at most six decimal places.").optional(),
  cpvUsd: z.number().finite().min(0.001).max(100).refine((value) => Math.abs(value * 1e6 - Math.round(value * 1e6)) < 1e-6, "Use at most six decimal places.").optional(),
  creativeUrl: z.union([destination, relativeAsset, z.literal("")]).default(""),
  destinationUrl: destination,
  headline: z.string().trim().max(120).optional().default(""),
  ctaLabel: z.string().trim().max(40).optional().default(""),
  skipAfterSec: z.number().int().min(3).max(15).optional().default(5),
  recallEnabled: z.boolean().optional().default(true),
  adProviderFallback: z.string().trim().max(120).optional().default("Monetag VAST"),
  targeting: adTargetingSchema.default({}),
}).strict().superRefine((value, ctx) => {
  if (value.pricingModel === "CPC" && !value.cpcUsd) ctx.addIssue({ code: "custom", message: "CPC pricing requires a positive click bid." });
  if (value.pricingModel === "CPV" && !value.cpvUsd) ctx.addIssue({ code: "custom", message: "CPV pricing requires a positive completed-view bid." });
});
export type AdCampaignInput = z.infer<typeof adCampaignSchema>;
export const adStatusSchema = z.enum(["ACTIVE", "PAUSED", "ENDED"]);

export const smartLinksSchema = z.object({
  enabled: z.boolean(),
  provider: z.string().trim().min(1).max(120),
  fallbackProvider: z.string().trim().max(120).default(""),
  revenueSharePercent: z.number().int().min(0).max(100).default(60),
  antiAdblockBypass: z.boolean().default(false),
  targetingGeo: z.array(country).min(1).max(100).default(["LK"]),
  directSmartlinkUrl: z.union([destination, z.literal("")]).optional().default(""),
  vastTagUrl: z.union([destination, z.literal("")]).optional().default(""),
  skipAfterSec: z.number().int().min(3).max(15).optional().default(5),
  frequencyCapPerHour: z.number().int().min(1).max(20).optional().default(3),
  usdToLkrRate: z.number().finite().min(50).max(1000).optional().default(300),
  // Compatibility only; payout minimum is always derived from LKR 3,000 by the server.
  minPayoutUsd: z.number().nonnegative().nullable().optional(),
}).strict();

export const adReportSchema = z.object({
  reportId: z.string().trim().min(1).max(160),
  provider: z.string().trim().min(1).max(80),
  country: country,
  device: z.enum(["MOBILE", "DESKTOP", "TABLET"]),
  impressions: z.number().int().min(0).max(100_000_000),
  clicks: z.number().int().min(0).default(0),
  completions: z.number().int().min(0).default(0),
  skips: z.number().int().min(0).default(0),
  watchTimeMs: z.number().int().min(0).default(0),
  verifiedRevenueUsd: money.default(0),
  creatorId: z.string().min(1).max(120).optional(),
  occurredAt: z.string().datetime({ offset: true }),
  district: z.string().max(100).optional(),
  city: z.string().max(120).optional(),
  ageMin: z.number().int().min(18).max(100).optional(),
  ageMax: z.number().int().min(18).max(100).optional(),
  gender: z.enum(["ALL", "MALE", "FEMALE"]).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.clicks > value.impressions || value.completions + value.skips > value.impressions ||
      value.watchTimeMs > value.impressions * 300_000) ctx.addIssue({ code: "custom", message: "Report counts are inconsistent." });
  if (Date.parse(value.occurredAt) > Date.now() + 300_000) ctx.addIssue({ code: "custom", message: "Reports cannot be in the future." });
  if (value.verifiedRevenueUsd > 0 && !value.creatorId) ctx.addIssue({ code: "custom", message: "Revenue reports require the receiving creator." });
  if (value.ageMin !== undefined && value.ageMax !== undefined && value.ageMin > value.ageMax) ctx.addIssue({ code: "custom", message: "Report minimum age exceeds maximum age." });
});

export const AD_FORMATS = ["VAST_PREROLL", "VAST_MIDROLL", "SMARTLINK", "DISPLAY_BANNER"] as const;
export const AD_EVENT_TYPES = ["IMPRESSION", "QUARTILE_25", "QUARTILE_50", "QUARTILE_75", "CLICK", "COMPLETE", "SKIP"] as const;

/** Viewer-facing delivery events. Only the server decides what each event costs. */
export const adEventSchema = z.object({
  impressionId: z.string().uuid(),
  type: z.enum(AD_EVENT_TYPES),
  watchMs: z.number().int().min(0).max(600_000).optional(),
}).strict();

/** Post-ad blind aided brand recall micro-survey response bound to a verified impression token. */
export const adRecallSchema = z.object({
  impressionId: z.string().uuid(),
  response: z.enum(["RECALLED", "OTHER", "UNSURE"]),
}).strict();

export const vastResolveSchema = z.object({
  tagUrl: destination,
}).strict();

export function splitAdRevenue(micros: number, creatorPercent = 60) {
  const creatorMicros = Math.floor(micros * creatorPercent / 100);
  return { creatorMicros, platformMicros: micros - creatorMicros };
}

export const AD_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS xhare_ad_campaigns (
    id TEXT PRIMARY KEY, config JSONB NOT NULL, status TEXT NOT NULL CHECK (status IN ('ACTIVE','PAUSED','ENDED','EXHAUSTED')),
    budget_micros BIGINT NOT NULL CHECK (budget_micros > 0), cpm_micros BIGINT NOT NULL CHECK (cpm_micros > 0),
    spent_micros BIGINT NOT NULL DEFAULT 0 CHECK (spent_micros >= 0 AND spent_micros <= budget_micros),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE IF NOT EXISTS xhare_ad_settings (id TEXT PRIMARY KEY, config JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE TABLE IF NOT EXISTS xhare_ad_reports (
    id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES xhare_ad_campaigns(id), provider TEXT NOT NULL,
    report_id TEXT NOT NULL, payload JSONB NOT NULL, impressions BIGINT NOT NULL CHECK (impressions >= 0),
    clicks BIGINT NOT NULL, completions BIGINT NOT NULL, skips BIGINT NOT NULL, watch_time_ms BIGINT NOT NULL,
    revenue_micros BIGINT NOT NULL CHECK (revenue_micros >= 0), creator_micros BIGINT NOT NULL,
    platform_micros BIGINT NOT NULL, creator_percent INT NOT NULL CHECK (creator_percent BETWEEN 0 AND 100),
    country TEXT NOT NULL, device TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(provider,report_id), CHECK (creator_micros + platform_micros = revenue_micros))`,
  `ALTER TABLE xhare_ad_reports ADD COLUMN IF NOT EXISTS q25 BIGINT NOT NULL DEFAULT 0`,
  `ALTER TABLE xhare_ad_reports ADD COLUMN IF NOT EXISTS q50 BIGINT NOT NULL DEFAULT 0`,
  `ALTER TABLE xhare_ad_reports ADD COLUMN IF NOT EXISTS q75 BIGINT NOT NULL DEFAULT 0`,
  `ALTER TABLE xhare_ad_reports ADD COLUMN IF NOT EXISTS district TEXT NOT NULL DEFAULT ''`,
  `CREATE INDEX IF NOT EXISTS xhare_ad_reports_campaign_time ON xhare_ad_reports(campaign_id, occurred_at)`,
  `CREATE INDEX IF NOT EXISTS xhare_ad_reports_time ON xhare_ad_reports(occurred_at)`,
  `CREATE TABLE IF NOT EXISTS xhare_ad_creator_earnings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    total_micros BIGINT NOT NULL DEFAULT 0 CHECK (total_micros >= 0),
    credited_coins BIGINT NOT NULL DEFAULT 0 CHECK (credited_coins >= 0))`,
  `CREATE TABLE IF NOT EXISTS xhare_ad_recall (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES xhare_ad_campaigns(id) ON DELETE CASCADE,
    impression_id TEXT NOT NULL UNIQUE,
    recalled BOOLEAN NOT NULL,
    response TEXT NOT NULL CHECK (response IN ('RECALLED','OTHER','UNSURE')),
    country TEXT NOT NULL,
    device TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
  `CREATE INDEX IF NOT EXISTS xhare_ad_recall_campaign_time ON xhare_ad_recall(campaign_id, created_at)`,
];
