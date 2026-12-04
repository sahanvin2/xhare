import "dotenv/config";
import { Worker } from "bullmq";
import { prisma } from "./db";
import { env } from "./env";
import { logger } from "./logger";
import { cleanupProcessor } from "./processors/cleanup.processor";
import { fingerprintProcessor } from "./processors/fingerprint.processor";
import { moderationProcessor } from "./processors/moderation.processor";
import { notificationProcessor } from "./processors/notification.processor";
import { transcodeProcessor } from "./processors/transcode.processor";
import { closeQueues, getQueue, JOB_NAMES, QUEUE_NAMES } from "./queues";
import { closeRedis, getRedis } from "./redis";

async function main(): Promise<void> {
  const connection = getRedis();

  const workers: Worker[] = [
    new Worker(QUEUE_NAMES.TRANSCODING, transcodeProcessor, {
      connection,
      concurrency: env.transcodeConcurrency,
      lockDuration: 180_000,
      stalledInterval: 60_000,
    }),
    new Worker(QUEUE_NAMES.MODERATION, moderationProcessor, {
      connection,
      concurrency: env.moderationConcurrency,
    }),
    new Worker(QUEUE_NAMES.FINGERPRINT, fingerprintProcessor, {
      connection,
      concurrency: env.fingerprintConcurrency,
    }),
    // Retry policy (attempts + exponential backoff) is set on the API's
    // notification queue defaultJobOptions, where jobs are enqueued; a
    // Worker cannot override the retry policy of jobs it consumes.
    new Worker(QUEUE_NAMES.NOTIFICATION, notificationProcessor, {
      connection,
      concurrency: env.notificationConcurrency,
    }),
    new Worker(QUEUE_NAMES.CLEANUP, cleanupProcessor, {
      connection,
      concurrency: env.cleanupConcurrency,
    }),
  ];

  for (const worker of workers) {
    worker.on("completed", (job) => {
      logger.info({ queue: worker.name, jobId: job.id }, "job completed");
    });
    worker.on("failed", (job, error) => {
      logger.error({ queue: worker.name, jobId: job?.id, error: error.message }, "job failed");
    });
    worker.on("error", (error) => {
      logger.error({ queue: worker.name, error: error.message }, "worker error");
    });
  }

  logger.info({ queues: Object.values(QUEUE_NAMES) }, "worker started");

  // Development convenience: run a cleanup sweep at boot when requested.
  if (process.env.CLEANUP_ON_START === "true") {
    await getQueue(QUEUE_NAMES.CLEANUP).add(JOB_NAMES.PURGE_WATCH_EVENTS, { scope: "all" });
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "shutting down");
    await Promise.allSettled(workers.map((worker) => worker.close()));
    await closeQueues();
    await closeRedis();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

void main().catch((error: unknown) => {
  logger.error({ error: error instanceof Error ? error.message : String(error) }, "worker crashed");
  process.exit(1);
});