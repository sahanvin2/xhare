/**
 * Shared constants for validation limits, reserved names, and report reasons.
 */

/** Regex a username must match: 3-24 lowercase letters, digits, dots, or underscores. */
export const USERNAME_REGEX = /^[a-z0-9._]{3,24}$/;

/** Usernames reserved for platform staff that cannot be registered. */
export const RESERVED_USERNAMES: readonly string[] = [
  "admin",
  "support",
  "xhare",
  "help",
  "official",
  "moderator",
  "security",
  "team",
  "staff",
  "about",
  "blog",
  "careers",
  "creator",
  "studio",
];

/** Minimum length of a user password. */
export const PASSWORD_MIN_LENGTH = 10;

/** Maximum allowed caption length for a published video. */
export const MAX_CAPTION = 2200;

/** Maximum allowed body length for a comment. */
export const MAX_COMMENT = 1000;

/** Maximum allowed body length for a direct message. */
export const MAX_MESSAGE = 2000;

/** A single report reason category with its human-readable copy. */
export interface ReportReason {
  label: string;
  description: string;
}

/** Built-in report reason categories keyed by their stable id. */
export const REPORT_REASONS: Readonly<Record<string, ReportReason>> = {
  spam: {
    label: "Spam or misleading",
    description: "Unsolicited content, scams, or deceptive behavior.",
  },
  harassment: {
    label: "Harassment or bullying",
    description: "Targeted abuse, threats, or intimidation.",
  },
  hate_speech: {
    label: "Hate speech",
    description: "Attacks based on protected characteristics.",
  },
  violence: {
    label: "Violence or graphic content",
    description: "Gore, violent acts, or extreme imagery.",
  },
  nudity: {
    label: "Nudity or sexual content",
    description: "Pornography or sexually explicit material.",
  },
  minor_safety: {
    label: "Minor safety",
    description: "Content endangering or exploiting minors.",
  },
  copyright: {
    label: "Copyright infringement",
    description: "Unauthorized use of protected work.",
  },
  impersonation: {
    label: "Impersonation",
    description: "Pretending to be someone else.",
  },
  suicide_self_harm: {
    label: "Suicide or self-harm",
    description: "Content promoting self-harm.",
  },
  illegal_goods: {
    label: "Illegal or regulated goods",
    description: "Sale of prohibited items or services.",
  },
  scam: {
    label: "Scam or fraud",
    description: "Phishing, fraud, or financial exploitation.",
  },
  other: {
    label: "Other",
    description: "Something else that violates our guidelines.",
  },
};