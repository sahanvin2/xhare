import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type Redis from "ioredis";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS_CLIENT } from "../redis/redis.constants";
import { DiscoverySchemaService } from "./discovery-schema.service";

export interface TopicRecord {
  id: string;
  slug: string;
  name: string;
  parentId: string | null;
  level: number;
  iconKey: string;
  description: string;
  labels: Record<string, string>;
  isActive: boolean;
  sortOrder: number;
  aliases: string[];
  relatedSlugs: string[];
  contentCount: number;
  children?: TopicRecord[];
}

const TAXONOMY_CACHE_KEY = "xhare:discovery:taxonomy:v1";
const TAXONOMY_TTL_SEC = 180;

@Injectable()
export class TaxonomyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schema: DiscoverySchemaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async invalidateCache() {
    try {
      await this.redis.del(TAXONOMY_CACHE_KEY);
    } catch {}
  }

  /**
   * Returns the complete active hierarchical taxonomy (domains + subcategories + aliases + related slugs),
   * cached in Redis for low-latency classification and UI filter rendering.
   */
  async getAllTopics(includeInactive = false): Promise<{
    flat: TopicRecord[];
    domains: TopicRecord[];
    aliasToSlug: Record<string, string>;
  }> {
    await this.schema.ensureSchema();

    if (!includeInactive) {
      try {
        const cached = await this.redis.get(TAXONOMY_CACHE_KEY);
        if (cached) return JSON.parse(cached);
      } catch {}
    }

    const [topics, aliases, relations, counts] = await Promise.all([
      this.prisma.client.$queryRawUnsafe<any[]>(
        `SELECT * FROM xhare_topics ${includeInactive ? "" : "WHERE is_active = TRUE AND merged_into_id IS NULL"}
         ORDER BY level ASC, sort_order ASC, name ASC`,
      ),
      this.prisma.client.$queryRawUnsafe<Array<{ topic_id: string; alias: string }>>(
        `SELECT topic_id, alias FROM xhare_topic_aliases`,
      ),
      this.prisma.client.$queryRawUnsafe<
        Array<{ topic_id: string; related_slug: string; weight: number }>
      >(
        `SELECT r.topic_id, t.slug AS related_slug, r.weight
         FROM xhare_topic_relationships r
         JOIN xhare_topics t ON t.id = r.related_topic_id
         WHERE t.is_active = TRUE
         ORDER BY r.weight DESC`,
      ),
      this.prisma.client.$queryRawUnsafe<Array<{ topic_slug: string; cnt: number }>>(
        `SELECT ct.topic_slug, COUNT(*)::int AS cnt
         FROM xhare_content_topics ct
         JOIN xhare_content_discovery cd ON cd.content_key = ct.content_key
         WHERE cd.eligible = TRUE AND cd.is_private_community = FALSE
         GROUP BY ct.topic_slug`,
      ),
    ]);

    const aliasMap = new Map<string, string[]>();
    for (const a of aliases) {
      const list = aliasMap.get(a.topic_id) || [];
      list.push(a.alias);
      aliasMap.set(a.topic_id, list);
    }

    const relMap = new Map<string, string[]>();
    for (const r of relations) {
      const list = relMap.get(r.topic_id) || [];
      if (!list.includes(r.related_slug)) list.push(r.related_slug);
      relMap.set(r.topic_id, list);
    }

    const countMap = new Map<string, number>(counts.map((c) => [c.topic_slug, Number(c.cnt) || 0]));

    const flat: TopicRecord[] = topics.map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      parentId: t.parent_id ?? null,
      level: Number(t.level) || 0,
      iconKey: t.icon_key || "sparkles",
      description: t.description || "",
      labels: typeof t.labels_json === "object" && t.labels_json ? t.labels_json : { en: t.name },
      isActive: Boolean(t.is_active),
      sortOrder: Number(t.sort_order) || 100,
      aliases: aliasMap.get(t.id) || [],
      relatedSlugs: relMap.get(t.id) || [],
      contentCount: countMap.get(t.slug) || 0,
      children: [],
    }));

    const byId = new Map<string, TopicRecord>(flat.map((t) => [t.id, t]));
    const domains: TopicRecord[] = [];
    const aliasToSlug: Record<string, string> = {};

    for (const topic of flat) {
      aliasToSlug[topic.slug.toLowerCase()] = topic.slug;
      aliasToSlug[topic.name.toLowerCase()] = topic.slug;
      for (const a of topic.aliases) {
        aliasToSlug[a.toLowerCase()] = topic.slug;
      }
      if (topic.parentId && byId.has(topic.parentId)) {
        byId.get(topic.parentId)!.children!.push(topic);
      } else {
        domains.push(topic);
      }
    }

    // Aggregate child content counts up to domain level for display
    for (const d of domains) {
      const childTotal = (d.children || []).reduce((acc, c) => acc + c.contentCount, 0);
      d.contentCount = Math.max(d.contentCount, childTotal);
    }

    const result = { flat, domains, aliasToSlug };
    if (!includeInactive) {
      try {
        await this.redis.setex(TAXONOMY_CACHE_KEY, TAXONOMY_TTL_SEC, JSON.stringify(result));
      } catch {}
    }
    return result;
  }

  /**
   * Returns personalized quick-filter topics for the Posts / Explore / Onboarding surfaces.
   * Always includes popular core human-interest topics and orders user interests toward the front.
   */
  async getDynamicFilterTopics(userId?: string, lang = "en") {
    const { domains, flat } = await this.getAllTopics(false);
    const featuredSlugs = [
      "science",
      "technology",
      "movies",
      "space",
      "photography",
      "travel",
      "crafts",
      "education",
      "coding",
      "business",
      "lifestyle",
      "gaming",
      "sports-wellness",
      "society-culture",
      "art-design",
    ];

    const bySlug = new Map(flat.map((t) => [t.slug, t]));
    const userScores = new Map<string, number>();

    if (userId) {
      const rows = await this.prisma.client.$queryRawUnsafe<
        Array<{ topic_slug: string; explicit_selected: boolean; short_term_score: number; long_term_score: number; explicit_excluded: boolean }>
      >(
        `SELECT topic_slug, explicit_selected, short_term_score, long_term_score, explicit_excluded
         FROM xhare_user_interests
         WHERE user_id = $1`,
        userId,
      );
      for (const r of rows) {
        if (r.explicit_excluded) continue;
        const score = (r.explicit_selected ? 25 : 0) + Number(r.short_term_score || 0) * 1.5 + Number(r.long_term_score || 0);
        if (score > 0.5) userScores.set(r.topic_slug, score);
      }
    }

    const candidateSlugs = Array.from(
      new Set([
        ...Array.from(userScores.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([slug]) => slug),
        ...featuredSlugs,
      ]),
    );

    const quickFilters = candidateSlugs
      .map((slug) => bySlug.get(slug))
      .filter((t): t is TopicRecord => Boolean(t))
      .slice(0, 12)
      .map((t) => ({
        id: t.id,
        slug: t.slug,
        name: t.labels[lang] || t.name,
        enName: t.name,
        iconKey: t.iconKey,
        contentCount: t.contentCount,
        isUserInterest: userScores.has(t.slug),
      }));

    return {
      quickFilters,
      domains,
      totalTopics: flat.length,
    };
  }

  /**
   * Resolves any legacy category label or free-form topic name (e.g. "Movie", "Assets & Presets", "Milky Way")
   * to a canonical topic record without creating duplicate spellings.
   */
  async resolveSlug(input: string): Promise<TopicRecord | null> {
    const clean = (input || "").trim().toLowerCase();
    if (!clean) return null;
    const { flat, aliasToSlug } = await this.getAllTopics(false);
    const canonical = aliasToSlug[clean] || aliasToSlug[clean.replace(/\s+/g, "-")];
    if (!canonical) return null;
    return flat.find((t) => t.slug === canonical) ?? null;
  }

  async getRelatedSlugsWithWeights(topicSlugs: string[]): Promise<Map<string, number>> {
    await this.schema.ensureSchema();
    const out = new Map<string, number>();
    if (topicSlugs.length === 0) return out;
    const rows = await this.prisma.client.$queryRawUnsafe<
      Array<{ related_slug: string; weight: number }>
    >(
      `SELECT t2.slug AS related_slug, MAX(r.weight) AS weight
       FROM xhare_topic_relationships r
       JOIN xhare_topics t1 ON t1.id = r.topic_id
       JOIN xhare_topics t2 ON t2.id = r.related_topic_id
       WHERE t1.slug = ANY($1::text[]) AND t2.is_active = TRUE
       GROUP BY t2.slug`,
      topicSlugs,
    );
    for (const r of rows) {
      out.set(r.related_slug, Number(r.weight) || 0.5);
    }
    return out;
  }

  /* -------------------------------------------------------------------------
   * Admin Taxonomy Management (Create / Edit / Alias / Merge / Deactivate)
   * ----------------------------------------------------------------------- */

  async createTopic(input: {
    name: string;
    slug?: string;
    parentId?: string | null;
    iconKey?: string;
    description?: string;
    labels?: Record<string, string>;
    aliases?: string[];
    relatedTopicIds?: string[];
  }) {
    await this.schema.ensureSchema();
    const name = (input.name || "").trim();
    if (name.length < 2) throw new BadRequestException("Topic name must be at least 2 characters.");

    const slug = (input.slug || name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64);
    if (!slug) throw new BadRequestException("Invalid topic slug.");

    // Prevent duplicate spellings via alias check
    const existing = await this.resolveSlug(name);
    if (existing) {
      throw new BadRequestException(`Topic or alias already exists under "${existing.name}" (${existing.slug}).`);
    }

    let level = 0;
    if (input.parentId) {
      const parentRows = await this.prisma.client.$queryRawUnsafe<Array<{ level: number }>>(
        `SELECT level FROM xhare_topics WHERE id = $1`,
        input.parentId,
      );
      if (!parentRows[0]) throw new NotFoundException("Parent topic not found.");
      level = Number(parentRows[0].level) + 1;
    }

    const id = `topic_${slug.replace(/[^a-z0-9]+/g, "_")}_${Math.random().toString(36).slice(2, 6)}`;
    const labels = { en: name, ...(input.labels || {}) };

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_topics (id, slug, name, parent_id, level, icon_key, description, labels_json, is_active, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, TRUE, 500)`,
      id,
      slug,
      name,
      input.parentId || null,
      level,
      input.iconKey || "sparkles",
      (input.description || "").trim(),
      JSON.stringify(labels),
    );

    const aliasList = Array.from(new Set([name.toLowerCase(), ...(input.aliases || []).map((a) => a.trim().toLowerCase())])).filter(Boolean);
    for (const alias of aliasList) {
      await this.prisma.client.$executeRawUnsafe(
        `INSERT INTO xhare_topic_aliases (id, topic_id, alias)
         VALUES ($1, $2, $3) ON CONFLICT (alias) DO NOTHING`,
        `alias_${Math.random().toString(36).slice(2, 12)}`,
        id,
        alias,
      );
    }

    if (Array.isArray(input.relatedTopicIds)) {
      for (const relId of input.relatedTopicIds) {
        if (!relId || relId === id) continue;
        await this.prisma.client.$executeRawUnsafe(
          `INSERT INTO xhare_topic_relationships (topic_id, related_topic_id, weight)
           VALUES ($1, $2, 0.75), ($2, $1, 0.75) ON CONFLICT DO NOTHING`,
          id,
          relId,
        );
      }
    }

    await this.invalidateCache();
    return { id, slug, name, parentId: input.parentId || null, level, labels, aliases: aliasList };
  }

  async updateTopic(
    topicId: string,
    input: {
      name?: string;
      description?: string;
      iconKey?: string;
      isActive?: boolean;
      parentId?: string | null;
      labels?: Record<string, string>;
      aliases?: string[];
      relatedTopicIds?: string[];
    },
  ) {
    await this.schema.ensureSchema();
    const rows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_topics WHERE id = $1`,
      topicId,
    );
    const cur = rows[0];
    if (!cur) throw new NotFoundException("Topic not found.");

    const nextName = input.name?.trim() || cur.name;
    const nextDesc = input.description !== undefined ? input.description.trim() : cur.description;
    const nextIcon = input.iconKey?.trim() || cur.icon_key;
    const nextActive = typeof input.isActive === "boolean" ? input.isActive : cur.is_active;
    const nextParent = input.parentId !== undefined ? input.parentId : cur.parent_id;
    const nextLabels = input.labels ? { ...(cur.labels_json || {}), ...input.labels, en: nextName } : cur.labels_json;

    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_topics
       SET name = $2, description = $3, icon_key = $4, is_active = $5, parent_id = $6, labels_json = $7::jsonb, updated_at = NOW()
       WHERE id = $1`,
      topicId,
      nextName,
      nextDesc,
      nextIcon,
      nextActive,
      nextParent,
      JSON.stringify(nextLabels),
    );

    if (Array.isArray(input.aliases)) {
      await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_topic_aliases WHERE topic_id = $1`, topicId);
      for (const a of Array.from(new Set([nextName.toLowerCase(), ...input.aliases.map((x) => x.trim().toLowerCase())])).filter(Boolean)) {
        await this.prisma.client.$executeRawUnsafe(
          `INSERT INTO xhare_topic_aliases (id, topic_id, alias) VALUES ($1, $2, $3) ON CONFLICT (alias) DO NOTHING`,
          `alias_${Math.random().toString(36).slice(2, 12)}`,
          topicId,
          a,
        );
      }
    }

    if (Array.isArray(input.relatedTopicIds)) {
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_topic_relationships WHERE topic_id = $1 OR related_topic_id = $1`,
        topicId,
      );
      for (const relId of input.relatedTopicIds) {
        if (!relId || relId === topicId) continue;
        await this.prisma.client.$executeRawUnsafe(
          `INSERT INTO xhare_topic_relationships (topic_id, related_topic_id, weight)
           VALUES ($1, $2, 0.75), ($2, $1, 0.75) ON CONFLICT DO NOTHING`,
          topicId,
          relId,
        );
      }
    }

    await this.invalidateCache();
    return { ok: true, id: topicId, name: nextName, isActive: nextActive };
  }

  /**
   * Safely merges a duplicate topic into a canonical target topic, transferring
   * aliases, content-topic links, and user interests without losing data.
   */
  async mergeTopics(sourceTopicId: string, targetTopicId: string) {
    await this.schema.ensureSchema();
    if (!sourceTopicId || !targetTopicId || sourceTopicId === targetTopicId) {
      throw new BadRequestException("Source and target topics must be distinct.");
    }
    const [srcRows, tgtRows] = await Promise.all([
      this.prisma.client.$queryRawUnsafe<any[]>(`SELECT * FROM xhare_topics WHERE id = $1`, sourceTopicId),
      this.prisma.client.$queryRawUnsafe<any[]>(`SELECT * FROM xhare_topics WHERE id = $1`, targetTopicId),
    ]);
    if (!srcRows[0] || !tgtRows[0]) throw new NotFoundException("Source or target topic not found.");
    const src = srcRows[0];
    const tgt = tgtRows[0];

    // Move aliases & register source name as alias of target
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_topic_aliases SET topic_id = $2 WHERE topic_id = $1`,
      sourceTopicId,
      targetTopicId,
    );
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_topic_aliases (id, topic_id, alias) VALUES ($1, $2, $3) ON CONFLICT (alias) DO NOTHING`,
      `alias_merge_${Math.random().toString(36).slice(2, 10)}`,
      targetTopicId,
      String(src.name).toLowerCase(),
    );

    // Move content topic links
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_content_topics (content_key, topic_id, topic_slug, weight, source)
       SELECT content_key, $2, $3, weight, source FROM xhare_content_topics WHERE topic_id = $1
       ON CONFLICT (content_key, topic_id) DO UPDATE SET weight = GREATEST(xhare_content_topics.weight, EXCLUDED.weight)`,
      sourceTopicId,
      targetTopicId,
      tgt.slug,
    );
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_content_topics WHERE topic_id = $1`, sourceTopicId);

    // Merge user interests
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_user_interests (user_id, topic_id, topic_slug, explicit_selected, short_term_score, long_term_score, confidence, interaction_count)
       SELECT user_id, $2, $3, explicit_selected, short_term_score, long_term_score, confidence, interaction_count
       FROM xhare_user_interests WHERE topic_id = $1
       ON CONFLICT (user_id, topic_id) DO UPDATE
       SET explicit_selected = xhare_user_interests.explicit_selected OR EXCLUDED.explicit_selected,
           short_term_score = LEAST(100, xhare_user_interests.short_term_score + EXCLUDED.short_term_score),
           long_term_score = LEAST(100, xhare_user_interests.long_term_score + EXCLUDED.long_term_score),
           interaction_count = xhare_user_interests.interaction_count + EXCLUDED.interaction_count`,
      sourceTopicId,
      targetTopicId,
      tgt.slug,
    );
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_user_interests WHERE topic_id = $1`, sourceTopicId);

    // Deactivate & mark merged
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_topics SET is_active = FALSE, merged_into_id = $2, updated_at = NOW() WHERE id = $1`,
      sourceTopicId,
      targetTopicId,
    );

    await this.invalidateCache();
    return { ok: true, mergedFrom: src.slug, mergedInto: tgt.slug };
  }
}
