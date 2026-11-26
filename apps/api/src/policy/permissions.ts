import type { RoleKey } from "@xhare/config";

/**
 * Central permission vocabulary. Every protected endpoint declares one or more
 * of these strings via `@Permissions(...)`; the {@link AbilityFactory} grants
 * them according to the role matrix in {@link ROLE_PERMISSIONS}.
 *
 * The matrix mirrors Section 10 of the product spec (roles & authorities).
 */
export const P = {
  // Content & video
  VIDEO_READ: "video:read",
  VIDEO_CREATE: "video:create",
  VIDEO_UPDATE: "video:update",
  VIDEO_DELETE: "video:delete",
  VIDEO_MODERATE: "video:moderate",
  VIDEO_RESTORE: "video:restore",
  // Interaction
  LIKE_CREATE: "like:create",
  COMMENT_CREATE: "comment:create",
  COMMENT_DELETE: "comment:delete",
  COMMENT_PIN: "comment:pin",
  COMMENT_MODERATE: "comment:moderate",
  FOLLOW_CREATE: "follow:create",
  SAVE_CREATE: "save:create",
  SHARE_CREATE: "share:create",
  REPOST_CREATE: "repost:create",
  DM_CREATE: "dm:create",
  // Playlists
  PLAYLIST_CREATE: "playlist:create",
  PLAYLIST_UPDATE: "playlist:update",
  PLAYLIST_DELETE: "playlist:delete",
  // Discovery
  FEED_READ: "feed:read",
  SEARCH_READ: "search:read",
  PROFILE_READ: "profile:read",
  HASHTAG_READ: "hashtag:read",
  SOUND_READ: "sound:read",
  LIVE_READ: "live:read",
  // Live
  LIVE_HOST: "live:host",
  LIVE_MODERATE: "live:moderate",
  // Wallet / monetization
  WALLET_VIEW: "wallet:view",
  WALLET_PAYOUT: "wallet:payout",
  WALLET_GIFT_SEND: "wallet:gift:send",
  MONETIZATION_APPLY: "monetization:apply",
  // Studio / analytics
  STUDIO_VIEW: "studio:view",
  STUDIO_ANALYTICS: "studio:analytics:view",
  ANALYTICS_VIEW: "analytics:view",
  CONTENT_BULK_MANAGE: "content:bulk:manage",
  // Reporting & moderation
  REPORT_CREATE: "report:create",
  REPORT_REVIEW: "report:review",
  REPORT_ESCALATE: "report:escalate",
  STRIKE_ISSUE: "strike:issue",
  USER_WARN: "user:warn",
  USER_SUSPEND: "user:suspend",
  USER_BAN: "user:ban",
  APPEAL_REVIEW: "appeal:review",
  MODERATION_UNDO: "moderation:undo",
  LEGAL_HOLD: "legal:hold",
  // User administration
  USER_VIEW: "user:view",
  USER_MANAGE: "user:manage",
  USER_ROLE_ASSIGN: "user:role:assign",
  USER_SESSION_REVOKE: "user:session:revoke",
  USER_2FA_RESET: "user:2fa:reset",
  SUPPORT_TICKET: "support:ticket:manage",
  // Copyright / DMCA
  COPYRIGHT_PROCESS: "copyright:process",
  COPYRIGHT_COUNTER: "copyright:counter:create",
  COPYRIGHT_DASHBOARD: "copyright:dashboard:view",
  COPYRIGHT_RESTORE: "copyright:restore",
  COPYRIGHT_REPEAT_INFRINGER: "copyright:repeat-infringer",
  COPYRIGHT_AGENT_MANAGE: "copyright:agent:manage",
  // Business / brand
  BUSINESS_VIEW: "business:view",
  BUSINESS_MANAGE: "business:manage",
  BUSINESS_ANALYTICS: "business:analytics:view",
  AD_DISCLOSURE: "ad:disclosure",
  AD_LIBRARY: "ad:library",
  TEAM_MANAGE: "team:manage",
  // Platform / admin
  FEATURE_FLAG_MANAGE: "feature:flag:manage",
  SOUND_MANAGE: "sound:manage",
  CATEGORY_MANAGE: "category:manage",
  ANNOUNCEMENT_MANAGE: "announcement:manage",
  GEO_RESTRICTION_MANAGE: "geo:restriction:manage",
  BLOCKLIST_MANAGE: "blocklist:manage",
  FLAG_MANAGE: "flag:manage",
  TRANSPARENCY_EXPORT: "transparency:export",
  SYSTEM_HEALTH: "system:health",
  SYSTEM_CONFIG: "system:config",
  DATA_EXPORT: "data:export",
  KEY_MANAGE: "key:manage",
  AUDIT_VIEW: "audit:view",
  // Account / settings
  SETTINGS_UPDATE: "settings:update",
  NOTIFICATION_READ: "notification:read",
  DATA_REQUEST: "data:request",
  LEGAL_CONSENT: "legal:consent",
} as const;

/** Union of every permission string in {@link P}. */
export type Permission = (typeof P)[keyof typeof P];

const ALL = Object.values(P) as readonly string[];

/** Permissions available to unauthenticated visitors. */
const GUEST: readonly string[] = [
  P.VIDEO_READ,
  P.FEED_READ,
  P.SEARCH_READ,
  P.PROFILE_READ,
  P.HASHTAG_READ,
  P.SOUND_READ,
  P.LIVE_READ,
];

