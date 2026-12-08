import assert from "node:assert/strict";
import test from "node:test";
import {
  adCampaignSchema,
  adEventSchema,
  adRecallSchema,
  adReportSchema,
  isPrivateOrReservedIp,
  isPublicHttpsUrl,
  smartLinksSchema,
  splitAdRevenue,
} from "./advertising.types";
import { AdvertisingService, creativeKind } from "./advertising.service";

const campaign = {
  name: "Sri Lanka campaign",
  advertiser: "Local advertiser",
  format: "SMARTLINK",
  budgetUsd: 10,
  cpmUsd: 2,
  destinationUrl: "https://example.com/offer",
};

test("campaigns default to Sri Lanka and support Sinhala, Tamil and English", () => {
  const result = adCampaignSchema.parse(campaign);
  assert.deepEqual(result.targeting.countries, ["LK"]);
  assert.deepEqual(result.targeting.languages, ["si", "ta", "en"]);
  assert.equal(result.targeting.ageMin, 18);
  assert.equal(result.targeting.ageMax, 65);
  assert.equal(result.recallEnabled, true);
  assert.equal(result.skipAfterSec, 5);
  assert.equal(adCampaignSchema.parse({ ...campaign, format: "ARTICLE_SMARTLINK" }).format, "SMARTLINK");
  assert.equal(
    adCampaignSchema.parse({ ...campaign, creativeUrl: "/api/v1/media/view?key=uploads%2Fad.mp4" }).creativeUrl,
    "/api/v1/media/view?key=uploads%2Fad.mp4",
  );
});

test("invalid budgets, targeting, scripts, credentials, SSRF IPs, and unknown formats are rejected", () => {
  for (const change of [
    { budgetUsd: -1 },
    { budgetUsd: 0 },
    { cpmUsd: NaN },
    { format: "UNKNOWN" },
    { destinationUrl: "javascript:alert(1)" },
    { destinationUrl: "http://example.com/insecure" },
    { destinationUrl: "https://user:password@example.com" },
    { destinationUrl: "https://127.0.0.1/admin" },
    { destinationUrl: "https://169.254.169.254/latest/meta-data/" },
    { destinationUrl: "https://10.0.0.5/internal" },
    { destinationUrl: "https://192.168.1.1/router" },
    { destinationUrl: "https://metadata.internal/secret" },
    { creativeUrl: "//evil.com/phish.mp4" },
    { targeting: { countries: [] } },
    { targeting: { ageMin: 65, ageMax: 18 } },
    { advertiser: "" },
  ]) {
    assert.equal(adCampaignSchema.safeParse({ ...campaign, ...change }).success, false, JSON.stringify(change));
  }
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("10.1.2.3"), true);
  assert.equal(isPrivateOrReservedIp("172.20.0.1"), true);
  assert.equal(isPrivateOrReservedIp("192.168.0.1"), true);
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("::1"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("1.1.1.1"), false);
  assert.equal(isPublicHttpsUrl("https://xhare.cc/watch/123"), true);
  assert.equal(isPublicHttpsUrl("https://172.16.0.5/x"), false);
});

test("advertising splits preserve every microdollar and settings preserve deliberate zero values", () => {
  assert.deepEqual(splitAdRevenue(1_000_000), { creatorMicros: 600000, platformMicros: 400000 });
  assert.deepEqual(splitAdRevenue(1), { creatorMicros: 0, platformMicros: 1 });
  for (const percent of [0, 60, 100]) {
    const split = splitAdRevenue(1234567, percent);
    assert.equal(split.creatorMicros + split.platformMicros, 1234567);
  }
  const parsed = smartLinksSchema.parse({ enabled: false, provider: "test", revenueSharePercent: 0 });
  assert.equal(parsed.revenueSharePercent, 0);
  assert.equal(parsed.skipAfterSec, 5);
  assert.equal(parsed.frequencyCapPerHour, 3);
  assert.equal(parsed.usdToLkrRate, 300);
  assert.equal(smartLinksSchema.safeParse({ enabled: "false", provider: "test" }).success, false);
});

