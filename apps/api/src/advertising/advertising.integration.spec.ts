import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { PrismaClient, Prisma } from "@xhare/db";
import { AdvertisingService } from "./advertising.service";
import { MonetizationPolicyService } from "../wallet/monetization-policy.service";
import { WalletService } from "../wallet/wallet.service";
import { AdAudienceService } from "./ad-audience.service";
import { ageAt } from "./audience-targeting";

test("PostgreSQL ad reports are idempotent, budget bounded, and settle earnings once; payouts reserve earned funds once", {
  skip: process.env.XHARE_ADS_LOCAL_DB_TEST !== "1",
}, async () => {
  const url = process.env.XHARE_MEDIA_TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5434/xhare?schema=public";
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname));
  const db = new PrismaClient({ datasources: { db: { url } } });
  const settlementQuote = new Date(Date.now() - 1000).toISOString();
  const config: any = { get: (name: string) => ({ PAYOUT_USD_TO_LKR_RATE: "300", PAYOUT_FX_QUOTED_AT: settlementQuote } as Record<string,string>)[name] };
  const policy = new MonetizationPolicyService(config);
  const ads = new AdvertisingService({ client: db } as any, policy, { get: async () => null } as any);
  const userId = `ads-test-${randomUUID()}`;
  const ids: string[] = [];
  try {
    await ads.ensureSchema();
    await db.user.create({ data: { id: userId, username: userId, email: `${userId}@example.invalid`, passwordHash: "disabled-test-account", displayName: "Temporary advertising test" } });
    const campaign = await ads.create({ name: "Temporary report test", advertiser: "test", format: "SMARTLINK", budgetUsd: 100,
      cpmUsd: 2, destinationUrl: "https://example.com" });
    ids.push(campaign.id);
    const report = { reportId: randomUUID(), provider: "integration-test", country: "LK", device: "MOBILE", impressions: 1000, clicks: 10,
      completions: 700, skips: 100, watchTimeMs: 100000, verifiedRevenueUsd: 20, creatorId: userId, occurredAt: new Date().toISOString() };
    const responses = await Promise.all(Array.from({ length: 6 }, () => ads.recordReport(campaign.id, report)));
    assert.equal(responses.filter((result) => !result.duplicate).length, 1);
    const settings = await ads.settings();
    const expected = Math.floor(2000 * settings.revenueSharePercent / 100);
    assert.equal((await db.wallet.findUniqueOrThrow({ where: { userId } })).balanceCoins, expected);
    assert.equal(await db.coinLedgerEntry.count({ where: { userId, type: "AD_REVENUE" } }), 1);
    await assert.rejects(ads.recordReport(campaign.id, { ...report, verifiedRevenueUsd: 21 }), /different data/);
    await assert.rejects(ads.recordReport(campaign.id, { ...report, reportId: randomUUID(), country: "US" }), /targeting/);
    const overview = await ads.overview();
    const recorded = overview.campaigns.find((item) => item.id === campaign.id)!;
    assert.equal(recorded.impressions, 1000);
    assert.equal(recorded.clicks, 10);
    assert.equal(recorded.spentUsd, 2);
    const cpc = await ads.create({ name: "Temporary CPC targeting test", advertiser: "test", format: "SMARTLINK", budgetUsd: 1,
      cpmUsd: 2, pricingModel: "CPC", cpcUsd: 0.05, destinationUrl: "https://example.com",
      targeting: { countries: ["LK"], districts: ["Kegalle"], cities: ["Rambukkana"], ageMin: 25, ageMax: 40, gender: "FEMALE" } });
    ids.push(cpc.id);
    const localReport = { ...report, verifiedRevenueUsd: 0, ageMin: 25, ageMax: 40, district: "Kegalle", city: "Rambukkana", gender: "FEMALE" };
    await assert.rejects(ads.recordReport(cpc.id, { ...localReport, reportId: randomUUID(), gender: "MALE" }), /gender/);
    await assert.rejects(ads.recordReport(cpc.id, { ...localReport, reportId: randomUUID(), city: "Mawanella" }), /town/);
    await ads.recordReport(cpc.id, { ...localReport, reportId: randomUUID() });
    assert.equal((await ads.overview()).campaigns.find((item) => item.id === cpc.id)?.spentUsd, 0.5);
    const cpv = await ads.create({ name: "Temporary CPV test", advertiser: "test", format: "SMARTLINK", budgetUsd: 1,
      cpmUsd: 2, pricingModel: "CPV", cpvUsd: 0.01, destinationUrl: "https://example.com" });
    ids.push(cpv.id);
    await ads.recordReport(cpv.id, { ...report, reportId: randomUUID(), impressions: 100, completions: 10, skips: 0, verifiedRevenueUsd: 0 });
    assert.equal((await ads.overview()).campaigns.find((item) => item.id === cpv.id)?.spentUsd, 0.1);
    await ads.status(campaign.id, "PAUSED");
    await assert.rejects(ads.status("missing-campaign", "ACTIVE"), /not found/);

    const capped = await ads.create({ name: "Temporary budget test", advertiser: "test", format: "SMARTLINK", budgetUsd: 0.02,
      cpmUsd: 0.01, destinationUrl: "https://example.com" });
    ids.push(capped.id);
    const competing = await Promise.allSettled(Array.from({ length: 3 }, () => ads.recordReport(capped.id, {
      ...report, reportId: randomUUID(), verifiedRevenueUsd: 0,
    })));
    assert.equal(competing.filter((result) => result.status === "fulfilled").length, 2);
    await assert.rejects(ads.status(capped.id, "ACTIVE"), /available budget/);

    const wallet = new WalletService({ client: db } as any, config, {} as any, { submit: async () => { throw new Error("Must queue, not submit externally"); } }, undefined, undefined, policy);
    await assert.rejects(wallet.requestPayout(userId, { amountUsd: 9.99, method: "Bank", accountRef: "test-account" }), /minimum payout/);
    if (expected >= 1000) {
      const request = { amountUsd: 10, method: "Bank", accountRef: "test-account", requestId: randomUUID() };
      const payouts = await Promise.all(Array.from({ length: 5 }, () => wallet.requestPayout(userId, request)));
      assert.equal(new Set(payouts.map((item) => item.id)).size, 1);
      assert.equal((await db.wallet.findUniqueOrThrow({ where: { userId } })).balanceCoins, expected - 1000);
      assert.equal(await db.payout.count({ where: { userId } }), 1);
    }
    await db.coinLedgerEntry.deleteMany({ where: { userId } });
    await db.wallet.update({ where: { userId }, data: { balanceCoins: 5000 } });
    await db.coinLedgerEntry.create({ data: { userId, type: "PURCHASE", amount: 5000, balanceAfter: 5000 } });
    await assert.rejects(wallet.requestPayout(userId, { amountUsd: 10, method: "Bank", accountRef: "test-account" }), /Purchased coins/);

    const beforeMicros = (await db.wallet.findUniqueOrThrow({ where: { userId } })).balanceCoins;
    for (let i=0;i<2;i++) await ads.recordReport(campaign.id, { ...report, reportId: randomUUID(), impressions: 0, clicks: 0,
      completions: 0, skips: 0, watchTimeMs: 0, verifiedRevenueUsd: 0.01 });
    const carryCoins = Math.floor((Math.floor(10000 * settings.revenueSharePercent / 100)*2)/10000);
    assert.equal((await db.wallet.findUniqueOrThrow({ where: { userId } })).balanceCoins, beforeMicros+carryCoins);

    const audience = new AdAudienceService({ client: db } as any);
    const birthday = new Date("1990-01-01T00:00:00Z");
    const target = { ageMin: ageAt(birthday), ageMax: ageAt(birthday), countries: ["LK"], districts: ["Kegalle"], cities: ["Rambukkana"], gender: "FEMALE", timeSpentTier: "REGULAR" };
    const baseline = await audience.preview(target);
    await db.profile.create({ data: { userId, birthday, pronoun: "Female" } });
    await db.$executeRaw`INSERT INTO xhare_user_preferences(user_id,personalization_enabled) VALUES (${userId},true)`;
    await db.visitorSession.createMany({ data: [0,1].map((index) => ({ sessionId: `${userId}-${index}`, userId, ipAddress: "127.0.0.1",
      country: "Sri Lanka (LK)", region: "Sabaragamuwa", city: "Rambukkana", durationSec: 600, deviceCategory: "Mobile", osName: "Android" })) });
    assert.equal((await audience.preview(target)).matchedAccounts, baseline.matchedAccounts+1);
    await db.$executeRaw`UPDATE xhare_user_preferences SET personalization_enabled=false WHERE user_id=${userId}`;
    assert.equal((await audience.preview(target)).matchedAccounts, baseline.matchedAccounts);
  } finally {
    if (ids.length) {
      await db.$executeRaw`DELETE FROM xhare_ad_reports WHERE campaign_id IN (${Prisma.join(ids)})`;
      await db.$executeRaw`DELETE FROM xhare_ad_campaigns WHERE id IN (${Prisma.join(ids)})`;
    }
    await db.visitorSession.deleteMany({ where: { userId } });
    await db.$executeRaw`DELETE FROM xhare_user_preferences WHERE user_id=${userId}`;
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
  }
});
