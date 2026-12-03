import { Inject, Injectable, OnModuleDestroy } from "@nestjs/common";
import { Queue } from "bullmq";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "../redis/redis.constants";
import { JOBS, QUEUES } from "./queue.constants";

/**
 * Thin producers for the background work queues consumed by `apps/worker`.
 * The API only enqueues jobs; consumer logic (transcoding, moderation,
 * notifications, fingerprinting) lives outside this package.
 */
@Injectable()
export class QueueService implements OnModuleDestroy {
  readonly transcode: Queue;
  readonly moderation: Queue;
  readonly notification: Queue;
  readonly fingerprint: Queue;

  constructor(@Inject(REDIS_CLIENT) redis: Redis) {
    const connection = redis;
    this.transcode = new Queue(QUEUES.TRANSCODING, { connection });
    this.moderation = new Queue(QUEUES.MODERATION, { connection });
    this.notification = new Queue(QUEUES.NOTIFICATION, {
      connection,
      defaultJobOptions: {
        // Idempotent fan-out; retry failed deliveries with exponential
        // backoff instead of dropping them.
        attempts: 5,
        backoff: { type: "exponential", delay: 1000 },
      },
    });
    this.fingerprint = new Queue(QUEUES.FINGERPRINT, { connection });
  }

  enqueueTranscode(videoId: string): Promise<unknown> {
    return this.transcode.add(JOBS.TRANSCODE_VIDEO, { videoId });
  }

  enqueueModeration(payload: { targetType: string; targetId: string }): Promise<unknown> {
    return this.moderation.add(JOBS.MODERATE_CONTENT, payload);
  }

  enqueueNotification(payload: { userId: string; type: string; actorId?: string | null; title?: string; body?: string; data?: Record<string, unknown> }, jobId?: string): Promise<unknown> {
    return this.notification.add(JOBS.SEND_NOTIFICATION, payload, jobId ? {
      jobId, removeOnComplete: { age: 30 * 86400 }, removeOnFail: { age: 30 * 86400 },
    } : {});
  }

  enqueueWelcomeEmail(userId: string, provider: string, verifyUrl?: string): Promise<unknown> {
    return this.enqueueNotification({ userId, type: "WELCOME_EMAIL", data: { provider, verifyUrl } }, `welcome-${userId}`);
  }

  enqueueFingerprint(videoId: string): Promise<unknown> {
    return this.fingerprint.add(JOBS.FINGERPRINT_VIDEO, { videoId });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([
      this.transcode.close(),
      this.moderation.close(),
      this.notification.close(),
      this.fingerprint.close(),
    ]);
  }
}
