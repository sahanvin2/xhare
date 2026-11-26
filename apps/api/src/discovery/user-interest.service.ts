import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { DiscoverySchemaService } from "./discovery-schema.service";
import { DEFAULT_RANKING_CONFIG, type DecayConfig } from "./discovery.types";
import { TaxonomyService } from "./taxonomy.service";

export interface UserInterestSummary {
  topicId: string;
  topicSlug: string;
  topicName: string;
  explicitSelected: boolean;
  explicitExcluded: boolean;
  shortTermScore: number;
  longTermScore: number;
  effectiveScore: number;
  confidence: number;
  interactionCount: number;
}

export interface UserDiscoveryProfile {
  userId: string;
  interests: Map<string, number>; // topicSlug -> normalized [0..1]
  explicitInterests: Set<string>;
  excludedTopics: Set<string>;
  creatorAffinities: Map<string, number>; // creatorId -> normalized [0..1]
  preferredLanguages: string[];
  preferredFormats: string[];
  personalizationEnabled: boolean;
  nonPersonalizedMode: boolean;
  autoplayEnabled: boolean;
  onboardingCompleted: boolean;
  onboardingSkipped: boolean;
}

/**
 * Dynamic, multidimensional User Interest & Creator Affinity engine.
 * - Separates explicit interests, short-term (~3d half-life) and long-term (~45d half-life) interests.
 * - Applies diminishing returns so repeated replays of a single item cannot hijack a user's profile.
 * - Strictly isolated from private messages, private DMs, and sensitive personal profiling.
 */
