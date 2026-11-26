import { VideoStatus } from "@prisma/client";
import type { Job } from "bullmq";
import { prisma } from "../db";
import { env } from "../env";
import { logger } from "../logger";
import { JOB_NAMES } from "../queues";
import type { CleanupJob } from "../types";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function cleanupProcessor(job: Job<CleanupJob>): Promise<void> {
  const scope = job.data.scope ?? inferScope(job.name);

  const result = { drafts: 0, watchEvents: 0 };

  if (scope === "drafts" || scope === "all") {
    const cutoff = new Date(Date.now() - env.draftTtlDays * DAY_MS);
    const { count } = await prisma.video.deleteMany({
      where: { status: VideoStatus.DRAFT, createdAt: { lt: cutoff } },
    });
    result.drafts = count;
  }

  if (scope === "watch-events" || scope === "all") {
    const cutoff = new Date(Date.now() - env.watchEventTtlDays * DAY_MS);
    const { count } = await prisma.watchEvent.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    result.watchEvents = count;
  }

  logger.info(result, "cleanup: complete");
}

function inferScope(name: string): "drafts" | "watch-events" | "all" {
  if (name === JOB_NAMES.CLEANUP_EXPIRED_DRAFTS) return "drafts";
  if (name === JOB_NAMES.PURGE_WATCH_EVENTS) return "watch-events";
  return "all";
}