/** Base abilities shared by every authenticated account. */
const USER: readonly string[] = [
  ...GUEST,
  P.VIDEO_CREATE, // uploading auto-promotes to CREATOR on first publish
  P.LIVE_HOST,
  P.LIKE_CREATE,
  P.COMMENT_CREATE,
  P.FOLLOW_CREATE,
  P.SAVE_CREATE,
  P.SHARE_CREATE,
  P.REPOST_CREATE,
  P.DM_CREATE,
  P.REPORT_CREATE,
  P.PLAYLIST_CREATE,
  P.PLAYLIST_UPDATE,
  P.PLAYLIST_DELETE,
  P.SETTINGS_UPDATE,
  P.NOTIFICATION_READ,
  P.WALLET_VIEW,
  P.WALLET_GIFT_SEND,
  P.STUDIO_VIEW,
  P.STUDIO_ANALYTICS,
  P.DATA_REQUEST,
  P.LEGAL_CONSENT,
];

/**
 * Teen (13-17). Same as {@link USER} with the age-restricted abilities removed.
 * Additional teen restrictions (private-by-default, friends-only DMs, forced
 * restricted-content filter, no personalized ads, screen-time reminders) are
 * enforced as attribute checks in the relevant services, not permissions.
 */
const TEEN: readonly string[] = USER.filter(
  (p) => p !== P.LIVE_HOST && p !== P.WALLET_GIFT_SEND && p !== P.WALLET_PAYOUT,
);

/** Creator — granted automatically at first published video. */
const CREATOR: readonly string[] = [
  ...USER,
  P.VIDEO_UPDATE,
  P.VIDEO_DELETE,
  P.COMMENT_PIN,
  P.STUDIO_VIEW,
  P.STUDIO_ANALYTICS,
  P.CONTENT_BULK_MANAGE,
  P.WALLET_PAYOUT,
  P.MONETIZATION_APPLY,
  P.COPYRIGHT_DASHBOARD,
  P.COPYRIGHT_COUNTER,
];

/** Verified Creator — adds LIVE hosting and longer-upload privileges. */
const VERIFIED_CREATOR: readonly string[] = [...CREATOR, P.LIVE_HOST];

/** Business / Brand account. */
const BUSINESS: readonly string[] = [
  ...USER,
  P.BUSINESS_VIEW,
  P.BUSINESS_MANAGE,
  P.BUSINESS_ANALYTICS,
  P.AD_DISCLOSURE,
  P.AD_LIBRARY,
  P.TEAM_MANAGE,
];

/** Live Moderator — scoped per-stream (mute/kick/timeout, delete chat). */
const LIVE_MODERATOR: readonly string[] = [P.LIVE_READ, P.LIVE_MODERATE];

/** Community Moderator (Trust & Safety). Cannot permanently ban or edit roles. */
const COMMUNITY_MODERATOR: readonly string[] = [
  ...GUEST,
  P.REPORT_REVIEW,
  P.REPORT_ESCALATE,
  P.VIDEO_MODERATE,
  P.COMMENT_MODERATE,
  P.COMMENT_DELETE,
  P.USER_WARN,
  P.USER_SUSPEND, // temporary suspension only
  P.STRIKE_ISSUE,
];

/** Senior Moderator — all community powers plus permanent bans & appeal review. */
const SENIOR_MODERATOR: readonly string[] = [
  ...COMMUNITY_MODERATOR,
  P.USER_BAN,
  P.APPEAL_REVIEW,
  P.MODERATION_UNDO,
  P.LEGAL_HOLD,
];

/** Copyright (DMCA) Agent. */
const COPYRIGHT_AGENT: readonly string[] = [
  ...GUEST,
  P.COPYRIGHT_PROCESS,
  P.COPYRIGHT_RESTORE,
  P.COPYRIGHT_REPEAT_INFRINGER,
  P.COPYRIGHT_AGENT_MANAGE,
  P.COPYRIGHT_DASHBOARD,
  P.VIDEO_RESTORE,
];

/** Support Agent — masked account access, no content-moderation powers. */
const SUPPORT_AGENT: readonly string[] = [
  ...GUEST,
  P.USER_VIEW,
  P.USER_SESSION_REVOKE,
  P.USER_2FA_RESET,
  P.SUPPORT_TICKET,
];

/** Admin — user/role management (except Super Admin), platform config. */
const ADMIN: readonly string[] = [
  ...GUEST,
  P.USER_VIEW,
  P.USER_MANAGE,
  P.USER_ROLE_ASSIGN,
  P.USER_SESSION_REVOKE,
  P.FEATURE_FLAG_MANAGE,
  P.SOUND_MANAGE,
  P.CATEGORY_MANAGE,
  P.ANNOUNCEMENT_MANAGE,
  P.ANALYTICS_VIEW,
  P.GEO_RESTRICTION_MANAGE,
  P.BLOCKLIST_MANAGE,
  P.FLAG_MANAGE,
  P.TRANSPARENCY_EXPORT,
  P.SYSTEM_HEALTH,
];

/** Super Admin — founders. Every permission, plus system/key/audit control. */
const SUPER_ADMIN: readonly string[] = [...new Set(ALL)];

/**
 * The full role -> permissions matrix. Roles are keyed by the shared
 * {@link RoleKey} values from `@xhare/config` (which include `GUEST`).
 */
export const ROLE_PERMISSIONS: Record<RoleKey, readonly string[]> = {
  GUEST,
  USER,
  TEEN,
  CREATOR,
  VERIFIED_CREATOR,
  BUSINESS,
  LIVE_MODERATOR,
  COMMUNITY_MODERATOR,
  SENIOR_MODERATOR,
  COPYRIGHT_AGENT,
  SUPPORT_AGENT,
  ADMIN,
  SUPER_ADMIN,
};

/** Permissions that may never be granted to a regular user via role assignment. */
export const SUPER_ADMIN_ONLY: readonly string[] = [
  P.USER_ROLE_ASSIGN,
  P.SYSTEM_CONFIG,
  P.DATA_EXPORT,
  P.KEY_MANAGE,
  P.AUDIT_VIEW,
];