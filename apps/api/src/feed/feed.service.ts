import { Injectable } from "@nestjs/common";
import { Prisma } from "@xhare/db";
import { PrismaService } from "../prisma/prisma.service";

/** v1 recommendation weights (Section 14/feed spec). */
const WEIGHTS = {
  views: 1.0,
  likes: 1.5,
  comments: 2.0,
  shares: 3.0,
  follows: 0.5,
  negative: 5.0,
} as const;

/** Soft creator tier size: every creator gets up to this many slots per tier before wrapping. */
const CREATOR_TIER_SIZE = 3;

interface ScoredRow {
  id: string;
  author_id: string;
  score: number;
  tier: number;
}

@Injectable()
export class FeedService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * "For You" feed across ALL published public videos.
   * Uses soft creator-tier interleaving (`FLOOR((rn - 1) / CREATOR_TIER_SIZE)`)
   * so smaller creators appear alongside large channels near the top WITHOUT
   * ever hiding or truncating the rest of any creator's catalog.
   */
  async forYou(viewerId: string | undefined, cursor?: string, limit = 20) {
    const take = Math.min(Math.max(Number(limit) || 20, 1), 60);
    const decoded = decodeCursor(cursor);

    const cursorClause = decoded
      ? Prisma.sql`WHERE (tier > ${decoded.tier} OR (tier = ${decoded.tier} AND (score < ${decoded.score} OR (score = ${decoded.score} AND id < ${decoded.id}))))`
      : Prisma.empty;
    const blockMute = viewerId
      ? Prisma.sql`
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = v.author_id) OR (b.blocker_id = v.author_id AND b.blocked_id = ${viewerId}))
          AND NOT EXISTS (SELECT 1 FROM mutes m WHERE m.muter_id = ${viewerId} AND m.muted_id = v.author_id)`
      : Prisma.empty;

    const rows = await this.prisma.client.$queryRaw<ScoredRow[]>(Prisma.sql`
      WITH scored AS (
        SELECT
          v.id,
          v.author_id,
          COALESCE(v.category_id, 'uncat') AS cat_bucket,
          v.published_at,
          v.created_at,
          ROUND((((log(COALESCE(s.view_count, 0) + 1.0) * ${WEIGHTS.views}
            + COALESCE(s.like_count, 0) * ${WEIGHTS.likes}
            + COALESCE(s.comment_count, 0) * ${WEIGHTS.comments}
            + COALESCE(s.share_count, 0) * ${WEIGHTS.shares}
            + COALESCE(f.follow_count, 0) * ${WEIGHTS.follows}
            + (CASE WHEN EXISTS (SELECT 1 FROM video_assets va_si WHERE va_si.video_id = v.id AND va_si.type = 'subtitle' AND va_si.key LIKE '%/si-ai.vtt') THEN 1.5 ELSE 0 END)
            - COALESCE(r.report_count, 0) * ${WEIGHTS.negative})
            / (1.0 + GREATEST(0.0, EXTRACT(EPOCH FROM (NOW() - COALESCE(v.published_at, v.created_at))) / 86400.0) / 21.0)))::numeric, 6)::float8 AS score
        FROM videos v
        LEFT JOIN video_stats s ON s.video_id = v.id
        LEFT JOIN (
          SELECT target_user_id, COUNT(*) AS follow_count FROM follows GROUP BY target_user_id
        ) f ON f.target_user_id = v.author_id
        LEFT JOIN (
          SELECT target_id, COUNT(*) AS report_count FROM reports
          WHERE target_type = 'video' GROUP BY target_id
        ) r ON r.target_id = v.id
        WHERE v.status = 'PUBLISHED'
          AND v.visibility = 'PUBLIC'
          AND v.deleted_at IS NULL
          AND (
            NOT EXISTS (SELECT 1 FROM video_assets va WHERE va.video_id = v.id AND va.type = 'hls')
            OR EXISTS (SELECT 1 FROM video_assets va2 WHERE va2.video_id = v.id AND va2.type LIKE 'hls_%')
          )
          ${blockMute}
      ),
      ranked AS (
        SELECT
          id,
          author_id,
          score,
          GREATEST(
            FLOOR((ROW_NUMBER() OVER (PARTITION BY author_id ORDER BY score DESC, published_at DESC NULLS LAST, id DESC) - 1) / ${CREATOR_TIER_SIZE})::int,
            FLOOR((ROW_NUMBER() OVER (PARTITION BY cat_bucket ORDER BY score DESC, published_at DESC NULLS LAST, id DESC) - 1) / 2)::int
          ) AS tier
        FROM scored
      )
      SELECT id, author_id, score, tier
      FROM ranked
      ${cursorClause}
      ORDER BY tier ASC, score DESC, id DESC
      LIMIT ${take + 1}
    `);

    const { items, hasMore } = await this.hydrate(rows, take);
    const lastRow = hasMore ? rows[take - 1] : rows[rows.length - 1];
    return {
      items,
      nextCursor: hasMore && lastRow ? encodeCursor(lastRow.tier, lastRow.score, lastRow.id) : null,
      hasMore,
    };
  }

  /** Feed of accounts the viewer follows. */
  async following(viewerId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 50);
    const ids = await this.prisma.client.follow.findMany({
      where: { followerId: viewerId },
      select: { targetUserId: true },
    });
    const followingIds = ids.map((f) => f.targetUserId);

    const items = await this.prisma.client.video.findMany({
      where: {
        authorId: { in: followingIds },
        status: "PUBLISHED",
        visibility: "PUBLIC",
        deletedAt: null,
        OR: [
          { assets: { none: { type: "hls" } } },
          { assets: { some: { type: { startsWith: "hls_" } } } },
        ],
      },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        author: publicAuthor(),
        category: { select: { id: true, name: true, slug: true, iconKey: true } },
        stats: true,
        sound: true,
        assets: { select: { type: true, key: true, url: true } },
        hashtags: { include: { hashtag: true } },
      },
    });
    return cursorPage(items, take, (v) => v.id);
  }

  /** Feed of mutual follows (friends). */
  async friends(viewerId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 50);
    const following = await this.prisma.client.follow.findMany({
      where: { followerId: viewerId },
      select: { targetUserId: true },
    });
    const followingIds = following.map((f) => f.targetUserId);
    const followers = await this.prisma.client.follow.findMany({
      where: { targetUserId: viewerId, followerId: { in: followingIds } },
      select: { followerId: true },
    });
    const friendIds = followers.map((f) => f.followerId);

    const items = await this.prisma.client.video.findMany({
      where: {
        authorId: { in: friendIds },
        status: "PUBLISHED",
        visibility: "PUBLIC",
        deletedAt: null,
        OR: [
          { assets: { none: { type: "hls" } } },
          { assets: { some: { type: { startsWith: "hls_" } } } },
        ],
      },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        author: publicAuthor(),
        category: { select: { id: true, name: true, slug: true, iconKey: true } },
        stats: true,
        sound: true,
        assets: { select: { type: true, key: true, url: true } },
        hashtags: { include: { hashtag: true } },
      },
    });
    return cursorPage(items, take, (v) => v.id);
  }

  /** Rich real Explore hub backed by full SQL pagination across ALL published public videos. */
  async explore(opts?: { category?: string; sort?: string; limit?: number; offset?: number }) {
    const limit = Math.min(Math.max(Number(opts?.limit) || 24, 6), 60);
    const offset = Math.max(Number(opts?.offset) || 0, 0);
    const selectedCategory = opts?.category?.trim().toLowerCase() || "";
    const sort = opts?.sort || "trending";

    const baseWhere: Prisma.VideoWhereInput = {
      status: "PUBLISHED",
      visibility: "PUBLIC",
      deletedAt: null,
      OR: [
        { assets: { none: { type: "hls" } } },
        { assets: { some: { type: { startsWith: "hls_" } } } },
      ],
    };

    const videoInclude = {
      author: publicAuthor(),
      category: { select: { id: true, name: true, slug: true, iconKey: true } },
      stats: true,
      sound: true,
      assets: { select: { type: true, key: true, url: true } },
      hashtags: { include: { hashtag: true } },
    } as const;

    const filterConditions: Prisma.VideoWhereInput[] = [baseWhere];
    if (selectedCategory && selectedCategory !== "all") {
      filterConditions.push({
        OR: [
          { category: { slug: { equals: selectedCategory, mode: "insensitive" } } },
          { category: { name: { equals: selectedCategory, mode: "insensitive" } } },
          {
            hashtags: {
              some: {
                hashtag: {
                  OR: [
                    { slug: { equals: selectedCategory, mode: "insensitive" } },
                    { name: { equals: selectedCategory, mode: "insensitive" } },
                  ],
                },
              },
            },
          },
        ],
      });
    }
    if (sort === "long") {
      filterConditions.push({ OR: [{ kind: "LONG" }, { durationMs: { gte: 60_000 } }] });
    } else if (sort === "short") {
      filterConditions.push({ kind: "SHORT", durationMs: { lt: 60_000 } });
    }
    const itemsWhere: Prisma.VideoWhereInput =
      filterConditions.length === 1 ? baseWhere : { AND: filterConditions };

    const orderBy: Prisma.VideoOrderByWithRelationInput[] =
      sort === "newest"
        ? [{ publishedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }]
        : [{ stats: { viewCount: "desc" } }, { publishedAt: "desc" }, { id: "desc" }];

    // On pagination pages (offset > 0), skip rebuilding heavy static shelves for ultra-fast infinite scroll
    const [pageSlice, totalCount, dbCategories, catCountsRaw, trendingHashtags, trendingSounds, creatorsRaw, trendingVideos] =
      await Promise.all([
        this.prisma.client.video.findMany({
          where: itemsWhere,
          orderBy,
          skip: offset,
          take: limit,
          include: videoInclude,
        }),
        this.prisma.client.video.count({ where: itemsWhere }),
        offset === 0
          ? this.prisma.client.category.findMany({
              orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
              select: { id: true, name: true, slug: true, iconKey: true },
            })
          : Promise.resolve([]),
        offset === 0
          ? this.prisma.client.video.groupBy({
              by: ["categoryId"],
              where: baseWhere,
              _count: { _all: true },
            })
          : Promise.resolve([]),
        offset === 0
          ? this.prisma.client.hashtag.findMany({
              where: { deletedAt: null },
              orderBy: [{ postCount: "desc" }, { viewCount: "desc" }],
              take: 18,
              select: { id: true, name: true, slug: true, postCount: true, viewCount: true, isTrending: true },
            })
          : Promise.resolve([]),
        offset === 0
          ? this.prisma.client.sound.findMany({
              where: { deletedAt: null },
              orderBy: { createdAt: "desc" },
              take: 8,
              include: {
                creator: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
                _count: { select: { videos: true } },
              },
            })
          : Promise.resolve([]),
        offset === 0
          ? this.prisma.client.user.findMany({
              where: {
                deletedAt: null,
                videos: { some: { status: "PUBLISHED", visibility: "PUBLIC", deletedAt: null } },
              },
              take: 12,
              select: {
                id: true,
                username: true,
                displayName: true,
                avatarKey: true,
                isVerified: true,
                _count: { select: { followers: true, videos: true } },
              },
              orderBy: { videos: { _count: "desc" } },
            })
          : Promise.resolve([]),
        offset === 0
          ? this.prisma.client.video.findMany({
              where: baseWhere,
              orderBy: [{ stats: { viewCount: "desc" } }, { publishedAt: "desc" }, { id: "desc" }],
              take: 12,
              include: videoInclude,
            })
          : Promise.resolve([]),
      ]);

    const countByCatId = new Map<string, number>();
    for (const row of catCountsRaw) {
      if (row.categoryId) countByCatId.set(row.categoryId, row._count._all);
    }

    const categories = dbCategories
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        count: countByCatId.get(c.id) ?? 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const activeShelfCats = offset === 0 ? categories.filter((c) => c.count > 0).slice(0, 8) : [];
    const shelfVideosList = await Promise.all(
      activeShelfCats.map((c) =>
        this.prisma.client.video.findMany({
          where: { ...baseWhere, categoryId: c.id },
          orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
          take: 8,
          include: videoInclude,
        }),
      ),
    );

    const categoryShelves = activeShelfCats.map((c, idx) => ({
      slug: c.slug,
      name: c.name,
      count: c.count,
      videos: (shelfVideosList[idx] ?? []).map((v) => ({
        ...v,
        resolvedCategorySlug: c.slug,
        resolvedCategoryName: c.name,
      })),
    }));

    const hasMore = offset + pageSlice.length < totalCount;

    return {
      categories: categories.map(({ slug, name, count }) => ({ slug, name, count })),
      categoryShelves,
      trendingVideos: trendingVideos.map((v) => ({
        ...v,
        resolvedCategorySlug: v.category?.slug || "general",
        resolvedCategoryName: v.category?.name || "General",
      })),
      trendingHashtags,
      trendingSounds: trendingSounds.map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist || s.creator?.displayName || s.creator?.username || "Xhare Creator",
        useCount: s._count.videos,
      })),
      trendingCreators: creatorsRaw.map((c) => ({
        id: c.id,
        username: c.username,
        displayName: c.displayName,
        avatarKey: c.avatarKey,
        isVerified: c.isVerified,
        followerCount: c._count.followers,
        videoCount: c._count.videos,
      })),
      items: pageSlice.map((v) => ({
        ...v,
        resolvedCategorySlug: v.category?.slug || "general",
        resolvedCategoryName: v.category?.name || "General",
      })),
      total: totalCount,
      hasMore,
      nextOffset: hasMore ? offset + pageSlice.length : null,
    };
  }

  private async hydrate(rows: ScoredRow[], take: number) {
    const hasMore = rows.length > take;
    const slice = hasMore ? rows.slice(0, take) : rows;
    const ids = slice.map((r) => r.id);
    const scoreById = new Map(slice.map((r) => [r.id, r.score]));

    const videos = await this.prisma.client.video.findMany({
      where: { id: { in: ids } },
      include: {
        author: publicAuthor(),
        category: { select: { id: true, name: true, slug: true, iconKey: true } },
        stats: true,
        sound: true,
        assets: { select: { type: true, key: true, url: true } },
        hashtags: { include: { hashtag: true } },
      },
    });
    const byId = new Map(videos.map((v) => [v.id, v]));

    // Preserve the score ordering of the ranked SQL result, then prevent consecutive identical categories.
    const ordered = slice.flatMap((r) => {
      const video = byId.get(r.id);
      return video ? [{ ...video, score: scoreById.get(r.id) ?? 0 }] : [];
    });
    const items = deClumpFeedVideos(ordered);

    return { items, hasMore };
  }
}