@Injectable()
export class UserInterestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schema: DiscoverySchemaService,
    private readonly taxonomy: TaxonomyService,
  ) {}

  /**
   * Computes time-decayed score using exponential half-life decay.
   */
  computeDecayedValue(score: number, lastInteractedAt: Date, halfLifeDays: number): number {
    if (!Number.isFinite(score) || score === 0) return 0;
    const elapsedDays = Math.max(0, (Date.now() - lastInteractedAt.getTime()) / 86_400_000);
    if (elapsedDays <= 0.01) return score;
    const factor = Math.pow(0.5, elapsedDays / Math.max(0.5, halfLifeDays));
    return score * factor;
  }

  /**
   * Applies a weighted behavioral signal to topic interests & creator affinity with
   * diminishing returns and exponential decay.
   */
  async applySignal(params: {
    userId: string;
    topicSlugs: string[];
    creatorId?: string | null;
    delta: number;
    decay?: DecayConfig;
    isExplicit?: boolean;
  }) {
    await this.schema.ensureSchema();
    const decay = params.decay ?? DEFAULT_RANKING_CONFIG.decay;
    const { flat } = await this.taxonomy.getAllTopics(false);
    const slugToTopic = new Map(flat.map((t) => [t.slug, t]));

    for (const slug of Array.from(new Set(params.topicSlugs))) {
      const topic = slugToTopic.get(slug);
      if (!topic) continue;

      const existingRows = await this.prisma.client.$queryRawUnsafe<any[]>(
        `SELECT * FROM xhare_user_interests WHERE user_id = $1 AND topic_id = $2`,
        params.userId,
        topic.id,
      );
      const cur = existingRows[0];

      const prevShort = cur
        ? this.computeDecayedValue(Number(cur.short_term_score) || 0, new Date(cur.last_interacted_at), decay.shortTermHalfLifeDays)
        : 0;
      const prevLong = cur
        ? this.computeDecayedValue(Number(cur.long_term_score) || 0, new Date(cur.last_interacted_at), decay.longTermHalfLifeDays)
        : 0;

      // Diminishing returns: as existing score grows, marginal positive delta tapers smoothly
      const effectiveDelta =
        params.delta > 0
          ? params.delta / (1 + Math.max(0, prevShort) / 28)
          : params.delta;

      const nextShort = Math.max(-25, Math.min(decay.maxTopicAffinity, prevShort + effectiveDelta));
      const nextLong = Math.max(-25, Math.min(decay.maxTopicAffinity, prevLong + effectiveDelta * 0.45));
      const nextInteractions = (Number(cur?.interaction_count) || 0) + 1;
      const nextNegative =
        (Number(cur?.negative_score) || 0) + (params.delta < 0 ? Math.abs(params.delta) : 0);
      // Confidence ramps smoothly with independent interaction evidence (1 -> 0.35, 3 -> 0.65, 8+ -> 0.92+)
      const nextConfidence = Math.min(0.98, 1 - Math.exp(-nextInteractions / 3.5));

      await this.prisma.client.$executeRawUnsafe(
        `INSERT INTO xhare_user_interests
         (user_id, topic_id, topic_slug, explicit_selected, short_term_score, long_term_score, confidence, interaction_count, negative_score, last_interacted_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
         ON CONFLICT (user_id, topic_id) DO UPDATE SET
           explicit_selected = CASE WHEN $4 THEN TRUE ELSE xhare_user_interests.explicit_selected END,
           short_term_score = $5,
           long_term_score = $6,
           confidence = $7,
           interaction_count = $8,
           negative_score = $9,
           last_interacted_at = NOW(),
           updated_at = NOW()`,
        params.userId,
        topic.id,
        topic.slug,
        Boolean(params.isExplicit && params.delta > 0),
        Math.round(nextShort * 1000) / 1000,
        Math.round(nextLong * 1000) / 1000,
        Math.round(nextConfidence * 1000) / 1000,
        nextInteractions,
        Math.round(nextNegative * 1000) / 1000,
      );
    }

    // Update creator affinity when creatorId is present
    if (params.creatorId && params.creatorId !== params.userId) {
      const curRows = await this.prisma.client.$queryRawUnsafe<any[]>(
        `SELECT * FROM xhare_user_creator_affinity WHERE user_id = $1 AND creator_id = $2`,
        params.userId,
        params.creatorId,
      );
      const cur = curRows[0];
      const prev = cur
        ? this.computeDecayedValue(Number(cur.affinity_score) || 0, new Date(cur.last_interacted_at), 30)
        : 0;
      const marginal = params.delta > 0 ? params.delta / (1 + Math.max(0, prev) / 25) : params.delta;
      const nextScore = Math.max(-30, Math.min(100, prev + marginal));
      await this.prisma.client.$executeRawUnsafe(
        `INSERT INTO xhare_user_creator_affinity (user_id, creator_id, affinity_score, interaction_count, last_interacted_at)
         VALUES ($1, $2, $3, 1, NOW())
         ON CONFLICT (user_id, creator_id) DO UPDATE SET
           affinity_score = $3,
           interaction_count = xhare_user_creator_affinity.interaction_count + 1,
           last_interacted_at = NOW()`,
        params.userId,
        params.creatorId,
        Math.round(nextScore * 1000) / 1000,
      );
    }
  }

  /**
   * Builds the live time-decayed interest profile for ranking candidate content.
   */
  async getLiveProfile(userId?: string, decay: DecayConfig = DEFAULT_RANKING_CONFIG.decay): Promise<UserDiscoveryProfile> {
    await this.schema.ensureSchema();
    const empty: UserDiscoveryProfile = {
      userId: userId || "guest",
      interests: new Map(),
      explicitInterests: new Set(),
      excludedTopics: new Set(),
      creatorAffinities: new Map(),
      preferredLanguages: ["en", "si", "ta"],
      preferredFormats: ["VIDEO", "ARTICLE", "COMMUNITY"],
      personalizationEnabled: true,
      nonPersonalizedMode: false,
      autoplayEnabled: true,
      onboardingCompleted: false,
      onboardingSkipped: false,
    };
    if (!userId) return empty;

    const [prefRows, interestRows, creatorRows] = await Promise.all([
      this.prisma.client.$queryRawUnsafe<any[]>(
        `SELECT * FROM xhare_user_preferences WHERE user_id = $1`,
        userId,
      ),
      this.prisma.client.$queryRawUnsafe<any[]>(
        `SELECT * FROM xhare_user_interests WHERE user_id = $1`,
        userId,
      ),
      this.prisma.client.$queryRawUnsafe<any[]>(
        `SELECT * FROM xhare_user_creator_affinity WHERE user_id = $1 ORDER BY affinity_score DESC LIMIT 100`,
        userId,
      ),
    ]);

    const pref = prefRows[0];
    if (pref) {
      empty.preferredLanguages = Array.isArray(pref.preferred_languages) ? pref.preferred_languages : ["en", "si", "ta"];
      empty.preferredFormats = Array.isArray(pref.preferred_formats) ? pref.preferred_formats : ["VIDEO", "ARTICLE", "COMMUNITY"];
      empty.personalizationEnabled = pref.personalization_enabled !== false;
      empty.nonPersonalizedMode = Boolean(pref.non_personalized_mode);
      empty.autoplayEnabled = pref.autoplay_enabled !== false;
      empty.onboardingCompleted = Boolean(pref.onboarding_completed);
      empty.onboardingSkipped = Boolean(pref.onboarding_skipped);
    }

    if (empty.nonPersonalizedMode || !empty.personalizationEnabled) {
      return empty;
    }

    const rawScores: Array<[string, number]> = [];
    for (const row of interestRows) {
      if (row.explicit_excluded) {
        empty.excludedTopics.add(row.topic_slug);
        continue;
      }
      if (row.explicit_selected) empty.explicitInterests.add(row.topic_slug);

      const st = this.computeDecayedValue(Number(row.short_term_score) || 0, new Date(row.last_interacted_at), decay.shortTermHalfLifeDays);
      const lt = this.computeDecayedValue(Number(row.long_term_score) || 0, new Date(row.last_interacted_at), decay.longTermHalfLifeDays);
      const conf = Number(row.confidence) || 0.35;
      const explicitBonus = row.explicit_selected ? decay.explicitInterestBoost : 0;

      // Blend short-term recency (60%), long-term stability (40%), modulated by confidence + explicit selection
      const combined = (st * 0.6 + lt * 0.4) * (0.4 + 0.6 * conf) + explicitBonus;
      if (combined > 0.25) {
        rawScores.push([row.topic_slug, combined]);
      }
    }

    const maxScore = Math.max(12, ...rawScores.map(([, s]) => s));
    for (const [slug, s] of rawScores) {
      empty.interests.set(slug, Math.min(1, s / maxScore));
    }

    // Propagate dampened interest into closely related topics (e.g. Astronomy -> Space / Physics)
    const topSlugs = rawScores.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([slug]) => slug);
    const related = await this.taxonomy.getRelatedSlugsWithWeights(topSlugs);
    for (const [relSlug, relWeight] of related.entries()) {
      if (empty.excludedTopics.has(relSlug)) continue;
      const existing = empty.interests.get(relSlug) ?? 0;
      const boosted = Math.min(0.75, relWeight * 0.45);
      if (boosted > existing) {
        empty.interests.set(relSlug, boosted);
      }
    }

    for (const cr of creatorRows) {
      const decayed = this.computeDecayedValue(Number(cr.affinity_score) || 0, new Date(cr.last_interacted_at), 30);
      if (decayed > 0.2) {
        empty.creatorAffinities.set(cr.creator_id, Math.min(1, decayed / 25));
      }
    }

    return empty;
  }

  async getPreferencesForUI(userId: string) {
    await this.schema.ensureSchema();
    const [prefRows, interestRows, mutedRows, blockedRows, feedbackRows] = await Promise.all([
      this.prisma.client.$queryRawUnsafe<any[]>(
        `SELECT * FROM xhare_user_preferences WHERE user_id = $1`,
        userId,
      ),
      this.prisma.client.$queryRawUnsafe<any[]>(
        `SELECT ui.*, t.name AS topic_name
         FROM xhare_user_interests ui
         JOIN xhare_topics t ON t.id = ui.topic_id
         WHERE ui.user_id = $1
         ORDER BY ui.explicit_selected DESC, (ui.short_term_score + ui.long_term_score) DESC
         LIMIT 50`,
        userId,
      ),
      this.prisma.client.mute.findMany({
        where: { muterId: userId },
        include: { muted: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
      }),
      this.prisma.client.block.findMany({
        where: { blockerId: userId },
        include: { blocked: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
      }),
      this.prisma.client.$queryRawUnsafe<Array<{ cnt: number }>>(
        `SELECT COUNT(*)::int AS cnt FROM xhare_user_feedback WHERE user_id = $1 AND feedback_type IN ('HIDE_ITEM', 'NOT_INTERESTED_ITEM')`,
        userId,
      ),
    ]);

    const pref = prefRows[0];
    const selectedTopics = interestRows
      .filter((r) => r.explicit_selected && !r.explicit_excluded)
      .map((r) => ({ slug: r.topic_slug, name: r.topic_name }));
    const excludedTopics = interestRows
      .filter((r) => r.explicit_excluded)
      .map((r) => ({ slug: r.topic_slug, name: r.topic_name }));
    const inferredInterests = interestRows
      .filter((r) => !r.explicit_selected && !r.explicit_excluded && (Number(r.short_term_score) + Number(r.long_term_score)) > 1)
      .slice(0, 12)
      .map((r) => ({
        slug: r.topic_slug,
        name: r.topic_name,
        confidence: Math.round((Number(r.confidence) || 0) * 100),
      }));

    return {
      selectedTopicSlugs: selectedTopics.map((t) => t.slug),
      selectedTopics,
      excludedTopicSlugs: excludedTopics.map((t) => t.slug),
      excludedTopics,
      inferredInterests,
      preferredLanguages: Array.isArray(pref?.preferred_languages) ? pref.preferred_languages : ["en", "si", "ta"],
      preferredFormats: Array.isArray(pref?.preferred_formats) ? pref.preferred_formats : ["VIDEO", "ARTICLE", "COMMUNITY"],
      personalizationEnabled: pref?.personalization_enabled !== false,
      nonPersonalizedMode: Boolean(pref?.non_personalized_mode),
      autoplayEnabled: pref?.autoplay_enabled !== false,
      onboardingCompleted: Boolean(pref?.onboarding_completed),
      onboardingSkipped: Boolean(pref?.onboarding_skipped),
      hiddenItemsCount: Number(feedbackRows[0]?.cnt) || 0,
      mutedCreators: mutedRows.map((m) => m.muted),
      blockedCreators: blockedRows.map((b) => b.blocked),
    };
  }

  async updatePreferences(
    userId: string,
    input: {
      selectedTopicSlugs?: string[];
      excludedTopicSlugs?: string[];
      preferredLanguages?: string[];
      preferredFormats?: string[];
      personalizationEnabled?: boolean;
      nonPersonalizedMode?: boolean;
      autoplayEnabled?: boolean;
      onboardingCompleted?: boolean;
      onboardingSkipped?: boolean;
    },
  ) {
    await this.schema.ensureSchema();
    const db = this.prisma.client;

    const existing = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_user_preferences WHERE user_id = $1`,
      userId,
    );
    const cur = existing[0];

    const langs = input.preferredLanguages ?? (Array.isArray(cur?.preferred_languages) ? cur.preferred_languages : ["en", "si", "ta"]);
    const formats = input.preferredFormats ?? (Array.isArray(cur?.preferred_formats) ? cur.preferred_formats : ["VIDEO", "ARTICLE", "COMMUNITY"]);
    const persEnabled = input.personalizationEnabled ?? (cur ? Boolean(cur.personalization_enabled) : true);
    const nonPers = input.nonPersonalizedMode ?? (cur ? Boolean(cur.non_personalized_mode) : false);
    const autoplay = input.autoplayEnabled ?? (cur ? Boolean(cur.autoplay_enabled) : true);
    const onboardDone = input.onboardingCompleted ?? (cur ? Boolean(cur.onboarding_completed) : false);
    const onboardSkip = input.onboardingSkipped ?? (cur ? Boolean(cur.onboarding_skipped) : false);

    await db.$executeRawUnsafe(
      `INSERT INTO xhare_user_preferences
       (user_id, preferred_languages, preferred_formats, personalization_enabled, non_personalized_mode, autoplay_enabled, onboarding_completed, onboarding_skipped, updated_at)
       VALUES ($1, $2::jsonb, $3::jsonb, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         preferred_languages = EXCLUDED.preferred_languages,
         preferred_formats = EXCLUDED.preferred_formats,
         personalization_enabled = EXCLUDED.personalization_enabled,
         non_personalized_mode = EXCLUDED.non_personalized_mode,
         autoplay_enabled = EXCLUDED.autoplay_enabled,
         onboarding_completed = EXCLUDED.onboarding_completed,
         onboarding_skipped = EXCLUDED.onboarding_skipped,
         updated_at = NOW()`,
      userId,
      JSON.stringify(langs),
      JSON.stringify(formats),
      persEnabled,
      nonPers,
      autoplay,
      onboardDone,
      onboardSkip,
    );

    const { flat } = await this.taxonomy.getAllTopics(false);
    const slugToTopic = new Map(flat.map((t) => [t.slug, t]));

    if (Array.isArray(input.selectedTopicSlugs)) {
      // Clear previous explicit_selected flags and apply new set
      await db.$executeRawUnsafe(
        `UPDATE xhare_user_interests SET explicit_selected = FALSE, updated_at = NOW() WHERE user_id = $1`,
        userId,
      );
      for (const slug of Array.from(new Set(input.selectedTopicSlugs))) {
        const topic = slugToTopic.get(slug);
        if (!topic) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO xhare_user_interests
           (user_id, topic_id, topic_slug, explicit_selected, explicit_excluded, short_term_score, long_term_score, confidence, interaction_count, last_interacted_at, updated_at)
           VALUES ($1, $2, $3, TRUE, FALSE, 10, 10, 0.9, 1, NOW(), NOW())
           ON CONFLICT (user_id, topic_id) DO UPDATE SET
             explicit_selected = TRUE,
             explicit_excluded = FALSE,
             short_term_score = GREATEST(xhare_user_interests.short_term_score, 10),
             long_term_score = GREATEST(xhare_user_interests.long_term_score, 10),
             confidence = GREATEST(xhare_user_interests.confidence, 0.9),
             updated_at = NOW()`,
          userId,
          topic.id,
          topic.slug,
        );
      }
    }

    if (Array.isArray(input.excludedTopicSlugs)) {
      await db.$executeRawUnsafe(
        `UPDATE xhare_user_interests SET explicit_excluded = FALSE, updated_at = NOW() WHERE user_id = $1`,
        userId,
      );
      for (const slug of Array.from(new Set(input.excludedTopicSlugs))) {
        const topic = slugToTopic.get(slug);
        if (!topic) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO xhare_user_interests
           (user_id, topic_id, topic_slug, explicit_selected, explicit_excluded, short_term_score, long_term_score, negative_score, updated_at)
           VALUES ($1, $2, $3, FALSE, TRUE, 0, 0, 15, NOW())
           ON CONFLICT (user_id, topic_id) DO UPDATE SET
             explicit_selected = FALSE,
             explicit_excluded = TRUE,
             short_term_score = 0,
             long_term_score = 0,
             updated_at = NOW()`,
          userId,
          topic.id,
          topic.slug,
        );
      }
    }

    return this.getPreferencesForUI(userId);
  }

  /**
   * Records explicit user feedback (`Not Interested`, `Hide`, `Mute`, `Block`, `Report`)
   * with immediate effect on recommendations and feed eligibility.
   */
  async recordFeedback(
    userId: string,
    input: {
      feedbackType: "NOT_INTERESTED_ITEM" | "NOT_INTERESTED_TOPIC" | "HIDE_ITEM" | "MUTE_CREATOR" | "BLOCK_CREATOR" | "REPORT";
      contentKey?: string;
      topicSlug?: string;
      targetCreatorId?: string;
      reason?: string;
    },
  ) {
    await this.schema.ensureSchema();
    const db = this.prisma.client;
    const id = `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    await db.$executeRawUnsafe(
      `INSERT INTO xhare_user_feedback (id, user_id, feedback_type, content_key, topic_slug, target_creator_id, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      id,
      userId,
      input.feedbackType,
      input.contentKey || null,
      input.topicSlug || null,
      input.targetCreatorId || null,
      input.reason || null,
    );

    // Apply authoritative social graph side-effects for Mute / Block
    if (input.feedbackType === "MUTE_CREATOR" && input.targetCreatorId && input.targetCreatorId !== userId) {
      await db.mute
        .upsert({
          where: { muterId_mutedId: { muterId: userId, mutedId: input.targetCreatorId } },
          create: { muterId: userId, mutedId: input.targetCreatorId },
          update: {},
        })
        .catch(() => {});
    }

    if (input.feedbackType === "BLOCK_CREATOR" && input.targetCreatorId && input.targetCreatorId !== userId) {
      await db.block
        .upsert({
          where: { blockerId_blockedId: { blockerId: userId, blockedId: input.targetCreatorId } },
          create: { blockerId: userId, blockedId: input.targetCreatorId, reason: input.reason || "Blocked via discovery menu" },
          update: {},
        })
        .catch(() => {});
    }

    // Apply negative topic signal for NOT_INTERESTED_ITEM or NOT_INTERESTED_TOPIC
    if (input.feedbackType === "NOT_INTERESTED_TOPIC" && input.topicSlug) {
      const { flat } = await this.taxonomy.getAllTopics(false);
      const t = flat.find((x) => x.slug === input.topicSlug);
      if (t) {
        await db.$executeRawUnsafe(
          `INSERT INTO xhare_user_interests
           (user_id, topic_id, topic_slug, explicit_selected, explicit_excluded, short_term_score, long_term_score, negative_score, updated_at)
           VALUES ($1, $2, $3, FALSE, TRUE, -12, -10, 12, NOW())
           ON CONFLICT (user_id, topic_id) DO UPDATE SET
             explicit_selected = FALSE,
             explicit_excluded = TRUE,
             short_term_score = LEAST(xhare_user_interests.short_term_score, -10),
             negative_score = xhare_user_interests.negative_score + 12,
             updated_at = NOW()`,
          userId,
          t.id,
          t.slug,
        );
      }
    } else if (input.feedbackType === "NOT_INTERESTED_ITEM" && input.contentKey) {
      const contentTopics = await db.$queryRawUnsafe<Array<{ topic_slug: string }>>(
        `SELECT topic_slug FROM xhare_content_topics WHERE content_key = $1`,
        input.contentKey,
      );
      if (contentTopics.length > 0) {
        await this.applySignal({
          userId,
          topicSlugs: contentTopics.map((x) => x.topic_slug),
          creatorId: input.targetCreatorId,
          delta: -4.5,
        });
      }
    }

    // Route REPORT to authoritative reports table (never counted as positive engagement!)
    if (input.feedbackType === "REPORT" && input.contentKey) {
      const [targetType, targetId] = input.contentKey.split(":");
      await db.report
        .create({
          data: {
            targetType: targetType || "post",
            targetId: targetId || input.contentKey,
            category: "OTHER",
            reason: input.reason || "Reported from XHARE feed",
            reportedById: userId,
          },
        })
        .catch(() => {});
    }

    return { ok: true, id, feedbackType: input.feedbackType };
  }

  /**
   * Actually clears derived recommendation profile data (interests, creator affinity, exposure history,
   * and non-block/mute item dismissals) while respecting safety blocks/mutes, returning the user
   * cleanly to a cold-start discovery state.
   */
  async resetPersonalization(userId: string) {
    await this.schema.ensureSchema();
    const db = this.prisma.client;

    await Promise.all([
      db.$executeRawUnsafe(`DELETE FROM xhare_user_interests WHERE user_id = $1`, userId),
      db.$executeRawUnsafe(`DELETE FROM xhare_user_creator_affinity WHERE user_id = $1`, userId),
      db.$executeRawUnsafe(`DELETE FROM xhare_user_exposure WHERE user_id = $1`, userId),
      db.$executeRawUnsafe(
        `DELETE FROM xhare_user_feedback WHERE user_id = $1 AND feedback_type IN ('NOT_INTERESTED_ITEM', 'NOT_INTERESTED_TOPIC', 'HIDE_ITEM')`,
        userId,
      ),
      db.$executeRawUnsafe(
        `INSERT INTO xhare_user_preferences (user_id, onboarding_completed, onboarding_skipped, reset_at, updated_at)
         VALUES ($1, FALSE, FALSE, NOW(), NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           onboarding_completed = FALSE,
           onboarding_skipped = FALSE,
           reset_at = NOW(),
           updated_at = NOW()`,
        userId,
      ),
    ]);

    return { ok: true, resetAt: new Date().toISOString() };
  }
}
