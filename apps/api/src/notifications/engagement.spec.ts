import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import { createHmac } from "node:crypto";
import { EngagementService } from "./engagement.service";
import { NotificationsService } from "./notifications.service";

function harness(enabled = true) {
  const values = new Map<string, string>();
  const jobs = new Map<string, any>();
  const queries: any[] = [];
  const redis: any = {
    get: async (key: string) => values.get(key) || null,
    set: async (key: string, value: string, ...args: any[]) => {
      if (args.includes("NX") && values.has(key)) return null;
      values.set(key, value); return "OK";
    },
    del: async (key: string) => values.delete(key),
    eval: async (_script: string, _count: number, key: string, owner: string) => {
      if (values.get(key) === owner) values.delete(key);
    },
  };
  const publishedAt = new Date(Date.now() - 1000);
  const db: any = {
    video: { findMany: async (query: any) => {
      queries.push(query);
      return query.where.OR[0].publishedAt.gt < publishedAt ? [{ id: "video", authorId: "creator", title: "New video", publishedAt }] : [];
    } },
    user: {
      findUnique: async () => ({ displayName: "Creator" }),
      findMany: async (query: any) => {
        queries.push(query);
        return query.where.id.gt === "" ? [{ id: "follower" }] : [];
      },
    },
    $queryRaw: async () => [],
  };
  const queue: any = { enqueueNotification: async (payload: any, id: string) => jobs.set(id, payload) };
  const service = new EngagementService({ client: db } as any, queue,
    new ConfigService({ ENGAGEMENT_NOTIFICATIONS_ENABLED: enabled ? "true" : "false" }), redis);
  return { service, values, jobs, queries, redis, db };
}

test("Enabling notifications starts at now without broadcasting historical content", async () => {
  const h = harness();
  await h.service.pollContent();
  assert.equal(h.jobs.size, 0);
  assert.equal(h.queries.length, 0);
  assert.equal(h.values.has("engagement:cursor:video"), true);
});

test("Creator events target followers and exclude private, blocked and muted accounts", async () => {
  const h = harness();
  const old = JSON.stringify({ at: new Date(Date.now() - 3600_000).toISOString(), id: "" });
  for (const kind of ["video", "post", "announcement"]) h.values.set(`engagement:cursor:${kind}`, old);
  await h.service.pollContent();
  await h.service.pollContent();
  assert.equal(h.jobs.size, 1);
  assert.equal([...h.jobs.values()][0].type, "CREATOR_UPDATE");
  const videoQuery = h.queries.find((q) => q.where.visibility);
  assert.equal(videoQuery.where.visibility, "PUBLIC");
  assert.equal(videoQuery.where.author.isPrivate, false);
  const followerQuery = h.queries.find((q) => q.where.following);
  assert.equal(followerQuery.where.following.some.targetUserId, "creator");
  assert.deepEqual(followerQuery.where.blocksMade.none, { blockedId: "creator" });
  assert.deepEqual(followerQuery.where.mutesMade.none, { mutedId: "creator" });
});

test("Inactivity reminders have a stable job ID for each absence", async () => {
  const h = harness();
  h.db.$queryRaw = async () => [{ id: "user", lastActive: new Date("2026-11-25T00:00:00Z") }];
  await h.service.remindInactiveUsers();
  await h.service.remindInactiveUsers();
  assert.equal(h.jobs.size, 1);
  assert.equal([...h.jobs.values()][0].type, "INACTIVITY_REMINDER");
});

test("Disabled engagement scheduling sends nothing", async () => {
  const h = harness(false);
  await h.service.pollContent(); await h.service.remindInactiveUsers();
  assert.equal(h.jobs.size, 0); assert.equal(h.values.size, 0);
});

test("Email unsubscribe is signed and preserves unrelated user preferences", async () => {
  const h = harness();
  const service = new NotificationsService({} as any, new ConfigService({ JWT_SECRET: "test-secret" }), {} as any, {} as any, h.redis);
  h.values.set("notif:prefs:user", JSON.stringify({ messages: false, emailDigest: true }));
  assert.throws(() => service.validateEmailUnsubscribe("user", "forged"));
  const signature = createHmac("sha256", "test-secret").update("email-unsubscribe:user").digest("hex");
  await service.unsubscribeEmail("user", signature);
  const preferences = JSON.parse(h.values.get("notif:prefs:user")!);
  assert.equal(preferences.emailDigest, false); assert.equal(preferences.messages, false);
  assert.throws(() => service.validateEmailUnsubscribe("another-user", signature));
});