test("provider reports reject impossible engagement and future or unassigned revenue", () => {
  const report = { reportId: "report", provider: "direct", country: "LK", device: "MOBILE", impressions: 10, occurredAt: new Date().toISOString() };
  assert.equal(adReportSchema.safeParse(report).success, true);
  for (const change of [
    { clicks: 11 },
    { completions: 8, skips: 8 },
    { impressions: -1 },
    { verifiedRevenueUsd: 1 },
    { occurredAt: new Date(Date.now() + 3_600_000).toISOString() },
  ]) {
    assert.equal(adReportSchema.safeParse({ ...report, ...change }).success, false);
  }
});

test("quartile events, recall schema, and creativeKind handle video, image, VAST, and SmartLink cleanly", () => {
  const id = "550e8400-e29b-41d4-a716-446655440000";
  for (const type of ["IMPRESSION", "QUARTILE_25", "QUARTILE_50", "QUARTILE_75", "COMPLETE", "SKIP", "CLICK"]) {
    assert.equal(adEventSchema.safeParse({ impressionId: id, type }).success, true);
  }
  assert.equal(adEventSchema.safeParse({ impressionId: "not-a-uuid", type: "IMPRESSION" }).success, false);
  assert.equal(adRecallSchema.safeParse({ impressionId: id, response: "RECALLED" }).success, true);
  assert.equal(adRecallSchema.safeParse({ impressionId: id, response: "INVALID" }).success, false);
  assert.equal(creativeKind("https://asiafilm.org/4/abc", "SMARTLINK"), "link");
  assert.equal(creativeKind("https://cdn.xhare.cc/banner.webp", "DISPLAY_BANNER"), "image");
  assert.equal(creativeKind("/Dark.mp4", "VAST_PREROLL"), "video");
  assert.equal(creativeKind("https://cdn.xhare.cc/spot/master.m3u8", "VAST_PREROLL"), "video");
  assert.equal(creativeKind("https://ads.example.com/vast.xml", "VAST_PREROLL"), "vast");
});

test("HMAC vendor report share token verifies exact match and rejects tampering", () => {
  const ads = new AdvertisingService({ client: {} } as any, {} as any, {} as any);
  const key = ads.shareTokenFor("camp_demo_123");
  assert.equal(key.length, 32);
  assert.equal(ads.verifyShareToken("camp_demo_123", key), true);
  assert.equal(ads.verifyShareToken("camp_demo_123", `${key.slice(0, 31)}X`), false);
  assert.equal(ads.verifyShareToken("camp_other_456", key), false);
  assert.equal(ads.verifyShareToken("camp_demo_123", ""), false);
});

test("buildVastXml escapes XML safely and emits valid VAST 4.0 Linear tag", async () => {
  const row = {
    id: "camp_vast_escape",
    cpm_micros: 2_500_000,
    config: adCampaignSchema.parse({
      name: "Dialog 5G & Fiber <Promo>",
      advertiser: "Dialog Axiata",
      format: "VAST_PREROLL",
      budgetUsd: 50,
      cpmUsd: 2.5,
      creativeUrl: "/Dark.mp4",
      destinationUrl: "https://example.com/offer",
      skipAfterSec: 6,
    }),
  };
  const db: any = { $queryRaw: async () => [row] };
  const ads = new AdvertisingService({ client: db } as any, {} as any, {} as any);
  ads.ensureSchema = async () => {};
  const xml = await ads.buildVastXml("camp_vast_escape", "https://xhare.cc");
  assert.match(xml, /<VAST version="4\.0"/);
  assert.match(xml, /Dialog 5G &amp; Fiber &lt;Promo&gt;/);
  assert.match(xml, /skipoffset="00:00:06"/);
  assert.match(xml, /https:\/\/xhare\.cc\/Dark\.mp4/);
  assert.match(xml, /https:\/\/xhare\.cc\/api\/v1\/ads\/go\/camp_vast_escape/);
});

