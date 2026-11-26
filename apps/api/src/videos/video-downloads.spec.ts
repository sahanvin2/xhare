import assert from "node:assert/strict";
import test from "node:test";
import { VideoDownloadsService } from "./video-downloads.service";
import { downloadCoinCost, downloadReceiptId, signDownloadTicket, verifyDownloadTicket } from "./download-policy";

function harness(initialBalance = 5) {
  let balance = initialBalance;
  let spent = 0;
  let prepares = 0;
  const ledger = new Map<string, any>();
  const video = {
    id: "video-one", title: "Example", authorId: "creator", status: "PUBLISHED", deletedAt: null,
    visibility: "PUBLIC", allowSave: true, durationMs: 3_600_001, width: 1920, height: 1080,
    assets: ["480p", "720p"].map((q) => ({ type: `hls_${q}`, key: `guid/${q}/video.m3u8`,
      url: `https://media.example.test/guid/${q}/video.m3u8` })),
  };
  let tail = Promise.resolve();
  const db: any = {
    video: { findUnique: async () => video },
    user: { findUnique: async () => ({ isSuspended: false }) },
    block: { findFirst: async () => null }, follow: { findUnique: async () => null },
    wallet: {
      findUnique: async () => ({ balanceCoins: balance }),
      findUniqueOrThrow: async () => ({ balanceCoins: balance }),
      updateMany: async ({ where, data }: any) => {
        if (balance < where.balanceCoins.gte) return { count: 0 };
        balance -= data.balanceCoins.decrement;
        spent += data.totalSpentCoins.increment;
        return { count: 1 };
      },
    },
    coinLedgerEntry: {
      findUnique: async ({ where }: any) => ledger.get(where.id) || null,
      create: async ({ data }: any) => { ledger.set(data.id, data); return data; },
    },
    $queryRaw: async () => [],
    $transaction: (callback: (tx: any) => Promise<any>) => {
      const operation = tail.then(async () => {
        const before = balance;
        const spentBefore = spent;
        try { return await callback(db); }
        catch (error) { balance = before; spent = spentBefore; throw error; }
      });
      tail = operation.then(() => {}, () => {});
      return operation;
    },
  };
  const media: any = {
    prepare: async () => { prepares++; return { url: "https://media.example.test/exact.mp4", hls: false }; },
    send: async () => {},
  };
  const service = new VideoDownloadsService(
    { client: db } as any,
    { get: (key: string) => key === "JWT_ACCESS_SECRET" ? "test-secret" : undefined } as any,
    { getCdnHostname: () => "media.example.test", publicUrl: (key: string) => `https://media.example.test/${key}` } as any,
    media,
  );
  return { service, db, video, ledger, media, balance: () => balance, spent: () => spent, prepares: () => prepares };
}

test("HD pricing rounds every started hour up, including exact boundaries", () => {
  for (const [minutes, expected] of [[0.5, 1], [30, 1], [40, 1], [60, 1], [61, 2], [120, 2], [121, 3]]) {
    assert.equal(downloadCoinCost(minutes * 60_000), expected);
  }
  assert.equal(downloadCoinCost(3_600_001), 2);
  for (const duration of [0, -1, NaN, Infinity, 1.5]) assert.throws(() => downloadCoinCost(duration));
});

test("SD download is anonymous and does not touch the wallet", async () => {
  const h = harness(0);
  const grant = await h.service.create("video-one", undefined, { quality: "480p" });
  assert.equal(grant.chargedCoins, 0);
  assert.equal(h.balance(), 0);
  assert.equal(h.ledger.size, 0);
  assert.equal(verifyDownloadTicket(grant.ticket, "test-secret").quality, "480p");
});

test("HD download rejects anonymous, empty balance, tampered quality, and client-supplied prices", async () => {
  const h = harness(0);
  await assert.rejects(h.service.create("video-one", undefined, { quality: "720p" }), /Log in/);
  await assert.rejects(h.service.create("video-one", "viewer", { quality: "720p" }), /balance is too low/);
  await assert.rejects(h.service.create("video-one", "viewer", { quality: "1080p" }), /Choose/);
  await assert.rejects(h.service.create("video-one", "viewer", { quality: "720p", costCoins: 0 }), /Choose/);
  assert.equal(h.prepares(), 0);
  assert.equal(h.ledger.size, 0);
});

