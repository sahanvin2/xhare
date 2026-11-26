import { z } from "zod";

export type DiscoveryContentType =
  | "SHORT_VIDEO"
  | "LONG_VIDEO"
  | "ARTICLE"
  | "TEXT_POST"
  | "VIDEO_POST"
  | "RESOURCE"
  | "COMMUNITY_POST";

export type DiscoverySurface =
  | "for_you"
  | "following"
  | "explore"
  | "posts"
  | "community"
  | "profile"
  | "search"
  | "article_reader"
  | "watch";

export type CandidateSource =
  | "INTEREST"
  | "FOLLOWED"
  | "COMMUNITY"
  | "SIMILAR"
  | "TRENDING"
  | "FRESH"
  | "EXPLORATION"
  | "FALLBACK";

export interface RankingWeights {
  interestRelevance: number;
  engagementQuality: number;
  contentQuality: number;
  creatorAffinity: number;
  freshness: number;
  communityRelevance: number;
  trendingRelevance: number;
  discoveryOpportunity: number;
}

export interface RankingPenalties {
  repeatedExposure: number;
  creatorRepetition: number;
  topicSaturation: number;
  negativeFeedback: number;
  suspiciousEngagement: number;
  ignoredItem: number;
}

export interface DiversityConfig {
  personalizedRatio: number; // ~0.60
  followedCommunityRatio: number; // ~0.20
  freshTrendingRatio: number; // ~0.10
  explorationRatio: number; // ~0.10
  maxConsecutiveSameCreator: number; // 2-3
  maxConsecutiveSameTopic: number; // 2-3
  maxCreatorPerPage: number; // 4
}

export interface DecayConfig {
  shortTermHalfLifeDays: number; // ~3
  longTermHalfLifeDays: number; // ~45
  explicitInterestBoost: number; // 10
  maxTopicAffinity: number; // 100
}

export interface RankingConfigPayload {
  version: number;
  isActive: boolean;
  weights: RankingWeights;
  penalties: RankingPenalties;
  diversity: DiversityConfig;
  decay: DecayConfig;
  candidateLimit: number;
  updatedBy?: string | null;
  note?: string | null;
  createdAt?: string;
}

export const DEFAULT_RANKING_CONFIG: Omit<RankingConfigPayload, "version" | "isActive"> = {
  weights: {
    interestRelevance: 0.30,
    engagementQuality: 0.20,
    contentQuality: 0.15,
    creatorAffinity: 0.10,
    freshness: 0.10,
    communityRelevance: 0.05,
    trendingRelevance: 0.05,
    discoveryOpportunity: 0.05,
  },
  penalties: {
    repeatedExposure: 0.14,
    creatorRepetition: 0.12,
    topicSaturation: 0.08,
    negativeFeedback: 0.45,
    suspiciousEngagement: 0.25,
    ignoredItem: 0.10,
  },
  diversity: {
    personalizedRatio: 0.60,
    followedCommunityRatio: 0.20,
    freshTrendingRatio: 0.10,
    explorationRatio: 0.10,
    maxConsecutiveSameCreator: 2,
    maxConsecutiveSameTopic: 3,
    maxCreatorPerPage: 4,
  },
  decay: {
    shortTermHalfLifeDays: 3,
    longTermHalfLifeDays: 45,
    explicitInterestBoost: 10,
    maxTopicAffinity: 100,
  },
  candidateLimit: 200,
};

export const SIGNAL_WEIGHTS: Record<string, number> = {
  EXPLICIT_INTEREST_SELECTED: 10,
  CREATOR_FOLLOWED: 7,
  CONTENT_SAVED: 6,
  CONTENT_SHARED: 5,
  MEANINGFUL_ARTICLE_READ: 5,
  MEANINGFUL_VIDEO_WATCH: 5,
  COMMUNITY_JOINED: 5,
  CONTENT_LIKED: 4,
  RELATED_CONTENT_OPENED: 3,
  VIDEO_REPLAYED: 2,
  CREATOR_PROFILE_VISITED: 2,
  SEARCH_TOPIC_INTERACTION: 2,
  COMMENT_SUBMITTED: 1.5,
  COMMUNITY_POST_ENGAGED: 2.5,
  // Negative signals
  VIDEO_QUICK_SKIP: -2,
  CONTENT_DISMISSED: -3,
  NOT_INTERESTED_ITEM: -6,
  NOT_INTERESTED_TOPIC: -12,
  CONTENT_HIDDEN: -8,
  CREATOR_UNFOLLOWED: -5,
};

