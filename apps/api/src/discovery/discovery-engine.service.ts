import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import type Redis from "ioredis";
import { PrismaService } from "../prisma/prisma.service";
import { redactPostForViewer } from "../social/post-access";
import { REDIS_CLIENT } from "../redis/redis.constants";
import { ContentClassificationService } from "./content-classification.service";
import { ContentEligibilityService } from "./content-eligibility.service";
import { DiscoverySchemaService } from "./discovery-schema.service";
import {
  type CandidateSource,
  DEFAULT_RANKING_CONFIG,
  normalizeWeights,
  type RankingConfigPayload,
  updateRankingConfigSchema,
} from "./discovery.types";
import { TaxonomyService } from "./taxonomy.service";
import { type UserDiscoveryProfile, UserInterestService } from "./user-interest.service";

interface CandidateRow {
  content_key: string;
  content_type: string;
  source_id: string;
  creator_id: string;
  community_id: string | null;
  is_private_community: boolean;
  title: string;
  excerpt: string;
  language: string;
  primary_topic_slug: string | null;
  topic_slugs: string[];
  normalized_tags: string[];
  published_at: Date;
  visibility: string;
  moderation_status: string;
  rights_eligible: boolean;
  is_archived: boolean;
  is_deleted: boolean;
  duration_ms: number;
  word_count: number;
  thumb_url: string | null;
  media_available: boolean;
  quality_score: number;
  engagement_score: number;
  trend_score: number;
  freshness_score: number;
  impression_count: number;
  meaningful_view_count: number;
  like_count: number;
  comment_count: number;
  save_count: number;
  share_count: number;
  eligible: boolean;
  sources: Set<CandidateSource>;
}

export interface RankedCandidate {
  row: CandidateRow;
  finalScore: number;
  sourceBucket: "PERSONALIZED" | "FOLLOWED_COMMUNITY" | "FRESH_TRENDING" | "EXPLORATION";
  reasonCode: string;
  reasonText: string;
  breakdown: Record<string, number>;
}

const ACTIVE_CONFIG_CACHE_KEY = "xhare:discovery:active_config:v1";

/**
 * Pure ranking computation exported for deterministic unit testing and runtime scoring.
 */
export function scoreDiscoveryCandidate(params: {
  row: {
    creatorId: string;
    communityId?: string | null;
    topicSlugs: string[];
    language: string;
    qualityScore: number;
    engagementScore: number;
    trendScore: number;
    freshnessScore: number;
    impressionCount: number;
    sources: Set<CandidateSource>;
    contentType: string;
    hasSinhalaAi?: boolean;
  };
  profile: UserDiscoveryProfile;
  followedCreatorIds: Set<string>;
  joinedCommunityIds: Set<string>;
  exposureCount: number;
  alreadyConsumed: boolean;
  config: RankingConfigPayload;
  jitter?: number;
}): { finalScore: number; reasonCode: string; reasonText: string; breakdown: Record<string, number> } {
  const { row, profile, followedCreatorIds, joinedCommunityIds, exposureCount, alreadyConsumed, config } = params;
  const w = config.weights;
  const p = config.penalties;

  // 1. Interest Relevance [0..1]
  let interestRelevance = 0;
  let matchedTopic: string | null = null;
  let matchedExplicit = false;
  let topicExcludedPenalty = 0;
  for (const slug of row.topicSlugs) {
    if (profile.excludedTopics.has(slug)) {
      topicExcludedPenalty = Math.max(topicExcludedPenalty, p.negativeFeedback);
    }
    const aff = profile.interests.get(slug) ?? 0;
    if (aff > interestRelevance) {
      interestRelevance = aff;
      matchedTopic = slug;
      matchedExplicit = profile.explicitInterests.has(slug);
    }
  }
  if (profile.interests.size === 0) {
    // Cold-start neutral prior
    interestRelevance = 0.45;
  }

  // Language & Format gentle preference boost (bounded within [0..1]).
  // Videos with Sinhala AI dubbing/subtitles match Sinhala ('si') viewers too!
  const supportsViewerLang =
    profile.preferredLanguages.length === 0 ||
    profile.preferredLanguages.includes(row.language) ||
    (Boolean(row.hasSinhalaAi) && profile.preferredLanguages.includes("si"));
  const langMatch = supportsViewerLang ? 1 : 0.68;
  interestRelevance = Math.min(1, interestRelevance * langMatch);

  // 2. Predicted Engagement Quality [0..1]
  const isVideo = row.contentType === "SHORT_VIDEO" || row.contentType === "LONG_VIDEO" || row.contentType === "VIDEO_POST";
  const formatMatch =
    (isVideo && profile.preferredFormats.includes("VIDEO")) ||
    (!isVideo && !row.communityId && profile.preferredFormats.includes("ARTICLE")) ||
    (Boolean(row.communityId) && profile.preferredFormats.includes("COMMUNITY"));
  const engagementQuality = Math.min(1, row.engagementScore * (formatMatch ? 1.0 : 0.85));

  // 3. Content Quality [0..1]
  const contentQuality = Math.max(0, Math.min(1, row.qualityScore));

  // 4. Creator & Social Affinity [0..1]
  const isFollowed = followedCreatorIds.has(row.creatorId);
  const storedAffinity = profile.creatorAffinities.get(row.creatorId) ?? 0;
  const creatorAffinity = Math.min(1, (isFollowed ? 0.72 : 0) + storedAffinity * 0.45);

  // 5. Freshness [0..1]
  const freshness = Math.max(0, Math.min(1, row.freshnessScore));

  // 6. Community Relevance [0..1]
  const isJoinedComm = Boolean(row.communityId && joinedCommunityIds.has(row.communityId));
  const communityRelevance = isJoinedComm ? 0.92 : row.communityId ? 0.38 : 0.15;

  // 7. Trending Relevance [0..1]
  const trendingRelevance = Math.max(0, Math.min(1, row.trendScore));

  // 8. Discovery Opportunity [0..1] (gives new / low-impression content controlled initial exposure)
  const coldStartBonus = row.impressionCount < 25 ? 0.85 : row.impressionCount < 100 ? 0.5 : 0.15;
  const discoveryOpportunity = row.sources.has("EXPLORATION") || row.sources.has("FRESH") ? Math.max(0.65, coldStartBonus) : coldStartBonus;

  const dubbedBoost = row.hasSinhalaAi ? 0.08 : 0;
  const jitterDelta = typeof params.jitter === "number" ? params.jitter : 0;

  const positiveScore =
    w.interestRelevance * interestRelevance +
    w.engagementQuality * engagementQuality +
    w.contentQuality * contentQuality +
    w.creatorAffinity * creatorAffinity +
    w.freshness * freshness +
    w.communityRelevance * communityRelevance +
    w.trendingRelevance * trendingRelevance +
    w.discoveryOpportunity * discoveryOpportunity +
    dubbedBoost +
    jitterDelta;

  // Penalties
  let penalties = topicExcludedPenalty;
  if (exposureCount > 0) {
    penalties += Math.min(0.48, exposureCount * p.repeatedExposure);
  }
  if (alreadyConsumed) {
    penalties += p.ignoredItem + 0.36;
  }

  const finalScore = Math.max(0, Math.min(1, Math.round((positiveScore - penalties) * 10000) / 10000));

  // Human-readable privacy-safe explanation reason
  let reasonCode = "DISCOVERY_NEW_TOPIC";
  let reasonText = "Discovering fresh content on XHARE";
  if (isFollowed) {
    reasonCode = "FOLLOWED_CREATOR";
    reasonText = "Because you follow this creator";
  } else if (isJoinedComm) {
    reasonCode = "JOINED_COMMUNITY";
    reasonText = "Popular in a community you joined";
  } else if (matchedExplicit && matchedTopic) {
    reasonCode = "EXPLICIT_INTEREST";
    reasonText = `Related to ${prettySlug(matchedTopic)}, which you selected`;
  } else if (matchedTopic && interestRelevance >= 0.35) {
    reasonCode = "RECENT_INTEREST";
    reasonText = `Similar to ${prettySlug(matchedTopic)} content you recently engaged with`;
  } else if (trendingRelevance >= 0.45) {
    reasonCode = "TRENDING_QUALITY";
    reasonText = "Trending with meaningful engagement on XHARE";
  } else if (row.impressionCount < 25) {
    reasonCode = "NEW_CREATOR_DISCOVERY";
    reasonText = "Fresh release from a rising XHARE creator";
  }

  return {
    finalScore,
    reasonCode,
    reasonText,
    breakdown: {
      interestRelevance: round3(interestRelevance),
      engagementQuality: round3(engagementQuality),
      contentQuality: round3(contentQuality),
      creatorAffinity: round3(creatorAffinity),
      freshness: round3(freshness),
      communityRelevance: round3(communityRelevance),
      trendingRelevance: round3(trendingRelevance),
      discoveryOpportunity: round3(discoveryOpportunity),
      penalties: round3(penalties),
    },
  };
}

/**
 * Pure diversity-aware feed assembly exported for unit testing and runtime delivery.
 * Enforces creator/topic consecutive repetition limits and deduplication.
 */