test("concurrent HD unlocks charge once and allow a zero-balance retry", async () => {
  const h = harness(2);
  const grants = await Promise.all(Array.from({ length: 8 }, () => h.service.create("video-one", "viewer", { quality: "720p" })));
  assert.equal(grants.reduce((sum, grant) => sum + grant.chargedCoins, 0), 2);
  assert.equal(h.balance(), 0);
  assert.equal(h.spent(), 2);
  assert.equal(h.ledger.size, 1);
  assert.equal(h.ledger.get(downloadReceiptId("viewer", "video-one")).amount, -2);
  assert.equal((await h.service.create("video-one", "viewer", { quality: "720p" })).chargedCoins, 0);
});

test("missing renditions, unknown duration, and failed delivery preparation never debit coins", async () => {
  const h = harness();
  await assert.rejects(h.service.create("video-one", "viewer", { quality: "360p" }), /resolution is not available/);
  h.video.durationMs = 0;
  await assert.rejects(h.service.create("video-one", "viewer", { quality: "720p" }), /duration is still/);
  h.video.durationMs = 60_000;
  h.media.prepare = async () => { throw new Error("Unavailable"); };
  await assert.rejects(h.service.create("video-one", "viewer", { quality: "720p" }), /Unavailable/);
  assert.equal(h.balance(), 5);
  assert.equal(h.ledger.size, 0);
});

test("a failed ledger write rolls back the wallet debit", async () => {
  const h = harness();
  h.db.coinLedgerEntry.create = async () => { throw new Error("Database failure"); };
  await assert.rejects(h.service.create("video-one", "viewer", { quality: "720p" }), /Database failure/);
  assert.equal(h.balance(), 5);
  assert.equal(h.spent(), 0);
});

test("creator restrictions, privacy, processing, and follow restrictions are checked by the API", async () => {
  const h = harness();
  h.video.allowSave = false;
  await assert.rejects(h.service.create("video-one", "viewer", { quality: "480p" }), /disabled by the creator/);
  h.video.allowSave = true;
  h.video.visibility = "PRIVATE";
  await assert.rejects(h.service.options("video-one", "viewer"), /Video not found/);
  h.video.visibility = "FOLLOWERS";
  await assert.rejects(h.service.options("video-one", "viewer"), /Video not found/);
  h.video.visibility = "PUBLIC";
  h.video.status = "PROCESSING";
  await assert.rejects(h.service.options("video-one", "viewer"), /not available/);
});

test("download tickets reject modification, expiry, and another video's ticket", async () => {
  const payload = { videoId: "video-one", quality: "480p" as const, expiresAt: Date.now() + 10000 };
  const ticket = signDownloadTicket(payload, "test-secret");
  assert.equal(verifyDownloadTicket(ticket, "test-secret").videoId, "video-one");
  assert.throws(() => verifyDownloadTicket(ticket, "wrong-secret"));
  assert.throws(() => verifyDownloadTicket(ticket, "test-secret", payload.expiresAt));
  assert.throws(() => verifyDownloadTicket(`e30.${ticket.split('.')[1]}`, "test-secret"));
  const h = harness();
  await assert.rejects(h.service.send("video-two", ticket, {} as any), /Invalid download link/);
});

test("availability includes only real assets, free SD, and a server-computed HD price", async () => {
  const h = harness();
  const options = await h.service.options("video-one", "viewer");
  assert.deepEqual(options.qualities.map((q) => [q.quality, q.costCoins]), [["720p", 2], ["480p", 0]]);
  h.video.assets[0].url = "https://untrusted.example.test/video.mp4";
  assert.deepEqual((await h.service.options("video-one")).qualities.map((q) => q.quality), ["720p"]);
});
