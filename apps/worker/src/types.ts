/**
 * Shared job payload shapes consumed by this worker.
 *
 * These match the payloads the API producer (`apps/api/src/queue/queue.service.ts`)
 * enqueues, plus a couple of worker-internal job types.
 */

export interface TranscodeJob {
  videoId: string;
  /** Object-storage key of the uploaded source. Defaults to `uploads/<videoId>/source`. */
  sourceKey?: string;
  /** When true, publish immediately after transcode instead of PENDING_REVIEW. */
  autoApprove?: boolean;
}

export interface ModerationJob {
  targetType: string;
  targetId: string;
}

export interface FingerprintJob {
  videoId: string;
}

export interface NotificationJob {
  userId: string;
  /** Notification type string; mapped to a Prisma `NotificationType` by the processor. */
  type: string;
  actorId?: string | null;
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

export interface CleanupJob {
  scope?: "drafts" | "watch-events" | "all";
}