export function assembleDiverseFeed(
  ranked: RankedCandidate[],
  diversity: RankingConfigPayload["diversity"],
  limit: number,
): RankedCandidate[] {
  const seenKeys = new Set<string>();
  const unique = ranked.filter((c) => {
    if (seenKeys.has(c.row.content_key)) return false;
    seenKeys.add(c.row.content_key);
    return true;
  });

  // Bucket candidates into ~60% personalized, 20% followed/community, 10% fresh/trending, 10% exploration
  const pools: Record<RankedCandidate["sourceBucket"], RankedCandidate[]> = {
    PERSONALIZED: [],
    FOLLOWED_COMMUNITY: [],
    FRESH_TRENDING: [],
    EXPLORATION: [],
  };
  for (const item of unique) {
    pools[item.sourceBucket].push(item);
  }

  const orderedPool: RankedCandidate[] = [];
  const pattern: RankedCandidate["sourceBucket"][] = [
    "PERSONALIZED",
    "PERSONALIZED",
    "FOLLOWED_COMMUNITY",
    "PERSONALIZED",
    "FRESH_TRENDING",
    "PERSONALIZED",
    "FOLLOWED_COMMUNITY",
    "PERSONALIZED",
    "EXPLORATION",
    "PERSONALIZED",
  ];
  let safety = unique.length * 3 + 20;
  let patIdx = 0;
  while (orderedPool.length < unique.length && safety-- > 0) {
    const bucket = pattern[patIdx % pattern.length]!;
    patIdx++;
    const next =
      pools[bucket].shift() ||
      pools.PERSONALIZED.shift() ||
      pools.FOLLOWED_COMMUNITY.shift() ||
      pools.FRESH_TRENDING.shift() ||
      pools.EXPLORATION.shift();
    if (next) orderedPool.push(next);
    else break;
  }

  // Enforce sliding-window creator & topic repetition limits (per 16-item page window)
  // so large single-channel vaults still stay diverse across every page instead of relaxing early.
  const result: RankedCandidate[] = [];
  const remaining = [...orderedPool];
  const WINDOW = 16;
  const maxSameTopic = Math.max(1, Math.min(diversity.maxConsecutiveSameTopic || 1, 2));

  while (remaining.length > 0 && result.length < limit) {
    const windowSlice = result.slice(Math.max(0, result.length - WINDOW));
    const creatorWinCounts = new Map<string, number>();
    for (const wItem of windowSlice) {
      creatorWinCounts.set(wItem.row.creator_id, (creatorWinCounts.get(wItem.row.creator_id) ?? 0) + 1);
    }

    const lastCreator = result[result.length - 1]?.row.creator_id;
    let consecutiveCreator = 0;
    for (let i = result.length - 1; i >= 0 && result[i]!.row.creator_id === lastCreator; i--) {
      consecutiveCreator++;
    }

    const lastTopic = result[result.length - 1]?.row.primary_topic_slug;
    const prevTopic = result[result.length - 2]?.row.primary_topic_slug;
    let consecutiveTopic = 0;
    for (let i = result.length - 1; i >= 0 && lastTopic && result[i]!.row.primary_topic_slug === lastTopic; i--) {
      consecutiveTopic++;
    }

    let chosenIdx = remaining.findIndex((cand) => {
      const cCount = creatorWinCounts.get(cand.row.creator_id) ?? 0;
      if (cCount >= diversity.maxCreatorPerPage) return false;
      if (cand.row.creator_id === lastCreator && consecutiveCreator >= diversity.maxConsecutiveSameCreator) return false;
      const t = cand.row.primary_topic_slug;
      if (t && t === lastTopic && consecutiveTopic >= maxSameTopic) return false;
      if (t && maxSameTopic === 1 && t === prevTopic && remaining.length > 10) return false;
      return true;
    });

    if (chosenIdx < 0) {
      // Relax creator window cap while still strictly avoiding back-to-back identical topics
      chosenIdx = remaining.findIndex((cand) => {
        const t = cand.row.primary_topic_slug;
        if (t && t === lastTopic && consecutiveTopic >= maxSameTopic) return false;
        return true;
      });
    }
    if (chosenIdx < 0 && maxSameTopic === 1) {
      // Allow at most 2 consecutive same-topic items before full fallback
      chosenIdx = remaining.findIndex((cand) => !(cand.row.primary_topic_slug && cand.row.primary_topic_slug === lastTopic && consecutiveTopic >= 2));
    }
    if (chosenIdx < 0) {
      chosenIdx = 0;
    }

    const [picked] = remaining.splice(chosenIdx, 1);
    if (!picked) break;
    result.push(picked);
  }

  return result;
}

@Injectable()
export class DiscoveryEngineService {
  private readonly logger = new Logger(DiscoveryEngineService.name);
  private readonly memorySessions = new Map<string, { keys: string[]; reasons: Record<string, string>; expiresAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly schema: DiscoverySchemaService,
    private readonly taxonomy: TaxonomyService,
    private readonly classifier: ContentClassificationService,
    private readonly eligibility: ContentEligibilityService,
    private readonly interests: UserInterestService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  /* -------------------------------------------------------------------------
   * Versioned Ranking Configuration (Validated, Normalized, Rollback-Ready)
   * ----------------------------------------------------------------------- */

  async getActiveConfig(): Promise<RankingConfigPayload> {
    await this.schema.ensureSchema();
    try {
      const cached = await this.redis.get(ACTIVE_CONFIG_CACHE_KEY);
      if (cached) return JSON.parse(cached);
    } catch {}

    const rows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_ranking_configs WHERE is_active = TRUE ORDER BY version DESC LIMIT 1`,
    );
    const row = rows[0];
    const config: RankingConfigPayload = row
      ? {
          version: Number(row.version) || 1,
          isActive: true,
          weights: { ...DEFAULT_RANKING_CONFIG.weights, ...(row.weights_json || {}) },
          penalties: { ...DEFAULT_RANKING_CONFIG.penalties, ...(row.penalties_json || {}) },
          diversity: { ...DEFAULT_RANKING_CONFIG.diversity, ...(row.diversity_json || {}) },
          decay: { ...DEFAULT_RANKING_CONFIG.decay, ...(row.decay_json || {}) },
          candidateLimit: Number(row.candidate_limit) || DEFAULT_RANKING_CONFIG.candidateLimit,
          updatedBy: row.updated_by,
          note: row.note,
          createdAt: row.created_at,
        }
      : { version: 1, isActive: true, ...DEFAULT_RANKING_CONFIG };

    try {
      await this.redis.setex(ACTIVE_CONFIG_CACHE_KEY, 60, JSON.stringify(config));
    } catch {}
    return config;
  }

  async listConfigHistory() {
    await this.schema.ensureSchema();
    const rows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_ranking_configs ORDER BY version DESC LIMIT 20`,
    );
    return rows.map((r) => ({
      version: Number(r.version),
      isActive: Boolean(r.is_active),
      weights: r.weights_json,
      penalties: r.penalties_json,
      diversity: r.diversity_json,
      decay: r.decay_json,
      candidateLimit: Number(r.candidate_limit),
      updatedBy: r.updated_by,
      note: r.note,
      createdAt: r.created_at,
    }));
  }

  async updateRankingConfig(actorId: string, rawBody: unknown) {
    await this.schema.ensureSchema();
    const parsed = updateRankingConfigSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException("Invalid ranking configuration parameters.");
    }
    const current = await this.getActiveConfig();
    const normalized = normalizeWeights(parsed.data.weights);

    const maxVerRows = await this.prisma.client.$queryRawUnsafe<Array<{ max_v: number }>>(
      `SELECT COALESCE(MAX(version), 0)::int AS max_v FROM xhare_ranking_configs`,
    );
    const nextVersion = (Number(maxVerRows[0]?.max_v) || 0) + 1;
    const id = `rankcfg_v${nextVersion}`;

