import { ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import type Redis from "ioredis";
import { notificationSettingsSchema } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../queue/queue.service";
import { REDIS_CLIENT } from "../redis/redis.constants";
import { NotificationsGateway } from "./notifications.gateway";

const PREF_KEY = (userId: string): string => `notif:prefs:${userId}`;

const ALWAYS_ALLOWED_NOTIFICATION_TYPES = new Set(["SYSTEM", "SECURITY"]);

const PREF_KEY_BY_NOTIFICATION_TYPE: Record<string, string> = {
  LIKE: "likes",
  COMMENT_LIKE: "likes",
  COMMENT: "comments",
  MENTION: "mentions",
  FOLLOW: "newFollowers",
  NEW_FOLLOWER: "newFollowers",
  MESSAGE: "messages",
  LIVE: "live",
  LIVE_STARTED: "live",
  PROMOTION: "promotions",
  PROMOTIONS: "promotions",
  ANNOUNCEMENT: "promotions",
  CREATOR_UPDATE: "promotions",
  INACTIVITY_REMINDER: "promotions",
};

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly queue: QueueService,
    private readonly gateway: NotificationsGateway,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async list(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { actor: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    const projected = slice.map((item) => ({
      ...item,
      ...projectTarget(item.data),
    }));
    return {
      items: projected,
      nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null,
      hasMore,
    };
  }

  async unreadCount(userId: string) {
    const count = await this.prisma.client.notification.count({
      where: { userId, read: false },
    });
    return { count };
  }

  async dispatch(payload: {
    userId: string;
    type: string;
    actorId?: string | null;
    title: string;
    body: string;
    data?: Record<string, unknown>;
  }) {
    const normalizedType = payload.type.toUpperCase();
    if (!ALWAYS_ALLOWED_NOTIFICATION_TYPES.has(normalizedType)) {
      const prefKey = PREF_KEY_BY_NOTIFICATION_TYPE[normalizedType];
      if (prefKey) {
        const prefs = await this.readPreferences(payload.userId);
        if (prefs[prefKey] === false) {
          return { queued: false, skipped: true };
        }
      }
    }

    // 1. Emit immediate real-time WebSocket toast if user is online
    this.gateway.pushToUser(payload.userId, {
      type: payload.type,
      actorId: payload.actorId ?? null,
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
      createdAt: new Date().toISOString(),
    });

    // 2. Persist in DB + dispatch Web Push & Email asynchronously via worker
    await this.queue.enqueueNotification(payload);
    return { queued: true };
  }

  private async readPreferences(userId: string): Promise<Record<string, boolean>> {
    const defaults = defaultPreferences();
    try {
      const raw = await this.redis.get(PREF_KEY(userId));
      if (!raw) return defaults;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return defaults;
      }
      return { ...defaults, ...(parsed as Record<string, boolean>) };
    } catch {
      return defaults;
    }
  }

  async subscribePush(userId: string, sub: PushSubscriptionInput, userAgent?: string) {
    await this.prisma.client.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      create: {
        userId,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        userAgent: userAgent ?? null,
      },
      update: {
        userId,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        userAgent: userAgent ?? null,
      },
    });
    return { subscribed: true };
  }

  async unsubscribePush(userId: string, endpoint: string) {
    await this.prisma.client.pushSubscription.deleteMany({
      where: { userId, endpoint },
    });
    return { unsubscribed: true };
  }

  async registerDevice(
    userId: string,
    input: { token?: string; platform?: string; deviceName?: string },
  ) {
    const cleanToken = (input?.token || "").trim();
    if (!cleanToken) {
      throw new NotFoundException("Missing device push token.");
    }
    const cleanPlatform = (input?.platform || "android").trim().toLowerCase().slice(0, 24);
    const cleanName = input?.deviceName ? input.deviceName.trim().slice(0, 80) : null;
    await this.prisma.client.deviceToken.upsert({
      where: { token: cleanToken },
      create: {
        userId,
        platform: cleanPlatform,
        token: cleanToken,
        deviceName: cleanName,
      },
      update: {
        userId,
        platform: cleanPlatform,
        deviceName: cleanName,
      },
    });
    return { registered: true, platform: cleanPlatform };
  }

  async unregisterDevice(userId: string, token?: string) {
    const cleanToken = (token || "").trim();
    if (!cleanToken) return { unregistered: true };
    await this.prisma.client.deviceToken.deleteMany({
      where: { userId, token: cleanToken },
    });
    return { unregistered: true };
  }

  getVapidPublicKey() {
    return {
      publicKey: this.config.get<string>("VAPID_PUBLIC_KEY", ""),
    };
  }

  async markRead(userId: string, id: string) {
    const updated = await this.prisma.client.notification.updateMany({
      where: { id, userId },
      data: { read: true, readAt: new Date() },
    });
    if (updated.count === 0) throw new NotFoundException("Notification not found.");
    return { ok: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.client.notification.updateMany({
      where: { userId, read: false },
      data: { read: true, readAt: new Date() },
    });
    return { ok: true };
  }

  async getPreferences(userId: string) {
    const raw = await this.redis.get(PREF_KEY(userId));
    if (raw) return JSON.parse(raw);
    return defaultPreferences();
  }

  validateEmailUnsubscribe(userId: string, token: string): void {
    const secret =
      this.config.get<string>("JWT_SECRET", "") ||
      this.config.get<string>("JWT_ACCESS_SECRET", "");
    const expected = createHmac("sha256", secret).update(`email-unsubscribe:${userId}`).digest("hex");
    if (!secret || typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
      throw new ForbiddenException("This unsubscribe link is invalid.");
    }
  }

  async unsubscribeEmail(userId: string, token: string) {
    this.validateEmailUnsubscribe(userId, token);
    const preferences = await this.readPreferences(userId);
    await this.redis.set(PREF_KEY(userId), JSON.stringify({ ...preferences, emailDigest: false }));
    return { unsubscribed: true };
  }

  async updatePreferences(userId: string, raw: unknown) {
    const prefs = notificationSettingsSchema.parse(raw);
    await this.redis.set(PREF_KEY(userId), JSON.stringify(prefs));
    return prefs;
  }
}