test("campaign selection enforces missing signals, consent, language, interests, and mixed geography", async () => {
  const config = adCampaignSchema.parse({
    ...campaign,
    targeting: {
      countries: ["LK", "AE"],
      districts: ["Kegalle", "Colombo"],
      cities: ["Rambukkana"],
      gender: "FEMALE",
      interests: ["Gaming"],
      languages: ["si"],
      timeSpentTier: "REGULAR",
    },
  });
  const row = { id: "selection-test", config, cpm_micros: 2000000 };
  const db: any = { $queryRaw: async (parts: TemplateStringsArray) => (parts.join("").includes("xhare_ad_settings") ? [] : [row]) };
  const ads = new AdvertisingService({ client: db } as any, {} as any, {} as any);
  ads.ensureSchema = async () => {};
  const context = {
    format: "SMARTLINK",
    country: "LK",
    district: "Kegalle",
    city: "Rambukkana",
    age: 30,
    gender: "FEMALE",
    device: "MOBILE",
    interests: ["Gaming"],
    languages: ["si"],
    minutesPerDay: 20,
    personalization: true,
  };
  assert.equal((await ads.serveAd(context)).matched, true);
  assert.equal((await ads.serveAd({ ...context, age: undefined })).matched, true);
  assert.equal((await ads.serveAd({ ...context, age: NaN })).matched, true);
  db.$queryRaw = async (parts: TemplateStringsArray) =>
    parts.join("").includes("xhare_ad_settings")
      ? []
      : [{ ...row, config: adCampaignSchema.parse({ ...campaign, targeting: { ...config.targeting, ageMin: 25, ageMax: 40 } }) }];
  for (const age of [undefined, NaN, 24, 41]) assert.equal((await ads.serveAd({ ...context, age: age as number })).matched, false);
  assert.equal((await ads.serveAd({ ...context, age: 30 })).matched, true);
  db.$queryRaw = async (parts: TemplateStringsArray) => (parts.join("").includes("xhare_ad_settings") ? [] : [row]);
  for (const change of [
    { gender: undefined },
    { country: undefined },
    { device: undefined },
    { interests: [] },
    { languages: [] },
    { minutesPerDay: undefined },
    { personalization: false },
    { city: "Mawanella" },
  ]) {
    assert.equal((await ads.serveAd({ ...context, ...change })).matched, false);
  }
  assert.equal((await ads.serveAd({ ...context, district: "Colombo", city: "Nugegoda" })).matched, true);
  assert.equal((await ads.serveAd({ ...context, country: "AE", district: undefined, city: "Dubai" })).matched, true);
});

test("preview tokens never mutate Postgres and reject non-public outbound SmartLink URLs", async () => {
  const mem = new Map<string, string>();
  const redis: any = {
    get: async (k: string) => mem.get(k) ?? null,
    set: async (k: string, v: string) => { mem.set(k, v); return "OK"; },
  };
  let txCalled = false;
  const db: any = {
    $queryRaw: async (parts: TemplateStringsArray) => {
      const sql = parts.join("");
      if (sql.includes("xhare_ad_settings")) return [];
      return [{
        id: "camp_prev_1",
        status: "PAUSED",
        cpm_micros: 2_000_000,
        config: adCampaignSchema.parse({ ...campaign, format: "VAST_PREROLL", creativeUrl: "/Dark.mp4" }),
      }];
    },
    $transaction: async () => { txCalled = true; throw new Error("Must not bill preview"); },
  };
  const ads = new AdvertisingService({ client: db } as any, {} as any, redis);
  ads.ensureSchema = async () => {};
  const served = await ads.serveForViewer({ format: "VAST_PREROLL", previewCampaignId: "camp_prev_1" });
  assert.equal(served.matched, true);
  assert.equal(served.ad?.preview, true);
  assert.equal(served.ad?.recallOptions.length, 3);
  const ev = await ads.recordDeliveryEvent({ impressionId: served.ad!.impressionId, type: "IMPRESSION" });
  assert.equal(ev.preview, true);
  assert.equal(ev.billedUsd, 0);
  const rec = await ads.recordRecall({ impressionId: served.ad!.impressionId, response: "RECALLED" });
  assert.equal(rec.preview, true);
  assert.equal(txCalled, false);
  await assert.rejects(ads.resolveOutboundSmartLink("javascript:alert(1)"), /HTTPS/);
  await assert.rejects(ads.resolveOutboundSmartLink("https://127.0.0.1/secret"), /HTTPS/);
  assert.equal(await ads.resolveOutboundSmartLink("https://example.com/article"), "https://example.com/article");
});
