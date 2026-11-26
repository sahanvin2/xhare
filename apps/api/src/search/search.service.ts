import { Injectable } from "@nestjs/common";
import { Prisma } from "@xhare/db";
import { PrismaService } from "../prisma/prisma.service";

function resolveMediaUrl(key?: string | null): string {
  if (!key) return "";
  if (key.startsWith("http://") || key.startsWith("https://") || key.startsWith("/")) return key;
  const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");
  return `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`;
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Typo-tolerant search across users, communities, videos, posts, hashtags, and sounds.
   */
  async search(
    query: string,
    viewerId: string | undefined,
    opts: { type?: string; cursor?: string; limit?: number },
  ) {
    const q = query.trim();
    const limit = Math.min(opts.limit ?? 20, 50);
    if (!q) return { users: [], videos: [], posts: [], communities: [], hashtags: [], sounds: [] };

    const [users, videos, posts, communities, hashtags, sounds] = await Promise.all([
      opts.type === undefined || opts.type === "users" ? this.searchUsers(q, limit) : [],
      opts.type === undefined || opts.type === "videos" ? this.searchVideos(q, limit) : [],
      opts.type === undefined || opts.type === "posts" ? this.searchPosts(q, limit) : [],
      opts.type === undefined || opts.type === "communities" ? this.searchCommunities(q, limit) : [],
      opts.type === undefined || opts.type === "hashtags" ? this.searchHashtags(q, limit) : [],
      opts.type === undefined || opts.type === "sounds" ? this.searchSounds(q, limit) : [],
    ]);

    const totalCount =
      users.length + videos.length + posts.length + communities.length + hashtags.length + sounds.length;
    // Log the query for trending/analytics (best-effort, non-blocking).
    await this.prisma.client.searchQueryLog
      .create({ data: { userId: viewerId ?? null, query: q, resultCount: totalCount } })
      .catch(() => undefined);

    if (opts.type === "users") return { users };
    if (opts.type === "videos") return { videos };
    if (opts.type === "posts") return { posts };
    if (opts.type === "communities") return { communities };
    if (opts.type === "hashtags") return { hashtags };
    if (opts.type === "sounds") return { sounds };
    return { users, videos, posts, communities, hashtags, sounds };
  }

  async suggest(query?: string, limit = 6) {
    const q = (query || "").trim();
    const take = Math.min(Math.max(limit, 3), 12);

    if (!q) {
      const [videos, hashtags, users, communities, posts] = await Promise.all([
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
          take,
          include: {
            author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
            category: { select: { id: true, name: true, slug: true } },
            stats: true,
            assets: { select: { type: true, key: true, url: true } },
            hashtags: { include: { hashtag: true } },
          },
        }),
        this.prisma.client.hashtag.findMany({
          where: { deletedAt: null },
          orderBy: [{ postCount: "desc" }, { viewCount: "desc" }],
          take: 8,
        }),
        this.prisma.client.user.findMany({
          where: { deletedAt: null, isSuspended: false },
          orderBy: [{ isVerified: "desc" }, { createdAt: "desc" }],
          take: 6,
          select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
        }),
        this.prisma.client
          .$queryRawUnsafe<any[]>(
            `SELECT c.id, c.slug, c.name, c.tagline, c.category, c.avatar_url, c.banner_url,
                    GREATEST(1, (SELECT COUNT(*)::int FROM xhare_community_members m WHERE m.community_id = c.id AND COALESCE(m.status, 'ACTIVE') = 'ACTIVE')) AS member_count
             FROM xhare_communities c
             WHERE COALESCE(c.privacy, 'PUBLIC') = 'PUBLIC'
               AND COALESCE(c.approval_status, 'APPROVED') = 'APPROVED'
             ORDER BY member_count DESC, c.created_at DESC
             LIMIT 6`,
          )
          .catch(() => [] as any[]),
        this.prisma.client
          .$queryRawUnsafe<any[]>(
            `SELECT p.id, p.title, p.subtitle, p.category, p.kind, p.cover_url, p.created_at,
                    u.username AS author_username, u.display_name AS author_name, u.avatar_key AS author_avatar
             FROM xhare_posts p
             LEFT JOIN users u ON u.id = p.author_id
             WHERE p.deleted_at IS NULL
               AND COALESCE(p.is_archived, FALSE) = FALSE
               AND COALESCE(p.moderation_status, 'APPROVED') = 'APPROVED'
             ORDER BY p.created_at DESC
             LIMIT 4`,
          )
          .catch(() => [] as any[]),
      ]);
      return {
        query: "",
        videos,
        hashtags,
        users: users.map((u) => ({ ...u, avatarUrl: resolveMediaUrl(u.avatarKey), verified: Boolean(u.isVerified) })),
        communities: communities.map((c) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          tagline: c.tagline || "",
          category: c.category || "General",
          avatarUrl: resolveMediaUrl(c.avatar_url || c.banner_url) || "/icon.png",
          memberCount: Number(c.member_count || 1),
        })),
        posts: posts.map((p) => ({
          id: p.id,
          title: p.title,
          subtitle: p.subtitle || "",
          category: p.category || "Article",
          kind: p.kind || "ARTICLE",
          coverUrl: p.cover_url || null,
          authorUsername: p.author_username || "creator",
          authorName: p.author_name || "Xhare Creator",
          authorAvatar: resolveMediaUrl(p.author_avatar),
        })),
        isTrendingFallback: true,
      };
    }

    const [videos, users, posts, communities, hashtags] = await Promise.all([
      this.searchVideos(q, take),
      this.searchUsers(q, 5),
      this.searchPosts(q, 5),
      this.searchCommunities(q, 5),
      this.searchHashtags(q, 6),
    ]);
    return { query: q, videos, users, posts, communities, hashtags, isTrendingFallback: false };
  }

  private async searchUsers(q: string, limit: number) {
    const users = await this.prisma.client.user.findMany({
      where: {
        deletedAt: null,
        isSuspended: false,
        OR: [
          { username: { contains: q, mode: "insensitive" } },
          { displayName: { contains: q, mode: "insensitive" } },
        ],
      },
      take: limit,
      orderBy: { username: "asc" },
      select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
    });
    const list = users.length > 0 ? users : await this.trigramUsers(q, limit);
    return list.map((u) => ({
      ...u,
      avatarUrl: resolveMediaUrl(u.avatarKey),
      verified: Boolean(u.isVerified),
    }));
  }

  private async searchCommunities(q: string, limit: number) {
    const like = `%${q}%`;
    const rows = await this.prisma.client
      .$queryRawUnsafe<any[]>(
        `SELECT c.id, c.slug, c.name, c.tagline, c.category, c.avatar_url, c.banner_url,
                GREATEST(1, (SELECT COUNT(*)::int FROM xhare_community_members m WHERE m.community_id = c.id AND COALESCE(m.status, 'ACTIVE') = 'ACTIVE')) AS member_count
         FROM xhare_communities c
         WHERE COALESCE(c.approval_status, 'APPROVED') = 'APPROVED'
           AND (c.name ILIKE $1 OR c.slug ILIKE $1 OR COALESCE(c.tagline, '') ILIKE $1 OR COALESCE(c.category, '') ILIKE $1)
         ORDER BY member_count DESC, c.created_at DESC
         LIMIT $2`,
        like,
        limit,
      )
      .catch(() => [] as any[]);
    return rows.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      tagline: c.tagline || "",
      category: c.category || "General",
      avatarUrl: resolveMediaUrl(c.avatar_url || c.banner_url) || "/icon.png",
      memberCount: Number(c.member_count || 1),
    }));
  }

  private async searchPosts(q: string, limit: number) {
    const like = `%${q}%`;
    const rows = await this.prisma.client
      .$queryRawUnsafe<any[]>(
        `SELECT p.id, p.title, p.subtitle, p.category, p.kind, p.cover_url, p.created_at,
                u.username AS author_username, u.display_name AS author_name, u.avatar_key AS author_avatar
         FROM xhare_posts p
         LEFT JOIN users u ON u.id = p.author_id
         WHERE p.deleted_at IS NULL
           AND COALESCE(p.is_archived, FALSE) = FALSE
           AND COALESCE(p.moderation_status, 'APPROVED') = 'APPROVED'
           AND (p.title ILIKE $1 OR COALESCE(p.subtitle, '') ILIKE $1 OR COALESCE(p.body, '') ILIKE $1 OR COALESCE(p.category, '') ILIKE $1)
         ORDER BY p.created_at DESC
         LIMIT $2`,
        like,
        limit,
      )
      .catch(() => [] as any[]);
    return rows.map((p) => ({
      id: p.id,
      title: p.title,
      subtitle: p.subtitle || "",
      category: p.category || "Article",
      kind: p.kind || "ARTICLE",
      coverUrl: p.cover_url || null,
      authorUsername: p.author_username || "creator",
      authorName: p.author_name || "Xhare Creator",
      authorAvatar: resolveMediaUrl(p.author_avatar),
    }));
  }

  private async searchVideos(q: string, limit: number) {
    return this.prisma.client.video.findMany({
      where: {
        status: "PUBLISHED",
        visibility: "PUBLIC",
        deletedAt: null,
        AND: [
          {
            OR: [
              { assets: { none: { type: "hls" } } },
              { assets: { some: { type: { startsWith: "hls_" } } } },
            ],
          },
          {
            OR: [
              { caption: { contains: q, mode: "insensitive" } },
              { title: { contains: q, mode: "insensitive" } },
              { seoTitle: { contains: q, mode: "insensitive" } },
              { seoDescription: { contains: q, mode: "insensitive" } },
              { category: { name: { contains: q, mode: "insensitive" } } },
              { hashtags: { some: { hashtag: { name: { contains: q, mode: "insensitive" } } } } },
              { author: { username: { contains: q, mode: "insensitive" } } },
              { author: { displayName: { contains: q, mode: "insensitive" } } },
            ],
          },
        ],
      },
      take: limit,
      orderBy: [{ stats: { viewCount: "desc" } }, { publishedAt: "desc" }],
      include: {
        author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
        category: { select: { id: true, name: true, slug: true } },
        stats: true,
        assets: { select: { type: true, key: true, url: true } },
        hashtags: { include: { hashtag: true } },
      },
    });
  }

  private async searchHashtags(q: string, limit: number) {
    return this.prisma.client.hashtag.findMany({
      where: {
        deletedAt: null,
        OR: [{ name: { contains: q, mode: "insensitive" } }, { slug: { contains: q, mode: "insensitive" } }],
      },
      take: limit,
      orderBy: { postCount: "desc" },
    });
  }

  private async searchSounds(q: string, limit: number) {
    return this.prisma.client.sound.findMany({
      where: {
        deletedAt: null,
        OR: [{ title: { contains: q, mode: "insensitive" } }, { artist: { contains: q, mode: "insensitive" } }],
      },
      take: limit,
      orderBy: { createdAt: "desc" },
      include: { creator: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
    });
  }

  private async trigramUsers(q: string, limit: number) {
    try {
      return await this.prisma.client.$queryRaw<{ id: string; username: string; display_name: string; avatar_key: string | null; is_verified: boolean }[]>(Prisma.sql`
        SELECT id, username, display_name, avatar_key, is_verified
        FROM users
        WHERE deleted_at IS NULL
          AND (similarity(username, ${q}) > 0.2 OR similarity(display_name, ${q}) > 0.2)
        ORDER BY greatest(similarity(username, ${q}), similarity(display_name, ${q})) DESC
        LIMIT ${limit}
      `).then((rows) =>
        rows.map((r) => ({
          id: r.id,
          username: r.username,
          displayName: r.display_name,
          avatarKey: r.avatar_key,
          isVerified: r.is_verified,
        })),
      );
    } catch {
      // pg_trgm not installed — ILIKE already produced the best available result.
      return [];
    }
  }
}