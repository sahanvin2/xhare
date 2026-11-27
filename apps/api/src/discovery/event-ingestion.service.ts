import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { DiscoverySchemaService } from "./discovery-schema.service";
import {
  ALLOWED_EVENT_TYPES,
  eventBatchSchema,
  SIGNAL_WEIGHTS,
} from "./discovery.types";
import { TaxonomyService } from "./taxonomy.service";
import { UserInterestService } from "./user-interest.service";

/**
 * Duration-bucket normalized video watch quality score in [0..1].
 * Watching 25 min of a 90 min film scores high meaningful engagement without
 * letting ultra-long sessions dominate or requiring 100% completion.
 */
export function computeNormalizedVideoWatchQuality(
  activeWatchMs: number,
  durationMs: number,
  progress?: number,
): number {
  const safeWatch = Math.max(0, Math.min(activeWatchMs, 7_200_000));
  if (safeWatch < 2500) return 0; // Too brief to be meaningful

  const safeDuration = Math.max(durationMs || 0, 5000);
  const effectiveCompletion = Math.min(1, safeWatch / safeDuration);
  // Guard against seek-to-end fraud: never allow client progress alone to exceed activeWatch/duration
  const boundedProgress =
    typeof progress === "number" ? Math.min(progress, effectiveCompletion + 0.15) : effectiveCompletion;

  // Duration bucketed absolute watch threshold with logarithmic diminishing returns
  let absComponent = 0;
  if (safeDuration < 20_000) {
    // Very short clip (<20s): needs solid completion
    absComponent = Math.min(1, safeWatch / 12_000);
    return Math.round((0.35 * absComponent + 0.65 * boundedProgress) * 1000) / 1000;
  }
  if (safeDuration < 120_000) {
    // Short video (20s - 2m)
    absComponent = Math.min(1, Math.log1p(safeWatch / 1000) / Math.log1p(60));
    return Math.round((0.45 * absComponent + 0.55 * boundedProgress) * 1000) / 1000;
  }
  if (safeDuration < 900_000) {
    // Medium video (2m - 15m)
    absComponent = Math.min(1, Math.log1p(safeWatch / 1000) / Math.log1p(240));
    return Math.round((0.6 * absComponent + 0.4 * boundedProgress) * 1000) / 1000;
  }
  // Long-form / cinema (>= 15m): 10-25 min active watch is strong positive evidence
  absComponent = Math.min(1, Math.log1p(safeWatch / 1000) / Math.log1p(900));
  return Math.round((0.75 * absComponent + 0.25 * Math.min(1, boundedProgress * 1.8)) * 1000) / 1000;
}

/**
 * Length-normalized article reading quality score in [0..1].
 * Prevents long articles from automatically outscoring concise high-value guides,
 * and requires active reading time (never background tabs).
 */
export function computeNormalizedArticleReadQuality(
  activeReadMs: number,
  scrollDepth: number,
  wordCount: number,
): number {
  const safeReadSec = Math.max(0, Math.min(activeReadMs / 1000, 1800));
  if (safeReadSec < 4) return 0;
  const safeDepth = Math.max(0, Math.min(1, scrollDepth || 0));
  // Expected active reading seconds (~3.5 words/sec, bounded 12s..240s)
  const expectedSec = Math.max(12, Math.min(240, (wordCount || 120) / 3.5));
  const timeRatio = Math.min(1, Math.log1p(safeReadSec) / Math.log1p(expectedSec));
  return Math.round((0.6 * timeRatio + 0.4 * safeDepth) * 1000) / 1000;
}

@Injectable()
export class EventIngestionService {
  private readonly logger = new Logger(EventIngestionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly schema: DiscoverySchemaService,
    private readonly interests: UserInterestService,
    private readonly taxonomy: TaxonomyService,
  ) {}

  /**
   * Validates, deduplicates, stores, and processes a bounded batch of frontend discovery events.
   * Never trusts arbitrary client durations or treats playback errors as negative interest signals.
   */
  async ingestBatch(viewerId: string | undefined, rawBody: unknown) {
    await this.schema.ensureSchema();
    const parsed = eventBatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException("Invalid recommendation event batch payload.");
    }

    const db = this.prisma.client;
    let accepted = 0;
    let duplicates = 0;
    let rejected = 0;

