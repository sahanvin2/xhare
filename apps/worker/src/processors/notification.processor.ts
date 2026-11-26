import { NotificationType, Prisma } from "@prisma/client";
import type { Job } from "bullmq";
import { prisma } from "../db";
import { logger } from "../logger";
import {
  FcmPushProvider,
  StubEmailDigestProvider,
  StubWebPushProvider,
} from "../providers/notification.provider";
import type { NotificationJob } from "../types";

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
    include: { pushSubscriptions: true, deviceTokens: true },
  });
  if (!user) {
    logger.warn({ userId }, "notification: recipient not found");
    return;
  }

  const mappedType = TYPE_MAP[type] ?? NotificationType.SYSTEM;
  const notificationTitle = title ?? defaultTitle(mappedType);
  const notificationBody = body ?? defaultBody(mappedType);

  // 1. In-app notification row.
  await prisma.notification.create({
    data: {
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
    await webPush.send(
      { endpoint: subscription.endpoint, p256dh: subscription.p256dh, auth: subscription.auth },
      { title: notificationTitle, body: notificationBody, data },
    );
  }

  // 3. Mobile push via FCM HTTP v1 for iOS / Android device tokens.
  for (const device of user.deviceTokens) {
    const res = await fcmPush.send(
      { id: device.id, token: device.token, platform: device.platform },
      { title: notificationTitle, body: notificationBody, data },
    );
    if (res.invalidToken) {
      await prisma.deviceToken.delete({ where: { id: device.id } }).catch(() => undefined);
    }
  }

  // 3. Email digest (stub provider).
  await email.sendDigest(user.email, notificationTitle, notificationBody);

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