function deClumpFeedVideos<T extends { category?: { slug?: string | null } | null }>(items: T[]): T[] {
  if (items.length <= 2) return items;
  const remaining = items.slice();
  const out: T[] = [];
  let lastCat: string | null = null;
  let prevCat: string | null = null;
  while (remaining.length > 0) {
    let pick = -1;
    if (lastCat !== null && prevCat !== null) {
      pick = remaining.findIndex((it) => {
        const c = it.category?.slug?.toLowerCase() || null;
        return c !== null && c !== lastCat && c !== prevCat;
      });
    }
    if (pick === -1 && lastCat !== null) {
      pick = remaining.findIndex((it) => {
        const c = it.category?.slug?.toLowerCase() || null;
        return c === null || c !== lastCat;
      });
    }
    if (pick === -1) pick = 0;
    const [chosen] = remaining.splice(pick, 1);
    if (!chosen) break;
    out.push(chosen);
    prevCat = lastCat;
    lastCat = chosen.category?.slug?.toLowerCase() || null;
  }
  return out;
}

function publicAuthor() {
  return {
    select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
  } as const;
}

function cursorPage<T extends { id: string }>(
  items: T[],
  limit: number,
  encode: (last: T) => string,
) {
  const hasMore = items.length > limit;
  const slice = hasMore ? items.slice(0, limit) : items;
  const last = slice[slice.length - 1];
  return {
    items: slice,
    nextCursor: hasMore && last ? encode(last) : null,
    hasMore,
  };
}

interface DecodedCursor {
  tier: number;
  score: number;
  id: string;
}

function encodeCursor(tier: number, score: number, id: string): string {
  return Buffer.from(`${tier}:${score.toFixed(6)}:${id}`, "utf8").toString("base64url");
}

function decodeCursor(cursor?: string): DecodedCursor | null {
  if (!cursor) return null;
  try {
    const raw = cursor.includes(":")
      ? cursor
      : Buffer.from(cursor, "base64url").toString("utf8");
    const parts = raw.split(":");
    if (parts.length === 3) {
      const tier = Number(parts[0]);
      const score = Number(parts[1]);
      const id = parts[2] ?? "";
      if (Number.isFinite(tier) && Number.isFinite(score) && id) {
        return { tier, score, id };
      }
    } else if (parts.length === 2) {
      const score = Number(parts[0]);
      const id = parts[1] ?? "";
      if (Number.isFinite(score) && id) {
        return { tier: 0, score, id };
      }
    }
    return null;
  } catch {
    return null;
  }
}