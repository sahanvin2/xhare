import { ModerationActionType, ReportCategory, ReportStatus, VideoStatus } from "@prisma/client";
import type { Job } from "bullmq";
import { prisma } from "../db";
import { logger } from "../logger";
import { DefaultModerationClassifier } from "../providers/classifier.provider";
import { getQueue, JOB_NAMES, QUEUE_NAMES } from "../queues";
import type { ModerationJob } from "../types";

const classifier = new DefaultModerationClassifier();

export async function moderationProcessor(job: Job<ModerationJob>): Promise<void> {
  const { targetType, targetId } = job.data;

  if (targetType !== "video") {
    logger.warn({ targetType, targetId }, "moderation: unsupported target type — automated first pass only handles videos");
    return;
  }

  const video = await prisma.video.findUnique({
    where: { id: targetId },
    include: { author: true },
  });
  if (!video) {
    logger.warn({ targetId }, "moderation: video not found");
    return;
  }
  if (video.status === VideoStatus.REMOVED || video.status === VideoStatus.RESTRICTED) {
    return;
  }

  const verdicts = await classifier.run(targetId);
  if (verdicts.length === 0) {
    await allowPublish(video.id, video.status);
    return;
  }

  // Child safety always takes precedence over any other signal.
  const verdict = verdicts.find((item) => item.category === "MINOR_SAFETY") ?? verdicts[0];
  const action = mapAction(verdict.category);
  const reportCategory = mapReportCategory(verdict.category);

  await prisma.video.update({
    where: { id: video.id },
    data: { status: action.status },
  });

  const systemActorId = await resolveSystemActorId();
  if (systemActorId) {
    await prisma.report.create({
      data: {
        targetType: "video",
        targetId: video.id,
        category: reportCategory,
        reason: verdict.reason ?? `Automated first pass: ${verdict.category ?? "unknown"}`,
        details: `confidence=${verdict.confidence.toFixed(3)}`,
        status: ReportStatus.PENDING,
        priority: reportCategory === ReportCategory.MINOR_SAFETY ? 100 : 50,
        reportedById: systemActorId,
      },
    });

    await prisma.moderationAction.create({
      data: {
        moderatorId: systemActorId,
        actionType: action.actionType,
        targetType: "video",
        targetId: video.id,
        reason: verdict.reason ?? null,
        note: `Automated classifier hit: ${verdict.category ?? "unknown"}`,
      },
    });
  } else {
    logger.warn(
      { videoId: video.id },
      "moderation: no system actor resolved — video actioned but Report/ModerationAction audit rows were skipped",
    );
  }

  await getQueue(QUEUE_NAMES.NOTIFICATION).add(JOB_NAMES.SEND_NOTIFICATION, {
    userId: video.authorId,
    type: "MODERATION",
    actorId: systemActorId,
    title: "Your video was removed",
    body: notificationBody(verdict.category),
    data: { videoId: video.id, category: verdict.category, action: action.status },
  });

  logger.warn(
    { videoId: video.id, category: verdict.category, action: action.status },
    "moderation: content actioned",
  );
}

async function allowPublish(videoId: string, status: VideoStatus): Promise<void> {
  if (status === VideoStatus.PENDING_REVIEW) {
    await prisma.video.update({
      where: { id: videoId },
      data: { status: VideoStatus.PUBLISHED, publishedAt: new Date() },
    });
    logger.info({ videoId }, "moderation: passed first pass — published");
  }
}

function mapAction(category: string | undefined): { status: VideoStatus; actionType: ModerationActionType } {
  switch (category) {
    case "MINOR_SAFETY":
      return { status: VideoStatus.REMOVED, actionType: ModerationActionType.REMOVE_VIDEO };
    case "NUDITY":
      return { status: VideoStatus.RESTRICTED, actionType: ModerationActionType.RESTRICT_VIDEO };
    case "VIOLENCE":
      return { status: VideoStatus.RESTRICTED, actionType: ModerationActionType.RESTRICT_VIDEO };
    case "SPAM":
      return { status: VideoStatus.REMOVED, actionType: ModerationActionType.REMOVE_VIDEO };
    case "COPYRIGHT":
      return { status: VideoStatus.RESTRICTED, actionType: ModerationActionType.RESTRICT_VIDEO };
    default:
      return { status: VideoStatus.RESTRICTED, actionType: ModerationActionType.RESTRICT_VIDEO };
  }
}

function mapReportCategory(category: string | undefined): ReportCategory {
  switch (category) {
    case "MINOR_SAFETY":
      return ReportCategory.MINOR_SAFETY;
    case "NUDITY":
      return ReportCategory.NUDITY;
    case "VIOLENCE":
      return ReportCategory.VIOLENCE;
    case "SPAM":
      return ReportCategory.SPAM;
    case "COPYRIGHT":
      return ReportCategory.COPYRIGHT;
    default:
      return ReportCategory.OTHER;
  }
}

function notificationBody(category: string | undefined): string {
  switch (category) {
    case "MINOR_SAFETY":
      return "Your video was removed for a child-safety violation.";
    case "NUDITY":
      return "Your video was restricted for nudity or sexual content.";
    case "VIOLENCE":
      return "Your video was restricted for violent or graphic content.";
    case "SPAM":
      return "Your video was removed as spam or misleading content.";
    default:
      return "Your video was actioned by our automated moderation system.";
  }
}

/**
 * Resolve a stable in-app actor for automated moderation audit records. Looks
 * for a reserved `system` user first, then the first SUPER_ADMIN, then the
 * first ADMIN. Returns `null` when no such actor exists — the caller then
 * actions the content but skips Report/ModerationAction rows (which require a
 * valid user foreign key).
 */
async function resolveSystemActorId(): Promise<string | null> {
  const system = await prisma.user.findUnique({ where: { username: "system" } });
  if (system) return system.id;

  const superAdmin = await prisma.user.findFirst({
    where: { roles: { some: { role: { key: "SUPER_ADMIN" } } } },
    orderBy: { createdAt: "asc" },
  });
  if (superAdmin) return superAdmin.id;

  const admin = await prisma.user.findFirst({
    where: { roles: { some: { role: { key: "ADMIN" } } } },
    orderBy: { createdAt: "asc" },
  });
  return admin?.id ?? null;
}