function defaultPreferences(): Record<string, boolean> {
  return {
    likes: true,
    comments: true,
    mentions: true,
    newFollowers: true,
    messages: true,
    live: true,
    promotions: true,
    system: true,
    emailDigest: true,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

const TARGET_DATA_KEYS: Array<{ key: string; type: string }> = [
  { key: "commentId", type: "comment" },
  { key: "videoId", type: "video" },
  { key: "followerId", type: "user" },
  { key: "orderId", type: "wallet" },
  { key: "conversationId", type: "conversation" },
  { key: "streamId", type: "live" },
  { key: "postId", type: "post" },
  { key: "giftId", type: "wallet" },
];

function projectTarget(dataValue: unknown): {
  targetType: string | null;
  targetId: string | null;
  targetUrl: string | null;
} {
  const data = asRecord(dataValue);
  let targetType = asNonEmptyString(data.targetType);
  let targetId = asNonEmptyString(data.targetId);
  if (!targetType || !targetId) {
    for (const candidate of TARGET_DATA_KEYS) {
      const value = asNonEmptyString(data[candidate.key]);
      if (!value) continue;
      targetType ??= candidate.type;
      targetId ??= value;
      break;
    }
  }
  const explicitUrl =
    asNonEmptyString(data.targetUrl) ??
    asNonEmptyString(data.url) ??
    asNonEmptyString(data.videoUrl);
  return {
    targetType,
    targetId,
    targetUrl: explicitUrl ?? buildTargetUrl(targetType, targetId, data),
  };
}

function buildTargetUrl(
  targetType: string | null,
  targetId: string | null,
  data: Record<string, unknown>,
): string | null {
  switch (targetType) {
    case "video":
      return targetId ? `/watch/${targetId}` : null;
    case "comment": {
      const videoId = asNonEmptyString(data.videoId);
      return videoId ? `/watch/${videoId}` : null;
    }
    case "wallet":
      return "/wallet";
    case "conversation":
      return targetId ? `/messages?conv=${encodeURIComponent(targetId)}` : "/messages";
    case "live":
      return "/live";
    case "studio":
      return "/studio";
    case "post":
      return targetId ? `/posts/${targetId}` : null;
    default:
      return null;
  }
}
