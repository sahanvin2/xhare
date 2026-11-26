import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_RANKING_CONFIG,
  detectLanguage,
  normalizeWeights,
  sanitizeRichText,
  updateRankingConfigSchema,
  type CandidateSource,
  type RankingConfigPayload,
} from "./discovery.types";
import {
  computeNormalizedArticleReadQuality,
  computeNormalizedVideoWatchQuality,
} from "./event-ingestion.service";
import {
  assembleDiverseFeed,
  scoreDiscoveryCandidate,
  type RankedCandidate,
} from "./discovery-engine.service";
import type { UserDiscoveryProfile } from "./user-interest.service";

const ACTIVE_CONFIG: RankingConfigPayload = {
  version: 1,
  isActive: true,
  ...DEFAULT_RANKING_CONFIG,
};

function makeProfile(overrides?: Partial<UserDiscoveryProfile>): UserDiscoveryProfile {
  return {
    userId: "usr_test",
    interests: new Map<string, number>(),
    explicitInterests: new Set<string>(),
    excludedTopics: new Set<string>(),
    creatorAffinities: new Map<string, number>(),
    preferredLanguages: ["en", "si", "ta"],
    preferredFormats: ["VIDEO", "ARTICLE", "COMMUNITY"],
    personalizationEnabled: true,
    nonPersonalizedMode: false,
    autoplayEnabled: true,
    onboardingCompleted: true,
    onboardingSkipped: false,
    ...overrides,
  };
}

test("normalizeWeights ensures positive ranking weights sum to 1.0", () => {
  const norm = normalizeWeights({
    interestRelevance: 0.6,
    engagementQuality: 0.4,
    contentQuality: 0.3,
    creatorAffinity: 0.2,
    freshness: 0.2,
    communityRelevance: 0.1,
    trendingRelevance: 0.1,
    discoveryOpportunity: 0.1,
  });
  const total = Object.values(norm).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 1.0) <= 0.005, `Expected sum ~1.0, got ${total}`);
  assert.equal(norm.interestRelevance, 0.3);
});

test("sanitizeRichText blocks script tags, iframes, inline event handlers and javascript: links", () => {
  const dirty = `Hello <script>alert(1)</script><img src=x onerror="evil()"><iframe src="x"></iframe> javascript:alert(2) Safe https://xhare.cc`;
  const clean = sanitizeRichText(dirty);
  assert.equal(clean.includes("<script"), false);
  assert.equal(clean.includes("<iframe"), false);
  assert.equal(clean.includes("onerror"), false);
  assert.equal(clean.includes("javascript:"), false);
  assert.ok(clean.includes("Safe https://xhare.cc"));
});

test("detectLanguage accurately detects Sinhala, Tamil, and English content", () => {
  assert.equal(detectLanguage("තාරකා විද්‍යාව සහ අභ්‍යවකාශය"), "si");
  assert.equal(detectLanguage("வானியல் மற்றும் அறிவியல்"), "ta");
  assert.equal(detectLanguage("Astrophotography of the Milky Way"), "en");
});

test("computeNormalizedVideoWatchQuality rewards meaningful long-form viewing and prevents seek-to-end gaming", () => {
  // Watching 25 min of a 90 min film is strong meaningful engagement
  const longWatch = computeNormalizedVideoWatchQuality(25 * 60_000, 90 * 60_000, 25 / 90);
  assert.ok(longWatch >= 0.7, `Expected >= 0.7 for 25m/90m watch, got ${longWatch}`);

  // Brief 1.5s accidental view is ignored (0)
  const brief = computeNormalizedVideoWatchQuality(1500, 60_000, 0.99);
  assert.equal(brief, 0);

  // Seek-to-end fraud (3s watched on 10m video claiming progress=1.0) is clamped low
  const seekFraud = computeNormalizedVideoWatchQuality(3000, 600_000, 1.0);
  assert.ok(seekFraud < 0.3, `Expected seek fraud < 0.3, got ${seekFraud}`);
});

test("computeNormalizedArticleReadQuality normalizes short and long articles fairly", () => {
  const shortRead = computeNormalizedArticleReadQuality(45_000, 0.95, 150);
  const longRead = computeNormalizedArticleReadQuality(180_000, 0.95, 700);
  assert.ok(shortRead >= 0.85);
  assert.ok(Math.abs(shortRead - longRead) <= 0.15);
  assert.equal(computeNormalizedArticleReadQuality(1000, 1.0, 200), 0);
});