export const ALLOWED_EVENT_TYPES = new Set([
  // Feed
  "FEED_REQUESTED",
  "CONTENT_DELIVERED",
  "CONTENT_SHOWN",
  "CONTENT_IMPRESSION",
  "CONTENT_OPENED",
  "CONTENT_DISMISSED",
  "CONTENT_HIDDEN",
  "NOT_INTERESTED",
  "EXPLANATION_REQUESTED",
  // Video
  "VIDEO_IMPRESSION",
  "PLAYBACK_REQUESTED",
  "PLAYBACK_STARTED",
  "MEANINGFUL_VIDEO_WATCH",
  "VIDEO_PROGRESS",
  "VIDEO_PAUSED",
  "VIDEO_RESUMED",
  "VIDEO_COMPLETED",
  "VIDEO_REPLAYED",
  "VIDEO_SEEKED",
  "VIDEO_SKIPPED",
  "VIDEO_PLAYBACK_FAILED",
  "PLAYBACK_ERROR",
  "VIDEO_BUFFERING",
  "VIDEO_SAVED",
  "VIDEO_SHARED",
  "VIDEO_LIKED",
  "VIDEO_COMMENTED",
  // Article & Post
  "ARTICLE_IMPRESSION",
  "ARTICLE_OPENED",
  "MEANINGFUL_ARTICLE_READ",
  "ARTICLE_SCROLL_DEPTH",
  "ARTICLE_SAVED",
  "ARTICLE_LIKED",
  "ARTICLE_SHARED",
  "COMMENT_SUBMITTED",
  "REPLY_SUBMITTED",
  "RELATED_CONTENT_OPENED",
  // Social & Community
  "CREATOR_PROFILE_VISITED",
  "CREATOR_FOLLOWED",
  "CREATOR_UNFOLLOWED",
  "COMMUNITY_VISITED",
  "COMMUNITY_JOINED",
  "COMMUNITY_LEFT",
  "COMMUNITY_POST_ENGAGED",
  "TOPIC_SELECTED",
  "EXPLICIT_INTEREST_SELECTED",
  "EXPLICIT_INTEREST_REMOVED",
  "CREATOR_MUTED",
  "CREATOR_BLOCKED",
  // Search
  "SEARCH_TOPIC_INTERACTION",
]);

export const eventItemSchema = z.object({
  idempotencyKey: z.string().min(6).max(160).optional(),
  schemaVersion: z.number().int().min(1).max(10).optional().default(1),
  eventType: z.string().min(2).max(64),
  sessionId: z.string().max(128).optional(),
  anonSessionId: z.string().max(128).optional(),
  contentKey: z.string().max(160).optional(),
  contentType: z.string().max(48).optional(),
  sourceId: z.string().max(128).optional(),
  creatorId: z.string().max(128).optional(),
  communityId: z.string().max(128).optional(),
  surface: z.string().max(48).optional().default("for_you"),
  requestId: z.string().max(128).optional(),
  feedPosition: z.number().int().min(0).max(500).optional(),
  configVersion: z.number().int().min(1).max(9999).optional(),
  durationMs: z.number().int().min(0).max(14_400_000).optional(), // max 4h bounded
  progress: z.number().min(0).max(1).optional(),
  metadata: z.record(z.unknown()).optional(),
  eventTs: z.string().optional(),
});

export const eventBatchSchema = z.object({
  events: z.array(eventItemSchema).min(1).max(50),
});

export const feedbackSchema = z.object({
  feedbackType: z.enum([
    "NOT_INTERESTED_ITEM",
    "NOT_INTERESTED_TOPIC",
    "HIDE_ITEM",
    "MUTE_CREATOR",
    "BLOCK_CREATOR",
    "REPORT",
  ]),
  contentKey: z.string().max(160).optional(),
  topicSlug: z.string().max(120).optional(),
  targetCreatorId: z.string().max(128).optional(),
  reason: z.string().max(500).optional(),
});

