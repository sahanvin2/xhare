/** BullMQ queue names. Consumers for these run in `apps/worker`. */
export const QUEUES = {
  TRANSCODING: "transcoding",
  MODERATION: "moderation",
  NOTIFICATION: "notification",
  FINGERPRINT: "fingerprint",
} as const;

/** Job name constants within each queue. */
export const JOBS = {
  TRANSCODE_VIDEO: "transcode-video",
  MODERATE_CONTENT: "moderate-content",
  SEND_NOTIFICATION: "send-notification",
  FINGERPRINT_VIDEO: "fingerprint-video",
} as const;