test("scoreDiscoveryCandidate ranks Astronomy content above unrelated content for an Astronomy enthusiast", () => {
  const profile = makeProfile({
    interests: new Map([
      ["astronomy", 0.95],
      ["space", 0.85],
    ]),
    explicitInterests: new Set(["astronomy"]),
  });

  const astro = scoreDiscoveryCandidate({
    row: {
      creatorId: "usr_sci",
      topicSlugs: ["astronomy", "space"],
      language: "en",
      qualityScore: 0.7,
      engagementScore: 0.5,
      trendScore: 0.4,
      freshnessScore: 0.8,
      impressionCount: 10,
      sources: new Set<CandidateSource>(["INTEREST"]),
      contentType: "ARTICLE",
    },
    profile,
    followedCreatorIds: new Set(),
    joinedCommunityIds: new Set(),
    exposureCount: 0,
    alreadyConsumed: false,
    config: ACTIVE_CONFIG,
  });

  const unrelated = scoreDiscoveryCandidate({
    row: {
      creatorId: "usr_other",
      topicSlugs: ["cricket"],
      language: "en",
      qualityScore: 0.7,
      engagementScore: 0.5,
      trendScore: 0.4,
      freshnessScore: 0.8,
      impressionCount: 10,
      sources: new Set<CandidateSource>(["EXPLORATION"]),
      contentType: "ARTICLE",
    },
    profile,
    followedCreatorIds: new Set(),
    joinedCommunityIds: new Set(),
    exposureCount: 0,
    alreadyConsumed: false,
    config: ACTIVE_CONFIG,
  });

  assert.ok(astro.finalScore > unrelated.finalScore, `Expected astro (${astro.finalScore}) > unrelated (${unrelated.finalScore})`);
  assert.equal(astro.reasonCode, "EXPLICIT_INTEREST");
  assert.ok(astro.finalScore >= 0 && astro.finalScore <= 1);
  assert.ok(unrelated.finalScore >= 0 && unrelated.finalScore <= 1);
});

test("scoreDiscoveryCandidate strongly penalizes excluded topics and repeated consumption", () => {
  const profile = makeProfile({
    excludedTopics: new Set(["gaming"]),
  });

  const excluded = scoreDiscoveryCandidate({
    row: {
      creatorId: "usr_g",
      topicSlugs: ["gaming"],
      language: "en",
      qualityScore: 0.8,
      engagementScore: 0.7,
      trendScore: 0.7,
      freshnessScore: 0.9,
      impressionCount: 50,
      sources: new Set<CandidateSource>(["TRENDING"]),
      contentType: "SHORT_VIDEO",
    },
    profile,
    followedCreatorIds: new Set(),
    joinedCommunityIds: new Set(),
    exposureCount: 2,
    alreadyConsumed: true,
    config: ACTIVE_CONFIG,
  });

  assert.ok(excluded.finalScore < 0.2, `Expected strongly penalized score < 0.2, got ${excluded.finalScore}`);
});

test("assembleDiverseFeed prevents excessive consecutive repetition from one creator and deduplicates keys", () => {
  const mkCand = (id: string, creator: string, topic: string, score: number, bucket: RankedCandidate["sourceBucket"]): RankedCandidate => ({
    row: {
      content_key: id,
      content_type: "ARTICLE",
      source_id: id,
      creator_id: creator,
      community_id: null,
      is_private_community: false,
      title: id,
      excerpt: "",
      language: "en",
      primary_topic_slug: topic,
      topic_slugs: [topic],
      normalized_tags: [],
      published_at: new Date(),
      visibility: "PUBLIC",
      moderation_status: "APPROVED",
      rights_eligible: true,
      is_archived: false,
      is_deleted: false,
      duration_ms: 0,
      word_count: 100,
      thumb_url: null,
      media_available: true,
      quality_score: 0.8,
      engagement_score: 0.6,
      trend_score: 0.5,
      freshness_score: 0.9,
      impression_count: 10,
      meaningful_view_count: 5,
      like_count: 2,
      comment_count: 1,
      save_count: 1,
      share_count: 0,
      eligible: true,
      sources: new Set<CandidateSource>(["INTEREST"]),
    },
    finalScore: score,
    sourceBucket: bucket,
    reasonCode: "RECENT_INTEREST",
    reasonText: "Related",
    breakdown: {},
  });

  const candidates: RankedCandidate[] = [
    mkCand("post:1", "creator_A", "astronomy", 0.95, "PERSONALIZED"),
    mkCand("post:1", "creator_A", "astronomy", 0.95, "PERSONALIZED"), // duplicate key
    mkCand("post:2", "creator_A", "astronomy", 0.94, "PERSONALIZED"),
    mkCand("post:3", "creator_A", "astronomy", 0.93, "PERSONALIZED"),
    mkCand("post:4", "creator_A", "astronomy", 0.92, "PERSONALIZED"),
    mkCand("post:5", "creator_B", "photography", 0.85, "PERSONALIZED"),
    mkCand("post:6", "creator_C", "coding", 0.82, "FOLLOWED_COMMUNITY"),
    mkCand("post:7", "creator_D", "crafts", 0.78, "EXPLORATION"),
  ];

  const feed = assembleDiverseFeed(candidates, DEFAULT_RANKING_CONFIG.diversity, 7);
  const keys = feed.map((f) => f.row.content_key);
  assert.equal(new Set(keys).size, keys.length, "Feed must not contain duplicate keys");

  // Verify no more than maxConsecutiveSameCreator (2) in a row
  let maxRun = 1;
  let curRun = 1;
  for (let i = 1; i < feed.length; i++) {
    if (feed[i]!.row.creator_id === feed[i - 1]!.row.creator_id) {
      curRun++;
      maxRun = Math.max(maxRun, curRun);
    } else {
      curRun = 1;
    }
  }
  assert.ok(maxRun <= 2, `Expected max consecutive same creator <= 2, got ${maxRun}`);
});

test("updateRankingConfigSchema rejects out-of-range ranking weights", () => {
  const invalid = updateRankingConfigSchema.safeParse({
    weights: {
      interestRelevance: -0.5,
      engagementQuality: 2.0,
      contentQuality: 0.1,
      creatorAffinity: 0.1,
      freshness: 0.1,
      communityRelevance: 0.1,
      trendingRelevance: 0.1,
      discoveryOpportunity: 0.1,
    },
  });
  assert.equal(invalid.success, false);
});