    await this.prisma.client.$executeRawUnsafe(`UPDATE xhare_ranking_configs SET is_active = FALSE`);
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_ranking_configs
       (id, version, is_active, weights_json, penalties_json, diversity_json, decay_json, candidate_limit, updated_by, note)
       VALUES ($1, $2, TRUE, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8, $9)`,
      id,
      nextVersion,
      JSON.stringify(normalized),
      JSON.stringify(parsed.data.penalties ?? current.penalties),
      JSON.stringify(parsed.data.diversity ?? current.diversity),
      JSON.stringify(parsed.data.decay ?? current.decay),
      parsed.data.candidateLimit ?? current.candidateLimit,
      actorId,
      parsed.data.note || `Updated via Admin Discovery Console`,
    );

    try {
      await this.redis.del(ACTIVE_CONFIG_CACHE_KEY);
    } catch {}
    return this.getActiveConfig();
  }

  async rollbackRankingConfig(version: number, actorId: string) {
    await this.schema.ensureSchema();
    const target = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_ranking_configs WHERE version = $1`,
      version,
    );
    if (!target[0]) throw new NotFoundException(`Ranking configuration v${version} not found.`);
    await this.prisma.client.$executeRawUnsafe(`UPDATE xhare_ranking_configs SET is_active = FALSE`);
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_ranking_configs SET is_active = TRUE, updated_by = $2 WHERE version = $1`,
      version,
      actorId,
    );
    try {
      await this.redis.del(ACTIVE_CONFIG_CACHE_KEY);
    } catch {}
    return this.getActiveConfig();
  }

  /* -------------------------------------------------------------------------
   * UNIFIED FOR YOU FEED (Videos + Articles + Posts + Public Community Posts)
   * ----------------------------------------------------------------------- */

  async getUnifiedForYou(opts: {
    viewerId?: string;
    format?: "all" | "video" | "article" | "community";
    topic?: string;
    cursor?: string;
    requestId?: string;
    limit?: number;
  }) {
    const t0 = Date.now();
    await this.schema.ensureSchema();
    const limit = Math.min(Math.max(Number(opts.limit) || 12, 4), 40);
    const format = opts.format || "all";
    const topicFilter = opts.topic?.trim().toLowerCase() || "";
    const config = await this.getActiveConfig();

    // Ensure discovery index is populated if empty on fresh boot
    const idxCnt = await this.prisma.client.$queryRawUnsafe<Array<{ cnt: number }>>(
      `SELECT COUNT(*)::int AS cnt FROM xhare_content_discovery`,
    );
    if ((idxCnt[0]?.cnt ?? 0) === 0) {
      await this.classifier.syncAllContent();
    }

    const [profile, exclusions, followRows, commRows, exposureRows, watchedRows, dubbedRows] = await Promise.all([
      this.interests.getLiveProfile(opts.viewerId, config.decay),
      this.eligibility.getViewerExclusions(opts.viewerId),
      opts.viewerId
        ? this.prisma.client.follow.findMany({ where: { followerId: opts.viewerId }, select: { targetUserId: true } })
        : Promise.resolve([]),
      opts.viewerId
        ? this.prisma.client
            .$queryRawUnsafe<Array<{ community_id: string }>>(
              `SELECT community_id FROM xhare_community_members WHERE user_id = $1 AND COALESCE(status, 'ACTIVE') = 'ACTIVE'`,
              opts.viewerId,
            )
            .catch(() => [] as Array<{ community_id: string }>)
        : Promise.resolve([]),
      opts.viewerId
        ? this.prisma.client.$queryRawUnsafe<Array<{ content_key: string; impression_count: number; consumed: boolean }>>(
            `SELECT content_key, impression_count, consumed FROM xhare_user_exposure WHERE user_id = $1 ORDER BY last_shown_at DESC LIMIT 400`,
            opts.viewerId,
          )
        : Promise.resolve([]),
      opts.viewerId
        ? this.prisma.client
            .$queryRawUnsafe<Array<{ video_id: string }>>(
              `SELECT video_id FROM watch_history WHERE user_id = $1 ORDER BY watched_at DESC LIMIT 200`,
              opts.viewerId,
            )
            .catch(() => [] as Array<{ video_id: string }>)
        : Promise.resolve([]),
      this.prisma.client
        .$queryRawUnsafe<Array<{ video_id: string }>>(
          `SELECT DISTINCT video_id FROM video_assets WHERE type = 'subtitle' AND key LIKE '%/si-ai.vtt'`,
        )
        .catch(() => [] as Array<{ video_id: string }>),
    ]);

    const followedSet = new Set(followRows.map((f) => f.targetUserId));
    const joinedCommSet = new Set(commRows.map((c) => c.community_id));
    const exposureMap = new Map(exposureRows.map((e) => [e.content_key, e]));
    const watchedVideoSet = new Set(watchedRows.map((w) => w.video_id));
    const dubbedVideoSet = new Set(dubbedRows.map((d) => d.video_id));

    // Check stable session pagination snapshot if cursor + requestId provided
    const decodedOffset = opts.cursor ? Math.max(0, Number.parseInt(opts.cursor, 10) || 0) : 0;
    const sessionId = opts.requestId || `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    let orderedKeys: string[] | null = null;
    let reasonByKey: Record<string, string> = {};
    let cacheHit = false;
    let usedFallback = false;
    let candidateCount = 0;

    if (decodedOffset > 0 && opts.requestId) {
      const snap = await this.readFeedSession(opts.requestId, opts.viewerId || "guest");
      if (snap) {
        orderedKeys = snap.keys;
        reasonByKey = snap.reasons;
        cacheHit = true;
      }
    }

    if (!orderedKeys) {
      try {
        const candidates = await this.generateBoundedCandidates({
          profile,
          followedIds: Array.from(followedSet),
          joinedCommunityIds: Array.from(joinedCommSet),
          format,
          topicFilter,
          limit: config.candidateLimit,
        });
        candidateCount = candidates.length;

        // Authoritative eligibility filtering BEFORE ranking
        const eligibleCandidates = candidates.filter((c) =>
          this.eligibility.isEligibleForSurface(
            {
              contentKey: c.content_key,
              creatorId: c.creator_id,
              communityId: c.community_id,
              isPrivateCommunity: c.is_private_community,
              eligible: c.eligible,
              isArchived: c.is_archived,
              isDeleted: c.is_deleted,
              visibility: c.visibility,
              moderationStatus: c.moderation_status,
              rightsEligible: c.rights_eligible,
              mediaAvailable: c.media_available,
              topicSlugs: Array.isArray(c.topic_slugs) ? c.topic_slugs : [],
            },
            exclusions,
            { allowPrivateCommunity: false },
          ),
        );

        const sessionJitter = (key: string): number => {
          let h = 2166136261;
          const s = `${key}:${sessionId}`;
          for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
          }
          return (((h >>> 0) % 1000) / 1000 - 0.5) * 0.08; // [-0.04, +0.04] fresh per-session rotation
        };

        const ranked: RankedCandidate[] = eligibleCandidates.map((row) => {
          const exp = exposureMap.get(row.content_key);
          const itemId = row.source_id || String(row.content_key).replace(/^video:/, "");
          const isDubbedSi = dubbedVideoSet.has(itemId);
          const wasWatched = Boolean(exp?.consumed) || watchedVideoSet.has(itemId);
          // Recompute live age-decayed freshness so old scores never freeze at 1.0
          const pubTs = row.published_at ? new Date(row.published_at).getTime() : Date.now();
          const ageDays = Math.max(0, (Date.now() - pubTs) / 86_400_000);
          const liveFreshness = Math.max(0.05, Math.min(1, Math.exp(-ageDays / 21)));
          const scored = scoreDiscoveryCandidate({
            row: {
              creatorId: row.creator_id,
              communityId: row.community_id,
              topicSlugs: Array.isArray(row.topic_slugs) ? row.topic_slugs : [],
              language: row.language || "en",
              qualityScore: Number(row.quality_score) || 0.5,
              engagementScore: Number(row.engagement_score) || 0,
              trendScore: (Number(row.trend_score) || 0) * Math.max(0.25, liveFreshness),
              freshnessScore: liveFreshness,
              impressionCount: Number(row.impression_count) || 0,
              sources: row.sources,
              contentType: row.content_type,
              hasSinhalaAi: isDubbedSi,
            },
            profile,
            followedCreatorIds: followedSet,
            joinedCommunityIds: joinedCommSet,
            exposureCount: exp?.impression_count ?? 0,
            alreadyConsumed: wasWatched,
            config,
            jitter: sessionJitter(row.content_key),
          });

          // Preserve INTEREST candidates inside PERSONALIZED even if also trending/fresh!
          let bucket: RankedCandidate["sourceBucket"] = "PERSONALIZED";
          if (row.sources.has("FOLLOWED") || row.sources.has("COMMUNITY")) bucket = "FOLLOWED_COMMUNITY";
          else if (row.sources.has("INTEREST")) bucket = "PERSONALIZED";
          else if (row.sources.has("EXPLORATION")) bucket = "EXPLORATION";
          else if (row.sources.has("FRESH") || row.sources.has("TRENDING")) bucket = "FRESH_TRENDING";

          return {
            row,
            finalScore: scored.finalScore,
            sourceBucket: bucket,
            reasonCode: scored.reasonCode,
            reasonText: scored.reasonText,
            breakdown: scored.breakdown,
          };
        });

        ranked.sort((a, b) => b.finalScore - a.finalScore);
        const targetRankedCount = Math.min(300, Math.max(config.candidateLimit, 240));
        let diverse = assembleDiverseFeed(ranked, config.diversity, targetRankedCount);

        // Enrich diverse pool with authoritative DB category slugs so consecutive videos
        // never clump under the same category even when discovery topic metadata lags behind.
        if (!topicFilter || topicFilter === "all") {
          const videoIds = diverse
            .filter((d) => d.row.content_key.startsWith("video:"))
            .map((d) => d.row.content_key.slice(6));
          const catByVideoId = new Map<string, string>();
          if (videoIds.length > 0) {
            const catRows = await this.prisma.client
              .$queryRawUnsafe<Array<{ id: string; slug: string | null }>>(
                `SELECT v.id, c.slug
                 FROM videos v
                 LEFT JOIN categories c ON c.id = v.category_id
                 WHERE v.id = ANY($1::text[])`,
                videoIds,
              )
              .catch(() => [] as Array<{ id: string; slug: string | null }>);
            for (const cr of catRows) {
              if (cr.slug) catByVideoId.set(cr.id, cr.slug.toLowerCase());
            }
          }
          const getCat = (d: RankedCandidate) => {
            if (d.row.content_key.startsWith("video:")) {
              return (
                catByVideoId.get(d.row.content_key.slice(6)) ||
                (d.row.primary_topic_slug ? String(d.row.primary_topic_slug).toLowerCase() : null)
              );
            }
            return d.row.primary_topic_slug ? String(d.row.primary_topic_slug).toLowerCase() : null;
          };

          if (format === "all") {
            const isVideoType = (t: string) => t === "SHORT_VIDEO" || t === "LONG_VIDEO";
            const vidQ = deClumpByCategory(
              diverse.filter((d) => isVideoType(d.row.content_type)),
              getCat,
              36,
            );
            const nonVidQ = deClumpByCategory(
              diverse.filter((d) => !isVideoType(d.row.content_type)),
              getCat,
              24,
            );
            if (vidQ.length > 0 && nonVidQ.length > 0) {
              const mixed: RankedCandidate[] = [];
              while (vidQ.length > 0 || nonVidQ.length > 0) {
                if (vidQ.length > 0) mixed.push(vidQ.shift()!);
                if (nonVidQ.length > 0) mixed.push(nonVidQ.shift()!);
              }
              diverse = mixed;
            } else {
              diverse = [...vidQ, ...nonVidQ];
            }
          } else {
            diverse = deClumpByCategory(diverse, getCat, 36);
          }
        } else if (format === "all") {
          const isVideoType = (t: string) => t === "SHORT_VIDEO" || t === "LONG_VIDEO";
          const vidQ = diverse.filter((d) => isVideoType(d.row.content_type));
          const nonVidQ = diverse.filter((d) => !isVideoType(d.row.content_type));
          if (vidQ.length > 0 && nonVidQ.length > 0) {
            const mixed: RankedCandidate[] = [];
            while (vidQ.length > 0 || nonVidQ.length > 0) {
              if (vidQ.length > 0) mixed.push(vidQ.shift()!);
              if (nonVidQ.length > 0) mixed.push(nonVidQ.shift()!);
            }
            diverse = mixed;
          }
        }

        // Guarantee up to 3 AI-dubbed & subtitled showcase videos lead the homepage feed
        // so first-time visitors immediately experience XHARE's Sinhala AI localization.
        if ((!topicFilter || topicFilter === "all") && (format === "all" || format === "video") && dubbedVideoSet.size > 0) {
          const isVideoCand = (d: RankedCandidate) => d.row.content_type === "SHORT_VIDEO" || d.row.content_type === "LONG_VIDEO";
          const isDubbedCand = (d: RankedCandidate) => {
            const vidId = d.row.source_id || String(d.row.content_key).replace(/^video:/, "");
            return isVideoCand(d) && dubbedVideoSet.has(vidId);
          };
          const dubbedPool = diverse.filter(isDubbedCand);
          if (dubbedPool.length > 0) {
            const promoted = dubbedPool.slice(0, 3);
            const promotedKeys = new Set(promoted.map((d) => d.row.content_key));
            const restVideos = diverse.filter((d) => isVideoCand(d) && !promotedKeys.has(d.row.content_key));
            const videoSlots = [...promoted, ...restVideos];
            let vIdx = 0;
            diverse = diverse.map((d) => (isVideoCand(d) && vIdx < videoSlots.length ? videoSlots[vIdx++]! : d));
          }
        }

        orderedKeys = diverse.map((d) => d.row.content_key);
        for (const d of diverse) {
          reasonByKey[d.row.content_key] = d.reasonText;
        }
        await this.writeFeedSession(sessionId, opts.viewerId || "guest", orderedKeys, reasonByKey);
      } catch (err) {
        this.logger.warn(`Primary ranking fallback engaged: ${err instanceof Error ? err.message : err}`);
        usedFallback = true;
        const fallbackRows = await this.prisma.client.$queryRawUnsafe<any[]>(
          `SELECT content_key FROM xhare_content_discovery
           WHERE eligible = TRUE AND is_private_community = FALSE AND is_archived = FALSE AND is_deleted = FALSE
           ORDER BY trend_score DESC, published_at DESC LIMIT 120`,
        );
        orderedKeys = fallbackRows.map((r) => r.content_key);
      }
    }

    // Re-apply authoritative exclusions on subsequent pages so immediate Hide/Not Interested/Archive is honored
    const filteredKeys = orderedKeys.filter(
      (k) => !exclusions.hiddenContentKeys.has(k) && !exclusions.notInterestedContentKeys.has(k),
    );
    let pageKeys = filteredKeys.slice(decodedOffset, decodedOffset + limit);
    let hasMore = decodedOffset + limit < filteredKeys.length;

    // Seamless infinite catalog continuation beyond the top ranked diverse window:
    // allows viewers to scroll through ALL published videos & posts (thousands+) with zero duplicates.
    if (pageKeys.length < limit || !hasMore) {
      const needed = limit - pageKeys.length;
      const overflowOffset = Math.max(0, decodedOffset - filteredKeys.length);
      const excludeList = Array.from(
        new Set([
          ...orderedKeys,
          ...exclusions.hiddenContentKeys,
          ...exclusions.notInterestedContentKeys,
        ]),
      );
      let formatSql = "";
      if (format === "video") {
        formatSql = `AND cd.content_type IN ('SHORT_VIDEO', 'LONG_VIDEO')`;
      } else if (format === "article") {
        formatSql = `AND cd.content_type IN ('ARTICLE', 'TEXT_POST', 'VIDEO_POST', 'RESOURCE', 'COMMUNITY_POST') AND cd.is_private_community = FALSE`;
      } else if (format === "community") {
        formatSql = `AND cd.content_type = 'COMMUNITY_POST' AND cd.is_private_community = FALSE`;
      }
      const blockedCreators = Array.from(
        new Set([...exclusions.blockedCreatorIds, ...exclusions.mutedCreatorIds]),
      );
      const params: any[] = [];
      let extraWhere = "";
      if (excludeList.length > 0) {
        params.push(excludeList);
        extraWhere += ` AND NOT (cd.content_key = ANY($${params.length}::text[]))`;
      }
      if (blockedCreators.length > 0) {
        params.push(blockedCreators);
        extraWhere += ` AND NOT (cd.creator_id = ANY($${params.length}::text[]))`;
      }
      if (topicFilter && topicFilter !== "all") {
        params.push(topicFilter);
        extraWhere += ` AND (cd.primary_topic_slug = $${params.length} OR cd.topic_slugs ? $${params.length})`;
      }
      const seed = opts.requestId || new Date().toISOString().slice(0, 13);
      params.push(seed);
      const seedIdx = params.length;
      const probeCount = needed + 1;
      params.push(probeCount);
      const limIdx = params.length;
      params.push(overflowOffset);
      const offIdx = params.length;

      const overflowRows = await this.prisma.client
        .$queryRawUnsafe<Array<{ content_key: string }>>(
          `SELECT cd.content_key
           FROM xhare_content_discovery cd
           WHERE cd.eligible = TRUE
             AND cd.is_private_community = FALSE
             AND cd.is_archived = FALSE
             AND cd.is_deleted = FALSE
             ${formatSql}
             ${extraWhere}
           ORDER BY md5(cd.content_key || $${seedIdx}), cd.content_key DESC
           LIMIT $${limIdx} OFFSET $${offIdx}`,
          ...params,
        )
        .catch((err) => {
          this.logger.warn(`Discovery overflow query failed: ${err instanceof Error ? err.message : err}`);
          return [] as Array<{ content_key: string }>;
        });

      if (needed > 0 && overflowRows.length > 0) {
        const extraKeys = overflowRows.slice(0, needed).map((r) => r.content_key);
        for (const ek of extraKeys) {
          if (!reasonByKey[ek]) reasonByKey[ek] = "Discover on XHARE";
        }
        pageKeys = [...pageKeys, ...extraKeys];
      }
      if (overflowRows.length > needed) {
        hasMore = true;
      }
    }

    const rawHydrated = await this.hydrateContentKeys(pageKeys, opts.viewerId, exclusions, reasonByKey);
    const hydrated =
      format === "video" && (!topicFilter || topicFilter === "all")
        ? deClumpByCategory(
            rawHydrated,
            (item) => {
              const slug = item?.video?.category?.slug || item?.primaryTopic || null;
              return slug ? String(slug).toLowerCase() : null;
            },
            rawHydrated.length,
          )
        : rawHydrated;
    const nextOffset = decodedOffset + limit;
    const latencyMs = Date.now() - t0;

    // Persist request telemetry non-blocking
    void this.recordFeedRequest({
      requestId: `${sessionId}_${decodedOffset}`,
      userId: opts.viewerId,
      surface: "for_you",
      configVersion: config.version,
      candidateCount: candidateCount || orderedKeys.length,
      servedCount: hydrated.length,
      latencyMs,
      usedFallback,
      cacheHit,
    });

    return {
      requestId: sessionId,
      configVersion: config.version,
      items: hydrated,
      nextCursor: hasMore ? String(nextOffset) : null,
      hasMore,
      personalized: !profile.nonPersonalizedMode && profile.personalizationEnabled,
      needsOnboarding: Boolean(opts.viewerId && !profile.onboardingCompleted && !profile.onboardingSkipped && profile.explicitInterests.size === 0),
      latencyMs,
    };
  }

  /* -------------------------------------------------------------------------
   * STRICT FOLLOWING FEED (Followed Creators ONLY — Videos + Articles/Posts)
   * ----------------------------------------------------------------------- */

  async getUnifiedFollowing(opts: {
    viewerId?: string;
    format?: "all" | "video" | "article";
    mode?: "chronological" | "relevant";
    authorId?: string;
    cursor?: string;
    limit?: number;
  }) {
    const t0 = Date.now();
    await this.schema.ensureSchema();
    const limit = Math.min(Math.max(Number(opts.limit) || 16, 4), 40);
    const offset = opts.cursor ? Math.max(0, Number.parseInt(opts.cursor, 10) || 0) : 0;

    if (!opts.viewerId) {
      return {
        items: [],
        followedCreators: [],
        nextCursor: null,
        hasMore: false,
        emptyReason: "SIGN_IN_REQUIRED",
        latencyMs: Date.now() - t0,
      };
    }

    const [follows, exclusions] = await Promise.all([
      this.prisma.client.follow.findMany({
        where: { followerId: opts.viewerId },
        include: {
          targetUser: {
            select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      this.eligibility.getViewerExclusions(opts.viewerId),
    ]);

    const followedCreators = follows
      .map((f) => f.targetUser)
      .filter((u) => !exclusions.blockedCreatorIds.has(u.id) && !exclusions.mutedCreatorIds.has(u.id));

    if (followedCreators.length === 0) {
      return {
        items: [],
        followedCreators: [],
        nextCursor: null,
        hasMore: false,
        emptyReason: "NO_FOLLOWS",
        latencyMs: Date.now() - t0,
      };
    }

    const allowedIds = opts.authorId && followedCreators.some((u) => u.id === opts.authorId)
      ? [opts.authorId]
      : followedCreators.map((u) => u.id);

    const formatClause =
      opts.format === "video"
        ? `AND content_type IN ('SHORT_VIDEO', 'LONG_VIDEO', 'VIDEO_POST')`
        : opts.format === "article"
          ? `AND content_type IN ('ARTICLE', 'TEXT_POST', 'VIDEO_POST', 'RESOURCE', 'COMMUNITY_POST') AND is_private_community = FALSE`
          : `AND is_private_community = FALSE`;

    const orderClause =
      opts.mode === "relevant"
        ? `ORDER BY (engagement_score * 0.5 + freshness_score * 0.5) DESC, published_at DESC`
        : `ORDER BY published_at DESC`;

    const rows = await this.prisma.client.$queryRawUnsafe<Array<{ content_key: string }>>(
      `SELECT content_key
       FROM xhare_content_discovery
       WHERE creator_id = ANY($1::text[])
         AND eligible = TRUE
         AND is_archived = FALSE
         AND is_deleted = FALSE
         AND is_private_community = FALSE
         ${formatClause}
       ${orderClause}
       LIMIT $2 OFFSET $3`,
      allowedIds,
      limit + 1,
      offset,
    );

    const hasMore = rows.length > limit;
    const keys = rows.slice(0, limit).map((r) => r.content_key);
    const reasonMap: Record<string, string> = {};
    for (const k of keys) reasonMap[k] = "Because you follow this creator";
    const items = await this.hydrateContentKeys(keys, opts.viewerId, exclusions, reasonMap);

    const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");
    const liveRows =
      offset === 0 && opts.format !== "article"
        ? await this.prisma.client.liveStream
            .findMany({
              where: {
                userId: { in: allowedIds },
                status: { in: ["LIVE", "SCHEDULED"] },
              },
              orderBy: [{ status: "asc" }, { viewerCount: "desc" }, { createdAt: "desc" }],
              take: 6,
              include: {
                category: { select: { id: true, name: true, slug: true } },
                user: {
                  select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
                },
              },
            })
            .catch(() => [] as any[])
        : [];

    const liveCreatorIds = new Set<string>(
      liveRows.filter((s) => s.status === "LIVE").map((s) => s.userId),
    );

    const resolveAvatar = (key?: string | null) =>
      key
        ? key.startsWith("http") || key.startsWith("/")
          ? key
          : `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`
        : "";

    const liveItems = liveRows.map((s) => ({
      contentKey: `live:${s.id}`,
      itemType: "LIVE" as const,
      primaryTopic: s.category?.slug ?? null,
      reasonText: s.status === "LIVE" ? "LIVE now from a creator you follow" : "Scheduled LIVE broadcast",
      liveStream: {
        id: s.id,
        userId: s.userId,
        title: s.title,
        description: s.description,
        status: s.status,
        viewerCount: Number(s.viewerCount ?? 0),
        scheduledFor: s.scheduledFor,
        startedAt: s.startedAt,
        thumbUrl: resolveAvatar(s.thumbKey) || null,
        category: s.category ?? null,
        author: {
          id: s.user?.id || s.userId,
          username: s.user?.username || "creator",
          displayName: s.user?.displayName || "Creator",
          avatarUrl: resolveAvatar(s.user?.avatarKey),
          verified: Boolean(s.user?.isVerified),
        },
      },
    }));

    return {
      items: [...liveItems, ...items],
      followedCreators: followedCreators.slice(0, 30).map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: resolveAvatar(u.avatarKey),
        verified: Boolean(u.isVerified),
        isLive: liveCreatorIds.has(u.id),
      })),
      mode: opts.mode || "chronological",
      nextCursor: hasMore ? String(offset + limit) : null,
      hasMore,
      latencyMs: Date.now() - t0,
    };
  }

  /* -------------------------------------------------------------------------
   * GENUINE MULTI-FORMAT EXPLORE HUB (Topics, Videos, Articles, Communities, Creators)
   * ----------------------------------------------------------------------- */

  async getUnifiedExplore(opts: { viewerId?: string; topic?: string; language?: string; limit?: number }) {
    const t0 = Date.now();
    await this.schema.ensureSchema();
    const topicSlug = opts.topic?.trim().toLowerCase() || "";
    const lang = opts.language?.trim().toLowerCase() || "";

    const [taxonomyTree, profile, exclusions] = await Promise.all([
      this.taxonomy.getDynamicFilterTopics(opts.viewerId, lang || "en"),
      this.interests.getLiveProfile(opts.viewerId),
      this.eligibility.getViewerExclusions(opts.viewerId),
    ]);

    const params: any[] = [];
    let where = `WHERE eligible = TRUE AND is_private_community = FALSE AND is_archived = FALSE AND is_deleted = FALSE`;
    if (topicSlug && topicSlug !== "all") {
      params.push(topicSlug);
      where += ` AND (primary_topic_slug = $${params.length} OR topic_slugs ? $${params.length} OR EXISTS (SELECT 1 FROM xhare_content_topics ct JOIN xhare_topics t ON t.id = ct.topic_id LEFT JOIN xhare_topics p ON p.id = t.parent_id WHERE ct.content_key = xhare_content_discovery.content_key AND (t.slug = $${params.length} OR p.slug = $${params.length})))`;
    }
    if (lang && lang !== "all") {
      params.push(lang);
      where += ` AND language = $${params.length}`;
    }

    const [trendingRows, videoRows, articleRows, freshRows, communitiesRows, creatorsRaw] = await Promise.all([
      this.prisma.client.$queryRawUnsafe<Array<{ content_key: string }>>(
        `SELECT content_key FROM xhare_content_discovery ${where} ORDER BY trend_score DESC, published_at DESC LIMIT 12`,
        ...params,
      ),
      this.prisma.client.$queryRawUnsafe<Array<{ content_key: string }>>(
        `SELECT content_key FROM xhare_content_discovery ${where} AND content_type IN ('SHORT_VIDEO', 'LONG_VIDEO') ORDER BY trend_score DESC, meaningful_view_count DESC, published_at DESC LIMIT 24`,
        ...params,
      ),
      this.prisma.client.$queryRawUnsafe<Array<{ content_key: string }>>(
        `SELECT content_key FROM xhare_content_discovery ${where} AND content_type IN ('ARTICLE', 'TEXT_POST', 'VIDEO_POST', 'RESOURCE') ORDER BY trend_score DESC, published_at DESC LIMIT 12`,
        ...params,
      ),
      this.prisma.client.$queryRawUnsafe<Array<{ content_key: string }>>(
        `SELECT content_key FROM xhare_content_discovery ${where} ORDER BY published_at DESC, md5(content_key || to_char(NOW(), 'IYYY-IW-ID-HH24')) LIMIT 24`,
        ...params,
      ),
      this.prisma.client
        .$queryRawUnsafe<any[]>(
          `SELECT id, slug, name, tagline, description, category, banner_url, avatar_url,
                  GREATEST(1, (SELECT COUNT(*)::int FROM xhare_community_members m WHERE m.community_id = c.id AND COALESCE(m.status, 'ACTIVE') = 'ACTIVE')) AS members
           FROM xhare_communities c
           WHERE COALESCE(c.privacy, 'PUBLIC') = 'PUBLIC' AND COALESCE(c.approval_status, 'APPROVED') = 'APPROVED'
           ORDER BY members DESC, c.created_at DESC
           LIMIT 8`,
        )
        .catch(() => [] as any[]),
      this.prisma.client.user.findMany({
        where: { deletedAt: null, isSuspended: false },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          username: true,
          displayName: true,
          bio: true,
          avatarKey: true,
          isVerified: true,
          createdAt: true,
          _count: { select: { followers: true, videos: true } },
        },
      }),
    ]);

    // Interest-based & Discover Something New rows
    const userTopSlugs = Array.from(profile.interests.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([s]) => s);

    const interestRows =
      userTopSlugs.length > 0
        ? await this.prisma.client.$queryRawUnsafe<Array<{ content_key: string }>>(
            `SELECT DISTINCT cd.content_key, cd.trend_score
             FROM xhare_content_discovery cd
             JOIN xhare_content_topics ct ON ct.content_key = cd.content_key
             WHERE cd.eligible = TRUE AND cd.is_private_community = FALSE AND cd.is_archived = FALSE AND cd.is_deleted = FALSE
               AND ct.topic_slug = ANY($1::text[])
             ORDER BY cd.trend_score DESC
             LIMIT 10`,
            userTopSlugs,
          )
        : [];

    const exploreNewRows = await this.prisma.client.$queryRawUnsafe<Array<{ content_key: string }>>(
      `SELECT content_key FROM xhare_content_discovery
       WHERE eligible = TRUE AND is_private_community = FALSE AND is_archived = FALSE AND is_deleted = FALSE
         ${userTopSlugs.length > 0 ? `AND (primary_topic_slug IS NULL OR NOT (primary_topic_slug = ANY($1::text[])))` : ""}
       ORDER BY quality_score DESC, freshness_score DESC
       LIMIT 8`,
      ...(userTopSlugs.length > 0 ? [userTopSlugs] : []),
    );

    const allKeys = Array.from(
      new Set([
        ...trendingRows.map((r) => r.content_key),
        ...videoRows.map((r) => r.content_key),
        ...articleRows.map((r) => r.content_key),
        ...freshRows.map((r) => r.content_key),
        ...interestRows.map((r) => r.content_key),
        ...exploreNewRows.map((r) => r.content_key),
      ]),
    );

    const hydratedAll = await this.hydrateContentKeys(allKeys, opts.viewerId, exclusions, {});
    const byKey = new Map(hydratedAll.map((item) => [item.contentKey, item]));
    const pick = (rows: Array<{ content_key: string }>) =>
      rows.map((r) => byKey.get(r.content_key)).filter((x): x is NonNullable<typeof x> => Boolean(x));

    const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");

    return {
      taxonomy: taxonomyTree,
      sections: {
        trendingNow: pick(trendingRows),
        exploreYourInterests: pick(interestRows),
        popularVideos: pick(videoRows),
        popularArticles: pick(articleRows),
        recentlyPublished: pick(freshRows),
        discoverSomethingNew: pick(exploreNewRows),
        recommendedCommunities: communitiesRows.map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          tagline: c.tagline,
          category: c.category,
          bannerUrl: c.banner_url || "/images/og-image.jpg",
          avatarUrl: c.avatar_url || null,
          memberCount: Number(c.members) || 1,
        })),
        newCreators: creatorsRaw
          .filter((u) => !exclusions.blockedCreatorIds.has(u.id))
          .slice(0, 8)
          .map((u) => ({
            id: u.id,
            username: u.username,
            displayName: u.displayName,
            bio: u.bio || "Creator on XHARE",
            avatarUrl: u.avatarKey
              ? u.avatarKey.startsWith("http") || u.avatarKey.startsWith("/")
                ? u.avatarKey
                : `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(u.avatarKey)}`
              : "",
            verified: Boolean(u.isVerified),
            followerCount: u._count.followers,
            videoCount: u._count.videos,
          })),
      },
      latencyMs: Date.now() - t0,
    };
  }

  /* -------------------------------------------------------------------------
   * TOPIC LANDING CONTENT (/api/v1/topics/:slug/content)
   * ----------------------------------------------------------------------- */

  async getTopicContent(slug: string, viewerId?: string, limit = 24) {
    await this.schema.ensureSchema();
    const resolved = await this.taxonomy.resolveSlug(slug);
    if (!resolved) throw new NotFoundException(`Topic "${slug}" not found.`);
    const exclusions = await this.eligibility.getViewerExclusions(viewerId);

    const rows = await this.prisma.client.$queryRawUnsafe<Array<{ content_key: string }>>(
      `SELECT DISTINCT cd.content_key, cd.trend_score, cd.published_at
       FROM xhare_content_discovery cd
       LEFT JOIN xhare_content_topics ct ON ct.content_key = cd.content_key
       LEFT JOIN xhare_topics t ON t.id = ct.topic_id
       LEFT JOIN xhare_topics p ON p.id = t.parent_id
       WHERE cd.eligible = TRUE AND cd.is_private_community = FALSE AND cd.is_archived = FALSE AND cd.is_deleted = FALSE
         AND (cd.primary_topic_slug = $1 OR ct.topic_slug = $1 OR p.slug = $1)
       ORDER BY cd.trend_score DESC, cd.published_at DESC
       LIMIT $2`,
      resolved.slug,
      Math.min(limit, 50),
    );
    const items = await this.hydrateContentKeys(
      rows.map((r) => r.content_key),
      viewerId,
      exclusions,
      {},
    );
    return { topic: resolved, items };
  }

  /* -------------------------------------------------------------------------
   * WHY AM I SEEING THIS? (Privacy-Safe Concise Explanation)
   * ----------------------------------------------------------------------- */

  async getExplanation(viewerId: string | undefined, contentKey: string) {
    await this.schema.ensureSchema();
    const rows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_content_discovery WHERE content_key = $1`,
      contentKey,
    );
    const item = rows[0];
    if (!item) return { contentKey, reasons: ["Recommended via XHARE Discovery Engine"] };

    const reasons: string[] = [];
    if (viewerId) {
      const [profile, followed, commMember] = await Promise.all([
        this.interests.getLiveProfile(viewerId),
        this.prisma.client.follow.findUnique({
          where: { followerId_targetUserId: { followerId: viewerId, targetUserId: item.creator_id } },
        }),
        item.community_id
          ? this.prisma.client
              .$queryRawUnsafe<any[]>(
                `SELECT 1 FROM xhare_community_members WHERE community_id = $1 AND user_id = $2 AND COALESCE(status, 'ACTIVE') = 'ACTIVE'`,
                item.community_id,
                viewerId,
              )
              .catch(() => [])
          : Promise.resolve([]),
      ]);

      if (followed) reasons.push("Because you follow this creator.");
      if (commMember.length > 0) reasons.push("Popular in a community you joined.");

      const topicSlugs: string[] = Array.isArray(item.topic_slugs) ? item.topic_slugs : [];
      for (const slug of topicSlugs) {
        if (profile.explicitInterests.has(slug)) {
          reasons.push(`Related to ${prettySlug(slug)}, which you selected in your interests.`);
          break;
        }
        if ((profile.interests.get(slug) ?? 0) >= 0.35) {
          reasons.push(`Similar to ${prettySlug(slug)} content you recently engaged with.`);
          break;
        }
      }
    }

    if (Number(item.trend_score) >= 0.4) {
      reasons.push("Receiving meaningful engagement across XHARE.");
    }
    if (reasons.length === 0) {
      reasons.push("Selected to help you discover fresh topics and new creators on XHARE.");
    }

    return {
      contentKey,
      primaryTopic: item.primary_topic_slug ? prettySlug(item.primary_topic_slug) : "General",
      reasons: reasons.slice(0, 3),
    };
  }

  /* -------------------------------------------------------------------------
   * ADMIN DISCOVERY ANALYTICS OVERVIEW (100% Real DB Metrics)
   * ----------------------------------------------------------------------- */

  async getAdminOverview() {
    await this.schema.ensureSchema();
    const db = this.prisma.client;

    const [
      activeConfig,
      configHistory,
      eligibleSummary,
      profilesCount,
      feedLatency,
      eventStats,
      feedbackStats,
      topicDist,
      formatDist,
      taxonomyData,
    ] = await Promise.all([
      this.getActiveConfig(),
      this.listConfigHistory(),
      db.$queryRawUnsafe<any[]>(
        `SELECT
           COUNT(*) FILTER (WHERE eligible = TRUE AND is_private_community = FALSE AND is_deleted = FALSE AND is_archived = FALSE)::int AS eligible_total,
           COUNT(*) FILTER (WHERE eligible = TRUE AND content_type IN ('SHORT_VIDEO', 'LONG_VIDEO'))::int AS eligible_videos,
           COUNT(*) FILTER (WHERE eligible = TRUE AND content_type IN ('ARTICLE', 'TEXT_POST', 'VIDEO_POST', 'RESOURCE'))::int AS eligible_articles,
           COUNT(*) FILTER (WHERE eligible = TRUE AND content_type = 'COMMUNITY_POST' AND is_private_community = FALSE)::int AS eligible_community_posts,
           COALESCE(SUM(impression_count) FILTER (WHERE content_type IN ('SHORT_VIDEO', 'LONG_VIDEO')), 0)::int AS video_impressions,
           COALESCE(SUM(impression_count) FILTER (WHERE content_type IN ('ARTICLE', 'TEXT_POST', 'VIDEO_POST', 'RESOURCE')), 0)::int AS article_impressions,
           COALESCE(SUM(meaningful_view_count) FILTER (WHERE content_type IN ('SHORT_VIDEO', 'LONG_VIDEO')), 0)::int AS meaningful_video_views,
           COALESCE(SUM(meaningful_view_count) FILTER (WHERE content_type IN ('ARTICLE', 'TEXT_POST', 'VIDEO_POST', 'RESOURCE')), 0)::int AS meaningful_article_reads,
           COALESCE(SUM(save_count), 0)::int AS total_saves
         FROM xhare_content_discovery`,
      ),
      db.$queryRawUnsafe<Array<{ cnt: number }>>(
        `SELECT COUNT(DISTINCT user_id)::int AS cnt FROM xhare_user_interests`,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT
           COUNT(*)::int AS total_requests,
           COALESCE(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p50_ms,
           COALESCE(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms), 0)::int AS p95_ms,
           COUNT(*) FILTER (WHERE used_fallback = TRUE)::int AS fallback_count,
           COUNT(*) FILTER (WHERE cache_hit = TRUE)::int AS cache_hits
         FROM xhare_feed_requests
         WHERE created_at >= NOW() - INTERVAL '7 days'`,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT
           COUNT(*)::int AS total_events,
           COUNT(*) FILTER (WHERE received_at >= NOW() - INTERVAL '24 hours')::int AS events_24h,
           COUNT(*) FILTER (WHERE event_type IN ('VIDEO_LIKED', 'ARTICLE_LIKED', 'VIDEO_SAVED', 'ARTICLE_SAVED', 'EXPLICIT_INTEREST_SELECTED', 'CREATOR_FOLLOWED'))::int AS positive_events,
           COUNT(*) FILTER (WHERE event_type IN ('VIDEO_SKIPPED', 'CONTENT_DISMISSED', 'NOT_INTERESTED', 'CONTENT_HIDDEN'))::int AS negative_events
         FROM xhare_recommendation_events`,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT feedback_type, COUNT(*)::int AS cnt FROM xhare_user_feedback GROUP BY feedback_type`,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT COALESCE(t.name, cd.primary_topic_slug, 'Uncategorized') AS name, cd.primary_topic_slug AS slug, COUNT(*)::int AS count
         FROM xhare_content_discovery cd
         LEFT JOIN xhare_topics t ON t.slug = cd.primary_topic_slug
         WHERE cd.eligible = TRUE AND cd.is_private_community = FALSE
         GROUP BY t.name, cd.primary_topic_slug
         ORDER BY count DESC
         LIMIT 12`,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT content_type AS format, COUNT(*)::int AS count
         FROM xhare_content_discovery
         WHERE eligible = TRUE AND is_private_community = FALSE
         GROUP BY content_type
         ORDER BY count DESC`,
      ),
      this.taxonomy.getAllTopics(true),
    ]);

    const s = eligibleSummary[0] || {};
    const l = feedLatency[0] || {};
    const e = eventStats[0] || {};
    const totalImpressions = (Number(s.video_impressions) || 0) + (Number(s.article_impressions) || 0);
    const totalRequests = Number(l.total_requests) || 0;

    return {
      status: "OPERATIONAL",
      activeConfig,
      configHistory,
      overview: {
        eligibleTotal: Number(s.eligible_total) || 0,
        eligibleVideos: Number(s.eligible_videos) || 0,
        eligibleArticles: Number(s.eligible_articles) || 0,
        eligibleCommunityPosts: Number(s.eligible_community_posts) || 0,
        activePersonalizationProfiles: Number(profilesCount[0]?.cnt) || 0,
        totalTopics: taxonomyData.flat.length,
        activeTopics: taxonomyData.flat.filter((t) => t.isActive).length,
        totalEvents: Number(e.total_events) || 0,
        events24h: Number(e.events_24h) || 0,
        feedRequests7d: totalRequests,
        latencyP50Ms: Number(l.p50_ms) || 0,
        latencyP95Ms: Number(l.p95_ms) || 0,
        fallbackRatePct: totalRequests > 0 ? Math.round(((Number(l.fallback_count) || 0) / totalRequests) * 1000) / 10 : 0,
        cacheHitRatePct: totalRequests > 0 ? Math.round(((Number(l.cache_hits) || 0) / totalRequests) * 1000) / 10 : 0,
      },
      performance: {
        videoImpressions: Number(s.video_impressions) || 0,
        articleImpressions: Number(s.article_impressions) || 0,
        meaningfulVideoViews: Number(s.meaningful_video_views) || 0,
        meaningfulArticleReads: Number(s.meaningful_article_reads) || 0,
        totalSaves: Number(s.total_saves) || 0,
        saveRatePct: totalImpressions > 0 ? Math.round(((Number(s.total_saves) || 0) / totalImpressions) * 1000) / 10 : 0,
        positiveFeedbackEvents: Number(e.positive_events) || 0,
        negativeFeedbackEvents: Number(e.negative_events) || 0,
        feedbackBreakdown: feedbackStats,
        topicDistribution: topicDist,
        formatDistribution: formatDist,
      },
      taxonomy: taxonomyData.domains,
      allTopics: taxonomyData.flat,
    };
  }

  /* -------------------------------------------------------------------------
   * CREATOR STUDIO DISCOVERY ANALYTICS (Aggregated, Zero Viewer PII)
   * ----------------------------------------------------------------------- */

  async getStudioDiscoveryAnalytics(creatorId: string) {
    await this.schema.ensureSchema();
    const db = this.prisma.client;

    const [surfaceRows, contentAgg, topicPerf] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT
           surface,
           COUNT(*) FILTER (WHERE event_type IN ('CONTENT_IMPRESSION', 'CONTENT_SHOWN', 'VIDEO_IMPRESSION', 'ARTICLE_IMPRESSION'))::int AS impressions,
           COUNT(*) FILTER (WHERE event_type IN ('MEANINGFUL_VIDEO_WATCH', 'VIDEO_COMPLETED', 'MEANINGFUL_ARTICLE_READ'))::int AS meaningful_views,
           COUNT(*) FILTER (WHERE event_type IN ('VIDEO_SAVED', 'ARTICLE_SAVED'))::int AS saves
         FROM xhare_recommendation_events
         WHERE creator_id = $1 AND received_at >= NOW() - INTERVAL '30 days'
         GROUP BY surface`,
        creatorId,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT
           COUNT(*)::int AS total_items,
           COALESCE(SUM(impression_count), 0)::int AS total_impressions,
           COALESCE(SUM(meaningful_view_count) FILTER (WHERE content_type IN ('SHORT_VIDEO', 'LONG_VIDEO')), 0)::int AS meaningful_video_views,
           COALESCE(SUM(meaningful_view_count) FILTER (WHERE content_type IN ('ARTICLE', 'TEXT_POST', 'VIDEO_POST', 'RESOURCE')), 0)::int AS meaningful_article_reads,
           COALESCE(SUM(save_count), 0)::int AS total_saves,
           COALESCE(SUM(like_count), 0)::int AS total_likes,
           COALESCE(SUM(comment_count), 0)::int AS total_comments,
           COALESCE(SUM(share_count), 0)::int AS total_shares
         FROM xhare_content_discovery
         WHERE creator_id = $1 AND is_deleted = FALSE`,
        creatorId,
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT
           COALESCE(t.name, cd.primary_topic_slug, 'General') AS topic,
           COUNT(*)::int AS items,
           COALESCE(SUM(cd.meaningful_view_count), 0)::int AS views,
           COALESCE(SUM(cd.save_count), 0)::int AS saves,
           COALESCE(SUM(cd.like_count), 0)::int AS likes
         FROM xhare_content_discovery cd
         LEFT JOIN xhare_topics t ON t.slug = cd.primary_topic_slug
         WHERE cd.creator_id = $1 AND cd.is_deleted = FALSE
         GROUP BY t.name, cd.primary_topic_slug
         ORDER BY views DESC, likes DESC
         LIMIT 8`,
        creatorId,
      ),
    ]);

    const surfaceMap: Record<string, { impressions: number; meaningfulViews: number; saves: number }> = {
      for_you: { impressions: 0, meaningfulViews: 0, saves: 0 },
      following: { impressions: 0, meaningfulViews: 0, saves: 0 },
      explore: { impressions: 0, meaningfulViews: 0, saves: 0 },
      posts: { impressions: 0, meaningfulViews: 0, saves: 0 },
      community: { impressions: 0, meaningfulViews: 0, saves: 0 },
      profile: { impressions: 0, meaningfulViews: 0, saves: 0 },
      search: { impressions: 0, meaningfulViews: 0, saves: 0 },
    };

    for (const r of surfaceRows) {
      const key = surfaceMap[r.surface] ? r.surface : "for_you";
      surfaceMap[key]!.impressions += Number(r.impressions) || 0;
      surfaceMap[key]!.meaningfulViews += Number(r.meaningful_views) || 0;
      surfaceMap[key]!.saves += Number(r.saves) || 0;
    }

    const agg = contentAgg[0] || {};
    const totalImpressions = Number(agg.total_impressions) || 0;
    const totalSaves = Number(agg.total_saves) || 0;

    return {
      surfaces: [
        { key: "for_you", label: "For You Feed", ...surfaceMap.for_you },
        { key: "following", label: "Following Feed", ...surfaceMap.following },
        { key: "explore", label: "Explore Hub", ...surfaceMap.explore },
        { key: "posts", label: "Posts & Articles", ...surfaceMap.posts },
        { key: "community", label: "Communities", ...surfaceMap.community },
        { key: "profile", label: "Creator Profile", ...surfaceMap.profile },
        { key: "search", label: "Search", ...surfaceMap.search },
      ],
      summary: {
        totalItems: Number(agg.total_items) || 0,
        totalImpressions,
        meaningfulVideoViews: Number(agg.meaningful_video_views) || 0,
        meaningfulArticleReads: Number(agg.meaningful_article_reads) || 0,
        totalSaves,
        saveRatePct: totalImpressions > 0 ? Math.round((totalSaves / totalImpressions) * 1000) / 10 : 0,
        totalLikes: Number(agg.total_likes) || 0,
        totalComments: Number(agg.total_comments) || 0,
        totalShares: Number(agg.total_shares) || 0,
      },
      topicPerformance: topicPerf,
    };
  }

  /* -------------------------------------------------------------------------
   * Bounded Multi-Source Candidate Generation
   * ----------------------------------------------------------------------- */

  private async generateBoundedCandidates(params: {
    profile: UserDiscoveryProfile;
    followedIds: string[];
    joinedCommunityIds: string[];
    format: "all" | "video" | "article" | "community";
    topicFilter: string;
    limit: number;
  }): Promise<CandidateRow[]> {
    const db = this.prisma.client;
    const cap = Math.min(Math.max(params.limit, 180), 400);
    const perPool = Math.max(40, Math.floor(cap / 3));

    let formatSql = "";
    if (params.format === "video") {
      formatSql = `AND cd.content_type IN ('SHORT_VIDEO', 'LONG_VIDEO')`;
    } else if (params.format === "article") {
      formatSql = `AND cd.content_type IN ('ARTICLE', 'TEXT_POST', 'VIDEO_POST', 'RESOURCE', 'COMMUNITY_POST') AND cd.is_private_community = FALSE`;
    } else if (params.format === "community") {
      formatSql = `AND cd.content_type = 'COMMUNITY_POST' AND cd.is_private_community = FALSE`;
    }

    const hasExplicitTopic = Boolean(params.topicFilter && params.topicFilter !== "all");
    const safeTopic = hasExplicitTopic ? params.topicFilter.replace(/[^a-z0-9_-]/gi, "").toLowerCase() : "";
    const topicSql = safeTopic
      ? `AND (cd.primary_topic_slug = '${safeTopic}' OR '${safeTopic}' = ANY(cd.topic_slugs))`
      : "";
    const baseWhere = `cd.eligible = TRUE AND cd.is_private_community = FALSE AND cd.is_archived = FALSE AND cd.is_deleted = FALSE ${formatSql} ${topicSql}`;
    const topTopics = Array.from(params.profile.interests.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([slug]) => slug);

    const effectiveTopics = safeTopic ? [safeTopic] : topTopics;

    const queries: Array<Promise<{ source: CandidateSource; rows: any[] }>> = [];

    // 1. Interest-based candidates
    if (effectiveTopics.length > 0) {
      queries.push(
        db
          .$queryRawUnsafe<any[]>(
            `SELECT DISTINCT cd.*
             FROM xhare_content_discovery cd
             JOIN xhare_content_topics ct ON ct.content_key = cd.content_key
             WHERE ${baseWhere} AND ct.topic_slug = ANY($1::text[])
             ORDER BY cd.trend_score DESC, cd.published_at DESC
             LIMIT $2`,
            effectiveTopics,
            perPool,
          )
          .then((rows) => ({ source: "INTEREST" as CandidateSource, rows })),
      );
    }

    // 2. Followed-creator candidates
    if (params.followedIds.length > 0) {
      queries.push(
        db
          .$queryRawUnsafe<any[]>(
            `SELECT cd.* FROM xhare_content_discovery cd
             WHERE ${baseWhere} AND cd.creator_id = ANY($1::text[])
             ORDER BY cd.published_at DESC
             LIMIT $2`,
            params.followedIds,
            perPool,
          )
          .then((rows) => ({ source: "FOLLOWED" as CandidateSource, rows })),
      );
    }

    // 3. Public Community Reach candidates (prioritizes joined communities, and surfaces public communities to grow reach!)
    if (params.format !== "video") {
      queries.push(
        params.joinedCommunityIds.length > 0
          ? db
              .$queryRawUnsafe<any[]>(
                `SELECT cd.* FROM xhare_content_discovery cd
                 WHERE ${baseWhere} AND cd.community_id IS NOT NULL
                 ORDER BY (CASE WHEN cd.community_id = ANY($1::text[]) THEN 1 ELSE 0 END) DESC,
                          cd.trend_score DESC,
                          md5(cd.content_key || to_char(NOW(), 'IYYY-IW-ID-HH24'))
                 LIMIT $2`,
                params.joinedCommunityIds,
                Math.max(12, Math.floor(perPool * 0.75)),
              )
              .then((rows) => ({ source: "COMMUNITY" as CandidateSource, rows }))
          : db
              .$queryRawUnsafe<any[]>(
                `SELECT cd.* FROM xhare_content_discovery cd
                 WHERE ${baseWhere} AND cd.community_id IS NOT NULL
                 ORDER BY cd.trend_score DESC,
                          cd.freshness_score DESC,
                          md5(cd.content_key || to_char(NOW(), 'IYYY-IW-ID-HH24'))
                 LIMIT $1`,
                Math.max(12, Math.floor(perPool * 0.75)),
              )
              .then((rows) => ({ source: "COMMUNITY" as CandidateSource, rows })),
      );
    }

    // 4. Trending quality-screened candidates
    queries.push(
      db
        .$queryRawUnsafe<any[]>(
          `SELECT cd.* FROM xhare_content_discovery cd
           WHERE ${baseWhere}
           ORDER BY cd.trend_score DESC, cd.quality_score DESC
           LIMIT $1`,
          perPool,
        )
        .then((rows) => ({ source: "TRENDING" as CandidateSource, rows })),
    );

    // 5. Fresh & New-Creator Cold-Start candidates
    queries.push(
      db
        .$queryRawUnsafe<any[]>(
          `SELECT cd.* FROM xhare_content_discovery cd
           WHERE ${baseWhere}
           ORDER BY cd.published_at DESC
           LIMIT $1`,
          perPool,
        )
        .then((rows) => ({ source: "FRESH" as CandidateSource, rows })),
    );

    // 6. Exploration candidates (diverse topics & communities rotated smoothly)
    queries.push(
      db
        .$queryRawUnsafe<any[]>(
          `SELECT cd.* FROM xhare_content_discovery cd
           WHERE ${baseWhere}
             ${!safeTopic && effectiveTopics.length > 0 ? `AND (cd.primary_topic_slug IS NULL OR NOT (cd.primary_topic_slug = ANY($2::text[])))` : ""}
           ORDER BY md5(cd.content_key || to_char(NOW(), 'IYYY-IW-ID-HH24') || floor(extract(minute from NOW())/10)::text)
           LIMIT $1`,
          Math.max(30, Math.floor(perPool * 0.85)),
          ...(!safeTopic && effectiveTopics.length > 0 ? [effectiveTopics] : []),
        )
        .then((rows) => ({ source: "EXPLORATION" as CandidateSource, rows })),
    );

    // 6b. Dedicated Sinhala AI-dubbed discovery pool so dubbed videos surface cleanly across the feed
    if (params.format === "all" || params.format === "video") {
      queries.push(
        db
          .$queryRawUnsafe<any[]>(
            `SELECT cd.* FROM xhare_content_discovery cd
             WHERE ${baseWhere}
               AND cd.content_type IN ('SHORT_VIDEO', 'LONG_VIDEO')
               AND EXISTS (
                 SELECT 1 FROM video_assets va
                 WHERE va.video_id = cd.content_id AND va.type = 'subtitle' AND va.key LIKE '%/si-ai.vtt'
               )
             ORDER BY md5(cd.content_key || to_char(NOW(), 'IYYY-IW-ID-HH24') || floor(extract(minute from NOW())/5)::text)
             LIMIT $1`,
            Math.max(18, Math.floor(perPool * 0.35)),
          )
          .then((rows) => ({ source: "FRESH" as CandidateSource, rows }))
          .catch(() => ({ source: "FRESH" as CandidateSource, rows: [] })),
      );
    }

    // 7. Dedicated diverse video pool on unified "All" feed so videos always have strong representation
    if (params.format === "all") {
      queries.push(
        db
          .$queryRawUnsafe<any[]>(
            `SELECT cd.* FROM xhare_content_discovery cd
             WHERE ${baseWhere} AND cd.content_type IN ('SHORT_VIDEO', 'LONG_VIDEO')
             ORDER BY md5(cd.content_key || to_char(NOW(), 'IYYY-IW-ID-HH24') || floor(extract(minute from NOW())/10)::text)
             LIMIT $1`,
            Math.max(60, Math.floor(cap * 0.45)),
          )
          .then((rows) => ({ source: "FRESH" as CandidateSource, rows })),
      );
    }

    const results = await Promise.all(queries);
    const dedup = new Map<string, CandidateRow>();

    // Round-robin merge across ALL pools so EXPLORATION, Sinhala-AI, FRESH & diverse videos
    // are NEVER starved by hitting `cap` on pool 1-2!
    const maxLen = results.reduce((m, r) => Math.max(m, r.rows.length), 0);
    for (let idx = 0; idx < maxLen && dedup.size < cap; idx += 1) {
      for (const { source, rows } of results) {
        if (idx >= rows.length) continue;
        const r = rows[idx];
        const existing = dedup.get(r.content_key);
        if (existing) {
          existing.sources.add(source);
        } else {
          dedup.set(r.content_key, {
            ...r,
            topic_slugs: Array.isArray(r.topic_slugs) ? r.topic_slugs : [],
            normalized_tags: Array.isArray(r.normalized_tags) ? r.normalized_tags : [],
            sources: new Set<CandidateSource>([source]),
          });
          if (dedup.size >= cap) break;
        }
      }
    }

    return Array.from(dedup.values());
  }

  /* -------------------------------------------------------------------------
   * Hydration of Mixed Content Keys (Videos + Articles + Public Community Posts)
   * ----------------------------------------------------------------------- */

  private async hydrateContentKeys(
    keys: string[],
    viewerId: string | undefined,
    exclusions: Awaited<ReturnType<ContentEligibilityService["getViewerExclusions"]>>,
    reasonByKey: Record<string, string>,
  ) {
    if (keys.length === 0) return [];
    const videoIds = keys.filter((k) => k.startsWith("video:")).map((k) => k.slice(6));
    const postIds = keys.filter((k) => k.startsWith("post:")).map((k) => k.slice(5));

    const [videos, posts, likedVideoRows, savedVideoRows, likedPostRows, savedPostRows, topicRows] = await Promise.all([
      videoIds.length > 0
        ? this.prisma.client.video.findMany({
            where: { id: { in: videoIds }, status: "PUBLISHED", visibility: "PUBLIC", deletedAt: null },
            include: {
              author: {
                select: {
                  id: true,
                  username: true,
                  displayName: true,
                  avatarKey: true,
                  isVerified: true,
                  _count: { select: { followers: true } },
                },
              },
              category: { select: { id: true, name: true, slug: true } },
              stats: true,
              sound: true,
              assets: { select: { type: true, key: true, url: true } },
              hashtags: { include: { hashtag: true } },
            },
          })
        : Promise.resolve([]),
      postIds.length > 0
        ? this.prisma.client
            .$queryRawUnsafe<any[]>(
              `SELECT p.*,
                      COALESCE(NULLIF(u.avatar_key, ''), p.author_avatar_url) AS author_avatar_url,
                      c.name AS community_name, c.slug AS community_slug, c.privacy AS community_privacy, c.avatar_url AS community_avatar_url
               FROM xhare_posts p
               LEFT JOIN users u ON u.id = p.author_id
               LEFT JOIN xhare_communities c ON c.id = p.community_id
               WHERE p.id = ANY($1::text[])
                 AND COALESCE(p.is_archived, FALSE) = FALSE
                 AND p.deleted_at IS NULL
                 AND COALESCE(p.moderation_status, 'APPROVED') = 'APPROVED'`,
              postIds,
            )
            .catch(() => [] as any[])
        : Promise.resolve([]),
      viewerId && videoIds.length > 0
        ? this.prisma.client.like.findMany({ where: { userId: viewerId, videoId: { in: videoIds } }, select: { videoId: true } })
        : Promise.resolve([]),
      viewerId && videoIds.length > 0
        ? this.prisma.client.save.findMany({ where: { userId: viewerId, videoId: { in: videoIds } }, select: { videoId: true } })
        : Promise.resolve([]),
      viewerId && postIds.length > 0
        ? this.prisma.client
            .$queryRawUnsafe<Array<{ post_id: string }>>(
              `SELECT post_id FROM xhare_post_likes WHERE user_id = $1 AND post_id = ANY($2::text[])`,
              viewerId,
              postIds,
            )
            .catch(() => [] as Array<{ post_id: string }>)
        : Promise.resolve([]),
      viewerId && postIds.length > 0
        ? this.prisma.client
            .$queryRawUnsafe<Array<{ post_id: string }>>(
              `SELECT post_id FROM xhare_post_saves WHERE user_id = $1 AND post_id = ANY($2::text[])`,
              viewerId,
              postIds,
            )
            .catch(() => [] as Array<{ post_id: string }>)
        : Promise.resolve([]),
      this.prisma.client.$queryRawUnsafe<Array<{ content_key: string; primary_topic_slug: string | null; topic_slugs: string[] }>>(
        `SELECT content_key, primary_topic_slug, topic_slugs FROM xhare_content_discovery WHERE content_key = ANY($1::text[])`,
        keys,
      ),
    ]);

    const likedVideos = new Set(likedVideoRows.map((x) => x.videoId));
    const savedVideos = new Set(savedVideoRows.map((x) => x.videoId));
    const likedPosts = new Set(likedPostRows.map((x) => x.post_id));
    const savedPosts = new Set(savedPostRows.map((x) => x.post_id));
    const discMeta = new Map(topicRows.map((t) => [t.content_key, t]));

    const videoById = new Map(videos.map((v) => [v.id, v]));
    const postById = new Map(posts.map((p) => [p.id, p]));
    const hydrated: any[] = [];

    for (const key of keys) {
      const meta = discMeta.get(key);
      if (key.startsWith("video:")) {
        const v = videoById.get(key.slice(6));
        if (!v) continue;
        if (exclusions.blockedCreatorIds.has(v.authorId) || exclusions.mutedCreatorIds.has(v.authorId)) continue;
        hydrated.push({
          contentKey: key,
          itemType: "VIDEO",
          primaryTopic: meta?.primary_topic_slug || null,
          topics: Array.isArray(meta?.topic_slugs) ? meta.topic_slugs : [],
          reasonText: reasonByKey[key] || "Recommended on XHARE",
          liked: likedVideos.has(v.id),
          saved: savedVideos.has(v.id),
          video: v,
        });
      } else if (key.startsWith("post:")) {
        const p = postById.get(key.slice(5));
        if (!p) continue;
        if (exclusions.blockedCreatorIds.has(p.author_id) || exclusions.mutedCreatorIds.has(p.author_id)) continue;
        // Strict private community double-check right before delivery
        if (p.community_id && (p.community_privacy === "PRIVATE" || p.community_privacy === "RESTRICTED")) continue;

        hydrated.push({
          contentKey: key,
          itemType: p.community_id ? "COMMUNITY_POST" : "ARTICLE",
          primaryTopic: meta?.primary_topic_slug || null,
          topics: Array.isArray(meta?.topic_slugs) ? meta.topic_slugs : [],
          reasonText: reasonByKey[key] || "Recommended on XHARE",
          post: redactPostForViewer(
            {
              id: p.id,
              authorId: p.author_id,
              communityId: p.community_id || null,
              communityName: p.community_name || null,
              communitySlug: p.community_slug || null,
              communityAvatarUrl:
                p.community_id && p.community_avatar_url
                  ? String(p.community_avatar_url).startsWith("data:")
                    ? `${(process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "")}/api/v1/communities/${encodeURIComponent(p.community_id)}/avatar`
                    : p.community_avatar_url
                  : null,
              kind: p.kind || "ARTICLE",
              isCollab: Boolean(p.is_collab),
              title: p.title,
              excerpt: p.excerpt || String(p.body || "").slice(0, 220),
              body: String(p.body || "").slice(0, 500),
              category: p.category || (meta?.primary_topic_slug ? prettySlug(meta.primary_topic_slug) : "General"),
              topicSlugs: Array.isArray(meta?.topic_slugs) ? meta.topic_slugs : [],
              tags: Array.isArray(p.tags) ? p.tags : [],
              coverUrl: p.cover_url || null,
              videoId: p.video_id || null,
              videoUrl: p.video_url || null,
              videoTitle: p.video_title || null,
              videoPosterUrl: p.video_poster_url || null,
              mediaPosition: p.media_position || "BOTTOM",
              attachments: Array.isArray(p.attachments) ? p.attachments : [],
              viewCount: Number(p.view_count) || 0,
              likeCount: Number(p.like_count) || 0,
              commentCount: Number(p.comment_count) || 0,
              saveCount: Number(p.save_count) || 0,
              shareCount: Number(p.share_count) || 0,
              liked: likedPosts.has(p.id),
              saved: savedPosts.has(p.id),
              commentsDisabled: Boolean(p.comments_disabled),
              author: {
                id: p.author_id,
                username: p.author_username,
                displayName: p.author_display_name,
                avatarUrl: p.author_avatar_url
                  ? String(p.author_avatar_url).startsWith("http") || String(p.author_avatar_url).startsWith("/")
                    ? String(p.author_avatar_url)
                    : `${(process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "")}/api/v1/media/view?key=${encodeURIComponent(String(p.author_avatar_url))}`
                  : String(p.author_username || "").toLowerCase() === "sahan"
                    ? "/icon.png"
                    : "",
                verified: Boolean(p.author_verified),
              },
              createdAt: p.created_at,
            },
            viewerId,
            { discovery: true },
          ),
        });
      }
    }

    return hydrated;
  }

  private async writeFeedSession(requestId: string, scope: string, keys: string[], reasons: Record<string, string>) {
    const cacheKey = `xhare:discovery:session:${scope}:${requestId}`;
    const payload = { keys, reasons };
    try {
      await this.redis.setex(cacheKey, 600, JSON.stringify(payload));
    } catch {
      this.memorySessions.set(cacheKey, { ...payload, expiresAt: Date.now() + 600_000 });
    }
  }

  private async readFeedSession(requestId: string, scope: string): Promise<{ keys: string[]; reasons: Record<string, string> } | null> {
    const cacheKey = `xhare:discovery:session:${scope}:${requestId}`;
    try {
      const raw = await this.redis.get(cacheKey);
      if (raw) return JSON.parse(raw);
    } catch {}
    const mem = this.memorySessions.get(cacheKey);
    if (mem && mem.expiresAt > Date.now()) return { keys: mem.keys, reasons: mem.reasons };
    return null;
  }

  private async recordFeedRequest(r: {
    requestId: string;
    userId?: string;
    surface: string;
    configVersion: number;
    candidateCount: number;
    servedCount: number;
    latencyMs: number;
    usedFallback: boolean;
    cacheHit: boolean;
  }) {
    try {
      await this.prisma.client.$executeRawUnsafe(
        `INSERT INTO xhare_feed_requests
         (request_id, user_id, surface, config_version, candidate_count, served_count, latency_ms, used_fallback, cache_hit)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (request_id) DO NOTHING`,
        r.requestId,
        r.userId || null,
        r.surface,
        r.configVersion,
        r.candidateCount,
        r.servedCount,
        r.latencyMs,
        r.usedFallback,
        r.cacheHit,
      );
    } catch {}
  }
}

function prettySlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Greedy windowed category anti-clump pass: preserves top relevance ordering while
 * rotating across distinct categories (never 2 consecutive identical slugs when another
 * category exists within the lookahead window).
 */
function deClumpByCategory<T>(
  items: T[],
  getCat: (item: T) => string | null,
  lookahead = 36,
): T[] {
  if (items.length <= 2) return items;
  const remaining = items.slice();
  const out: T[] = [];
  let lastCat: string | null = null;
  let prevCat: string | null = null;

  while (remaining.length > 0) {
    const scanEnd = Math.min(remaining.length, Math.max(8, lookahead));
    let pick = -1;

    // 1. Prefer an item whose category differs from BOTH the previous two slots (A -> B -> C).
    if (lastCat !== null && prevCat !== null) {
      for (let i = 0; i < scanEnd; i++) {
        const c = getCat(remaining[i]!);
        if (c !== null && c !== lastCat && c !== prevCat) {
          pick = i;
          break;
        }
      }
    }

    // 2. Fallback: guarantee zero back-to-back identical categories (within lookahead, then anywhere left).
    if (pick === -1 && lastCat !== null) {
      for (let i = 0; i < scanEnd; i++) {
        const c = getCat(remaining[i]!);
        if (c === null || c !== lastCat) {
          pick = i;
          break;
        }
      }
    }
    if (pick === -1 && lastCat !== null && scanEnd < remaining.length) {
      for (let i = scanEnd; i < remaining.length; i++) {
        const c = getCat(remaining[i]!);
        if (c === null || c !== lastCat) {
          pick = i;
          break;
        }
      }
    }

    if (pick === -1) pick = 0;
    const [chosen] = remaining.splice(pick, 1);
    if (!chosen) break;
    out.push(chosen);
    prevCat = lastCat;
    lastCat = getCat(chosen);
  }
  return out;
}
