/**
 * Domain enums for the Xhare platform.
 *
 * Each enum is exported as an `as const` object (a constant enum) so the
 * string values exist at runtime — useful for validation, iteration, and seed
 * scripts — together with a matching string-literal union type. Use the value
 * object when you need the string and the type for compile-time safety.
 */

/** Kind of video content. */
export const VideoKind = {
  /** Short-form, TikTok-style vertical clips. */
  SHORT: "SHORT",
  /** Long-form, YouTube-style horizontal videos. */
  LONG: "LONG",
  /** A recorded live stream available for replay. */
  LIVE_REPLAY: "LIVE_REPLAY",
} as const;
/** Union of all {@link VideoKind} values. */
export type VideoKind = (typeof VideoKind)[keyof typeof VideoKind];

/** Lifecycle status of a video through processing, moderation, and publishing. */
export const VideoStatus = {
  PROCESSING: "PROCESSING",
  PENDING_REVIEW: "PENDING_REVIEW",
  PUBLISHED: "PUBLISHED",
  RESTRICTED: "RESTRICTED",
  REMOVED: "REMOVED",
  SCHEDULED: "SCHEDULED",
  DRAFT: "DRAFT",
} as const;
/** Union of all {@link VideoStatus} values. */
export type VideoStatus = (typeof VideoStatus)[keyof typeof VideoStatus];

/** Who is allowed to see a piece of content. */
export const Visibility = {
  PUBLIC: "PUBLIC",
  FRIENDS: "FRIENDS",
  FOLLOWERS: "FOLLOWERS",
  PRIVATE: "PRIVATE",
  SCHEDULED: "SCHEDULED",
  UNLISTED: "UNLISTED",
} as const;
/** Union of all {@link Visibility} values. */
export type Visibility = (typeof Visibility)[keyof typeof Visibility];

/** Moderation lifecycle of a user report. */
export const ReportStatus = {
  PENDING: "PENDING",
  REVIEWING: "REVIEWING",
  ACTIONED: "ACTIONED",
  DISMISSED: "DISMISSED",
  APPEALED: "APPEALED",
} as const;
/** Union of all {@link ReportStatus} values. */
export type ReportStatus = (typeof ReportStatus)[keyof typeof ReportStatus];

/** Role / privilege tier of an authenticated principal. */
export const RoleKey = {
  GUEST: "GUEST",
  USER: "USER",
  TEEN: "TEEN",
  CREATOR: "CREATOR",
  VERIFIED_CREATOR: "VERIFIED_CREATOR",
  BUSINESS: "BUSINESS",
  LIVE_MODERATOR: "LIVE_MODERATOR",
  COMMUNITY_MODERATOR: "COMMUNITY_MODERATOR",
  SENIOR_MODERATOR: "SENIOR_MODERATOR",
  COPYRIGHT_AGENT: "COPYRIGHT_AGENT",
  SUPPORT_AGENT: "SUPPORT_AGENT",
  ADMIN: "ADMIN",
  SUPER_ADMIN: "SUPER_ADMIN",
} as const;
/** Union of all {@link RoleKey} values. */
export type RoleKey = (typeof RoleKey)[keyof typeof RoleKey];

/** Category of an in-app notification. */
export const NotificationType = {
  LIKE: "LIKE",
  COMMENT: "COMMENT",
  REPLY: "REPLY",
  MENTION: "MENTION",
  FOLLOW: "FOLLOW",
  FOLLOW_REQUEST: "FOLLOW_REQUEST",
  MESSAGE: "MESSAGE",
  SYSTEM: "SYSTEM",
  MODERATION: "MODERATION",
  COPYRIGHT: "COPYRIGHT",
  STRIKE: "STRIKE",
  APPEAL: "APPEAL",
  VIDEO_PUBLISHED: "VIDEO_PUBLISHED",
  LIVE_STARTED: "LIVE_STARTED",
  PAYOUT: "PAYOUT",
} as const;
/** Union of all {@link NotificationType} values. */
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

/** Payload kind of a direct message. */
export const MessageType = {
  TEXT: "TEXT",
  IMAGE: "IMAGE",
  VIDEO: "VIDEO",
  AUDIO: "AUDIO",
  FILE: "FILE",
  EMOJI: "EMOJI",
  SYSTEM: "SYSTEM",
} as const;
/** Union of all {@link MessageType} values. */
export type MessageType = (typeof MessageType)[keyof typeof MessageType];

/** Visibility of a playlist. */
export const PlaylistPrivacy = {
  PUBLIC: "PUBLIC",
  PRIVATE: "PRIVATE",
  UNLISTED: "UNLISTED",
} as const;
/** Union of all {@link PlaylistPrivacy} values. */
export type PlaylistPrivacy = (typeof PlaylistPrivacy)[keyof typeof PlaylistPrivacy];

/** The kind of entity a moderation report targets. */
export const ReportTargetType = {
  VIDEO: "video",
  COMMENT: "comment",
  PROFILE: "profile",
  MESSAGE: "message",
  SOUND: "sound",
  LIVE: "live",
} as const;
/** Union of all {@link ReportTargetType} values. */
export type ReportTargetType = (typeof ReportTargetType)[keyof typeof ReportTargetType];

/** Lifecycle of a live stream. */
export const LiveStreamStatus = {
  SCHEDULED: "SCHEDULED",
  LIVE: "LIVE",
  ENDED: "ENDED",
} as const;
/** Union of all {@link LiveStreamStatus} values. */
export type LiveStreamStatus = (typeof LiveStreamStatus)[keyof typeof LiveStreamStatus];

/** Severity of a moderation strike. */
export const StrikeSeverity = {
  WARNING: "WARNING",
  STRIKE: "STRIKE",
  BAN: "BAN",
} as const;
/** Union of all {@link StrikeSeverity} values. */
export type StrikeSeverity = (typeof StrikeSeverity)[keyof typeof StrikeSeverity];

/** Lifecycle of a DMCA / copyright claim. */
export const CopyrightClaimStatus = {
  PENDING: "PENDING",
  ACCEPTED: "ACCEPTED",
  DISPUTED: "DISPUTED",
  RESOLVED: "RESOLVED",
  REJECTED: "REJECTED",
} as const;
/** Union of all {@link CopyrightClaimStatus} values. */
export type CopyrightClaimStatus = (typeof CopyrightClaimStatus)[keyof typeof CopyrightClaimStatus];

/** Directional kind of a wallet/coin ledger entry. */
export const WalletEntryType = {
  EARN: "EARN",
  SPEND: "SPEND",
  REFUND: "REFUND",
  BONUS: "BONUS",
  ADJUSTMENT: "ADJUSTMENT",
} as const;
/** Union of all {@link WalletEntryType} values. */
export type WalletEntryType = (typeof WalletEntryType)[keyof typeof WalletEntryType];

/** Lifecycle of a creator payout. */
export const PayoutStatus = {
  PENDING: "PENDING",
  PROCESSING: "PROCESSING",
  PAID: "PAID",
  FAILED: "FAILED",
} as const;
/** Union of all {@link PayoutStatus} values. */
export type PayoutStatus = (typeof PayoutStatus)[keyof typeof PayoutStatus];