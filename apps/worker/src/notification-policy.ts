export const notificationPreference: Record<string, string> = {
  LIKE: "likes", COMMENT_LIKE: "likes", COMMENT: "comments", MENTION: "mentions",
  FOLLOW: "newFollowers", NEW_FOLLOWER: "newFollowers", MESSAGE: "messages",
  LIVE: "live", LIVE_STARTED: "live", PROMOTION: "promotions", PROMOTIONS: "promotions",
  ANNOUNCEMENT: "promotions", CREATOR_UPDATE: "promotions", INACTIVITY_REMINDER: "promotions",
};

/**
 * Only truly important / high-signal events should trigger an email!
 * Routine likes, comments, follows, mentions, reposts, and creator upload alerts
 * still fire instant in-app + web/mobile push notifications without spamming inboxes.
 */
export const HIGH_PRIORITY_EMAIL_TYPES = new Set<string>([
  "GIFT_RECEIVED",
  "MODERATION",
  "STRIKE_RECEIVED",
  "COPYRIGHT",
  "VIDEO_REJECTED",
]);

export const IMPORTANT_DIGEST_EMAIL_TYPES = new Set<string>([
  "ANNOUNCEMENT",
  "INACTIVITY_REMINDER",
]);

export function allowsNotification(type: string, preferences: Record<string, unknown>): boolean {
  const preference = notificationPreference[type.toUpperCase()];
  return !preference || preferences[preference] !== false;
}

export function isHighPriorityEmail(type: string): boolean {
  return HIGH_PRIORITY_EMAIL_TYPES.has(type.toUpperCase());
}

export function allowsActivityEmail(type: string, preferences: Record<string, unknown>): boolean {
  const upper = type.toUpperCase();
  if (HIGH_PRIORITY_EMAIL_TYPES.has(upper)) {
    return preferences.emailDigest !== false;
  }
  if (!IMPORTANT_DIGEST_EMAIL_TYPES.has(upper)) {
    return false;
  }
  return preferences.emailDigest !== false && allowsNotification(upper, preferences);
}

export function hasVerifiedActivityEmail(email: string, verificationMarker: string | null,
  accounts: Array<{ provider: string; scope: string | null }>): boolean {
  return verificationMarker === "1" || accounts.some((account) =>
    account.provider === "google" && account.scope?.toLowerCase() === email.toLowerCase());
}

export function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}
