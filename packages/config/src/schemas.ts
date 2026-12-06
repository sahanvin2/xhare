/**
 * Zod validation schemas for auth, publishing, moderation, and settings.
 *
 * Every schema is exported alongside its inferred input type so the API layer
 * and clients can share one source of truth for request bodies.
 */

import { z } from "zod";

import {
  MAX_CAPTION,
  MAX_COMMENT,
  MAX_MESSAGE,
  PASSWORD_MIN_LENGTH,
  USERNAME_REGEX,
} from "./constants";

const visibilityEnum = z.enum([
  "PUBLIC",
  "FRIENDS",
  "FOLLOWERS",
  "PRIVATE",
  "SCHEDULED",
  "UNLISTED",
]);

const reportTargetTypeEnum = z.enum([
  "video",
  "comment",
  "profile",
  "message",
  "sound",
  "live",
  "post",
  "article",
]);

/** Validates a calendar date in `YYYY-MM-DD` form (a real, valid date). */
export const isoDateSchema = z.string().refine(
  (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && value === parsed.toISOString().slice(0, 10);
  },
  { message: "Must be a valid ISO date (YYYY-MM-DD)." },
);

/** Request body for account registration. */
export const signupSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`),
  username: z
    .string()
    .regex(
      USERNAME_REGEX,
      "Username must be 3-24 lowercase letters, digits, dots, or underscores.",
    ),
  dob: isoDateSchema,
  birthYear: z
    .number()
    .int()
    .min(1920)
    .max(new Date().getUTCFullYear())
    .optional(),
  gender: z
    .enum(["MALE", "FEMALE", "NON_BINARY", "PREFER_NOT_TO_SAY"])
    .optional(),
  agreeTerms: z.boolean(),
});

/** Request body for email or username / password login. */
export const loginSchema = z.object({
  email: z.string().min(1, "Enter your email or username."),
  password: z.string().min(1, "Password is required."),
});

/** Request body for initiating a password reset. */
export const forgotPasswordSchema = z.object({
  email: z.string().email("Enter a valid email address."),
});

/** Request body for completing a password reset. */
export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "Reset token is required."),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`),
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

/** Request body for email verification. */
export const verifyEmailSchema = z.object({
  token: z.string().min(1, "Verification token is required."),
});

/** A six-digit one-time password. */
export const otpSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Code must be exactly 6 digits."),
});

/** Request body for publishing a video. */
export const publishVideoSchema = z.object({
  caption: z.string().max(MAX_CAPTION, `Caption must be ${MAX_CAPTION} characters or fewer.`),
  visibility: visibilityEnum,
  allowComments: z.boolean(),
  allowDuet: z.boolean(),
  allowStitch: z.boolean(),
  allowDownload: z.boolean(),
  aiGenerated: z.boolean(),
  brandedContent: z.boolean(),
  ageRestricted: z.boolean(),
  hashtags: z.array(z.string()),
  mentions: z.array(z.string()),
  location: z.string().optional(),
  category: z.string().max(100).optional(),
  soundId: z.string().optional(),
  durationMs: z.number().int().min(0).max(86_400_000).optional(),
  thumbKey: z.string().optional(),
  seoTitle: z.string().max(160).optional(),
  seoDescription: z.string().max(400).optional(),
  seoKeywords: z.array(z.string().max(64)).max(30).optional(),
  scheduledAt: z.string().datetime().optional(),
});

/** Request body for filing a moderation report. */
export const reportSchema = z.object({
  targetType: reportTargetTypeEnum,
  targetId: z.string().min(1, "Target id is required."),
  reasonCategory: z.string().min(1, "Reason category is required."),
  reason: z.string().optional(),
  details: z.string().optional(),
});

/** Request body for posting a comment. */
export const commentSchema = z.object({
  body: z
    .string()
    .min(1, "Comment cannot be empty.")
    .max(MAX_COMMENT, `Comment must be ${MAX_COMMENT} characters or fewer.`),
});

/** Request body for sending a direct message. */
export const messageSchema = z.object({
  body: z
    .string()
    .min(1, "Message cannot be empty.")
    .max(MAX_MESSAGE, `Message must be ${MAX_MESSAGE} characters or fewer.`),
});

/** DMCA takedown notice submission. */
export const takedownNoticeSchema = z.object({
  workIdentification: z.string().min(1, "Work identification is required."),
  infringingUrls: z
    .array(z.string().url("Each entry must be a valid URL."))
    .min(1, "At least one infringing URL is required."),
  contactName: z.string().min(1, "Contact name is required."),
  contactEmail: z.string().email("Contact email must be valid."),
  contactAddress: z.string().min(1, "Contact address is required."),
  goodFaithStatement: z.literal(true, {
    errorMap: () => ({ message: "You must confirm the good-faith statement." }),
  }),
  accuracyStatement: z.literal(true, {
    errorMap: () => ({ message: "You must confirm the accuracy statement." }),
  }),
  signature: z.string().min(1, "Signature is required."),
});

/** DMCA counter-notice submission. */
export const counterNoticeSchema = z.object({
  fullName: z.string().min(1, "Full name is required."),
  email: z.string().email("Email must be valid."),
  address: z.string().min(1, "Address is required."),
  phone: z.string().min(1, "Phone number is required."),
  consentJurisdiction: z.literal(true, {
    errorMap: () => ({ message: "You must consent to jurisdiction." }),
  }),
  goodFaithCounterStatement: z.literal(true, {
    errorMap: () => ({ message: "You must confirm the good-faith counter statement." }),
  }),
  signature: z.string().min(1, "Signature is required."),
});

/** Privacy-related account settings. */
export const privacySettingsSchema = z.object({
  profileVisibility: z.enum(["PUBLIC", "FRIENDS", "PRIVATE"]),
  allowComments: z.boolean(),
  allowDuet: z.boolean(),
  allowStitch: z.boolean(),
  allowDownload: z.boolean(),
  allowFindByPhone: z.boolean(),
  allowFindByEmail: z.boolean(),
  showLikedVideos: z.boolean(),
  showFollowing: z.boolean(),
  directMessages: z.enum(["EVERYONE", "FOLLOWERS", "NO_ONE"]),
});

/** Notification preference settings. */
export const notificationSettingsSchema = z.object({
  likes: z.boolean(),
  comments: z.boolean(),
  mentions: z.boolean(),
  newFollowers: z.boolean(),
  messages: z.boolean(),
  live: z.boolean(),
  promotions: z.boolean(),
  system: z.boolean(),
  emailDigest: z.boolean(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type OtpInput = z.infer<typeof otpSchema>;
export type PublishVideoInput = z.infer<typeof publishVideoSchema>;
export type ReportInput = z.infer<typeof reportSchema>;
export type CommentInput = z.infer<typeof commentSchema>;
export type MessageInput = z.infer<typeof messageSchema>;
export type TakedownNoticeInput = z.infer<typeof takedownNoticeSchema>;
export type CounterNoticeInput = z.infer<typeof counterNoticeSchema>;
export type PrivacySettingsInput = z.infer<typeof privacySettingsSchema>;
export type NotificationSettingsInput = z.infer<typeof notificationSettingsSchema>;