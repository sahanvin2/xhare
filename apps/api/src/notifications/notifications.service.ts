import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type Redis from "ioredis";
import { notificationSettingsSchema } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../queue/queue.service";
import { REDIS_CLIENT } from "../redis/redis.constants";
import { NotificationsGateway } from "./notifications.gateway";

const PREF_KEY = (userId: string): string => `notif:prefs:${userId}`;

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
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async dispatch(payload: {
    userId: string;
    type: string;
    actorId?: string | null;
    title: string;
    body: string;
    data?: Record<string, unknown>;
  }) {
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

  async updatePreferences(userId: string, raw: unknown) {
    const prefs = notificationSettingsSchema.parse(raw);
    await this.redis.set(PREF_KEY(userId), JSON.stringify(prefs));
    return prefs;
  }
}

function defaultPreferences() {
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