    for (const ev of parsed.data.events) {
      const eventType = ev.eventType.toUpperCase();
      if (!ALLOWED_EVENT_TYPES.has(eventType)) {
        rejected++;
        continue;
      }

      const idempotencyKey =
        ev.idempotencyKey ||
        `${viewerId || ev.anonSessionId || "anon"}:${eventType}:${ev.contentKey || ev.sourceId || "none"}:${ev.requestId || ""}:${Math.floor(Date.now() / 5000)}`;

      // Clamp client timestamp within +/- 24h to prevent forged timestamps
      let eventDate = new Date();
      if (ev.eventTs) {
        const d = new Date(ev.eventTs);
        if (!Number.isNaN(d.getTime()) && Math.abs(Date.now() - d.getTime()) < 86_400_000) {
          eventDate = d;
        }
      }

      const contentKey =
        ev.contentKey ||
        (ev.sourceId && ev.contentType
          ? `${ev.contentType.toLowerCase().includes("video") && ev.contentType !== "VIDEO_POST" ? "video" : "post"}:${ev.sourceId}`
          : null);

      const id = `rev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

      // Bound metadata size to prevent abuse
      const safeMeta = ev.metadata ? JSON.parse(JSON.stringify(ev.metadata).slice(0, 1500)) : {};

      const inserted = await db
        .$queryRawUnsafe<Array<{ id: string }>>(
          `INSERT INTO xhare_recommendation_events (
            id, idempotency_key, schema_version, event_type, user_id, anon_session_id, session_id,
            content_key, content_type, source_id, creator_id, community_id, surface,
            request_id, feed_position, config_version, duration_ms, progress, metadata, event_ts, processed
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            $8, $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18, $19::jsonb, $20, TRUE
          )
          ON CONFLICT (idempotency_key) DO NOTHING
          RETURNING id`,
          id,
          idempotencyKey,
          ev.schemaVersion ?? 1,
          eventType,
          viewerId || null,
          ev.anonSessionId || null,
          ev.sessionId || null,
          contentKey,
          ev.contentType || null,
          ev.sourceId || null,
          ev.creatorId || null,
          ev.communityId || null,
          ev.surface || "for_you",
          ev.requestId || null,
          ev.feedPosition ?? null,
          ev.configVersion ?? 1,
          ev.durationMs ?? null,
          ev.progress ?? null,
          JSON.stringify(safeMeta),
          eventDate,
        )
        .catch(() => [] as Array<{ id: string }>);

      if (inserted.length === 0) {
        duplicates++;
        continue;
      }
      accepted++;

      // Process real-time derived signals asynchronously without failing the batch
      void this.processEventSignal({
        userId: viewerId,
        eventType,
        contentKey,
        creatorId: ev.creatorId,
        durationMs: ev.durationMs,
        progress: ev.progress,
        metadata: safeMeta,
      }).catch((err) => this.logger.debug(`Event signal processing warning: ${err?.message}`));
    }

    return { ok: true, accepted, duplicates, rejected };
  }

  private async processEventSignal(params: {
    userId?: string;
    eventType: string;
    contentKey: string | null;
    creatorId?: string;
    durationMs?: number;
    progress?: number;
    metadata: Record<string, unknown>;
  }) {
    const db = this.prisma.client;
    const { userId, eventType, contentKey } = params;

    // 1. Update aggregate impression & meaningful view/read counters on discovery index
    if (contentKey) {
      if (
        eventType === "CONTENT_IMPRESSION" ||
        eventType === "CONTENT_SHOWN" ||
        eventType === "VIDEO_IMPRESSION" ||
        eventType === "ARTICLE_IMPRESSION"
      ) {
        await db.$executeRawUnsafe(
          `UPDATE xhare_content_discovery SET impression_count = impression_count + 1 WHERE content_key = $1`,
          contentKey,
        );
        if (userId) {
          await db.$executeRawUnsafe(
            `INSERT INTO xhare_user_exposure (user_id, content_key, impression_count, consumed, last_shown_at)
             VALUES ($1, $2, 1, FALSE, NOW())
             ON CONFLICT (user_id, content_key) DO UPDATE SET
               impression_count = xhare_user_exposure.impression_count + 1,
               last_shown_at = NOW()`,
            userId,
            contentKey,
          );
        }
        return;
      }

      if (
        eventType === "MEANINGFUL_VIDEO_WATCH" ||
        eventType === "VIDEO_COMPLETED" ||
        eventType === "VIDEO_REPLAYED" ||
        eventType === "MEANINGFUL_ARTICLE_READ"
      ) {
        // Real-time watch-time / read-time quality boost for BOTH signed-in & guest viewers
        const cdRow = await db
          .$queryRawUnsafe<Array<{ duration_ms: number; word_count: number }>>(
            `SELECT duration_ms, word_count FROM xhare_content_discovery WHERE content_key = $1`,
            contentKey,
          )
          .catch(() => [] as Array<{ duration_ms: number; word_count: number }>);
        const durMs = Number(cdRow[0]?.duration_ms) || 0;
        const wc = Number(cdRow[0]?.word_count) || 120;
        const qualityBoost =
          eventType === "MEANINGFUL_ARTICLE_READ"
            ? computeNormalizedArticleReadQuality(params.durationMs || 0, params.progress || 0, wc) * 0.06
            : eventType === "VIDEO_REPLAYED"
              ? 0.07
              : computeNormalizedVideoWatchQuality(params.durationMs || 0, durMs, params.progress) *
                (eventType === "VIDEO_COMPLETED" ? 0.08 : 0.05);

        await db.$executeRawUnsafe(
          `UPDATE xhare_content_discovery
           SET meaningful_view_count = meaningful_view_count + 1,
               engagement_score = LEAST(1.0, engagement_score + $2),
               trend_score = LEAST(1.0, trend_score + $3)
           WHERE content_key = $1`,
          contentKey,
          Math.max(0.005, qualityBoost),
          Math.max(0.004, qualityBoost * 0.8),
        );
        if (userId) {
          await db.$executeRawUnsafe(
            `INSERT INTO xhare_user_exposure (user_id, content_key, impression_count, consumed, last_shown_at)
             VALUES ($1, $2, 1, TRUE, NOW())
             ON CONFLICT (user_id, content_key) DO UPDATE SET consumed = TRUE, last_shown_at = NOW()`,
            userId,
            contentKey,
          );
        }
      } else if (
        eventType === "VIDEO_SKIPPED" &&
        params.metadata?.playbackStarted === true &&
        (params.durationMs || 0) < 3000
      ) {
        // Genuine fast-skip bounce (<3s after playback started): gently lower engagement score
        await db.$executeRawUnsafe(
          `UPDATE xhare_content_discovery
           SET engagement_score = GREATEST(0.05, engagement_score - 0.015)
           WHERE content_key = $1`,
          contentKey,
        );
      } else if (
        eventType === "VIDEO_LIKED" ||
        eventType === "ARTICLE_LIKED" ||
        eventType === "VIDEO_SAVED" ||
        eventType === "ARTICLE_SAVED" ||
        eventType === "VIDEO_SHARED" ||
        eventType === "ARTICLE_SHARED"
      ) {
        const boost = eventType.includes("SHARED") ? 0.055 : eventType.includes("SAVED") ? 0.05 : 0.035;
        await db.$executeRawUnsafe(
          `UPDATE xhare_content_discovery
           SET engagement_score = LEAST(1.0, engagement_score + $2),
               trend_score = LEAST(1.0, trend_score + $3)
           WHERE content_key = $1`,
          contentKey,
          boost,
          boost * 0.9,
        );
      }
    }

    if (!userId) return;

    // Playback errors and buffering NEVER generate negative interest signals!
    if (eventType === "VIDEO_PLAYBACK_FAILED" || eventType === "VIDEO_BUFFERING") {
      return;
    }

    // Resolve topics & metadata for the content item
    let topicSlugs: string[] = [];
    let creatorId = params.creatorId || null;
    let contentDurationMs = 0;
    let contentWordCount = 120;

    if (contentKey) {
      const cdRows = await db.$queryRawUnsafe<any[]>(
        `SELECT creator_id, topic_slugs, duration_ms, word_count FROM xhare_content_discovery WHERE content_key = $1`,
        contentKey,
      );
      if (cdRows[0]) {
        creatorId = creatorId || cdRows[0].creator_id;
        topicSlugs = Array.isArray(cdRows[0].topic_slugs) ? cdRows[0].topic_slugs : [];
        contentDurationMs = Number(cdRows[0].duration_ms) || 0;
        contentWordCount = Number(cdRows[0].word_count) || 120;
      }
    }

    // Handle explicit search-topic or topic-selected interaction without retaining raw personal queries
    if (eventType === "SEARCH_TOPIC_INTERACTION" || eventType === "TOPIC_SELECTED") {
      const candidateTopic = String(params.metadata?.topicSlug || params.metadata?.topic || "").trim();
      if (candidateTopic) {
        const resolved = await this.taxonomy.resolveSlug(candidateTopic);
        if (resolved) topicSlugs = [resolved.slug];
      }
    }

    if (topicSlugs.length === 0 && !creatorId) return;

    // Determine calibrated signal delta
    let delta = 0;
    switch (eventType) {
      case "EXPLICIT_INTEREST_SELECTED":
        delta = SIGNAL_WEIGHTS.EXPLICIT_INTEREST_SELECTED;
        break;
      case "CREATOR_FOLLOWED":
        delta = SIGNAL_WEIGHTS.CREATOR_FOLLOWED;
        break;
      case "CREATOR_UNFOLLOWED":
        delta = SIGNAL_WEIGHTS.CREATOR_UNFOLLOWED;
        break;
      case "VIDEO_SAVED":
      case "ARTICLE_SAVED":
        delta = SIGNAL_WEIGHTS.CONTENT_SAVED;
        break;
      case "VIDEO_SHARED":
      case "ARTICLE_SHARED":
        delta = SIGNAL_WEIGHTS.CONTENT_SHARED;
        break;
      case "VIDEO_LIKED":
      case "ARTICLE_LIKED":
        delta = SIGNAL_WEIGHTS.CONTENT_LIKED;
        break;
      case "MEANINGFUL_VIDEO_WATCH":
      case "VIDEO_COMPLETED": {
        const q = computeNormalizedVideoWatchQuality(
          params.durationMs || 0,
          contentDurationMs,
          params.progress,
        );
        delta = Math.round(q * SIGNAL_WEIGHTS.MEANINGFUL_VIDEO_WATCH * 100) / 100;
        break;
      }
      case "MEANINGFUL_ARTICLE_READ":
      case "ARTICLE_SCROLL_DEPTH": {
        const q = computeNormalizedArticleReadQuality(
          params.durationMs || 0,
          params.progress || 0,
          contentWordCount,
        );
        delta = Math.round(q * SIGNAL_WEIGHTS.MEANINGFUL_ARTICLE_READ * 100) / 100;
        break;
      }
      case "VIDEO_REPLAYED":
        delta = SIGNAL_WEIGHTS.VIDEO_REPLAYED;
        break;
      case "RELATED_CONTENT_OPENED":
      case "ARTICLE_OPENED":
        delta = SIGNAL_WEIGHTS.RELATED_CONTENT_OPENED * (eventType === "ARTICLE_OPENED" ? 0.5 : 1);
        break;
      case "CREATOR_PROFILE_VISITED":
        delta = SIGNAL_WEIGHTS.CREATOR_PROFILE_VISITED;
        break;
      case "SEARCH_TOPIC_INTERACTION":
      case "TOPIC_SELECTED":
        delta = SIGNAL_WEIGHTS.SEARCH_TOPIC_INTERACTION;
        break;
      case "COMMUNITY_JOINED":
        delta = SIGNAL_WEIGHTS.COMMUNITY_JOINED;
        break;
      case "COMMUNITY_POST_ENGAGED":
        delta = SIGNAL_WEIGHTS.COMMUNITY_POST_ENGAGED;
        break;
      case "COMMENT_SUBMITTED":
      case "VIDEO_COMMENTED":
      case "REPLY_SUBMITTED":
        delta = SIGNAL_WEIGHTS.COMMENT_SUBMITTED;
        break;
      case "VIDEO_SKIPPED":
        // Only penalize quick skips AFTER playback genuinely started without error
        if (params.metadata?.playbackStarted === true && (params.durationMs || 0) < 3000) {
          delta = SIGNAL_WEIGHTS.VIDEO_QUICK_SKIP;
        }
        break;
      case "CONTENT_DISMISSED":
        delta = SIGNAL_WEIGHTS.CONTENT_DISMISSED;
        break;
      default:
        delta = 0;
    }

    if (delta !== 0) {
      await this.interests.applySignal({
        userId,
        topicSlugs,
        creatorId,
        delta,
        isExplicit: eventType === "EXPLICIT_INTEREST_SELECTED",
      });
    }
  }
}
