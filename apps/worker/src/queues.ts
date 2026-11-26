import { Queue } from "bullmq";
import { getRedis } from "./redis";

/**
 * BullMQ queue names. The first four mirror the producer constants in
 * `apps/api/src/queue/queue.constants.ts` — the worker must consume the exact
 * same names the API enqueues into. `CLEANUP` is worker-internal (scheduled or
 * triggered on boot).
 */
export const QUEUE_NAMES = {
  TRANSCODING: "transcoding",
  MODERATION: "moderation",
  NOTIFICATION: "notification",
  FINGERPRINT: "fingerprint",
  CLEANUP: "cleanup",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/** Job names within each queue (also mirrored from the API producer). */
export const JOB_NAMES = {
  TRANSCODE_VIDEO: "transcode-video",
  MODERATE_CONTENT: "moderate-content",
  SEND_NOTIFICATION: "send-notification",
  FINGERPRINT_VIDEO: "fingerprint-video",
  CLEANUP_EXPIRED_DRAFTS: "cleanup-expired-drafts",
  PURGE_WATCH_EVENTS: "purge-watch-events",
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];

const queueCache = new Map<QueueName, Queue>();

/**
 * Lazily construct (and cache) a BullMQ producer for a queue, sharing the
 * single process-wide Redis connection returned by {@link getRedis}.
 */
export function getQueue(name: QueueName): Queue {
  const cached = queueCache.get(name);
  if (cached) return cached;
  const queue = new Queue(name, { connection: getRedis() });
  queueCache.set(name, queue);
  return queue;
}

/** Close every cached producer (called during graceful shutdown). */
export async function closeQueues(): Promise<void> {
  const closers = Array.from(queueCache.values()).map((queue) => queue.close());
  await Promise.all(closers);
  queueCache.clear();
}