import { NotificationType, Prisma } from "@prisma/client";
import type { Job } from "bullmq";
import { prisma } from "../db";
import { logger } from "../logger";
import type { EmailVideoHighlight } from "../lib/email-template";
import {
  FcmPushProvider,
  StubEmailDigestProvider,
  StubWebPushProvider,
} from "../providers/notification.provider";
import type { NotificationJob } from "../types";
import { getRedis } from "../redis";
import { allowsActivityEmail, allowsNotification, hasVerifiedActivityEmail, isHighPriorityEmail } from "../notification-policy";

const webPush = new StubWebPushProvider();
const fcmPush = new FcmPushProvider();
const email = new StubEmailDigestProvider();

/** Maps API/string notification types onto the Prisma `NotificationType` enum. */
const TYPE_MAP: Record<string, NotificationType> = {
  LIKE: NotificationType.LIKE,
  COMMENT: NotificationType.COMMENT,
  COMMENT_LIKE: NotificationType.COMMENT_LIKE,
  FOLLOW: NotificationType.FOLLOW,
  MENTION: NotificationType.MENTION,
  REPOST: NotificationType.REPOST,
  VIDEO_APPROVED: NotificationType.VIDEO_APPROVED,
  VIDEO_REJECTED: NotificationType.VIDEO_REJECTED,
  STRIKE_RECEIVED: NotificationType.STRIKE_RECEIVED,
  NEW_FOLLOWER: NotificationType.NEW_FOLLOWER,
  LIVE_STARTED: NotificationType.LIVE_STARTED,
  GIFT_RECEIVED: NotificationType.GIFT_RECEIVED,
  MESSAGE: NotificationType.MESSAGE,
  SYSTEM: NotificationType.SYSTEM,
  MODERATION: NotificationType.MODERATION,
  COPYRIGHT: NotificationType.COPYRIGHT,
};

export async function notificationProcessor(job: Job<NotificationJob>): Promise<void> {
  const { userId, type, actorId, title, body, data } = job.data;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { pushSubscriptions: true, deviceTokens: true, oauthAccounts: { select: { provider: true, scope: true } } },
  });
  if (!user || user.deletedAt || user.isSuspended) {
    logger.warn({ userId }, "notification: recipient not found");
    return;
  }

  const redis = getRedis();
  let preferences: Record<string, unknown> = {};
  const rawPreferences = await redis.get(`notif:prefs:${userId}`);
  if (rawPreferences) {
    try { preferences = JSON.parse(rawPreferences); } catch { return; }
  }
  const receipt = `notification:receipt:${job.id}`;
  async function once(channel: string, send: () => Promise<void>): Promise<void> {
    const key = `${receipt}:${channel}`;
    if (await redis.exists(key)) return;
    await send();
    await redis.set(key, "sent", "EX", 30 * 86400);
  }

  if (type === "WELCOME_EMAIL") {
    await once("welcome", async () => {
      await email.sendWelcome(user!.email, user!.displayName,
        typeof data?.verifyUrl === "string" ? data.verifyUrl : undefined);
      await prisma.emailLog.create({ data: {
        toEmail: user!.email, subject: "Welcome to XHARE", template: "WELCOME", status: "SENT",
        provider: "smtp", previewText: "Your XHARE account is ready.", metadata: { userId, jobId: job.id },
      } }).catch(() => { logger.warn("Could not persist welcome email delivery log"); });
      await redis.set(`email:activity:sent:${userId}`, "welcome", "EX", 86400);
    });
    return;
  }
  if (!allowsNotification(type, preferences)) return;
  if (actorId) {
    const [block, mute] = await Promise.all([
      prisma.block.findFirst({ where: { OR: [
        { blockerId: userId, blockedId: actorId }, { blockerId: actorId, blockedId: userId },
      ] } }),
      prisma.mute.findUnique({ where: { muterId_mutedId: { muterId: userId, mutedId: actorId } } }),
    ]);
    if (block || mute) return;
  }
  if (type === "CREATOR_UPDATE" && actorId) {
    const followed = await prisma.follow.findUnique({ where: { followerId_targetUserId: { followerId: userId, targetUserId: actorId } } });
    if (!followed) return;
  }
  if (type === "INACTIVITY_REMINDER") {
    const latest = await prisma.visitorSession.findFirst({ where: { userId }, orderBy: { lastSeenAt: "desc" } });
    const latestSession = await prisma.session.findFirst({
      where: { userId },
      orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
    });
    const latestActivity = Math.max(user.createdAt.getTime(), latest?.lastSeenAt.getTime() || 0,
      latestSession?.createdAt.getTime() || 0, latestSession?.lastSeenAt?.getTime() || 0);
    if (latestActivity > Date.now() - 14 * 24 * 3600_000) return;
  }

  const mappedType = TYPE_MAP[type] ?? NotificationType.SYSTEM;
  const notificationTitle = title ?? defaultTitle(mappedType);
  const notificationBody = body ?? defaultBody(mappedType);

  // 1. In-app notification row.
  await prisma.notification.upsert({
    where: { id: `job-${job.id}` }, update: {},
    create: {
      id: `job-${job.id}`,
      userId,
      actorId: actorId ?? null,
      type: mappedType,
      title: notificationTitle,
      body: notificationBody,
      data: (data ?? {}) as unknown as Prisma.InputJsonValue,
    },
  });

  // 2. Web push to every registered browser subscription.
  for (const subscription of user.pushSubscriptions) {
    await once(`web-${subscription.id}`, async () => {
      try {
        await webPush.send(
          { endpoint: subscription.endpoint, p256dh: subscription.p256dh, auth: subscription.auth },
          { title: notificationTitle, body: notificationBody, data },
        );
      } catch (error) {
        if ([404, 410].includes((error as { statusCode: number }).statusCode)) {
          await prisma.pushSubscription.deleteMany({ where: { id: subscription.id } });
        } else throw error;
      }
    });
  }

  // 3. Mobile push via FCM HTTP v1 for iOS / Android device tokens.
  for (const device of user.deviceTokens) {
    if (!fcmPush.isConfigured) continue;
    await once(`device-${device.id}`, async () => {
      const res = await fcmPush.send(
        { id: device.id, token: device.token, platform: device.platform },
        { title: notificationTitle, body: notificationBody, data },
      );
      if (res.invalidToken) await prisma.deviceToken.deleteMany({ where: { id: device.id } });
      else if (!res.ok) throw new Error("Phone notification delivery failed; retrying.");
    });
  }

  // Only send emails for truly important events:
  // - Critical safety/revenue (gifts, moderation, copyright, strike, rejected) bypass weekly cap (max 1 per 15m/event).
  // - Re-engagement / announcements capped at once every 7 days so users are NEVER spammed!
  const emailVerified = hasVerifiedActivityEmail(user.email,
    await redis.get(`email:verified:${userId}`), user.oauthAccounts);
  if (email.isConfigured && emailVerified && allowsActivityEmail(type, preferences) && type !== "SYSTEM") {
    const highPriority = isHighPriorityEmail(type);
    const capKey = highPriority ? `email:critical:sent:${userId}:${type}` : `email:activity:sent:${userId}`;
    const capTtlSec = highPriority ? 900 : 7 * 86400;
    const marker = String(job.id);
    if (await redis.set(capKey, marker, "EX", capTtlSec, "NX")) {
      try {
        await once("email", async () => {
          const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://xhare.cc").replace(/\/+$/, "");
          const rawTarget = typeof data?.targetUrl === "string" ? data.targetUrl : "/";
          const ctaUrl = rawTarget.startsWith("http")
            ? rawTarget
            : `${site}${rawTarget.startsWith("/") ? rawTarget : `/${rawTarget}`}`;
          const highlights =
            type === "INACTIVITY_REMINDER" || type === "ANNOUNCEMENT"
              ? await fetchEmailVideoHighlights(site)
              : [];
          await email.sendDigest(user.email, notificationTitle, notificationBody, userId, {
            recipientName: user.displayName || user.username,
            eventType: type,
            ctaUrl,
            ctaLabel: type === "CREATOR_UPDATE" ? "Watch Now" : type === "INACTIVITY_REMINDER" ? "Open XHARE" : "View Update",
            highlights,
          });
          await prisma.emailLog.create({ data: {
            toEmail: user.email, subject: notificationTitle, template: "ALERT", status: "SENT",
            provider: "smtp", previewText: notificationBody.slice(0, 500), metadata: { userId, jobId: job.id, type, highlightCount: highlights.length },
          } }).catch(() => { logger.warn("Could not persist activity email delivery log"); });
        });
      } catch (error) {
        await redis.eval("if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, capKey, marker);
        throw error;
      }
    }
  }

  logger.info({ userId, type: mappedType }, "notification: delivered");
}

