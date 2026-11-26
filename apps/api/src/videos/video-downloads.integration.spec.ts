import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@xhare/db";
import { VideoDownloadsService } from "./video-downloads.service";

// Explicit opt-in, restricted to local PostgreSQL. Never use the application's production DB.
test("PostgreSQL serializes concurrent unlocks and prevents overspending across videos", {
  skip: process.env.XHARE_MEDIA_LOCAL_DB_TEST !== "1",
}, async () => {
  const url = process.env.XHARE_MEDIA_TEST_DATABASE_URL || "postgresql://postgres:postgres@localhost:5434/xhare?schema=public";
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname));
  const db = new PrismaClient({ datasources: { db: { url } } });
  const suffix = randomUUID().replace(/-/g, "");
  const userId = `media-test-${suffix}`;
  const videoIds: string[] = [];
  try {
    await db.user.create({ data: {
      id: userId, username: `media_test_${suffix}`, email: `media-test-${suffix}@example.invalid`,
      passwordHash: "disabled-test-account", displayName: "Temporary media integration test",
    } });
    await db.wallet.create({ data: { userId, balanceCoins: 3 } });
    for (let i = 0; i < 3; i++) {
      const video = await db.video.create({ data: {
        authorId: userId, status: "PUBLISHED", durationMs: 3_600_001,
        assets: { create: { type: "hls_720p", key: `test/${i}/720p/video.m3u8`, url: `https://media.example.test/test/${i}/720p/video.m3u8` } },
      } });
      videoIds.push(video.id);
    }
    const service = new VideoDownloadsService(
      { client: db } as any,
      { get: (key: string) => key === "JWT_ACCESS_SECRET" ? "test-secret" : undefined } as any,
      { getCdnHostname: () => "media.example.test", publicUrl: (key: string) => `https://media.example.test/${key}` } as any,
      { prepare: async () => ({ url: "https://media.example.test/test.mp4", hls: false }) } as any,
    );
    const grants = await Promise.all(Array.from({ length: 8 }, () => service.create(videoIds[0], userId, { quality: "720p" })));
    assert.equal(grants.reduce((sum, grant) => sum + grant.chargedCoins, 0), 2);
    assert.equal((await db.wallet.findUniqueOrThrow({ where: { userId } })).balanceCoins, 1);
    assert.equal(await db.coinLedgerEntry.count({ where: { userId } }), 1);

    await db.wallet.update({ where: { userId }, data: { balanceCoins: 3 } });
    const competing = await Promise.allSettled(videoIds.slice(1).map((id) => service.create(id, userId, { quality: "720p" })));
    assert.equal(competing.filter((result) => result.status === "fulfilled").length, 1);
    const wallet = await db.wallet.findUniqueOrThrow({ where: { userId } });
    assert.equal(wallet.balanceCoins, 1);
    assert.equal(wallet.totalSpentCoins, 4);
    assert.equal(await db.coinLedgerEntry.count({ where: { userId } }), 2);
  } finally {
    await db.video.deleteMany({ where: { authorId: userId } });
    await db.wallet.deleteMany({ where: { userId } });
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
  }
});
