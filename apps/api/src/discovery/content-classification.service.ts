import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { DiscoverySchemaService } from "./discovery-schema.service";
import { detectLanguage, type DiscoveryContentType } from "./discovery.types";
import { TaxonomyService } from "./taxonomy.service";

export interface ClassifiedTopic {
  topicId: string;
  slug: string;
  weight: number;
  source: "CREATOR" | "AUTO" | "MOD";
}

/**
 * Lightweight, zero-LLM-cost multi-topic content classifier and unified discovery indexer.
 * Syncs authoritative Video & Post records into `xhare_content_discovery` and `xhare_content_topics`
 * without duplicating heavy binary media or full article bodies unnecessarily.
 */
@Injectable()
export class ContentClassificationService implements OnModuleInit {
  private readonly logger = new Logger(ContentClassificationService.name);
  private readonly CLASSIFICATION_VERSION = 1;

  constructor(
    private readonly prisma: PrismaService,
    private readonly schema: DiscoverySchemaService,
    private readonly taxonomy: TaxonomyService,
  ) {}

  async onModuleInit() {
    // Non-blocking background sync so API boots fast while ensuring all existing videos & posts are indexed
    setTimeout(() => {
      void this.syncAllContent().catch((err) =>
        this.logger.warn(`Background discovery sync skipped: ${err?.message || err}`),
      );
    }, 2500);
  }

