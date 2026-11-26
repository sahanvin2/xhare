import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { DEFAULT_RANKING_CONFIG } from "./discovery.types";
import { INITIAL_TAXONOMY_DOMAINS, INITIAL_TOPIC_RELATIONSHIPS } from "./taxonomy-seed.data";

/**
 * Ensures all XHARE Discovery Engine tables, backward-compatible column extensions,
 * strategic indexes, hierarchical taxonomy seeds, and v1 ranking configuration exist
 * idempotently without ever modifying or deleting existing user data.
 */
@Injectable()
export class DiscoverySchemaService implements OnModuleInit {
  private readonly logger = new Logger(DiscoverySchemaService.name);
  private readyPromise: Promise<void> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureSchema();
  }

  ensureSchema(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = this.bootstrap().catch((err) => {
        this.logger.error(`Discovery schema bootstrap failed: ${err?.message || err}`);
        this.readyPromise = null;
      });
    }
    return this.readyPromise;
  }

  private async bootstrap() {
    const db = this.prisma.client;

    // 1. Hierarchical Extensible Taxonomy
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_topics (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        parent_id TEXT REFERENCES xhare_topics(id) ON DELETE SET NULL,
        level INT NOT NULL DEFAULT 0,
        icon_key TEXT NOT NULL DEFAULT 'sparkles',
        description TEXT NOT NULL DEFAULT '',
        labels_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INT NOT NULL DEFAULT 100,
        merged_into_id TEXT REFERENCES xhare_topics(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_topics_parent ON xhare_topics(parent_id, sort_order);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_topics_active ON xhare_topics(is_active, level, sort_order);`);

    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_topic_aliases (
        id TEXT PRIMARY KEY,
        topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
        alias TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_topic_aliases_topic ON xhare_topic_aliases(topic_id);`);

    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_topic_relationships (
        topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
        related_topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
        weight DOUBLE PRECISION NOT NULL DEFAULT 0.6,
        PRIMARY KEY (topic_id, related_topic_id)
      );
    `);

    // 2. Unified Content Discovery Projection
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_content_discovery (
        content_key TEXT PRIMARY KEY,
        content_type TEXT NOT NULL,
        source_id TEXT NOT NULL,
        creator_id TEXT NOT NULL,
        community_id TEXT,
        is_private_community BOOLEAN NOT NULL DEFAULT FALSE,
        title TEXT NOT NULL DEFAULT '',
        excerpt TEXT NOT NULL DEFAULT '',
        searchable_text TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL DEFAULT 'en',
        primary_topic_slug TEXT,
        topic_slugs JSONB NOT NULL DEFAULT '[]'::jsonb,
        normalized_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
        published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        visibility TEXT NOT NULL DEFAULT 'PUBLIC',
        moderation_status TEXT NOT NULL DEFAULT 'APPROVED',
        rights_eligible BOOLEAN NOT NULL DEFAULT TRUE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
        age_restricted BOOLEAN NOT NULL DEFAULT FALSE,
        duration_ms INT NOT NULL DEFAULT 0,
        word_count INT NOT NULL DEFAULT 0,
        thumb_url TEXT,
        media_available BOOLEAN NOT NULL DEFAULT TRUE,
        quality_score DOUBLE PRECISION NOT NULL DEFAULT 0.55,
        engagement_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
        trend_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
        freshness_score DOUBLE PRECISION NOT NULL DEFAULT 1.0,
        impression_count INT NOT NULL DEFAULT 0,
        meaningful_view_count INT NOT NULL DEFAULT 0,
        like_count INT NOT NULL DEFAULT 0,
        comment_count INT NOT NULL DEFAULT 0,
        save_count INT NOT NULL DEFAULT 0,
        share_count INT NOT NULL DEFAULT 0,
        classification_confidence DOUBLE PRECISION NOT NULL DEFAULT 0.5,
        classification_version INT NOT NULL DEFAULT 1,
        eligible BOOLEAN NOT NULL DEFAULT TRUE
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_cd_eligible_pub ON xhare_content_discovery(eligible, is_private_community, published_at DESC);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_cd_type_eligible ON xhare_content_discovery(content_type, eligible, published_at DESC);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_cd_creator ON xhare_content_discovery(creator_id, published_at DESC);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_cd_community ON xhare_content_discovery(community_id, published_at DESC);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_cd_topic ON xhare_content_discovery(primary_topic_slug, trend_score DESC);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_cd_trend ON xhare_content_discovery(eligible, trend_score DESC);`);

    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_content_topics (
        content_key TEXT NOT NULL REFERENCES xhare_content_discovery(content_key) ON DELETE CASCADE,
        topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
        topic_slug TEXT NOT NULL,
        weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
        source TEXT NOT NULL DEFAULT 'AUTO',
        PRIMARY KEY (content_key, topic_id)
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_ct_slug_weight ON xhare_content_topics(topic_slug, weight DESC);`);

    // 3. Dynamic User Interest Profile & Preferences
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_user_interests (
        user_id TEXT NOT NULL,
        topic_id TEXT NOT NULL REFERENCES xhare_topics(id) ON DELETE CASCADE,
        topic_slug TEXT NOT NULL,
        explicit_selected BOOLEAN NOT NULL DEFAULT FALSE,
        explicit_excluded BOOLEAN NOT NULL DEFAULT FALSE,
        short_term_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
        long_term_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
        confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
        interaction_count INT NOT NULL DEFAULT 0,
        negative_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
        last_interacted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, topic_id)
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_ui_user_score ON xhare_user_interests(user_id, explicit_selected DESC, short_term_score DESC);`);

    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_user_preferences (
        user_id TEXT PRIMARY KEY,
        preferred_languages JSONB NOT NULL DEFAULT '["en","si","ta"]'::jsonb,
        preferred_formats JSONB NOT NULL DEFAULT '["VIDEO","ARTICLE","COMMUNITY"]'::jsonb,
        personalization_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        non_personalized_mode BOOLEAN NOT NULL DEFAULT FALSE,
        autoplay_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
        onboarding_skipped BOOLEAN NOT NULL DEFAULT FALSE,
        reset_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_user_creator_affinity (
        user_id TEXT NOT NULL,
        creator_id TEXT NOT NULL,
        affinity_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
        interaction_count INT NOT NULL DEFAULT 0,
        last_interacted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, creator_id)
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_uca_user ON xhare_user_creator_affinity(user_id, affinity_score DESC);`);

    // 4. Batched Events, Feedback & Exposure
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_recommendation_events (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT UNIQUE NOT NULL,
        schema_version INT NOT NULL DEFAULT 1,
        event_type TEXT NOT NULL,
        user_id TEXT,
        anon_session_id TEXT,
        session_id TEXT,
        content_key TEXT,
        content_type TEXT,
        source_id TEXT,
        creator_id TEXT,
        community_id TEXT,
        surface TEXT NOT NULL DEFAULT 'for_you',
        request_id TEXT,
        feed_position INT,
        config_version INT,
        duration_ms INT,
        progress DOUBLE PRECISION,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        event_ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        processed BOOLEAN NOT NULL DEFAULT FALSE
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_re_user_time ON xhare_recommendation_events(user_id, received_at DESC);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_re_content_type ON xhare_recommendation_events(content_key, event_type, received_at DESC);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_re_creator_surface ON xhare_recommendation_events(creator_id, surface, event_type, received_at DESC);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_re_surface_time ON xhare_recommendation_events(surface, received_at DESC);`);

    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_user_feedback (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        feedback_type TEXT NOT NULL,
        content_key TEXT,
        topic_slug TEXT,
        target_creator_id TEXT,
        reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_uf_user_type ON xhare_user_feedback(user_id, feedback_type);`);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_uf_user_content ON xhare_user_feedback(user_id, content_key);`);

    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_user_exposure (
        user_id TEXT NOT NULL,
        content_key TEXT NOT NULL,
        impression_count INT NOT NULL DEFAULT 1,
        consumed BOOLEAN NOT NULL DEFAULT FALSE,
        last_shown_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, content_key)
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_ue_user_time ON xhare_user_exposure(user_id, last_shown_at DESC);`);

    // 5. Ranking Configs & Feed Request Telemetry
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_ranking_configs (
        id TEXT PRIMARY KEY,
        version INT UNIQUE NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT FALSE,
        weights_json JSONB NOT NULL,
        penalties_json JSONB NOT NULL,
        diversity_json JSONB NOT NULL,
        decay_json JSONB NOT NULL,
        candidate_limit INT NOT NULL DEFAULT 200,
        updated_by TEXT,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS xhare_feed_requests (
        request_id TEXT PRIMARY KEY,
        user_id TEXT,
        surface TEXT NOT NULL,
        config_version INT NOT NULL DEFAULT 1,
        candidate_count INT NOT NULL DEFAULT 0,
        served_count INT NOT NULL DEFAULT 0,
        latency_ms INT NOT NULL DEFAULT 0,
        used_fallback BOOLEAN NOT NULL DEFAULT FALSE,
        cache_hit BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_xhare_fr_surface_time ON xhare_feed_requests(surface, created_at DESC);`);

    // 6. Safe column extensions on xhare_posts & comments
    try {
      await db.$executeRawUnsafe(`ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;`);
      await db.$executeRawUnsafe(`ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;`);
      await db.$executeRawUnsafe(`ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS comments_disabled BOOLEAN NOT NULL DEFAULT FALSE;`);
      await db.$executeRawUnsafe(`ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS topic_slugs JSONB NOT NULL DEFAULT '[]'::jsonb;`);
      await db.$executeRawUnsafe(`ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en';`);
      await db.$executeRawUnsafe(`ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;`);
      await db.$executeRawUnsafe(`ALTER TABLE xhare_post_comments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;`);
      await db.$executeRawUnsafe(`ALTER TABLE xhare_post_comments ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;`);
      await db.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_post_comment_likes (
          comment_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (comment_id, user_id)
        );
      `);
    } catch {
      // xhare_posts is created by SocialService; safe if SocialService runs slightly after
    }

    // 7. Seed comprehensive extensible taxonomy (idempotent ON CONFLICT DO NOTHING)
    await this.seedTaxonomy();

    // 8. Seed initial version 1 ranking configuration (idempotent)
    await this.seedDefaultRankingConfig();
  }

  private async seedTaxonomy() {
    const db = this.prisma.client;
    const slugToId = new Map<string, string>();
    let domainOrder = 10;

    for (const domain of INITIAL_TAXONOMY_DOMAINS) {
      const domainId = `topic_${domain.slug.replace(/[^a-z0-9]+/g, "_")}`;
      slugToId.set(domain.slug, domainId);

      await db.$executeRawUnsafe(
        `INSERT INTO xhare_topics (id, slug, name, parent_id, level, icon_key, description, labels_json, is_active, sort_order)
         VALUES ($1, $2, $3, NULL, 0, $4, $5, $6::jsonb, TRUE, $7)
         ON CONFLICT DO NOTHING`,
        domainId,
        domain.slug,
        domain.name,
        domain.iconKey,
        domain.description,
        JSON.stringify(domain.labels),
        domainOrder,
      );
      domainOrder += 10;

      for (const alias of [domain.name.toLowerCase(), ...(domain.aliases || [])]) {
        const norm = alias.trim().toLowerCase();
        if (!norm) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO xhare_topic_aliases (id, topic_id, alias)
           VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          `alias_${domain.slug}_${norm.replace(/[^a-z0-9]+/g, "_")}`.slice(0, 80),
          domainId,
          norm,
        );
      }

      let childOrder = 1;
      for (const child of domain.children) {
        const childId = `topic_${child.slug.replace(/[^a-z0-9]+/g, "_")}`;
        slugToId.set(child.slug, childId);

        await db.$executeRawUnsafe(
          `INSERT INTO xhare_topics (id, slug, name, parent_id, level, icon_key, description, labels_json, is_active, sort_order)
           VALUES ($1, $2, $3, $4, 1, $5, '', $6::jsonb, TRUE, $7)
           ON CONFLICT DO NOTHING`,
          childId,
          child.slug,
          child.name,
          domainId,
          domain.iconKey,
          JSON.stringify(child.labels || { en: child.name }),
          childOrder++,
        );

        for (const alias of [child.name.toLowerCase(), child.slug.replace(/-/g, " "), ...(child.aliases || [])]) {
          const norm = alias.trim().toLowerCase();
          if (!norm) continue;
          await db.$executeRawUnsafe(
            `INSERT INTO xhare_topic_aliases (id, topic_id, alias)
             VALUES ($1, $2, $3)
             ON CONFLICT DO NOTHING`,
            `alias_${child.slug}_${norm.replace(/[^a-z0-9]+/g, "_")}`.slice(0, 80),
            childId,
            norm,
          );
        }
      }
    }

    // Seed symmetric topic relationship graph
    for (const [slugA, slugB, weight] of INITIAL_TOPIC_RELATIONSHIPS) {
      const idA = slugToId.get(slugA);
      const idB = slugToId.get(slugB);
      if (!idA || !idB || idA === idB) continue;
      await db.$executeRawUnsafe(
        `INSERT INTO xhare_topic_relationships (topic_id, related_topic_id, weight)
         VALUES ($1, $2, $3), ($2, $1, $3)
         ON CONFLICT (topic_id, related_topic_id) DO NOTHING`,
        idA,
        idB,
        weight,
      );
    }
  }

  private async seedDefaultRankingConfig() {
    const db = this.prisma.client;
    const existing = await db.$queryRawUnsafe<Array<{ cnt: number }>>(
      `SELECT COUNT(*)::int AS cnt FROM xhare_ranking_configs`,
    );
    if ((existing?.[0]?.cnt ?? 0) === 0) {
      await db.$executeRawUnsafe(
        `INSERT INTO xhare_ranking_configs
         (id, version, is_active, weights_json, penalties_json, diversity_json, decay_json, candidate_limit, updated_by, note)
         VALUES ('rankcfg_v1', 1, TRUE, $1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb, $5, 'system', 'Initial XHARE Discovery Engine v1 hybrid configuration')
         ON CONFLICT (version) DO NOTHING`,
        JSON.stringify(DEFAULT_RANKING_CONFIG.weights),
        JSON.stringify(DEFAULT_RANKING_CONFIG.penalties),
        JSON.stringify(DEFAULT_RANKING_CONFIG.diversity),
        JSON.stringify(DEFAULT_RANKING_CONFIG.decay),
        DEFAULT_RANKING_CONFIG.candidateLimit,
      );
    }
  }
}
