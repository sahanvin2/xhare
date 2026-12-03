export const notificationPreference: Record<string, string> = {
  LIKE: "likes", COMMENT_LIKE: "likes", COMMENT: "comments", MENTION: "mentions",
  FOLLOW: "newFollowers", NEW_FOLLOWER: "newFollowers", MESSAGE: "messages",
  LIVE: "live", LIVE_STARTED: "live", PROMOTION: "promotions", PROMOTIONS: "promotions",
  ANNOUNCEMENT: "promotions", CREATOR_UPDATE: "promotions", INACTIVITY_REMINDER: "promotions",
};

export function allowsNotification(type: string, preferences: Record<string, unknown>): boolean {
  const preference = notificationPreference[type.toUpperCase()];
  return !preference || preferences[preference] !== false;
}

export function allowsActivityEmail(type: string, preferences: Record<string, unknown>): boolean {
  return preferences.emailDigest !== false && allowsNotification(type, preferences);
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