export const updatePreferencesSchema = z.object({
  selectedTopicSlugs: z.array(z.string().max(120)).max(50).optional(),
  excludedTopicSlugs: z.array(z.string().max(120)).max(50).optional(),
  preferredLanguages: z.array(z.string().max(12)).max(10).optional(),
  preferredFormats: z.array(z.enum(["VIDEO", "ARTICLE", "COMMUNITY"])).max(5).optional(),
  personalizationEnabled: z.boolean().optional(),
  nonPersonalizedMode: z.boolean().optional(),
  autoplayEnabled: z.boolean().optional(),
  onboardingCompleted: z.boolean().optional(),
  onboardingSkipped: z.boolean().optional(),
});

export const updateRankingConfigSchema = z.object({
  weights: z.object({
    interestRelevance: z.number().min(0).max(1),
    engagementQuality: z.number().min(0).max(1),
    contentQuality: z.number().min(0).max(1),
    creatorAffinity: z.number().min(0).max(1),
    freshness: z.number().min(0).max(1),
    communityRelevance: z.number().min(0).max(1),
    trendingRelevance: z.number().min(0).max(1),
    discoveryOpportunity: z.number().min(0).max(1),
  }),
  penalties: z
    .object({
      repeatedExposure: z.number().min(0).max(1),
      creatorRepetition: z.number().min(0).max(1),
      topicSaturation: z.number().min(0).max(1),
      negativeFeedback: z.number().min(0).max(1),
      suspiciousEngagement: z.number().min(0).max(1),
      ignoredItem: z.number().min(0).max(1),
    })
    .optional(),
  diversity: z
    .object({
      personalizedRatio: z.number().min(0.1).max(0.9),
      followedCommunityRatio: z.number().min(0).max(0.6),
      freshTrendingRatio: z.number().min(0).max(0.5),
      explorationRatio: z.number().min(0).max(0.5),
      maxConsecutiveSameCreator: z.number().int().min(1).max(6),
      maxConsecutiveSameTopic: z.number().int().min(1).max(6),
      maxCreatorPerPage: z.number().int().min(1).max(10),
    })
    .optional(),
  decay: z
    .object({
      shortTermHalfLifeDays: z.number().min(0.5).max(30),
      longTermHalfLifeDays: z.number().min(7).max(365),
      explicitInterestBoost: z.number().min(1).max(30),
      maxTopicAffinity: z.number().min(20).max(500),
    })
    .optional(),
  candidateLimit: z.number().int().min(40).max(500).optional(),
  note: z.string().max(300).optional(),
});

export function normalizeWeights(weights: RankingWeights): RankingWeights {
  const sum =
    weights.interestRelevance +
    weights.engagementQuality +
    weights.contentQuality +
    weights.creatorAffinity +
    weights.freshness +
    weights.communityRelevance +
    weights.trendingRelevance +
    weights.discoveryOpportunity;
  if (!Number.isFinite(sum) || sum <= 0) {
    return { ...DEFAULT_RANKING_CONFIG.weights };
  }
  const round = (n: number) => Math.round((n / sum) * 1000) / 1000;
  return {
    interestRelevance: round(weights.interestRelevance),
    engagementQuality: round(weights.engagementQuality),
    contentQuality: round(weights.contentQuality),
    creatorAffinity: round(weights.creatorAffinity),
    freshness: round(weights.freshness),
    communityRelevance: round(weights.communityRelevance),
    trendingRelevance: round(weights.trendingRelevance),
    discoveryOpportunity: round(weights.discoveryOpportunity),
  };
}

export function sanitizeRichText(input: string): string {
  if (!input) return "";
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, "")
    .replace(/<embed\b[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

export function detectLanguage(text: string): "si" | "ta" | "en" {
  if (!text) return "en";
  if (/[\u0D80-\u0DFF]/.test(text)) return "si";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  return "en";
}
