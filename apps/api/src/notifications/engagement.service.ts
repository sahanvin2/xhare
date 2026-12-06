import { Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Cron } from "@nestjs/schedule";
import { createHash, randomUUID } from "node:crypto";
import type Redis from "ioredis";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../queue/queue.service";
import { REDIS_CLIENT } from "../redis/redis.constants";

interface ContentEvent { id: string; authorId: string | null; title: string; at: Date; kind: string }
interface Cursor { at: string; id: string }

@Injectable()
export class EngagementService {
  private readonly logger = new Logger(EngagementService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly config: ConfigService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  @Cron("0 * * * * *")
  async pollContent(): Promise<void> {
    if (this.config.get<string>("ENGAGEMENT_NOTIFICATIONS_ENABLED") !== "true") return;
    await this.locked("content", async () => {
      for (const kind of ["video", "post", "announcement"]) {
        const key = `engagement:cursor:${kind}`;
        const raw = await this.redis.get(key);
        if (!raw) {
          // Start from activation, so enabling notifications never broadcasts old content.
          await this.redis.set(key, JSON.stringify({ at: new Date().toISOString(), id: "" }));
          continue;
        }
        const cursor = JSON.parse(raw) as Cursor;
        const events = await this.events(kind, cursor);
        for (const event of events) {
          await this.fanOut(event);
          await this.redis.set(key, JSON.stringify({ at: event.at.toISOString(), id: event.id }));
        }
      }
    });
  }

  private async events(kind: string, cursor: Cursor): Promise<ContentEvent[]> {
    const at = new Date(cursor.at);
    if (kind === "video") {
      const rows = await this.prisma.client.video.findMany({
        where: { status: "PUBLISHED", visibility: "PUBLIC", deletedAt: null,
          author: { isPrivate: false, isSuspended: false, deletedAt: null },
          OR: [{ publishedAt: { gt: at } }, { publishedAt: at, id: { gt: cursor.id } }],
        },
        select: { id: true, authorId: true, title: true, publishedAt: true },
        orderBy: [{ publishedAt: "asc" }, { id: "asc" }], take: 50,
      });
      return rows.map((v) => ({ id: v.id, authorId: v.authorId, title: v.title || "New video", at: v.publishedAt!, kind }));
    }
    if (kind === "post") {
      return this.prisma.client.$queryRaw<ContentEvent[]>`
        SELECT p.id, p.author_id AS "authorId", p.title, p.created_at AS at, 'post' AS kind
        FROM xhare_posts p JOIN users u ON u.id = p.author_id
        WHERE p.community_id IS NULL AND COALESCE(p.is_archived, FALSE) = FALSE
          AND COALESCE(p.moderation_status, 'APPROVED') = 'APPROVED'
          AND u.deleted_at IS NULL AND u.is_suspended = FALSE AND u.is_private = FALSE
          AND (p.created_at > ${at} OR (p.created_at = ${at} AND p.id > ${cursor.id}))
        ORDER BY p.created_at, p.id LIMIT 50`;
    }
    return this.prisma.client.$queryRaw<ContentEvent[]>`
      SELECT id, NULL::text AS "authorId", title,
        GREATEST(created_at, COALESCE(starts_at, created_at)) AS at, 'announcement' AS kind
      FROM announcements WHERE is_active = TRUE AND audience = 'ALL'
        AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at > NOW())
        AND (GREATEST(created_at, COALESCE(starts_at, created_at)) > ${at}
          OR (GREATEST(created_at, COALESCE(starts_at, created_at)) = ${at} AND id > ${cursor.id}))
      ORDER BY at, id LIMIT 50`;
  }

  private async fanOut(event: ContentEvent): Promise<void> {
    const author = event.authorId ? await this.prisma.client.user.findUnique({
      where: { id: event.authorId }, select: { displayName: true },
    }) : null;
    let after = "";
    for (;;) {
      const users = await this.prisma.client.user.findMany({
        where: { id: { gt: after }, deletedAt: null, isSuspended: false,
          ...(event.authorId ? {
            following: { some: { targetUserId: event.authorId } },
            blocksMade: { none: { blockedId: event.authorId } },
            blocksReceived: { none: { blockerId: event.authorId } },
            mutesMade: { none: { mutedId: event.authorId } },
          } : {}),
        }, select: { id: true }, orderBy: { id: "asc" }, take: 200,
      });
      if (!users.length) break;
      for (const user of users) {
        const type = event.kind === "announcement" ? "ANNOUNCEMENT" : "CREATOR_UPDATE";
        const targetUrl = event.kind === "video" ? `/watch/${event.id}` : event.kind === "post" ? `/posts/${event.id}` : "/inbox";
        await this.queue.enqueueNotification({
          userId: user.id, actorId: event.authorId, type,
          title: author ? `${author.displayName} shared something new` : "What's new on XHARE",
          body: event.title.slice(0, 200),
          data: { targetUrl, targetId: event.id, targetType: event.kind, eventType: type },
        }, `engagement-${createHash("sha256").update(`${event.kind}:${event.id}:${user.id}`).digest("hex")}`);
      }
      after = users[users.length - 1]!.id;
    }
  }

  @Cron("0 15 * * * *")
  async remindInactiveUsers(): Promise<void> {
    if (this.config.get<string>("ENGAGEMENT_NOTIFICATIONS_ENABLED") !== "true") return;
    await this.locked("inactivity", async () => {
      const cursor = await this.redis.get("engagement:inactivity:cursor") || "";
      // Activity includes web/mobile visitor heartbeats and authentication sessions.
      const users = await this.prisma.client.$queryRaw<Array<{ id: string; lastActive: Date }>>`
        SELECT id, "lastActive" FROM (
          SELECT u.id, GREATEST(u.created_at,
            COALESCE((SELECT MAX(v.last_seen_at) FROM visitor_sessions v WHERE v.user_id = u.id), u.created_at),
            COALESCE((SELECT MAX(GREATEST(s.created_at, COALESCE(s.last_seen_at, s.created_at)))
              FROM sessions s WHERE s.user_id = u.id), u.created_at)) AS "lastActive"
          FROM users u WHERE u.id > ${cursor} AND u.deleted_at IS NULL AND u.is_suspended = FALSE
            AND (EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id)
              OR EXISTS (SELECT 1 FROM visitor_sessions v WHERE v.user_id = u.id))
        ) eligible WHERE "lastActive" <= NOW() - INTERVAL '14 days'
          AND "lastActive" >= NOW() - INTERVAL '60 days' ORDER BY id LIMIT 500`;
      for (const user of users) {
        const monthBucket = new Date().toISOString().slice(0, 7);
        await this.queue.enqueueNotification({
          userId: user.id, type: "INACTIVITY_REMINDER", title: "Catch up on XHARE",
          body: "Fresh HD videos with Sinhala AI voice-over & subtitles, creator posts, and communities are waiting for you.",
          data: { targetUrl: "/", lastActive: user.lastActive.toISOString() },
        }, `inactive-${createHash("sha256").update(`${user.id}:${monthBucket}`).digest("hex")}`);
      }
      if (users.length === 500) await this.redis.set("engagement:inactivity:cursor", users[499]!.id);
      else await this.redis.del("engagement:inactivity:cursor");
    });
  }

  private async locked(name: string, task: () => Promise<void>): Promise<void> {
    const key = `engagement:lock:${name}`;
    const owner = randomUUID();
    if (!await this.redis.set(key, owner, "EX", 600, "NX")) return;
    try { await task(); }
    catch (error) { this.logger.error(`Engagement ${name} failed: ${error instanceof Error ? error.message : "unknown error"}`); }
    finally {
      await this.redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, key, owner);
    }
  }
}
