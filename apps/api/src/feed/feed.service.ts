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

/** Diversity cap: at most this many videos from a single creator per page. */
const CREATOR_DIVERSITY_CAP = 3;

interface ScoredRow {
  id: string;
  author_id: string;
  score: number;
}

@Injectable()
export class FeedService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * "For You" feed. The v1 recommendation is a weighted score computed in SQL:
   *
   *   log(views + 1)*a + likes*b + comments*c + shares*d + follows*e
   *   - (report count)*f
   *
   * Filtered to PUBLISHED/PUBLIC videos, excluding creators the viewer has
   * blocked or muted, with a per-creator diversity cap via a window function.
   */
  async forYou(viewerId: string | undefined, cursor?: string, limit = 20) {
    const take = Math.min(limit, 50);
    const decoded = decodeCursor(cursor);

    const cursorClause = decoded
      ? Prisma.sql`AND (score < ${decoded.score} OR (score = ${decoded.score} AND v.id < ${decoded.id}))`
      : Prisma.empty;
    const blockMute = viewerId
      ? Prisma.sql`
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = ${viewerId} AND b.blocked_id = v.author_id)
          AND NOT EXISTS (SELECT 1 FROM mutes m WHERE m.muter_id = ${viewerId} AND m.muted_id = v.author_id)`
      : Prisma.empty;

    const rows = await this.prisma.client.$queryRaw<ScoredRow[]>(Prisma.sql`
      WITH scored AS (
        SELECT
          v.id,
          v.author_id,
          v.created_at,
          (log(s.view_count + 1.0) * ${WEIGHTS.views}
            + s.like_count * ${WEIGHTS.likes}
            + s.comment_count * ${WEIGHTS.comments}
            + s.share_count * ${WEIGHTS.shares}
            + COALESCE(f.follow_count, 0) * ${WEIGHTS.follows}
            - COALESCE(r.report_count, 0) * ${WEIGHTS.negative}) AS score
        FROM videos v
        JOIN video_stats s ON s.video_id = v.id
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
        SELECT *,
          ROW_NUMBER() OVER (PARTITION BY author_id ORDER BY score DESC, created_at DESC) AS rn
        FROM scored
      )
      SELECT id, author_id, score
      FROM ranked
      WHERE rn <= ${CREATOR_DIVERSITY_CAP} ${cursorClause}
      ORDER BY score DESC, created_at DESC
      LIMIT ${take + 1}
    `);

    const { items, hasMore } = await this.hydrate(rows, take);
    const last = items[items.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? `${last.score.toFixed(6)}:${last.id}` : null,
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
      orderBy: { publishedAt: "desc" },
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
      orderBy: { publishedAt: "desc" },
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

  /** Rich real Explore hub: category-wise video shelves, trending topics, rising creators, sounds, & paginated discovery grid. */
  async explore(opts?: { category?: string; sort?: string; limit?: number; offset?: number }) {
    const limit = Math.min(Math.max(Number(opts?.limit) || 24, 6), 60);
    const offset = Math.max(Number(opts?.offset) || 0, 0);
    const selectedCategory = opts?.category?.trim().toLowerCase() || "";

    const [readyVideos, dbCategories, trendingHashtags, trendingSounds, creatorsRaw] = await Promise.all([
      this.prisma.client.video.findMany({
        where: {
          status: "PUBLISHED",
          visibility: "PUBLIC",
          deletedAt: null,
          OR: [
            { assets: { none: { type: "hls" } } },
            { assets: { some: { type: { startsWith: "hls_" } } } },
          ],
        },
        orderBy: [{ stats: { viewCount: "desc" } }, { publishedAt: "desc" }],
        take: 120,
        include: {
          author: publicAuthor(),
          category: { select: { id: true, name: true, slug: true, iconKey: true } },
          stats: true,
          sound: true,
          assets: { select: { type: true, key: true, url: true } },
          hashtags: { include: { hashtag: true } },
        },
      }),
      this.prisma.client.category.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true, slug: true, iconKey: true },
      }),
      this.prisma.client.hashtag.findMany({
        where: { deletedAt: null },
        orderBy: [{ postCount: "desc" }, { viewCount: "desc" }],
        take: 18,
        select: { id: true, name: true, slug: true, postCount: true, viewCount: true, isTrending: true },
      }),
      this.prisma.client.sound.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 8,
        include: {
          creator: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
          _count: { select: { videos: true } },
        },
      }),
      this.prisma.client.user.findMany({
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
      }),
    ]);

    // Infer clean semantic category when an older video predates categoryId persistence
    const inferCategory = (v: (typeof readyVideos)[number]): { slug: string; name: string } => {
      if (v.category?.name) return { slug: v.category.slug, name: v.category.name };
      const text = `${v.title || ""} ${v.caption || ""} ${(v.hashtags || []).map((h) => h.hashtag?.name || "").join(" ")}`.toLowerCase();
      if (/\b(movie|film|dubbed|cinema|1080p|titanic|ratatouille|trailer|episode)\b/.test(text) || (v.durationMs ?? 0) >= 600_000) {
        return { slug: "movies-cinema", name: "Movies & Cinema" };
      }
      if (/\b(crochet|craft|art|design|creative|handbag|diy|wood|carving|paint)\b/.test(text)) {
        return { slug: "creative-design", name: "Creative & Design" };
      }
      if (/\b(tech|code|ai|app|software|gadget|review|dev)\b/.test(text)) {
        return { slug: "tech", name: "Tech & Innovation" };
      }
      if (/\b(music|song|beat|cover|concert|remix|audio)\b/.test(text)) {
        return { slug: "music", name: "Music" };
      }
      if (/\b(travel|vlog|trip|beach|city|tour|explore)\b/.test(text)) {
        return { slug: "travel-vlogs", name: "Travel & Vlogs" };
      }
      if (/\b(game|gaming|esports|playthrough)\b/.test(text)) {
        return { slug: "gaming", name: "Gaming" };
      }
      return { slug: "entertainment-comedy", name: "Entertainment & Comedy" };
    };

    const enriched = readyVideos.map((v) => {
      const cat = inferCategory(v);
      return {
        ...v,
        resolvedCategorySlug: cat.slug,
        resolvedCategoryName: cat.name,
      };
    });

    // Build category catalog combining DB categories + active inferred categories
    const catMap = new Map<string, { slug: string; name: string; count: number; videos: typeof enriched }>();
    const defaultSeeds = [
      { slug: "movies-cinema", name: "Movies & Cinema" },
      { slug: "entertainment-comedy", name: "Entertainment & Comedy" },
      { slug: "creative-design", name: "Creative & Design" },
      { slug: "tech", name: "Tech & Innovation" },
      { slug: "music", name: "Music" },
      { slug: "travel-vlogs", name: "Travel & Vlogs" },
      { slug: "gaming", name: "Gaming" },
    ];
    for (const c of [...dbCategories, ...defaultSeeds]) {
      if (!catMap.has(c.slug)) {
        catMap.set(c.slug, { slug: c.slug, name: c.name, count: 0, videos: [] });
      }
    }
    for (const v of enriched) {
      const entry = catMap.get(v.resolvedCategorySlug) ?? {
        slug: v.resolvedCategorySlug,
        name: v.resolvedCategoryName,
        count: 0,
        videos: [],
      };
      entry.count += 1;
      entry.videos.push(v);
      catMap.set(entry.slug, entry);
    }

    const categories = Array.from(catMap.values())
      .map(({ slug, name, count }) => ({ slug, name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const categoryShelves = Array.from(catMap.values())
      .filter((s) => s.videos.length > 0)
      .sort((a, b) => b.count - a.count)
      .map((s) => ({
        slug: s.slug,
        name: s.name,
        count: s.count,
        videos: s.videos.slice(0, 8),
      }));

    let filtered = selectedCategory && selectedCategory !== "all"
      ? enriched.filter(
          (v) =>
            v.resolvedCategorySlug === selectedCategory ||
            v.resolvedCategoryName.toLowerCase() === selectedCategory ||
            (v.hashtags || []).some((h) => h.hashtag?.slug?.toLowerCase() === selectedCategory || h.hashtag?.name?.toLowerCase() === selectedCategory),
        )
      : enriched;

    if (opts?.sort === "newest") {
      filtered = [...filtered].sort(
        (a, b) =>
          new Date(b.publishedAt || b.createdAt).getTime() -
          new Date(a.publishedAt || a.createdAt).getTime(),
      );
    } else if (opts?.sort === "long") {
      filtered = filtered.filter((v) => v.kind === "LONG" || (v.durationMs ?? 0) >= 60_000);
    } else if (opts?.sort === "short") {
      filtered = filtered.filter((v) => v.kind === "SHORT" && (v.durationMs ?? 0) < 60_000);
    }

    const pageSlice = filtered.slice(offset, offset + limit);
    const hasMore = offset + limit < filtered.length;

    return {
      categories,
      categoryShelves,
      trendingVideos: enriched.slice(0, 12),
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
      items: pageSlice,
      total: filtered.length,
      hasMore,
      nextOffset: hasMore ? offset + limit : null,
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

    // Preserve the score ordering of the ranked SQL result.
    const items = slice.flatMap((r) => {
      const video = byId.get(r.id);
      return video ? [{ ...video, score: scoreById.get(r.id) ?? 0 }] : [];
    });

    return { items, hasMore };
  }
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
  score: number;
  id: string;
}

function decodeCursor(cursor?: string): DecodedCursor | null {
  if (!cursor) return null;
  try {
    const [score, id] = Buffer.from(cursor, "base64url").toString("utf8").split(":");
    return { score: Number(score), id: id ?? "" };
  } catch {
    return null;
  }
}