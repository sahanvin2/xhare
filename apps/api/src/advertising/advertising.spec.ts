import assert from "node:assert/strict";
import test from "node:test";
import { adCampaignSchema, adReportSchema, smartLinksSchema, splitAdRevenue } from "./advertising.types";
import { AdvertisingService } from "./advertising.service";

const campaign = { name: "Sri Lanka campaign", advertiser: "Local advertiser", format: "SMARTLINK", budgetUsd: 10,
  cpmUsd: 2, destinationUrl: "https://example.com/offer" };

test("campaigns default to Sri Lanka and support Sinhala, Tamil and English", () => {
  const result = adCampaignSchema.parse(campaign);
  assert.deepEqual(result.targeting.countries, ["LK"]);
  assert.deepEqual(result.targeting.languages, ["si", "ta", "en"]);
  assert.equal(result.targeting.ageMin, 18);
  assert.equal(adCampaignSchema.parse({ ...campaign, format: "ARTICLE_SMARTLINK" }).format, "SMARTLINK");
});
test("invalid budgets, targeting, scripts, credentials in URLs, and unknown formats are rejected", () => {
  for (const change of [{ budgetUsd: -1 }, { budgetUsd: 0 }, { cpmUsd: NaN }, { format: "UNKNOWN" },
    { destinationUrl: "javascript:alert(1)" }, { destinationUrl: "https://user:password@example.com" },
    { targeting: { countries: [] } }, { targeting: { ageMin: 65, ageMax: 18 } }, { advertiser: "" }]) {
    assert.equal(adCampaignSchema.safeParse({ ...campaign, ...change }).success, false);
  }
});
test("advertising splits preserve every microdollar and settings preserve deliberate zero values", () => {
  assert.deepEqual(splitAdRevenue(1_000_000), { creatorMicros: 600000, platformMicros: 400000 });
  assert.deepEqual(splitAdRevenue(1), { creatorMicros: 0, platformMicros: 1 });
  for (const percent of [0, 60, 100]) {
    const split = splitAdRevenue(1234567, percent);
    assert.equal(split.creatorMicros + split.platformMicros, 1234567);
  }
  assert.equal(smartLinksSchema.parse({ enabled: false, provider: "test", revenueSharePercent: 0 }).revenueSharePercent, 0);
  assert.equal(smartLinksSchema.safeParse({ enabled: "false", provider: "test" }).success, false);
});
test("provider reports reject impossible engagement and future or unassigned revenue", () => {
  const report = { reportId: "report", provider: "direct", country: "LK", device: "MOBILE", impressions: 10, occurredAt: new Date().toISOString() };
  assert.equal(adReportSchema.safeParse(report).success, true);
  for (const change of [{ clicks: 11 }, { completions: 8, skips: 8 }, { impressions: -1 },
    { verifiedRevenueUsd: 1 }, { occurredAt: new Date(Date.now() + 3_600_000).toISOString() }]) {
    assert.equal(adReportSchema.safeParse({ ...report, ...change }).success, false);
  }
});

test("campaign selection enforces missing signals, consent, language, interests, and mixed geography", async () => {
  const config = adCampaignSchema.parse({ ...campaign, targeting: { countries: ["LK", "AE"],
    districts: ["Kegalle", "Colombo"], cities: ["Rambukkana"], gender: "FEMALE", interests: ["Gaming"], languages: ["si"], timeSpentTier: "REGULAR" } });
  const row = { id: "selection-test", config, cpm_micros: 2000000 };
  const db: any = { $queryRaw: async (parts: TemplateStringsArray) => parts.join("").includes("xhare_ad_settings") ? [] : [row] };
  const ads = new AdvertisingService({ client: db } as any, {} as any, {} as any);
  ads.ensureSchema = async () => {};
  const context = { format: "SMARTLINK", country: "LK", district: "Kegalle", city: "Rambukkana", age: 30,
    gender: "FEMALE", device: "MOBILE", interests: ["Gaming"], languages: ["si"], minutesPerDay: 20, personalization: true };
  assert.equal((await ads.serveAd(context)).matched, true);
  for (const change of [{ age: undefined }, { age: NaN }, { gender: undefined }, { country: undefined }, { device: undefined },
    { interests: [] }, { languages: [] }, { minutesPerDay: undefined }, { personalization: false }, { city: "Mawanella" }]) {
    assert.equal((await ads.serveAd({ ...context, ...change })).matched, false);
  }
  assert.equal((await ads.serveAd({ ...context, district: "Colombo", city: "Nugegoda" })).matched, true);
  assert.equal((await ads.serveAd({ ...context, country: "AE", district: undefined, city: "Dubai" })).matched, true);
});