  /**
   * Classifies any content item into 1..6 weighted topics using:
   * - Creator-selected topic slugs & category name (highest confidence)
   * - Creator tags / hashtags
   * - Normalized title, excerpt & body keyword matching against taxonomy aliases
   * - Parent domain roll-up & related topic propagation (capped)
   */
  async classifyTextAndMetadata(input: {
    title?: string | null;
    excerpt?: string | null;
    body?: string | null;
    category?: string | null;
    creatorTopicSlugs?: string[];
    tags?: string[];
    durationMs?: number;
  }): Promise<{
    topics: ClassifiedTopic[];
    primaryTopicSlug: string;
    language: "en" | "si" | "ta";
    confidence: number;
    normalizedTags: string[];
  }> {
    const { flat, aliasToSlug } = await this.taxonomy.getAllTopics(false);
    const bySlug = new Map(flat.map((t) => [t.slug, t]));
    const byId = new Map(flat.map((t) => [t.id, t]));
    const scores = new Map<string, { weight: number; source: "CREATOR" | "AUTO" | "MOD" }>();

    const addScore = (slug: string, delta: number, source: "CREATOR" | "AUTO" | "MOD") => {
      if (!bySlug.has(slug)) return;
      const prev = scores.get(slug);
      const nextWeight = Math.min(1.0, (prev?.weight ?? 0) + delta);
      const nextSource = prev?.source === "CREATOR" || source === "CREATOR" ? "CREATOR" : source;
      scores.set(slug, { weight: nextWeight, source: nextSource });
    };

    // 1. Creator-selected topic slugs
    for (const rawSlug of input.creatorTopicSlugs || []) {
      const clean = rawSlug.trim().toLowerCase();
      const canonical = aliasToSlug[clean];
      if (canonical) addScore(canonical, 0.95, "CREATOR");
    }

    // 2. Creator-selected legacy/primary category
    if (input.category) {
      const cleanCat = input.category.trim().toLowerCase();
      const canonical = aliasToSlug[cleanCat];
      if (canonical) addScore(canonical, 0.85, "CREATOR");
    }

    // 3. Normalized tags / hashtags
    const normalizedTags = Array.from(
      new Set(
        (input.tags || [])
          .map((t) => String(t).trim().replace(/^#/, "").toLowerCase())
          .filter((t) => t.length >= 2 && t.length <= 48),
      ),
    ).slice(0, 20);

    for (const tag of normalizedTags) {
      const canonical = aliasToSlug[tag] || aliasToSlug[tag.replace(/[-_]/g, " ")];
      if (canonical) addScore(canonical, 0.72, "CREATOR");
    }

    // 4. Title + excerpt + body keyword matching against taxonomy aliases
    const titleLower = (input.title || "").toLowerCase();
    const bodyLower = `${input.excerpt || ""} ${(input.body || "").slice(0, 3500)}`.toLowerCase();
    const combinedLower = `${titleLower} ${bodyLower} ${normalizedTags.join(" ")}`;

    for (const [alias, slug] of Object.entries(aliasToSlug)) {
      if (alias.length < 3) continue;
      // Fast substring pre-check before word-boundary regex
      if (!combinedLower.includes(alias)) continue;
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i");
      if (re.test(titleLower)) {
        addScore(slug, 0.68, "AUTO");
      } else if (re.test(bodyLower) || re.test(normalizedTags.join(" "))) {
        addScore(slug, 0.42, "AUTO");
      }
    }

    // Long cinema heuristic if still unclassified
    if (scores.size === 0 && (input.durationMs ?? 0) >= 600_000) {
      addScore("cinema", 0.55, "AUTO");
    }

    // Roll up matched child topics into parent domain with dampened weight
    const initialEntries = Array.from(scores.entries());
    for (const [slug, meta] of initialEntries) {
      const topic = bySlug.get(slug);
      if (topic?.parentId) {
        const parent = byId.get(topic.parentId);
        if (parent) {
          addScore(parent.slug, meta.weight * 0.55, meta.source);
        }
      }
    }

    // Sort top 6 topics
    const ranked = Array.from(scores.entries())
      .map(([slug, meta]) => {
        const t = bySlug.get(slug)!;
        return {
          topicId: t.id,
          slug: t.slug,
          weight: Math.round(meta.weight * 1000) / 1000,
          source: meta.source,
        };
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 6);

    // Safe general fallback so every eligible item has at least 1 topic
    if (ranked.length === 0) {
      const fallback = bySlug.get("lifestyle") || flat[0];
      if (fallback) {
        ranked.push({ topicId: fallback.id, slug: fallback.slug, weight: 0.35, source: "AUTO" });
      }
    }

    const primaryTopicSlug = ranked[0]?.slug || "lifestyle";
    const confidence = Math.min(0.98, Math.max(0.3, ranked[0]?.weight ?? 0.35));
    const language = detectLanguage(`${input.title || ""} ${input.excerpt || ""} ${(input.body || "").slice(0, 500)}`);

    return {
      topics: ranked,
      primaryTopicSlug,
      language,
      confidence,
      normalizedTags,
    };
  }

  /**
   * Computes smoothed engagement & trending velocity scores (NOT raw all-time views).
   */
  private computeScores(params: {
    views: number;
    likes: number;
    comments: number;
    saves: number;
    shares: number;
    publishedAt: Date;
    hasThumb: boolean;
    titleLen: number;
    bodyLen: number;
    durationMs: number;
  }) {
    const ageHours = Math.max(0.5, (Date.now() - params.publishedAt.getTime()) / 3_600_000);
    // Freshness decay: ~1.0 when brand new, ~0.5 at 72h, ~0.18 at 14 days
    const freshnessScore = Math.round((1 / Math.pow(1 + ageHours / 72, 0.85)) * 1000) / 1000;

    // Bayesian smoothed engagement quality (avoids 1-view/1-like 100% spike)
    const priorImpressions = 15;
    const weightedEng =
      params.saves * 3.0 +
      params.shares * 2.5 +
      params.likes * 1.5 +
      Math.min(params.comments, 50) * 0.8;
    const rawRate = (weightedEng + 1.5) / (Math.max(params.views, 0) + priorImpressions);
    const engagementScore = Math.round(Math.min(1, rawRate / 0.45) * 1000) / 1000;

    // Content completeness / quality heuristic
    let quality = 0.5;
    if (params.hasThumb) quality += 0.15;
    if (params.titleLen >= 8) quality += 0.12;
    if (params.bodyLen >= 60 || params.durationMs >= 10_000) quality += 0.13;
    if (params.saves > 0) quality += Math.min(0.1, params.saves * 0.02);
    const qualityScore = Math.round(Math.min(1, quality) * 1000) / 1000;

    // Trending velocity: recency-weighted smoothed engagement
    const velocity = (weightedEng + Math.log1p(Math.max(0, params.views)) * 0.6) / Math.pow(ageHours + 6, 1.15);
    const trendScore = Math.round(Math.min(1, velocity / 1.5) * 1000) / 1000;

    return { freshnessScore, engagementScore, qualityScore, trendScore };
  }

  /**
   * Indexes or refreshes a single Video into the unified discovery table.
   */
  async indexVideo(videoId: string) {
    await this.schema.ensureSchema();
    const v = await this.prisma.client.video.findUnique({
      where: { id: videoId },
      include: {
        category: true,
        stats: true,
        assets: { select: { type: true, url: true, key: true } },
        hashtags: { include: { hashtag: true } },
      },
    });
    const contentKey = `video:${videoId}`;
    if (!v) {
      await this.markDeleted(contentKey);
      return;
    }

    const tags = (v.hashtags || []).map((h) => h.hashtag?.name).filter((x): x is string => Boolean(x));
    const seoKeywords = Array.isArray(v.seoKeywords) ? v.seoKeywords.map(String) : [];
    const allTags = [...tags, ...seoKeywords];

    const classification = await this.classifyTextAndMetadata({
      title: v.seoTitle || v.title || v.caption?.slice(0, 80),
      excerpt: v.seoDescription || v.caption,
      body: v.caption,
      category: v.category?.name || null,
      tags: allTags,
      durationMs: v.durationMs,
    });

    const hasHls = v.assets.some((a) => a.type === "hls");
    const hasReadyHls = v.assets.some((a) => a.type.startsWith("hls_"));
    const mediaAvailable = !hasHls || hasReadyHls || Boolean(v.hlsKey);
    const eligible =
      v.status === "PUBLISHED" &&
      v.visibility === "PUBLIC" &&
      !v.deletedAt &&
      mediaAvailable;

    const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");
    let thumbUrl: string | null = null;
    if (v.thumbKey) {
      thumbUrl = v.thumbKey.startsWith("http") || v.thumbKey.startsWith("/")
        ? v.thumbKey
        : `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(v.thumbKey)}`;
    } else if (v.hlsKey && /playlist\.m3u8$/i.test(v.hlsKey)) {
      thumbUrl = v.hlsKey.replace(/\/playlist\.m3u8$/i, "/thumbnail.jpg");
    }

    const publishedAt = v.publishedAt || v.createdAt;
    const scores = this.computeScores({
      views: v.stats?.viewCount ?? 0,
      likes: v.stats?.likeCount ?? 0,
      comments: v.stats?.commentCount ?? 0,
      saves: v.stats?.saveCount ?? 0,
      shares: v.stats?.shareCount ?? 0,
      publishedAt,
      hasThumb: Boolean(thumbUrl),
      titleLen: (v.title || v.caption || "").length,
      bodyLen: (v.caption || "").length,
      durationMs: v.durationMs,
    });

    const contentType: DiscoveryContentType = v.kind === "LONG" || v.durationMs >= 60_000 ? "LONG_VIDEO" : "SHORT_VIDEO";
    const title = v.seoTitle || v.title || v.caption?.slice(0, 80) || "Untitled Video";
    const excerpt = (v.seoDescription || v.caption || "").slice(0, 280);
    const searchableText = `${title} ${excerpt} ${allTags.join(" ")}`.slice(0, 2000);

    await this.upsertDiscoveryRecord({
      contentKey,
      contentType,
      sourceId: v.id,
      creatorId: v.authorId,
      communityId: null,
      isPrivateCommunity: false,
      title,
      excerpt,
      searchableText,
      language: classification.language,
      primaryTopicSlug: classification.primaryTopicSlug,
      topics: classification.topics,
      normalizedTags: classification.normalizedTags,
      publishedAt,
      visibility: v.visibility,
      moderationStatus: v.status === "PUBLISHED" ? "APPROVED" : v.status,
      rightsEligible: v.status !== "RESTRICTED" && v.status !== "REMOVED",
      isArchived: v.status === "DRAFT",
      isDeleted: Boolean(v.deletedAt) || v.status === "REMOVED",
      durationMs: v.durationMs,
      wordCount: 0,
      thumbUrl,
      mediaAvailable,
      ...scores,
      views: v.stats?.viewCount ?? 0,
      likes: v.stats?.likeCount ?? 0,
      comments: v.stats?.commentCount ?? 0,
      saves: v.stats?.saveCount ?? 0,
      shares: v.stats?.shareCount ?? 0,
      confidence: classification.confidence,
      eligible,
    });
  }

  /**
   * Indexes or refreshes a single Post / Article / Community Post into the unified discovery table.
   */
  async indexPost(postId: string) {
    await this.schema.ensureSchema();
    const rows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT p.*, c.privacy AS community_privacy, c.approval_status AS community_approval
       FROM xhare_posts p
       LEFT JOIN xhare_communities c ON c.id = p.community_id
       WHERE p.id = $1`,
      postId,
    );
    const p = rows[0];
    const contentKey = `post:${postId}`;
    if (!p || p.deleted_at) {
      await this.markDeleted(contentKey);
      return;
    }

    const tags = Array.isArray(p.tags) ? p.tags : typeof p.tags === "string" ? safeJsonArray(p.tags) : [];
    const creatorTopics = Array.isArray(p.topic_slugs)
      ? p.topic_slugs
      : typeof p.topic_slugs === "string"
        ? safeJsonArray(p.topic_slugs)
        : [];

    const classification = await this.classifyTextAndMetadata({
      title: p.title,
      excerpt: p.excerpt,
      body: p.body,
      category: p.category,
      creatorTopicSlugs: creatorTopics,
      tags,
    });

    const isPrivateCommunity = Boolean(
      p.community_id && (p.community_privacy === "PRIVATE" || p.community_privacy === "RESTRICTED"),
    );
    const isModApproved = (p.moderation_status || "APPROVED") === "APPROVED";
    const isCommApproved = !p.community_id || (p.community_approval || "APPROVED") === "APPROVED";
    const isArchived = Boolean(p.is_archived);
    const eligible = isModApproved && isCommApproved && !isArchived && !p.deleted_at;

    const words = String(p.body || "").trim().split(/\s+/).filter(Boolean).length;
    const publishedAt = new Date(p.created_at || Date.now());
    const scores = this.computeScores({
      views: Number(p.view_count) || 0,
      likes: Number(p.like_count) || 0,
      comments: Number(p.comment_count) || 0,
      saves: Number(p.save_count) || 0,
      shares: Number(p.share_count) || 0,
      publishedAt,
      hasThumb: Boolean(p.cover_url || p.video_poster_url),
      titleLen: String(p.title || "").length,
      bodyLen: String(p.body || "").length,
      durationMs: 0,
    });

    let contentType: DiscoveryContentType = "ARTICLE";
    if (p.community_id) contentType = "COMMUNITY_POST";
    else if (p.kind === "VIDEO_POST") contentType = "VIDEO_POST";
    else if (p.kind === "RESOURCE") contentType = "RESOURCE";
    else if (p.kind === "POST") contentType = "TEXT_POST";

    const excerpt = (p.excerpt || String(p.body || "").slice(0, 260)).slice(0, 300);
    const searchableText = `${p.title || ""} ${excerpt} ${tags.join(" ")} ${p.category || ""}`.slice(0, 2000);

    await this.upsertDiscoveryRecord({
      contentKey,
      contentType,
      sourceId: p.id,
      creatorId: p.author_id,
      communityId: p.community_id || null,
      isPrivateCommunity,
      title: p.title || "Untitled Post",
      excerpt,
      searchableText,
      language: p.language || classification.language,
      primaryTopicSlug: classification.primaryTopicSlug,
      topics: classification.topics,
      normalizedTags: classification.normalizedTags,
      publishedAt,
      visibility: isPrivateCommunity ? "PRIVATE" : "PUBLIC",
      moderationStatus: p.moderation_status || "APPROVED",
      rightsEligible: true,
      isArchived,
      isDeleted: Boolean(p.deleted_at),
      durationMs: 0,
      wordCount: words,
      thumbUrl: p.cover_url || p.video_poster_url || null,
      mediaAvailable: true,
      ...scores,
      views: Number(p.view_count) || 0,
      likes: Number(p.like_count) || 0,
      comments: Number(p.comment_count) || 0,
      saves: Number(p.save_count) || 0,
      shares: Number(p.share_count) || 0,
      confidence: classification.confidence,
      eligible,
    });
  }

  async markDeleted(contentKey: string) {
    await this.schema.ensureSchema();
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_content_discovery SET eligible = FALSE, is_deleted = TRUE, updated_at = NOW() WHERE content_key = $1`,
      contentKey,
    );
  }

  async markArchived(contentKey: string, archived: boolean) {
    await this.schema.ensureSchema();
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_content_discovery
       SET is_archived = $2,
           eligible = CASE WHEN $2 THEN FALSE ELSE (NOT is_deleted AND moderation_status = 'APPROVED' AND rights_eligible) END,
           updated_at = NOW()
       WHERE content_key = $1`,
      contentKey,
      archived,
    );
  }

  /**
   * Syncs all current published videos & posts into the unified discovery index
   * using bounded concurrency so large libraries (thousands of videos) index in seconds.
   */
  async syncAllContent() {
    await this.schema.ensureSchema();
    const [videos, posts] = await Promise.all([
      this.prisma.client.video.findMany({
        where: { deletedAt: null },
        select: { id: true },
        orderBy: { createdAt: "desc" },
        take: 25000,
      }),
      this.prisma.client
        .$queryRawUnsafe<Array<{ id: string }>>(`SELECT id FROM xhare_posts WHERE deleted_at IS NULL LIMIT 10000`)
        .catch(() => [] as Array<{ id: string }>),
    ]);

    const runBatched = async <T>(list: T[], batchSize: number, fn: (item: T) => Promise<void>) => {
      for (let i = 0; i < list.length; i += batchSize) {
        await Promise.allSettled(list.slice(i, i + batchSize).map((item) => fn(item)));
      }
    };

    await runBatched(videos, 12, async (v) => {
      await this.indexVideo(v.id);
    });
    await runBatched(posts, 12, async (p) => {
      await this.indexPost(p.id);
    });
    this.logger.log(`XHARE Discovery Index synced ${videos.length} videos & ${posts.length} posts.`);
  }

  private async upsertDiscoveryRecord(r: {
    contentKey: string;
    contentType: DiscoveryContentType;
    sourceId: string;
    creatorId: string;
    communityId: string | null;
    isPrivateCommunity: boolean;
    title: string;
    excerpt: string;
    searchableText: string;
    language: string;
    primaryTopicSlug: string;
    topics: ClassifiedTopic[];
    normalizedTags: string[];
    publishedAt: Date;
    visibility: string;
    moderationStatus: string;
    rightsEligible: boolean;
    isArchived: boolean;
    isDeleted: boolean;
    durationMs: number;
    wordCount: number;
    thumbUrl: string | null;
    mediaAvailable: boolean;
    qualityScore: number;
    engagementScore: number;
    trendScore: number;
    freshnessScore: number;
    views: number;
    likes: number;
    comments: number;
    saves: number;
    shares: number;
    confidence: number;
    eligible: boolean;
  }) {
    const db = this.prisma.client;
    const topicSlugs = r.topics.map((t) => t.slug);

    await db.$executeRawUnsafe(
      `INSERT INTO xhare_content_discovery (
        content_key, content_type, source_id, creator_id, community_id, is_private_community,
        title, excerpt, searchable_text, language, primary_topic_slug, topic_slugs, normalized_tags,
        published_at, updated_at, visibility, moderation_status, rights_eligible, is_archived, is_deleted,
        duration_ms, word_count, thumb_url, media_available,
        quality_score, engagement_score, trend_score, freshness_score,
        meaningful_view_count, like_count, comment_count, save_count, share_count,
        classification_confidence, classification_version, eligible
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb,
        $14, NOW(), $15, $16, $17, $18, $19,
        $20, $21, $22, $23,
        $24, $25, $26, $27,
        $28, $29, $30, $31, $32,
        $33, $34, $35
      )
      ON CONFLICT (content_key) DO UPDATE SET
        content_type = EXCLUDED.content_type,
        community_id = EXCLUDED.community_id,
        is_private_community = EXCLUDED.is_private_community,
        title = EXCLUDED.title,
        excerpt = EXCLUDED.excerpt,
        searchable_text = EXCLUDED.searchable_text,
        language = EXCLUDED.language,
        primary_topic_slug = EXCLUDED.primary_topic_slug,
        topic_slugs = EXCLUDED.topic_slugs,
        normalized_tags = EXCLUDED.normalized_tags,
        updated_at = NOW(),
        visibility = EXCLUDED.visibility,
        moderation_status = EXCLUDED.moderation_status,
        rights_eligible = EXCLUDED.rights_eligible,
        is_archived = EXCLUDED.is_archived,
        is_deleted = EXCLUDED.is_deleted,
        duration_ms = EXCLUDED.duration_ms,
        word_count = EXCLUDED.word_count,
        thumb_url = EXCLUDED.thumb_url,
        media_available = EXCLUDED.media_available,
        quality_score = EXCLUDED.quality_score,
        engagement_score = EXCLUDED.engagement_score,
        trend_score = EXCLUDED.trend_score,
        freshness_score = EXCLUDED.freshness_score,
        meaningful_view_count = GREATEST(xhare_content_discovery.meaningful_view_count, EXCLUDED.meaningful_view_count),
        like_count = EXCLUDED.like_count,
        comment_count = EXCLUDED.comment_count,
        save_count = EXCLUDED.save_count,
        share_count = EXCLUDED.share_count,
        classification_confidence = EXCLUDED.classification_confidence,
        eligible = EXCLUDED.eligible`,
      r.contentKey,
      r.contentType,
      r.sourceId,
      r.creatorId,
      r.communityId,
      r.isPrivateCommunity,
      r.title,
      r.excerpt,
      r.searchableText,
      r.language,
      r.primaryTopicSlug,
      JSON.stringify(topicSlugs),
      JSON.stringify(r.normalizedTags),
      r.publishedAt,
      r.visibility,
      r.moderationStatus,
      r.rightsEligible,
      r.isArchived,
      r.isDeleted,
      r.durationMs,
      r.wordCount,
      r.thumbUrl,
      r.mediaAvailable,
      r.qualityScore,
      r.engagementScore,
      r.trendScore,
      r.freshnessScore,
      r.views,
      r.likes,
      r.comments,
      r.saves,
      r.shares,
      r.confidence,
      this.CLASSIFICATION_VERSION,
      r.eligible,
    );

    await db.$executeRawUnsafe(`DELETE FROM xhare_content_topics WHERE content_key = $1`, r.contentKey);
    for (const t of r.topics) {
      await db.$executeRawUnsafe(
        `INSERT INTO xhare_content_topics (content_key, topic_id, topic_slug, weight, source)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (content_key, topic_id) DO UPDATE SET weight = EXCLUDED.weight`,
        r.contentKey,
        t.topicId,
        t.slug,
        t.weight,
        t.source,
      );
    }
  }
}

function safeJsonArray(v: string): string[] {
  try {
    const parsed = JSON.parse(v);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}