function defaultTitle(type: NotificationType): string {
  switch (type) {
    case NotificationType.VIDEO_APPROVED:
      return "Your video is live";
    case NotificationType.VIDEO_REJECTED:
      return "Your video needs attention";
    case NotificationType.MODERATION:
      return "Moderation update";
    case NotificationType.COPYRIGHT:
      return "Copyright update";
    default:
      return "New notification";
  }
}

function defaultBody(type: NotificationType): string {
  switch (type) {
    case NotificationType.VIDEO_APPROVED:
      return "Your video has been approved and published.";
    case NotificationType.VIDEO_REJECTED:
      return "Your video was removed or restricted.";
    default:
      return "You have a new notification on Xhare.";
  }
}

function formatDurationShort(durationMs: number | null | undefined): string {
  if (!durationMs || durationMs <= 0) return "";
  const totalSec = Math.round(durationMs / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

async function fetchEmailVideoHighlights(site: string): Promise<EmailVideoHighlight[]> {
  try {
    const cdnBase = (process.env.S3_PUBLIC_URL || "https://cdn.xhare.cc").replace(/\/+$/, "");
    // Prefer fresh Sinhala AI-dubbed / subtitled videos first, then most recent popular public videos.
    const rows = await prisma.video.findMany({
      where: {
        status: "PUBLISHED",
        visibility: "PUBLIC",
        deletedAt: null,
        thumbKey: { not: null },
        author: { isSuspended: false, deletedAt: null },
      },
      select: {
        id: true,
        title: true,
        thumbKey: true,
        durationMs: true,
        author: { select: { username: true } },
        assets: {
          where: { type: "subtitle", key: { endsWith: "si-ai.vtt" } },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: 24,
    });

    const sorted = [
      ...rows.filter((r) => r.assets.length > 0),
      ...rows.filter((r) => r.assets.length === 0),
    ].slice(0, 3);

    return sorted.map((v) => {
      const tk = (v.thumbKey || "").trim();
      const thumbUrl = !tk
        ? null
        : tk.startsWith("http://") || tk.startsWith("https://")
          ? tk
          : `${cdnBase}/${tk.replace(/^\/+/, "")}`;
      return {
        id: v.id,
        title: v.title || "Watch on XHARE",
        authorHandle: v.author.username,
        thumbUrl,
        durationLabel: formatDurationShort(v.durationMs),
        hasSinhalaAi: v.assets.length > 0,
        url: `${site}/watch/${v.id}`,
      };
    });
  } catch (err) {
    logger.warn({ err }, "notification: failed loading email video highlights");
    return [];
  }
}
