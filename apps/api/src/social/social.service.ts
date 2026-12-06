import { BadRequestException, ForbiddenException, Injectable, NotFoundException, OnModuleInit, UnauthorizedException } from "@nestjs/common";
import type { Response } from "express";
import { getOrBuildCachedWebp, optimizeDataUriToWebp } from "../common/image-optimizer";
import { ContentClassificationService } from "../discovery/content-classification.service";
import { ContentEligibilityService } from "../discovery/content-eligibility.service";
import { detectLanguage, sanitizeRichText } from "../discovery/discovery.types";
import { TaxonomyService } from "../discovery/taxonomy.service";
import { UserInterestService } from "../discovery/user-interest.service";
import { PrismaService } from "../prisma/prisma.service";
import { isGatedPost, redactPostForViewer } from "./post-access";

export interface PostAttachment {
  id: string;
  label: string;
  url: string;
  provider: string; // 'GDRIVE' | 'MEGA' | 'DROPBOX' | 'MEDIAFIRE' | 'ONEDRIVE' | 'GITHUB' | 'DIRECT'
  fileSize?: string;
  fileType?: string; // 'Movie' | 'Software' | 'Assets & Presets' | '3D Models' | 'Courses' | 'Document' | 'Other'
  downloads: number;
}

export interface PostRow {
  id: string;
  author_id: string;
  author_username: string;
  author_display_name: string;
  author_avatar_url: string | null;
  author_verified: boolean;
  community_id: string | null;
  kind: string; // 'ARTICLE' | 'POST' | 'VIDEO_POST' | 'RESOURCE' | 'COLLAB'
  title: string;
  subtitle: string | null;
  body: string;
  category: string;
  tags: string[];
  cover_url: string | null;
  video_id: string | null;
  video_url: string | null;
  video_title: string | null;
  video_poster_url?: string | null;
  media_position?: string | null; // 'TOP' | 'BOTTOM'
  attachments?: PostAttachment[] | string | null;
  read_time_min: number;
  view_count: number;
  read_count: number;
  total_read_sec: number;
  like_count: number;
  comment_count: number;
  share_count: number;
  save_count: number;
  is_collab: boolean;
  collab_type: string | null;
  collab_entries: Array<{
    id: string;
    authorUsername: string;
    authorName: string;
    role: string;
    content: string;
    videoUrl?: string | null;
    createdAt: string;
  }>;
  created_at: Date | string;
  updated_at: Date | string;
  is_archived?: boolean;
  archived_at?: Date | string | null;
  comments_disabled?: boolean;
  topic_slugs?: string[] | string | null;
  language?: string | null;
  deleted_at?: Date | string | null;
  moderation_status?: string | null;
  community_name?: string | null;
  community_slug?: string | null;
  community_privacy?: string | null;
}

function resolveCommunityMediaUrl(
  communityId: string,
  kind: "avatar" | "banner",
  raw: string | null | undefined,
  fallback = "",
): string {
  const val = (raw || "").trim();
  if (!val) return fallback;
  if (val.startsWith("data:")) {
    const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");
    return `${apiOrigin}/api/v1/communities/${encodeURIComponent(communityId)}/${kind}`;
  }
  return val;
}

function resolvePublicAvatarUrl(raw: string | null | undefined, username?: string | null): string {
  const val = (raw || "").trim();
  if (val) {
    if (val.startsWith("http://") || val.startsWith("https://") || val.startsWith("/")) return val;
    const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");
    return `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(val)}`;
  }
  if ((username || "").toLowerCase() === "sahan") return "/icon.png";
  return "";
}

function detectProviderFromUrl(url: string): string {
  const lower = (url || "").toLowerCase();
  if (lower.includes("drive.google.com") || lower.includes("docs.google.com")) return "GDRIVE";
  if (lower.includes("mega.nz") || lower.includes("mega.co.nz")) return "MEGA";
  if (lower.includes("dropbox.com")) return "DROPBOX";
  if (lower.includes("mediafire.com")) return "MEDIAFIRE";
  if (lower.includes("1drv.ms") || lower.includes("onedrive.live.com") || lower.includes("sharepoint.com")) return "ONEDRIVE";
  if (lower.includes("github.com") || lower.includes("githubusercontent.com")) return "GITHUB";
  if (lower.includes("t.me") || lower.includes("telegram")) return "TELEGRAM";
  return "DIRECT";
}

function normalizeLegacyXhareUrl(raw: string): string {
  return raw.replace(/^https?:\/\/a\.xhare\.cc(?=\/|$|\?|#)/i, "https://xhare.cc");
}

function normalizeAttachments(raw: unknown): PostAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: PostAttachment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const url = normalizeLegacyXhareUrl(String(obj.url || "").trim());
    if (!url || !/^https?:\/\//i.test(url)) continue;
    const label = String(obj.label || "External Download").trim().slice(0, 120);
    const provider = String(obj.provider || detectProviderFromUrl(url)).trim().toUpperCase().slice(0, 24);
    const fileSize = obj.fileSize ? String(obj.fileSize).trim().slice(0, 32) : undefined;
    const fileType = obj.fileType ? String(obj.fileType).trim().slice(0, 48) : "Other";
    const id = String(obj.id || `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    const downloads = Math.max(0, Number(obj.downloads) || 0);
    out.push({ id, label, url, provider, fileSize, fileType, downloads });
  }
  return out.slice(0, 120);
}

export interface CommunityRow {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: string;
  privacy: string; // 'PUBLIC' | 'PRIVATE'
  banner_url: string;
  avatar_url?: string | null;
  icon_key: string;
  rules: string[];
  creator_id: string;
  creator_username: string;
  member_count: number;
  post_count: number;
  collab_count: number;
  pending_members_count?: number;
  pending_posts_count?: number;
  allow_collab: boolean;
  approval_status?: string; // 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED'
  require_rule_acceptance?: boolean;
  require_post_approval?: boolean;
  created_at: Date | string;
}

@Injectable()
export class SocialService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classifier: ContentClassificationService,
    private readonly eligibility: ContentEligibilityService,
    private readonly taxonomy: TaxonomyService,
    private readonly interests: UserInterestService,
  ) {}

  async onModuleInit() {
    await this.ensureTablesAndSeed();
  }

  private async ensureTablesAndSeed() {
    try {
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_communities (
          id TEXT PRIMARY KEY,
          slug TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          tagline TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'Creators',
          privacy TEXT NOT NULL DEFAULT 'PUBLIC',
          banner_url TEXT NOT NULL DEFAULT '/images/og-image.jpg',
          icon_key TEXT NOT NULL DEFAULT 'communities',
          rules JSONB NOT NULL DEFAULT '[]'::jsonb,
          creator_id TEXT NOT NULL DEFAULT 'usr_sahan',
          creator_username TEXT NOT NULL DEFAULT 'sahan',
          member_count INT NOT NULL DEFAULT 1,
          post_count INT NOT NULL DEFAULT 0,
          collab_count INT NOT NULL DEFAULT 0,
          allow_collab BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_community_members (
          community_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'MEMBER',
          joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (community_id, user_id)
        );
      `);

      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_posts (
          id TEXT PRIMARY KEY,
          author_id TEXT NOT NULL,
          author_username TEXT NOT NULL,
          author_display_name TEXT NOT NULL,
          author_avatar_url TEXT,
          author_verified BOOLEAN NOT NULL DEFAULT FALSE,
          community_id TEXT,
          kind TEXT NOT NULL DEFAULT 'ARTICLE',
          title TEXT NOT NULL,
          subtitle TEXT,
          body TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'General',
          tags JSONB NOT NULL DEFAULT '[]'::jsonb,
          cover_url TEXT,
          video_id TEXT,
          video_url TEXT,
          video_title TEXT,
          read_time_min INT NOT NULL DEFAULT 2,
          view_count INT NOT NULL DEFAULT 0,
          read_count INT NOT NULL DEFAULT 0,
          total_read_sec INT NOT NULL DEFAULT 0,
          like_count INT NOT NULL DEFAULT 0,
          comment_count INT NOT NULL DEFAULT 0,
          share_count INT NOT NULL DEFAULT 0,
          save_count INT NOT NULL DEFAULT 0,
          is_collab BOOLEAN NOT NULL DEFAULT FALSE,
          collab_type TEXT,
          collab_entries JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_post_likes (
          post_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (post_id, user_id)
        );
      `);

      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_post_saves (
          post_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (post_id, user_id)
        );
      `);

      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_link_clicks (
          id TEXT PRIMARY KEY,
          target_type TEXT NOT NULL,
          target_id TEXT NOT NULL,
          creator_id TEXT,
          url TEXT NOT NULL,
          label TEXT,
          surface TEXT,
          viewer_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.prisma.client.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_xhare_lc_target ON xhare_link_clicks(target_type, target_id);`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS idx_xhare_lc_creator ON xhare_link_clicks(creator_id, created_at DESC);`,
      );

      // Idempotent schema extensions for media placement, poster preview, external downloads & full Communities governance
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS media_position TEXT NOT NULL DEFAULT 'BOTTOM'`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS video_poster_url TEXT`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'APPROVED'`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_posts ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_communities ADD COLUMN IF NOT EXISTS avatar_url TEXT`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_communities ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'APPROVED'`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_communities ADD COLUMN IF NOT EXISTS require_rule_acceptance BOOLEAN NOT NULL DEFAULT FALSE`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_communities ADD COLUMN IF NOT EXISTS require_post_approval BOOLEAN NOT NULL DEFAULT FALSE`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_community_members ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE'`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `ALTER TABLE xhare_community_members ADD COLUMN IF NOT EXISTS rules_accepted BOOLEAN NOT NULL DEFAULT TRUE`,
      );

      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_post_comments (
          id TEXT PRIMARY KEY,
          post_id TEXT NOT NULL,
          parent_id TEXT,
          author_id TEXT NOT NULL,
          author_username TEXT NOT NULL,
          author_display_name TEXT NOT NULL,
          author_avatar_url TEXT,
          author_verified BOOLEAN NOT NULL DEFAULT FALSE,
          body TEXT NOT NULL,
          like_count INT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_community_messages (
          id TEXT PRIMARY KEY,
          community_id TEXT NOT NULL,
          sender_id TEXT NOT NULL,
          sender_username TEXT NOT NULL,
          sender_display_name TEXT NOT NULL,
          sender_avatar_url TEXT,
          sender_verified BOOLEAN NOT NULL DEFAULT FALSE,
          body TEXT NOT NULL,
          topic_tag TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      // Ensure starter community hubs exist with real dynamic counts (ZERO synthetic/fake posts, likes, comments or views)
      const existingComms = await this.prisma.client.$queryRawUnsafe<Array<{ cnt: number }>>(
        `SELECT COUNT(*)::int AS cnt FROM xhare_communities`,
      );
      if ((existingComms?.[0]?.cnt ?? 0) === 0) {
        const seedCommunities = [
          {
            id: "comm_sl_creators",
            slug: "srilanka-creators",
            name: "Sri Lanka Creators & Filmmakers",
            tagline: "r/srilanka-creators · Film, cinematography, audio & storytelling across Sri Lanka",
            description:
              "The flagship community for Sri Lankan video creators, editors, writers, and storytellers on Xhare. Share cuts for feedback, start co-productions, and collaborate on articles and films.",
            category: "Filmmaking & Creators",
            privacy: "PUBLIC",
            banner_url: "https://vz-06af7a96-1ff.b-cdn.net/50beecd3-9111-4b2c-bb6b-c9e302a81c50/thumbnail.jpg",
            icon_key: "live",
            rules: JSON.stringify([
              "Constructive feedback on cuts, scripts, and articles",
              "Credit all co-creators on collaborative videos & posts",
              "Include resolution or gear details when sharing production tests",
            ]),
            creator_id: "usr_sahan",
            creator_username: "sahan",
          },
          {
            id: "comm_sinhala_cinema",
            slug: "sinhala-cinema-club",
            name: "Sinhala Cinema & Subtitles Hub",
            tagline: "r/sinhala-cinema-club · Classic films, Sinhala dubs, reviews & community .srt/.vtt tracks",
            description:
              "Discuss world cinema, Sinhala dubbed classics, subtitle timing, and collaborative movie reviews. Coordinate community .srt / .vtt subtitle releases here.",
            category: "Movies & Cinema",
            privacy: "PUBLIC",
            banner_url: "https://vz-06af7a96-1ff.b-cdn.net/86f70a6b-5bda-4deb-a323-795170272ba5/thumbnail.jpg",
            icon_key: "playCircle",
            rules: JSON.stringify([
              "Tag movie release year and language clearly",
              "Upload UTF-8 .srt or .vtt tracks directly to the video CC menu",
              "Keep review discussions spoiler-tagged when needed",
            ]),
            creator_id: "usr_vindula",
            creator_username: "vindula",
          },
          {
            id: "comm_tech_ai",
            slug: "tech-builders-lk",
            name: "Tech, AI & Web Builders",
            tagline: "r/tech-builders-lk · Engineering deep dives, design systems & collaborative tutorials",
            description:
              "A collaborative group for developers, designers, and tech educators building modern apps, streaming architectures, and open articles.",
            category: "Technology",
            privacy: "PUBLIC",
            banner_url: "/images/og-image.jpg",
            icon_key: "cpu",
            rules: JSON.stringify([
              "Share reproducible benchmarks or architecture notes",
              "Open Collab threads welcome co-authors and video demos",
            ]),
            creator_id: "usr_sahan",
            creator_username: "sahan",
          },
        ];

        for (const c of seedCommunities) {
          await this.prisma.client.$executeRawUnsafe(
            `INSERT INTO xhare_communities (id, slug, name, tagline, description, category, privacy, banner_url, icon_key, rules, creator_id, creator_username, member_count, post_count, collab_count, allow_collab)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,1,0,0,TRUE)
             ON CONFLICT (id) DO NOTHING`,
            c.id,
            c.slug,
            c.name,
            c.tagline,
            c.description,
            c.category,
            c.privacy,
            c.banner_url,
            c.icon_key,
            c.rules,
            c.creator_id,
            c.creator_username,
          );
        }

        await this.prisma.client.$executeRawUnsafe(
          `INSERT INTO xhare_community_members (community_id, user_id, role) VALUES
           ('comm_sl_creators', 'usr_sahan', 'ADMIN'),
           ('comm_sinhala_cinema', 'usr_vindula', 'ADMIN'),
           ('comm_tech_ai', 'usr_sahan', 'ADMIN')
           ON CONFLICT DO NOTHING`,
        );
      }

      // Purge any legacy synthetic demo posts/comments/messages so 100% of visible data is genuine user-created content
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_posts WHERE id IN (
          'post_cinema_streaming_guide',
          'post_woodworking_story',
          'post_vindula_creative_notes',
          'cpost_collab_shortfilm_lk',
          'cpost_cinema_subs_collab'
        )`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_post_comments WHERE id IN ('pcmt_1', 'pcmt_2', 'pcmt_3')`,
      );
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_community_messages WHERE id IN ('cmsg_1', 'cmsg_2', 'cmsg_3')`,
      );
    } catch {}
  }

  private async resolveAuthor(userId?: string) {
    if (userId) {
      const u = await this.prisma.client.user
        .findUnique({ where: { id: userId } })
        .catch(() => null);
      if (u) {
        return {
          id: u.id,
          username: u.username,
          displayName: u.displayName || u.username,
          avatarUrl: resolvePublicAvatarUrl(u.avatarKey, u.username) || null,
          verified: Boolean(u.isVerified),
        };
      }
    }
    return {
      id: "usr_sahan",
      username: "sahan",
      displayName: "Sahan Nawarathne",
      avatarUrl: "/icon.png",
      verified: true,
    };
  }

  private mapPost(row: PostRow, likedSet?: Set<string>, savedSet?: Set<string>) {
    const tags = Array.isArray(row.tags)
      ? row.tags
      : typeof row.tags === "string"
        ? (() => {
            try {
              return JSON.parse(row.tags);
            } catch {
              return [];
            }
          })()
        : [];
    const collabEntries = Array.isArray(row.collab_entries)
      ? row.collab_entries
      : typeof row.collab_entries === "string"
        ? (() => {
            try {
              return JSON.parse(row.collab_entries);
            } catch {
              return [];
            }
          })()
        : [];
    const attachments: PostAttachment[] = Array.isArray(row.attachments)
      ? row.attachments
      : typeof row.attachments === "string"
        ? (() => {
            try {
              const parsed = JSON.parse(row.attachments);
              return Array.isArray(parsed) ? parsed : [];
            } catch {
              return [];
            }
          })()
        : [];

    const topicSlugs: string[] = Array.isArray(row.topic_slugs)
      ? row.topic_slugs.map(String)
      : typeof row.topic_slugs === "string"
        ? (() => {
            try {
              const p = JSON.parse(row.topic_slugs);
              return Array.isArray(p) ? p.map(String) : [];
            } catch {
              return [];
            }
          })()
        : [];

    return {
      id: row.id,
      contentKey: `post:${row.id}`,
      authorId: row.author_id,
      author: {
        id: row.author_id,
        username: row.author_username,
        displayName: row.author_display_name,
        avatarUrl: resolvePublicAvatarUrl(row.author_avatar_url, row.author_username),
        verified: Boolean(row.author_verified),
      },
      communityId: row.community_id,
      communityName: row.community_name || null,
      communitySlug: row.community_slug || null,
      communityPrivacy: row.community_privacy || null,
      kind: row.kind || "ARTICLE",
      title: row.title,
      subtitle: row.subtitle || "",
      body: row.body,
      category: row.category || "General",
      topicSlugs,
      language: row.language || "en",
      tags,
      coverUrl: row.cover_url || null,
      videoId: row.video_id || null,
      videoUrl: row.video_url || null,
      videoTitle: row.video_title || null,
      videoPosterUrl: row.video_poster_url || row.cover_url || null,
      mediaPosition: row.media_position === "TOP" ? "TOP" : "BOTTOM",
      attachments,
      readTimeMin: Number(row.read_time_min) || 1,
      viewCount: Number(row.view_count) || 0,
      readCount: Number(row.read_count) || 0,
      totalReadSec: Number(row.total_read_sec) || 0,
      likeCount: Number(row.like_count) || 0,
      commentCount: Number(row.comment_count) || 0,
      shareCount: Number(row.share_count) || 0,
      saveCount: Number(row.save_count) || 0,
      liked: likedSet ? likedSet.has(row.id) : false,
      saved: savedSet ? savedSet.has(row.id) : false,
      isArchived: Boolean(row.is_archived),
      archivedAt: row.archived_at ? String(row.archived_at) : null,
      commentsDisabled: Boolean(row.comments_disabled),
      isCollab: Boolean(row.is_collab),
      collabType: row.collab_type || null,
      collabEntries,
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      updatedAt:
        row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    };
  }

  /* -------------------------------------------------------------------------
   * POSTS & ARTICLES FEED (Standalone + Public Community Posts for Reach)
   * ----------------------------------------------------------------------- */

  async listIndependentPosts(opts: {
    viewerId?: string;
    filter?: string;
    category?: string;
    topic?: string;
    authorId?: string;
    q?: string;
  }) {
    const isMine = opts.filter === "mine" && Boolean(opts.viewerId);
    const rows = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT p.*,
              COALESCE(NULLIF(u.avatar_key, ''), p.author_avatar_url) AS author_avatar_url,
              c.name AS community_name, c.slug AS community_slug, c.privacy AS community_privacy
       FROM xhare_posts p
       LEFT JOIN users u ON u.id = p.author_id
       LEFT JOIN xhare_communities c ON c.id = p.community_id
       WHERE (
           p.community_id IS NULL
           OR (
             COALESCE(c.privacy, 'PUBLIC') = 'PUBLIC'
             AND COALESCE(c.approval_status, 'APPROVED') = 'APPROVED'
             AND COALESCE(p.moderation_status, 'APPROVED') = 'APPROVED'
           )
         )
         AND p.deleted_at IS NULL
         ${isMine ? "" : "AND COALESCE(p.is_archived, FALSE) = FALSE"}
       ORDER BY p.created_at DESC
       LIMIT 1000`,
    );

    const likedSet = new Set<string>();
    const savedSet = new Set<string>();
    const followingIds = new Set<string>();
    const followedCreators: Array<{
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string;
      verified: boolean;
    }> = [];

    const exclusions = await this.eligibility.getViewerExclusions(opts.viewerId);
    const profile =
      opts.viewerId && (!opts.filter || opts.filter === "for_you")
        ? await this.interests.getLiveProfile(opts.viewerId)
        : null;

    if (opts.viewerId) {
      const [likes, saves] = await Promise.all([
        this.prisma.client.$queryRawUnsafe<Array<{ post_id: string }>>(
          `SELECT post_id FROM xhare_post_likes WHERE user_id = $1`,
          opts.viewerId,
        ),
        this.prisma.client.$queryRawUnsafe<Array<{ post_id: string }>>(
          `SELECT post_id FROM xhare_post_saves WHERE user_id = $1`,
          opts.viewerId,
        ),
      ]);
      for (const l of likes) likedSet.add(l.post_id);
      for (const s of saves) savedSet.add(s.post_id);

      if (opts.filter === "following") {
        const follows = await this.prisma.client.follow
          .findMany({
            where: { followerId: opts.viewerId },
            include: {
              targetUser: {
                select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 40,
          })
          .catch(() => []);
        const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");
        for (const f of follows) {
          if (exclusions.blockedCreatorIds.has(f.targetUserId) || exclusions.mutedCreatorIds.has(f.targetUserId)) {
            continue;
          }
          followingIds.add(f.targetUserId);
          followedCreators.push({
            id: f.targetUser.id,
            username: f.targetUser.username,
            displayName: f.targetUser.displayName,
            avatarUrl: f.targetUser.avatarKey
              ? f.targetUser.avatarKey.startsWith("http") || f.targetUser.avatarKey.startsWith("/")
                ? f.targetUser.avatarKey
                : `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(f.targetUser.avatarKey)}`
              : "",
            verified: Boolean(f.targetUser.isVerified),
          });
        }
      }
    }

    let items = rows
      .map((r) => this.mapPost(r, likedSet, savedSet))
      .filter((p) => {
        if (isMine && p.authorId === opts.viewerId) return true;
        if (exclusions.blockedCreatorIds.has(p.authorId)) return false;
        if (exclusions.mutedCreatorIds.has(p.authorId)) return false;
        if (exclusions.hiddenContentKeys.has(`post:${p.id}`)) return false;
        if (exclusions.notInterestedContentKeys.has(`post:${p.id}`)) return false;
        return true;
      });

    if (opts.authorId) {
      const cleanAuthor = opts.authorId.toLowerCase().replace(/^@/, "");
      items = items.filter(
        (p) =>
          p.authorId.toLowerCase() === cleanAuthor ||
          p.author.username.toLowerCase() === cleanAuthor,
      );
    }
    if (opts.filter === "following") {
      items = items.filter((p) => followingIds.has(p.authorId));
    } else if (opts.filter === "articles") {
      items = items.filter((p) => p.kind === "ARTICLE" || p.kind === "POST");
    } else if (opts.filter === "video") {
      items = items.filter((p) => p.kind === "VIDEO_POST" || Boolean(p.videoId || p.videoUrl));
    } else if (opts.filter === "downloads") {
      items = items.filter((p) => p.attachments.length > 0 || p.kind === "RESOURCE");
    } else if (opts.filter === "saved") {
      items = items.filter((p) => savedSet.has(p.id));
    } else if (opts.filter === "mine" && opts.viewerId) {
      items = items.filter((p) => p.authorId === opts.viewerId);
    } else if (opts.filter === "trending") {
      items = [...items].sort((a, b) => {
        const ageA = Math.max(1, (Date.now() - new Date(a.createdAt).getTime()) / 3_600_000);
        const ageB = Math.max(1, (Date.now() - new Date(b.createdAt).getTime()) / 3_600_000);
        const scoreA = (a.saveCount * 3 + a.likeCount * 1.5 + a.shareCount * 2.5 + Math.log1p(a.viewCount)) / Math.pow(ageA + 4, 0.9);
        const scoreB = (b.saveCount * 3 + b.likeCount * 1.5 + b.shareCount * 2.5 + Math.log1p(b.viewCount)) / Math.pow(ageB + 4, 0.9);
        return scoreB - scoreA;
      });
    } else if (profile && profile.interests.size > 0 && (!opts.filter || opts.filter === "for_you")) {
      items = [...items].sort((a, b) => {
        const affA = Math.max(0, ...a.topicSlugs.map((s) => profile.interests.get(s) ?? 0));
        const affB = Math.max(0, ...b.topicSlugs.map((s) => profile.interests.get(s) ?? 0));
        const recA = 1 / (1 + Math.max(0, (Date.now() - new Date(a.createdAt).getTime()) / 86_400_000) / 5);
        const recB = 1 / (1 + Math.max(0, (Date.now() - new Date(b.createdAt).getTime()) / 86_400_000) / 5);
        return affB * 0.65 + recB * 0.35 - (affA * 0.65 + recA * 0.35);
      });
    }

    const activeTopicParam = (opts.topic || opts.category || "").trim();
    if (activeTopicParam && activeTopicParam.toLowerCase() !== "all") {
      const resolvedTopic = await this.taxonomy.resolveSlug(activeTopicParam);
      const { flat } = await this.taxonomy.getAllTopics(false);
      const matchingSlugs = new Set<string>([activeTopicParam.toLowerCase()]);
      if (resolvedTopic) {
        matchingSlugs.add(resolvedTopic.slug);
        for (const t of flat) {
          if (t.parentId === resolvedTopic.id) matchingSlugs.add(t.slug);
        }
      }
      const cat = activeTopicParam.toLowerCase();
      items = items.filter(
        (p) =>
          p.topicSlugs.some((s) => matchingSlugs.has(s.toLowerCase())) ||
          p.category.toLowerCase().includes(cat) ||
          (resolvedTopic && p.category.toLowerCase().includes(resolvedTopic.name.toLowerCase())) ||
          p.tags.some((t: string) => matchingSlugs.has(t.toLowerCase()) || t.toLowerCase() === cat) ||
          p.attachments.some((a) => (a.fileType || "").toLowerCase().includes(cat)),
      );
    }

    if (opts.q && opts.q.trim()) {
      const term = opts.q.trim().toLowerCase();
      items = items.filter(
        (p) =>
          p.title.toLowerCase().includes(term) ||
          p.subtitle.toLowerCase().includes(term) ||
          p.body.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term) ||
          p.topicSlugs.some((s) => s.toLowerCase().includes(term)) ||
          p.author.displayName.toLowerCase().includes(term) ||
          p.author.username.toLowerCase().includes(term) ||
          p.tags.some((t: string) => t.toLowerCase().includes(term)) ||
          p.attachments.some(
            (a) =>
              a.label.toLowerCase().includes(term) ||
              a.provider.toLowerCase().includes(term) ||
              (a.fileType || "").toLowerCase().includes(term),
          ),
      );
    }

    return {
      items: items.map((p) => redactPostForViewer(p, opts.viewerId)),
      followedCreators,
    };
  }

  /**
   * Authoritative individual post detail endpoint supporting `/posts/:id`.
   * Enforces private community authorization, archived/deleted rules, blocks, and returns related content.
   */
  async getPostById(postId: string, viewerId?: string) {
    const rows = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT p.*,
              COALESCE(NULLIF(u.avatar_key, ''), p.author_avatar_url) AS author_avatar_url,
              c.name AS community_name, c.slug AS community_slug, c.privacy AS community_privacy
       FROM xhare_posts p
       LEFT JOIN users u ON u.id = p.author_id
       LEFT JOIN xhare_communities c ON c.id = p.community_id
       WHERE p.id = $1`,
      postId,
    );
    const row = rows[0];
    if (!row) throw new NotFoundException("Post not found.");

    const isOfficer = viewerId ? await this.isPlatformOfficer(viewerId) : false;
    const perm = await this.eligibility.canViewPost(row, viewerId, isOfficer);
    if (!perm.allowed) {
      if (perm.statusCode === 403) throw new ForbiddenException(perm.reason);
      throw new NotFoundException(perm.reason);
    }

    const likedSet = new Set<string>();
    const savedSet = new Set<string>();
    let isFollowingAuthor = false;

    if (viewerId) {
      const [likes, saves, follow] = await Promise.all([
        this.prisma.client.$queryRawUnsafe<Array<{ post_id: string }>>(
          `SELECT post_id FROM xhare_post_likes WHERE user_id = $1 AND post_id = $2`,
          viewerId,
          postId,
        ),
        this.prisma.client.$queryRawUnsafe<Array<{ post_id: string }>>(
          `SELECT post_id FROM xhare_post_saves WHERE user_id = $1 AND post_id = $2`,
          viewerId,
          postId,
        ),
        this.prisma.client.follow.findUnique({
          where: { followerId_targetUserId: { followerId: viewerId, targetUserId: row.author_id } },
          select: { id: true },
        }),
      ]);
      if (likes.length > 0) likedSet.add(postId);
      if (saves.length > 0) savedSet.add(postId);
      isFollowingAuthor = Boolean(follow);
    }

    const mapped = this.mapPost(row, likedSet, savedSet);

    let videoAvailability: { available: boolean; reason?: string } = { available: true };
    if (mapped.videoId) {
      const v = await this.prisma.client.video
        .findUnique({ where: { id: mapped.videoId }, select: { status: true, deletedAt: true, visibility: true } })
        .catch(() => null);
      if (!v || v.deletedAt || v.status === "REMOVED" || v.status === "RESTRICTED") {
        videoAvailability = { available: false, reason: "The referenced video is no longer available." };
      } else if (v.visibility === "PRIVATE" && viewerId !== row.author_id && !isOfficer) {
        videoAvailability = { available: false, reason: "This attached video is private." };
      }
    }

    const relatedRows = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT p.*,
              COALESCE(NULLIF(u.avatar_key, ''), p.author_avatar_url) AS author_avatar_url,
              c.name AS community_name, c.slug AS community_slug, c.privacy AS community_privacy
       FROM xhare_posts p
       LEFT JOIN users u ON u.id = p.author_id
       LEFT JOIN xhare_communities c ON c.id = p.community_id
       WHERE p.id <> $1
         AND (p.community_id IS NULL OR (COALESCE(c.privacy, 'PUBLIC') = 'PUBLIC' AND COALESCE(p.moderation_status, 'APPROVED') = 'APPROVED'))
         AND COALESCE(p.is_archived, FALSE) = FALSE
         AND p.deleted_at IS NULL
         AND (LOWER(p.category) = LOWER($2) OR p.author_id = $3)
       ORDER BY p.created_at DESC
       LIMIT 4`,
      postId,
      row.category || "General",
      row.author_id,
    );

    return {
      post: redactPostForViewer(
        {
          ...mapped,
          isFollowingAuthor,
          canManage: Boolean(viewerId && (viewerId === row.author_id || isOfficer)),
          videoAvailability,
        },
        viewerId,
      ),
      related: relatedRows.map((r) => redactPostForViewer(this.mapPost(r), viewerId)),
    };
  }

  async videoPicker(opts: { scope?: string; q?: string; userId?: string }) {
    const scope = (opts.scope || "mine").toLowerCase();
    const q = (opts.q || "").trim();
    const actor = opts.userId ? await this.resolveAuthor(opts.userId) : null;

    const apiOrigin = (process.env.API_PUBLIC_URL || "http://localhost:3001").replace(/\/+$/, "");

    const resolveThumb = (key?: string | null, hlsKey?: string | null) => {
      if (key) {
        if (key.startsWith("http://") || key.startsWith("https://") || key.startsWith("data:")) {
          return key;
        }
        if (key.startsWith("/api/v1/")) {
          return `${apiOrigin}${key}`;
        }
        if (key.startsWith("/")) {
          return key;
        }
        return `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`;
      }
      if (hlsKey && /^https:\/\/[^/]+\.b-cdn\.net\/[0-9a-f-]{36}\/playlist\.m3u8/i.test(hlsKey)) {
        return hlsKey.replace(/\/playlist\.m3u8$/i, "/thumbnail.jpg");
      }
      return null;
    };

    const resolvePlayableVideoUrl = (v: any): string | null => {
      const raw =
        v.hlsKey ||
        v.assets?.find((a: any) => a.type === "hls" || a.type === "mp4" || a.type === "raw")?.url ||
        null;
      if (!raw) return null;
      const trimmed = String(raw).trim();
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
        const cdn = (process.env.BUNNY_STREAM_CDN_HOSTNAME || "vz-06af7a96-1ff.b-cdn.net").trim();
        return `https://${cdn}/${trimmed}/playlist.m3u8`;
      }
      return trimmed;
    };

    const mapVideo = (v: any) => ({
      id: v.id,
      title: v.title || v.caption?.slice(0, 60) || "Untitled Video",
      caption: v.caption || "",
      kind: v.kind || "SHORT",
      durationMs: Number(v.durationMs ?? 0),
      width: Number(v.width ?? 0),
      height: Number(v.height ?? 0),
      thumbUrl: resolveThumb(v.thumbKey, v.hlsKey),
      videoUrl: resolvePlayableVideoUrl(v),
      views: Number(v.stats?.viewCount ?? 0),
      author: {
        id: v.author?.id || v.authorId,
        username: v.author?.username || "creator",
        displayName: v.author?.displayName || v.author?.username || "Creator",
        avatarUrl: resolveThumb(v.author?.avatarKey) || "",
        verified: Boolean(v.author?.isVerified),
      },
    });

    if (scope === "saved" && actor) {
      const saves = await this.prisma.client.save.findMany({
        where: { userId: actor.id },
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          video: {
            include: {
              author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
              stats: { select: { viewCount: true } },
              assets: { select: { type: true, url: true } },
            },
          },
        },
      });
      let items = saves
        .map((s) => s.video)
        .filter((v): v is NonNullable<typeof v> => Boolean(v && !v.deletedAt))
        .map(mapVideo);
      if (q) {
        const lower = q.toLowerCase();
        items = items.filter(
          (v) =>
            v.title.toLowerCase().includes(lower) ||
            v.caption.toLowerCase().includes(lower) ||
            v.author.username.toLowerCase().includes(lower) ||
            v.author.displayName.toLowerCase().includes(lower),
        );
      }
      return { items };
    }

    if (scope === "all") {
      const visibilityFilter = actor
        ? {
            OR: [
              { status: "PUBLISHED" as const, visibility: "PUBLIC" as const },
              { authorId: actor.id, status: { in: ["PUBLISHED" as const, "PROCESSING" as const] } },
            ],
          }
        : { status: "PUBLISHED" as const, visibility: "PUBLIC" as const };
      const videos = await this.prisma.client.video.findMany({
        where: {
          deletedAt: null,
          ...visibilityFilter,
          ...(q
            ? {
                OR: [
                  { title: { contains: q, mode: "insensitive" } },
                  { caption: { contains: q, mode: "insensitive" } },
                  { author: { username: { contains: q, mode: "insensitive" } } },
                  { author: { displayName: { contains: q, mode: "insensitive" } } },
                  { hashtags: { some: { hashtag: { name: { contains: q.replace(/^#/, ""), mode: "insensitive" } } } } },
                ],
              }
            : {}),
        },
        orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
        take: 80,
        include: {
          author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
          stats: { select: { viewCount: true } },
          assets: { select: { type: true, url: true } },
        },
      });
      return { items: videos.map(mapVideo) };
    }

    // Default: scope === 'mine'
    if (!actor) return { items: [] };
    const ownVideos = await this.prisma.client.video.findMany({
      where: {
        authorId: actor.id,
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { caption: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        author: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
        stats: { select: { viewCount: true } },
        assets: { select: { type: true, url: true } },
      },
    });
    return { items: ownVideos.map(mapVideo) };
  }

  async getStudioPostsSummary(userId?: string) {
    const author = await this.resolveAuthor(userId);
    const rows = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT p.*, c.name AS community_name, c.slug AS community_slug
       FROM xhare_posts p
       LEFT JOIN xhare_communities c ON c.id = p.community_id
       WHERE p.deleted_at IS NULL
         AND (p.author_id = $1 OR LOWER(p.author_username) = LOWER($2))
       ORDER BY p.created_at DESC`,
      author.id,
      author.username,
    );
    const allMapped = rows.map((r) => this.mapPost(r));
    const targetList = allMapped.filter(
      (p) => p.authorId === author.id || p.author.username.toLowerCase() === author.username.toLowerCase(),
    );

    const totalPosts = targetList.length;
    const totalArticles = targetList.filter((p) => p.kind === "ARTICLE").length;
    const totalVideoPosts = targetList.filter((p) => p.kind === "VIDEO_POST" || Boolean(p.videoId || p.videoUrl)).length;
    const totalViews = targetList.reduce((s, p) => s + p.viewCount, 0);
    const totalReads = targetList.reduce((s, p) => s + p.readCount, 0);
    const totalReadSec = targetList.reduce((s, p) => s + p.totalReadSec, 0);
    const totalLikes = targetList.reduce((s, p) => s + p.likeCount, 0);
    const totalComments = targetList.reduce((s, p) => s + p.commentCount, 0);
    const totalShares = targetList.reduce((s, p) => s + p.shareCount, 0);
    const totalSaves = targetList.reduce((s, p) => s + p.saveCount, 0);
    const totalDownloads = targetList.reduce(
      (s, p) => s + p.attachments.reduce((acc, a) => acc + (a.downloads || 0), 0),
      0,
    );

    const avgReadDurationSec = totalReads > 0 ? Math.round(totalReadSec / totalReads) : 0;
    const readCompletionPct =
      totalViews > 0 ? Number(Math.min(100, (totalReads / totalViews) * 100).toFixed(1)) : 0;

    const catMap = new Map<string, { name: string; count: number; views: number }>();
    for (const p of targetList) {
      const cur = catMap.get(p.category) ?? { name: p.category, count: 0, views: 0 };
      cur.count += 1;
      cur.views += p.viewCount;
      catMap.set(p.category, cur);
    }

    return {
      totalPosts,
      totalArticles,
      totalVideoPosts,
      totalViews,
      totalReads,
      avgReadDurationSec,
      readCompletionPct,
      totalLikes,
      totalComments,
      totalShares,
      totalSaves,
      totalDownloads,
      categories: Array.from(catMap.values()).sort((a, b) => b.views - a.views),
      items: targetList,
    };
  }

  async createPost(
    userId: string | undefined,
    body: {
      title?: string;
      subtitle?: string;
      body?: string;
      kind?: string;
      category?: string;
      tags?: string[];
      coverUrl?: string;
      videoId?: string;
      videoUrl?: string;
      videoTitle?: string;
      videoPosterUrl?: string;
      mediaPosition?: string;
      attachments?: PostAttachment[];
      communityId?: string | null;
      isCollab?: boolean;
      collabType?: string;
    },
  ) {
    const title = sanitizeRichText((body.title || "").trim());
    const content = sanitizeRichText((body.body || "").trim());
    if (!title || !content) {
      throw new BadRequestException("Title and post content are required.");
    }

    const author = await this.resolveAuthor(userId);
    const id = `${body.communityId ? "cpost" : "post"}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const wordCount = content.split(/\s+/).filter(Boolean).length;
    const readTimeMin = Math.max(1, Math.ceil(wordCount / 160));
    const attachments = normalizeAttachments(body.attachments);
    const kind =
      body.kind ||
      (body.isCollab
        ? "COLLAB"
        : body.videoId || body.videoUrl
          ? "VIDEO_POST"
          : attachments.length > 0
            ? "RESOURCE"
            : "ARTICLE");
    const tags = Array.isArray(body.tags)
      ? body.tags.map((t) => t.replace(/^#/, "").trim()).filter(Boolean)
      : [];
    const mediaPosition =
      body.mediaPosition === "TOP"
        ? "TOP"
        : body.mediaPosition === "BOTTOM"
          ? "BOTTOM"
          : body.videoId || body.videoUrl
            ? "TOP"
            : "BOTTOM";
    const topicSlugsInput = Array.isArray((body as any).topicSlugs)
      ? ((body as any).topicSlugs as string[]).map((s) => s.trim().toLowerCase()).filter(Boolean)
      : [];
    const classified = await this.classifier.classifyTextAndMetadata({
      title,
      excerpt: body.subtitle,
      body: content,
      category: body.category,
      creatorTopicSlugs: topicSlugsInput,
      tags,
    });
    const topicSlugs = Array.from(new Set([...topicSlugsInput, ...classified.topics.map((t) => t.slug)])).slice(0, 6);
    const language = detectLanguage(`${title} ${content.slice(0, 400)}`);

    let resolvedVideoUrl = body.videoUrl || null;
    let resolvedVideoTitle = body.videoTitle || null;
    let resolvedCoverUrl = body.coverUrl
      ? await optimizeDataUriToWebp(body.coverUrl, 1280, 84)
      : null;
    let resolvedPosterUrl = body.videoPosterUrl
      ? await optimizeDataUriToWebp(body.videoPosterUrl, 1280, 84)
      : null;

    if (body.videoId) {
      const v = await this.prisma.client.video
        .findUnique({
          where: { id: body.videoId },
          include: { assets: true },
        })
        .catch(() => null);
      if (v) {
        resolvedVideoTitle = resolvedVideoTitle || v.title || v.caption || "Attached Video";
        resolvedVideoUrl =
          resolvedVideoUrl ||
          v.hlsKey ||
          v.assets.find((a) => a.type === "hls" || a.type === "mp4" || a.type === "raw")?.url ||
          null;
        const vThumb = v.thumbKey
          ? v.thumbKey.startsWith("http") || v.thumbKey.startsWith("/")
            ? v.thumbKey
            : `/api/v1/media/view?key=${encodeURIComponent(v.thumbKey)}`
          : null;
        if (!resolvedPosterUrl && vThumb) resolvedPosterUrl = vThumb;
        if (!resolvedCoverUrl && vThumb) resolvedCoverUrl = vThumb;
      }
    }

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_posts (
        id, author_id, author_username, author_display_name, author_avatar_url, author_verified,
        community_id, kind, title, subtitle, body, category, tags, topic_slugs, language,
        cover_url, video_id, video_url, video_title, video_poster_url, media_position, attachments, read_time_min,
        view_count, read_count, total_read_sec,
        is_collab, collab_type, collab_entries
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,$23,0,0,0,$24,$25,'[]'::jsonb
      )`,
      id,
      author.id,
      author.username,
      author.displayName,
      author.avatarUrl,
      author.verified,
      body.communityId || null,
      kind,
      title,
      sanitizeRichText((body.subtitle || "").trim()) || null,
      content,
      (body.category || classified.primaryTopicSlug || "General").trim(),
      JSON.stringify(tags),
      JSON.stringify(topicSlugs),
      language,
      resolvedCoverUrl,
      body.videoId || null,
      resolvedVideoUrl,
      resolvedVideoTitle,
      resolvedPosterUrl,
      mediaPosition,
      JSON.stringify(attachments),
      readTimeMin,
      Boolean(body.isCollab),
      body.collabType || null,
    );

    if (body.communityId) {
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_communities
         SET post_count = post_count + 1,
             collab_count = collab_count + CASE WHEN $2 THEN 1 ELSE 0 END
         WHERE id = $1`,
        body.communityId,
        Boolean(body.isCollab),
      );
    }

    // Immediately classify & index into XHARE Discovery Engine
    await this.classifier.indexPost(id).catch(() => {});

    const rows = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT * FROM xhare_posts WHERE id = $1`,
      id,
    );
    return this.mapPost(rows[0]!);
  }

  private async assertCanManagePost(postId: string, actorId: string | undefined) {
    const existing = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT * FROM xhare_posts WHERE id = $1`,
      postId,
    );
    const cur = existing[0];
    if (!cur) throw new NotFoundException("Post not found.");
    if (!actorId) throw new ForbiddenException("Sign in to manage this post.");
    const officer = await this.isPlatformOfficer(actorId);
    let commModerator = false;
    if (cur.community_id && !officer && cur.author_id !== actorId) {
      const commRows = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
        `SELECT * FROM xhare_communities WHERE id = $1`,
        cur.community_id,
      );
      const mem = await this.getCommunityMembership(cur.community_id, actorId);
      commModerator =
        commRows[0]?.creator_id === actorId ||
        mem?.role === "ADMIN" ||
        mem?.role === "MODERATOR";
    }
    if (cur.author_id !== actorId && !officer && !commModerator) {
      throw new ForbiddenException("Only the post author, community moderator, or an administrator may perform this action.");
    }
    return cur;
  }

  async updatePost(
    postId: string,
    body: {
      kind?: string;
      title?: string;
      subtitle?: string;
      body?: string;
      category?: string;
      topicSlugs?: string[];
      coverUrl?: string;
      tags?: string[];
      mediaPosition?: string;
      videoId?: string | null;
      videoUrl?: string | null;
      videoTitle?: string | null;
      videoPosterUrl?: string | null;
      attachments?: PostAttachment[];
      commentsDisabled?: boolean;
    },
    actorId?: string,
  ) {
    const cur = await this.assertCanManagePost(postId, actorId);
    const nextKind = body.kind?.trim()
      ? ["ARTICLE", "VIDEO_POST", "RESOURCE", "POST", "COLLAB"].includes(body.kind.trim().toUpperCase())
        ? body.kind.trim().toUpperCase()
        : cur.kind
      : cur.kind;
    const nextTitle = body.title?.trim() ? sanitizeRichText(body.title.trim()) : cur.title;
    const nextSubtitle = body.subtitle !== undefined ? sanitizeRichText(body.subtitle.trim()) : cur.subtitle;
    const nextBody = body.body?.trim() ? sanitizeRichText(body.body.trim()) : cur.body;
    const nextCategory = body.category?.trim() || cur.category;
    const nextCover =
      body.coverUrl !== undefined
        ? body.coverUrl.trim()
          ? await optimizeDataUriToWebp(body.coverUrl.trim(), 1280, 84)
          : null
        : cur.cover_url;
    const nextMediaPos =
      body.mediaPosition !== undefined
        ? body.mediaPosition === "TOP"
          ? "TOP"
          : "BOTTOM"
        : cur.media_position || "BOTTOM";
    const nextTagsArr =
      body.tags !== undefined
        ? body.tags.map((t) => t.replace(/^#/, "").trim()).filter(Boolean)
        : Array.isArray(cur.tags)
          ? cur.tags
          : [];
    const nextTags = JSON.stringify(nextTagsArr);
    const nextTopicSlugs =
      body.topicSlugs !== undefined
        ? JSON.stringify(body.topicSlugs.map((s) => s.trim().toLowerCase()).filter(Boolean))
        : JSON.stringify(Array.isArray(cur.topic_slugs) ? cur.topic_slugs : []);
    const nextAttachments =
      body.attachments !== undefined
        ? JSON.stringify(normalizeAttachments(body.attachments))
        : JSON.stringify(Array.isArray(cur.attachments) ? cur.attachments : []);
    const nextVideoId = body.videoId !== undefined ? body.videoId || null : cur.video_id;
    const nextVideoUrl = body.videoUrl !== undefined ? body.videoUrl || null : cur.video_url;
    const nextVideoTitle = body.videoTitle !== undefined ? body.videoTitle || null : cur.video_title;
    const nextVideoPosterUrl =
      body.videoPosterUrl !== undefined ? body.videoPosterUrl || null : cur.video_poster_url;
    const nextCommentsDisabled =
      body.commentsDisabled !== undefined ? Boolean(body.commentsDisabled) : Boolean(cur.comments_disabled);

    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts
       SET title = $2,
           subtitle = $3,
           body = $4,
           category = $5,
           cover_url = $6,
           media_position = $7,
           tags = $8::jsonb,
           attachments = $9::jsonb,
           video_id = $10,
           video_url = $11,
           video_title = $12,
           topic_slugs = $13::jsonb,
           comments_disabled = $14,
           kind = $15,
           video_poster_url = $16,
           updated_at = NOW()
       WHERE id = $1`,
      postId,
      nextTitle,
      nextSubtitle,
      nextBody,
      nextCategory,
      nextCover,
      nextMediaPos,
      nextTags,
      nextAttachments,
      nextVideoId,
      nextVideoUrl,
      nextVideoTitle,
      nextTopicSlugs,
      nextCommentsDisabled,
      nextKind,
      nextVideoPosterUrl,
    );
    await this.classifier.indexPost(postId).catch(() => {});
    const updated = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT p.*, COALESCE(NULLIF(u.avatar_key, ''), p.author_avatar_url) AS author_avatar_url
       FROM xhare_posts p
       LEFT JOIN users u ON u.id = p.author_id
       WHERE p.id = $1`,
      postId,
    );
    return this.mapPost(updated[0]!);
  }

  async archivePost(postId: string, actorId: string | undefined) {
    await this.assertCanManagePost(postId, actorId);
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts SET is_archived = TRUE, archived_at = NOW(), updated_at = NOW() WHERE id = $1`,
      postId,
    );
    await this.classifier.markArchived(`post:${postId}`, true).catch(() => {});
    return { ok: true, id: postId, isArchived: true };
  }

  async restorePost(postId: string, actorId: string | undefined) {
    await this.assertCanManagePost(postId, actorId);
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts SET is_archived = FALSE, archived_at = NULL, updated_at = NOW() WHERE id = $1`,
      postId,
    );
    await this.classifier.indexPost(postId).catch(() => {});
    return { ok: true, id: postId, isArchived: false };
  }

  async togglePostComments(postId: string, actorId: string | undefined, disabled: boolean) {
    await this.assertCanManagePost(postId, actorId);
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts SET comments_disabled = $2, updated_at = NOW() WHERE id = $1`,
      postId,
      Boolean(disabled),
    );
    return { ok: true, id: postId, commentsDisabled: Boolean(disabled) };
  }

  async deletePost(postId: string, actorId?: string) {
    await this.assertCanManagePost(postId, actorId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_posts WHERE id = $1`, postId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_post_comments WHERE post_id = $1`, postId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_post_likes WHERE post_id = $1`, postId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_post_saves WHERE post_id = $1`, postId);
    await this.classifier.markDeleted(`post:${postId}`).catch(() => {});
    return { ok: true, id: postId };
  }

  async togglePostSave(postId: string, userId?: string) {
    const actor = await this.resolveAuthor(userId);
    const existing = await this.prisma.client.$queryRawUnsafe<Array<{ post_id: string }>>(
      `SELECT post_id FROM xhare_post_saves WHERE post_id = $1 AND user_id = $2`,
      postId,
      actor.id,
    );
    if (existing.length > 0) {
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_post_saves WHERE post_id = $1 AND user_id = $2`,
        postId,
        actor.id,
      );
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_posts SET save_count = GREATEST(0, save_count - 1) WHERE id = $1`,
        postId,
      );
      return { saved: false };
    } else {
      await this.prisma.client.$executeRawUnsafe(
        `INSERT INTO xhare_post_saves (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        postId,
        actor.id,
      );
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_posts SET save_count = save_count + 1 WHERE id = $1`,
        postId,
      );
      return { saved: true };
    }
  }

  async recordPostShare(postId: string) {
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts SET share_count = share_count + 1 WHERE id = $1`,
      postId,
    );
    return { ok: true };
  }

  async recordAttachmentDownload(
    postId: string,
    attachmentId: string,
    meta?: { userId?: string; ip?: string; userAgent?: string },
  ) {
    const rows = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT * FROM xhare_posts WHERE id = $1`,
      postId,
    );
    const cur = rows[0];
    if (!cur) throw new NotFoundException("Post not found.");
    if (isGatedPost(cur) && !meta?.userId) {
      throw new UnauthorizedException("Sign in to download attachments.");
    }
    const list: PostAttachment[] = Array.isArray(cur.attachments)
      ? cur.attachments
      : typeof cur.attachments === "string"
        ? (() => {
            try {
              const p = JSON.parse(cur.attachments);
              return Array.isArray(p) ? p : [];
            } catch {
              return [];
            }
          })()
        : [];
    let matchedAtt: PostAttachment | null = null;
    const next = list.map((a) => {
      if (a.id === attachmentId) {
        matchedAtt = a;
        return { ...a, downloads: (Number(a.downloads) || 0) + 1 };
      }
      return a;
    });
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts SET attachments = $2::jsonb WHERE id = $1`,
      postId,
      JSON.stringify(next),
    );

    // Log individual user download event for Admin Analytics
    try {
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_download_events (
          id TEXT PRIMARY KEY,
          target_type TEXT NOT NULL,
          target_id TEXT NOT NULL,
          title TEXT NOT NULL,
          label TEXT NOT NULL DEFAULT '',
          provider TEXT NOT NULL DEFAULT 'DIRECT',
          file_url TEXT NOT NULL DEFAULT '',
          user_id TEXT,
          username TEXT NOT NULL DEFAULT 'guest',
          display_name TEXT NOT NULL DEFAULT 'Guest',
          ip TEXT NOT NULL DEFAULT '',
          device_type TEXT NOT NULL DEFAULT 'Web',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      let uname = "guest";
      let dname = "Guest";
      if (meta?.userId) {
        const u = await this.prisma.client.user.findUnique({
          where: { id: meta.userId },
          select: { username: true, displayName: true },
        }).catch(() => null);
        if (u) {
          uname = u.username;
          dname = u.displayName;
        }
      }
      const ua = meta?.userAgent || "";
      const dev = /Dart|Flutter|okhttp|Android/i.test(ua)
        ? "Android App"
        : /Mobi|iPhone|iPad/i.test(ua)
          ? "Mobile Web"
          : "Desktop Web";
      const dlId = `dl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const attObj = matchedAtt as PostAttachment | null;
      await this.prisma.client.$executeRawUnsafe(
        `INSERT INTO xhare_download_events (id, target_type, target_id, title, label, provider, file_url, user_id, username, display_name, ip, device_type)
         VALUES ($1, 'ARTICLE_FILE', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        dlId,
        postId,
        cur.title || "Article",
        attObj?.label || "File Download",
        attObj?.provider || "DIRECT",
        attObj?.url || "",
        meta?.userId || null,
        uname,
        dname,
        (meta?.ip || "").slice(0, 64),
        dev,
      );
    } catch {}

    return { ok: true, attachments: next };
  }

  async recordPostView(postId: string, readSeconds = 30, completed = true) {
    const safeSec = Math.max(5, Math.min(Number(readSeconds) || 30, 1800));
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts
       SET view_count = view_count + 1,
           read_count = read_count + CASE WHEN $2 THEN 1 ELSE 0 END,
           total_read_sec = total_read_sec + $3
       WHERE id = $1`,
      postId,
      Boolean(completed),
      safeSec,
    );
    return { ok: true };
  }

  async togglePostLike(postId: string, userId?: string) {
    const actor = await this.resolveAuthor(userId);
    const existing = await this.prisma.client.$queryRawUnsafe<Array<{ post_id: string }>>(
      `SELECT post_id FROM xhare_post_likes WHERE post_id = $1 AND user_id = $2`,
      postId,
      actor.id,
    );
    if (existing.length > 0) {
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_post_likes WHERE post_id = $1 AND user_id = $2`,
        postId,
        actor.id,
      );
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_posts SET like_count = GREATEST(0, like_count - 1) WHERE id = $1`,
        postId,
      );
      return { liked: false };
    } else {
      await this.prisma.client.$executeRawUnsafe(
        `INSERT INTO xhare_post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        postId,
        actor.id,
      );
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_posts SET like_count = like_count + 1 WHERE id = $1`,
        postId,
      );
      return { liked: true };
    }
  }

  async listPostComments(
    postId: string,
    opts?: { viewerId?: string; cursor?: string; limit?: number; sort?: "newest" | "top" },
  ) {
    const limit = Math.min(Math.max(Number(opts?.limit) || 20, 5), 60);
    const offset = opts?.cursor ? Math.max(0, Number.parseInt(opts.cursor, 10) || 0) : 0;

    const [postRows, rows, likedRows] = await Promise.all([
      this.prisma.client.$queryRawUnsafe<Array<{ author_id: string; comments_disabled?: boolean }>>(
        `SELECT author_id, COALESCE(comments_disabled, FALSE) AS comments_disabled FROM xhare_posts WHERE id = $1`,
        postId,
      ),
      this.prisma.client.$queryRawUnsafe<
        Array<{
          id: string;
          post_id: string;
          parent_id: string | null;
          author_id: string;
          author_username: string;
          author_display_name: string;
          author_avatar_url: string | null;
          author_verified: boolean;
          body: string;
          like_count: number;
          created_at: Date | string;
          updated_at?: Date | string | null;
        }>
      >(
        `SELECT c.*, COALESCE(NULLIF(u.avatar_key, ''), c.author_avatar_url) AS author_avatar_url
         FROM xhare_post_comments c
         LEFT JOIN users u ON u.id = c.author_id
         WHERE c.post_id = $1 AND COALESCE(c.is_deleted, FALSE) = FALSE
         ORDER BY c.created_at ASC`,
        postId,
      ),
      opts?.viewerId
        ? this.prisma.client
            .$queryRawUnsafe<Array<{ comment_id: string }>>(
              `SELECT comment_id FROM xhare_post_comment_likes WHERE user_id = $1`,
              opts.viewerId,
            )
            .catch(() => [] as Array<{ comment_id: string }>)
        : Promise.resolve([] as Array<{ comment_id: string }>),
    ]);

    const postAuthorId = postRows[0]?.author_id || "";
    const commentsDisabled = Boolean(postRows[0]?.comments_disabled);
    const likedSet = new Set(likedRows.map((x) => x.comment_id));

    const byId = new Map<string, any>();
    const roots: any[] = [];

    for (const r of rows) {
      const node = {
        id: r.id,
        authorId: r.author_id,
        isCreator: r.author_id === postAuthorId,
        canEdit: Boolean(opts?.viewerId && opts.viewerId === r.author_id),
        canDelete: Boolean(opts?.viewerId && (opts.viewerId === r.author_id || opts.viewerId === postAuthorId)),
        author: {
          name: r.author_display_name,
          username: r.author_username,
          avatar: resolvePublicAvatarUrl(r.author_avatar_url, r.author_username) || undefined,
          verified: Boolean(r.author_verified),
        },
        text: r.body,
        timeAgo: "just now",
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        edited: Boolean(r.updated_at),
        likeCount: Number(r.like_count) || 0,
        liked: likedSet.has(r.id),
        replyCount: 0,
        replies: [] as any[],
      };
      byId.set(r.id, node);
    }

    for (const r of rows) {
      const node = byId.get(r.id)!;
      if (r.parent_id && byId.has(r.parent_id)) {
        const parent = byId.get(r.parent_id)!;
        parent.replies.push(node);
        parent.replyCount = parent.replies.length;
      } else {
        roots.push(node);
      }
    }

    if (opts?.sort === "top") {
      roots.sort((a, b) => b.likeCount - a.likeCount || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else {
      roots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    const totalCount = rows.length;
    const paged = roots.slice(offset, offset + limit);
    const hasMore = offset + limit < roots.length;

    return {
      items: paged,
      totalCount,
      commentsDisabled,
      nextCursor: hasMore ? String(offset + limit) : null,
      hasMore,
    };
  }

  async addPostComment(
    postId: string,
    userId: string | undefined,
    body: { body?: string; parentId?: string | null },
  ) {
    const text = sanitizeRichText((body.body || "").trim());
    if (!text) throw new BadRequestException("Comment cannot be empty.");
    if (text.length > 2000) throw new BadRequestException("Comment exceeds 2000 characters.");

    const postRows = await this.prisma.client.$queryRawUnsafe<
      Array<{ author_id: string; comments_disabled?: boolean; deleted_at?: Date | null }>
    >(
      `SELECT author_id, COALESCE(comments_disabled, FALSE) AS comments_disabled, deleted_at
       FROM xhare_posts WHERE id = $1`,
      postId,
    );
    const post = postRows[0];
    if (!post || post.deleted_at) throw new NotFoundException("Post not found.");
    if (post.comments_disabled) throw new ForbiddenException("Comments are disabled for this post.");

    const author = await this.resolveAuthor(userId);
    const id = `pcmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_post_comments (
        id, post_id, parent_id, author_id, author_username, author_display_name, author_avatar_url, author_verified, body
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      id,
      postId,
      body.parentId || null,
      author.id,
      author.username,
      author.displayName,
      author.avatarUrl,
      author.verified,
      text,
    );

    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts SET comment_count = comment_count + 1 WHERE id = $1`,
      postId,
    );

    return {
      id,
      authorId: author.id,
      isCreator: author.id === post.author_id,
      canEdit: true,
      canDelete: true,
      author: {
        name: author.displayName,
        username: author.username,
        avatar: author.avatarUrl || undefined,
        verified: author.verified,
      },
      text,
      timeAgo: "just now",
      createdAt: new Date().toISOString(),
      likeCount: 0,
      liked: false,
      replyCount: 0,
      replies: [],
    };
  }

  async editPostComment(postId: string, commentId: string, actorId: string | undefined, textRaw: string) {
    if (!actorId) throw new ForbiddenException("Sign in to edit comments.");
    const text = sanitizeRichText((textRaw || "").trim());
    if (!text) throw new BadRequestException("Comment cannot be empty.");
    const rows = await this.prisma.client.$queryRawUnsafe<Array<{ author_id: string }>>(
      `SELECT author_id FROM xhare_post_comments WHERE id = $1 AND post_id = $2`,
      commentId,
      postId,
    );
    if (!rows[0]) throw new NotFoundException("Comment not found.");
    if (rows[0].author_id !== actorId) {
      throw new ForbiddenException("You can only edit your own comments.");
    }
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_post_comments SET body = $3, updated_at = NOW() WHERE id = $1 AND post_id = $2`,
      commentId,
      postId,
      text,
    );
    return { ok: true, id: commentId, text, edited: true };
  }

  async deletePostComment(postId: string, commentId: string, actorId: string | undefined) {
    if (!actorId) throw new ForbiddenException("Sign in to delete comments.");
    const [cmtRows, postRows, officer] = await Promise.all([
      this.prisma.client.$queryRawUnsafe<Array<{ author_id: string }>>(
        `SELECT author_id FROM xhare_post_comments WHERE id = $1 AND post_id = $2`,
        commentId,
        postId,
      ),
      this.prisma.client.$queryRawUnsafe<Array<{ author_id: string }>>(
        `SELECT author_id FROM xhare_posts WHERE id = $1`,
        postId,
      ),
      this.isPlatformOfficer(actorId),
    ]);
    if (!cmtRows[0]) throw new NotFoundException("Comment not found.");
    const canDel = cmtRows[0].author_id === actorId || postRows[0]?.author_id === actorId || officer;
    if (!canDel) throw new ForbiddenException("Not authorized to delete this comment.");

    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_post_comments SET is_deleted = TRUE WHERE id = $1 AND post_id = $2`,
      commentId,
      postId,
    );
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts SET comment_count = GREATEST(0, comment_count - 1) WHERE id = $1`,
      postId,
    );
    return { ok: true, id: commentId };
  }

  async togglePostCommentLike(postId: string, commentId: string, userId: string | undefined) {
    const actor = await this.resolveAuthor(userId);
    const existing = await this.prisma.client.$queryRawUnsafe<Array<{ comment_id: string }>>(
      `SELECT comment_id FROM xhare_post_comment_likes WHERE comment_id = $1 AND user_id = $2`,
      commentId,
      actor.id,
    );
    if (existing.length > 0) {
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_post_comment_likes WHERE comment_id = $1 AND user_id = $2`,
        commentId,
        actor.id,
      );
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_post_comments SET like_count = GREATEST(0, like_count - 1) WHERE id = $1 AND post_id = $2`,
        commentId,
        postId,
      );
      return { liked: false };
    }
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_post_comment_likes (comment_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      commentId,
      actor.id,
    );
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_post_comments SET like_count = like_count + 1 WHERE id = $1 AND post_id = $2`,
      commentId,
      postId,
    );
    return { liked: true };
  }

  /* -------------------------------------------------------------------------
   * COMMUNITIES (GOVERNANCE, ROLES, PUBLIC/PRIVATE, MODERATION, ANALYTICS & CRUD)
   * ----------------------------------------------------------------------- */

  private async isPlatformOfficer(userId?: string): Promise<boolean> {
    if (!userId) return false;
    const u = await this.prisma.client.user
      .findUnique({
        where: { id: userId },
        include: { roles: { where: { deletedAt: null }, include: { role: true } } },
      })
      .catch(() => null);
    if (!u) return false;
    if (u.username.toLowerCase() === "sahan" || u.email?.toLowerCase() === "snawarathne60@gmail.com") {
      return true;
    }
    const officerRoles = new Set([
      "SUPER_ADMIN",
      "ADMIN",
      "SENIOR_MODERATOR",
      "COMMUNITY_MODERATOR",
      "LIVE_MODERATOR",
      "SUPPORT_AGENT",
      "COPYRIGHT_AGENT",
    ]);
    return u.roles.some((ur) => officerRoles.has(ur.role.key));
  }

  private async getCommunityMembership(communityId: string, userId: string) {
    const rows = await this.prisma.client.$queryRawUnsafe<
      Array<{ role: string; status: string; rules_accepted: boolean }>
    >(
      `SELECT role, COALESCE(status, 'ACTIVE') AS status, COALESCE(rules_accepted, TRUE) AS rules_accepted
       FROM xhare_community_members WHERE community_id = $1 AND user_id = $2`,
      communityId,
      userId,
    );
    return rows[0] ?? null;
  }

  async listCommunities(viewerId?: string, opts?: { includeAll?: boolean; q?: string }) {
    const actor = viewerId
      ? await this.prisma.client.user
          .findUnique({ where: { id: viewerId }, select: { id: true, username: true, email: true } })
          .catch(() => null)
      : null;
    const officer = actor ? await this.isPlatformOfficer(actor.id) : false;
    const rows = await this.prisma.client.$queryRawUnsafe<
      Array<CommunityRow & { computed_member_count?: number }>
    >(
      `SELECT c.*,
              GREATEST(1, (SELECT COUNT(*)::int FROM xhare_community_members m WHERE m.community_id = c.id AND COALESCE(m.status, 'ACTIVE') = 'ACTIVE')) AS computed_member_count,
              (SELECT COUNT(*)::int FROM xhare_community_members m WHERE m.community_id = c.id AND m.status = 'PENDING') AS pending_members_count,
              (SELECT COUNT(*)::int FROM xhare_posts p WHERE p.community_id = c.id AND COALESCE(p.moderation_status, 'APPROVED') = 'APPROVED') AS post_count,
              (SELECT COUNT(*)::int FROM xhare_posts p WHERE p.community_id = c.id AND p.moderation_status = 'PENDING') AS pending_posts_count,
              (SELECT COUNT(*)::int FROM xhare_posts p WHERE p.community_id = c.id AND p.is_collab = TRUE AND COALESCE(p.moderation_status, 'APPROVED') = 'APPROVED') AS collab_count
       FROM xhare_communities c
       ORDER BY computed_member_count DESC, c.created_at DESC`,
    );
    const memberRows = actor
      ? await this.prisma.client.$queryRawUnsafe<
          Array<{ community_id: string; role: string; status: string }>
        >(
          `SELECT community_id, role, COALESCE(status, 'ACTIVE') AS status FROM xhare_community_members WHERE user_id = $1`,
          actor.id,
        )
      : [];
    const memberMap = new Map(memberRows.map((m) => [m.community_id, m]));

    let mapped = rows.map((c) => {
      const mem = memberMap.get(c.id);
      const isCreator = Boolean(actor && c.creator_id === actor.id);
      const myRole = mem?.status === "ACTIVE" ? mem.role : isCreator ? "ADMIN" : null;
      const canManage = Boolean(actor && (myRole === "ADMIN" || isCreator || officer));
      const canModerate = Boolean(actor && (myRole === "ADMIN" || myRole === "MODERATOR" || isCreator || officer));
      const approvalStatus = c.approval_status || "APPROVED";
      return {
        id: c.id,
        slug: c.slug,
        name: c.name,
        tagline: c.tagline,
        description: c.description,
        category: c.category,
        privacy: c.privacy === "PRIVATE" || c.privacy === "RESTRICTED" ? "PRIVATE" : "PUBLIC",
        bannerUrl: resolveCommunityMediaUrl(c.id, "banner", c.banner_url, "/images/og-image.jpg"),
        avatarUrl: c.avatar_url ? resolveCommunityMediaUrl(c.id, "avatar", c.avatar_url) : null,
        iconKey: c.icon_key,
        rules: Array.isArray(c.rules)
          ? c.rules
          : typeof c.rules === "string"
            ? (() => {
                try {
                  return JSON.parse(c.rules);
                } catch {
                  return [];
                }
              })()
            : [],
        creatorId: c.creator_id,
        creatorUsername: c.creator_username,
        memberCount: Number(c.computed_member_count ?? c.member_count) || 1,
        pendingMembersCount: canModerate || officer ? Number(c.pending_members_count) || 0 : 0,
        postCount: Number(c.post_count) || 0,
        pendingPostsCount: canModerate || officer ? Number(c.pending_posts_count) || 0 : 0,
        collabCount: Number(c.collab_count) || 0,
        allowCollab: Boolean(c.allow_collab),
        approvalStatus,
        requireRuleAcceptance: Boolean(c.require_rule_acceptance),
        requirePostApproval: Boolean(c.require_post_approval),
        joined: Boolean(actor && (mem?.status === "ACTIVE" || isCreator)),
        myRole,
        myMembershipStatus: actor ? mem?.status ?? (isCreator ? "ACTIVE" : null) : null,
        canManage,
        canModerate,
        createdAt: c.created_at instanceof Date ? c.created_at.toISOString() : String(c.created_at),
      };
    });

    // Regular users only see APPROVED communities + their own pending communities; Officers see all when requested
    if (!opts?.includeAll) {
      mapped = mapped.filter(
        (c) =>
          c.approvalStatus === "APPROVED" ||
          Boolean(actor && c.creatorId === actor.id) ||
          officer,
      );
    }

    if (opts?.q && opts.q.trim()) {
      const term = opts.q.trim().toLowerCase();
      mapped = mapped.filter(
        (c) =>
          c.name.toLowerCase().includes(term) ||
          c.slug.toLowerCase().includes(term) ||
          c.category.toLowerCase().includes(term) ||
          c.description.toLowerCase().includes(term),
      );
    }

    return { items: mapped };
  }

  async createCommunity(
    userId: string | undefined,
    body: {
      name?: string;
      slug?: string;
      tagline?: string;
      description?: string;
      category?: string;
      privacy?: string;
      bannerUrl?: string;
      avatarUrl?: string;
      rules?: string[];
      requireRuleAcceptance?: boolean;
      requirePostApproval?: boolean;
    },
  ) {
    const name = (body.name || "").trim();
    if (!name) throw new BadRequestException("Community name is required.");
    const author = await this.resolveAuthor(userId);
    const officer = await this.isPlatformOfficer(author.id);

    const baseSlug =
      (body.slug || name)
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 32) || `community-${Date.now().toString(36)}`;

    // Ensure unique slug automatically so creating a community never fails with a duplicate constraint error
    const clash = await this.prisma.client.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM xhare_communities WHERE slug = $1 LIMIT 1`,
      baseSlug,
    );
    const cleanSlug =
      clash.length > 0 ? `${baseSlug}-${Math.random().toString(36).slice(2, 6)}` : baseSlug;

    const id = `comm_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const rules = Array.isArray(body.rules)
      ? body.rules.map((r) => String(r).trim()).filter(Boolean).slice(0, 12)
      : ["Be respectful & constructive", "Credit all co-creators on collaborations"];
    const privacy =
      body.privacy === "PRIVATE" || body.privacy === "RESTRICTED" ? "PRIVATE" : "PUBLIC";
    const approvalStatus = officer ? "APPROVED" : "PENDING_APPROVAL";
    const bannerUrl = (body.bannerUrl || "").trim() || "/images/og-image.jpg";
    const avatarUrl = (body.avatarUrl || "").trim() || null;

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_communities (
        id, slug, name, tagline, description, category, privacy, banner_url, avatar_url,
        rules, creator_id, creator_username, member_count, approval_status,
        require_rule_acceptance, require_post_approval
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,1,$13,$14,$15)`,
      id,
      cleanSlug,
      name,
      (body.tagline || `r/${cleanSlug} · Xhare Community`).trim(),
      (
        body.description ||
        `Official ${name} community on Xhare for discussions, feedback, and creator collaborations.`
      ).trim(),
      (body.category || "Filmmaking & Creators").trim(),
      privacy,
      bannerUrl,
      avatarUrl,
      JSON.stringify(rules),
      author.id,
      author.username,
      approvalStatus,
      Boolean(body.requireRuleAcceptance),
      Boolean(body.requirePostApproval),
    );

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_community_members (community_id, user_id, role, status, rules_accepted)
       VALUES ($1,$2,'ADMIN','ACTIVE',TRUE) ON CONFLICT DO NOTHING`,
      id,
      author.id,
    );

    const list = await this.listCommunities(author.id, { includeAll: true });
    return list.items.find((c) => c.id === id) ?? list.items[0];
  }

  async updateCommunity(
    communityId: string,
    actorId: string | undefined,
    body: {
      name?: string;
      description?: string;
      category?: string;
      privacy?: string;
      bannerUrl?: string;
      avatarUrl?: string | null;
      rules?: string[];
      requireRuleAcceptance?: boolean;
      requirePostApproval?: boolean;
    },
  ) {
    const actor = await this.resolveAuthor(actorId);
    const officer = await this.isPlatformOfficer(actor.id);
    const mem = await this.getCommunityMembership(communityId, actor.id);
    const existing = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
      `SELECT * FROM xhare_communities WHERE id = $1`,
      communityId,
    );
    const cur = existing[0];
    if (!cur) throw new NotFoundException("Community not found.");
    if (!officer && cur.creator_id !== actor.id && mem?.role !== "ADMIN") {
      throw new BadRequestException("Only the Community Admin or a Platform Officer can edit community settings.");
    }

    const nextName = body.name?.trim() || cur.name;
    const nextDesc = body.description !== undefined ? body.description.trim() : cur.description;
    const nextCat = body.category?.trim() || cur.category;
    const nextPriv =
      body.privacy !== undefined
        ? body.privacy === "PRIVATE" || body.privacy === "RESTRICTED"
          ? "PRIVATE"
          : "PUBLIC"
        : cur.privacy;
    const isServedBanner = Boolean(
      body.bannerUrl?.includes(`/communities/${communityId}/banner`),
    );
    const isServedAvatar = Boolean(
      body.avatarUrl?.includes(`/communities/${communityId}/avatar`),
    );
    const nextBanner =
      body.bannerUrl !== undefined && !isServedBanner
        ? body.bannerUrl.trim() || "/images/og-image.jpg"
        : cur.banner_url;
    const nextAvatar =
      body.avatarUrl !== undefined && !isServedAvatar
        ? (body.avatarUrl ? body.avatarUrl.trim() : null)
        : cur.avatar_url ?? null;
    const nextRules =
      body.rules !== undefined
        ? JSON.stringify(body.rules.map((r) => String(r).trim()).filter(Boolean).slice(0, 12))
        : JSON.stringify(Array.isArray(cur.rules) ? cur.rules : []);
    const nextReqRules =
      body.requireRuleAcceptance !== undefined
        ? Boolean(body.requireRuleAcceptance)
        : Boolean(cur.require_rule_acceptance);
    const nextReqPostApp =
      body.requirePostApproval !== undefined
        ? Boolean(body.requirePostApproval)
        : Boolean(cur.require_post_approval);

    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_communities
       SET name = $2, description = $3, category = $4, privacy = $5,
           banner_url = $6, avatar_url = $7, rules = $8::jsonb,
           require_rule_acceptance = $9, require_post_approval = $10
       WHERE id = $1`,
      communityId,
      nextName,
      nextDesc,
      nextCat,
      nextPriv,
      nextBanner,
      nextAvatar,
      nextRules,
      nextReqRules,
      nextReqPostApp,
    );

    const list = await this.listCommunities(actor.id, { includeAll: true });
    return list.items.find((c) => c.id === communityId);
  }

  async deleteCommunity(communityId: string, actorId?: string) {
    const actor = await this.resolveAuthor(actorId);
    const officer = await this.isPlatformOfficer(actor.id);
    const mem = await this.getCommunityMembership(communityId, actor.id);
    const existing = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
      `SELECT * FROM xhare_communities WHERE id = $1`,
      communityId,
    );
    const cur = existing[0];
    if (!cur) throw new NotFoundException("Community not found.");
    if (!officer && cur.creator_id !== actor.id && mem?.role !== "ADMIN") {
      throw new BadRequestException("Only the Community Admin or a Platform Officer can delete this community.");
    }

    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_community_members WHERE community_id = $1`, communityId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_community_messages WHERE community_id = $1`, communityId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_posts WHERE community_id = $1`, communityId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_communities WHERE id = $1`, communityId);
    return { ok: true, id: communityId };
  }

  async setCommunityApproval(communityId: string, actorId: string | undefined, status: string) {
    const actor = await this.resolveAuthor(actorId);
    const officer = await this.isPlatformOfficer(actor.id);
    if (!officer) {
      throw new BadRequestException("Only Super Admins & Officers can approve or reject communities.");
    }
    const clean =
      status === "REJECTED" ? "REJECTED" : status === "PENDING_APPROVAL" ? "PENDING_APPROVAL" : "APPROVED";
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_communities SET approval_status = $2 WHERE id = $1`,
      communityId,
      clean,
    );
    return { ok: true, id: communityId, approvalStatus: clean };
  }

  async toggleJoinCommunity(
    communityId: string,
    userId?: string,
    opts?: { rulesAccepted?: boolean },
  ) {
    const actor = await this.resolveAuthor(userId);
    const commRows = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
      `SELECT * FROM xhare_communities WHERE id = $1`,
      communityId,
    );
    const comm = commRows[0];
    if (!comm) throw new NotFoundException("Community not found.");

    const existing = await this.getCommunityMembership(communityId, actor.id);
    if (existing?.status === "BANNED") {
      throw new BadRequestException("You have been removed from this community by its administrator.");
    }
    if (existing) {
      if (comm.creator_id === actor.id && existing.role === "ADMIN") {
        throw new BadRequestException("The community founder cannot leave. Delete the community in Settings instead.");
      }
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_community_members WHERE community_id = $1 AND user_id = $2`,
        communityId,
        actor.id,
      );
      return { joined: false, status: null };
    }

    if (comm.require_rule_acceptance && !opts?.rulesAccepted) {
      throw new BadRequestException("You must review and accept the community rules before joining.");
    }

    const isPrivate = comm.privacy === "PRIVATE" || comm.privacy === "RESTRICTED";
    const nextStatus = isPrivate ? "PENDING" : "ACTIVE";
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_community_members (community_id, user_id, role, status, rules_accepted)
       VALUES ($1,$2,'MEMBER',$3,$4) ON CONFLICT (community_id, user_id) DO UPDATE SET status = $3, rules_accepted = $4`,
      communityId,
      actor.id,
      nextStatus,
      Boolean(opts?.rulesAccepted ?? true),
    );
    return { joined: nextStatus === "ACTIVE", status: nextStatus };
  }

  private async assertCommunityModerator(communityId: string, viewerId?: string) {
    if (!viewerId) {
      throw new ForbiddenException("Only Community Admins or Moderators can access this section.");
    }
    const commRows = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
      `SELECT * FROM xhare_communities WHERE id = $1`,
      communityId,
    );
    const comm = commRows[0];
    if (!comm) throw new NotFoundException("Community not found.");
    const officer = await this.isPlatformOfficer(viewerId);
    const mem = await this.getCommunityMembership(communityId, viewerId);
    const isMod =
      officer ||
      comm.creator_id === viewerId ||
      (mem?.status === "ACTIVE" && (mem.role === "ADMIN" || mem.role === "MODERATOR"));
    if (!isMod) {
      throw new ForbiddenException("Only Community Admins or Moderators can access this section.");
    }
    return comm;
  }

  async listCommunityMembersForModerator(communityId: string, viewerId?: string) {
    await this.assertCommunityModerator(communityId, viewerId);
    return this.listCommunityMembers(communityId);
  }

  async getCommunityAnalyticsForModerator(communityId: string, viewerId?: string) {
    await this.assertCommunityModerator(communityId, viewerId);
    return this.getCommunityAnalytics(communityId);
  }

  async listCommunityMembers(communityId: string) {
    const rows = await this.prisma.client.$queryRawUnsafe<
      Array<{ user_id: string; role: string; status: string; rules_accepted: boolean; joined_at: Date | string }>
    >(
      `SELECT user_id, role, COALESCE(status, 'ACTIVE') AS status, COALESCE(rules_accepted, TRUE) AS rules_accepted, joined_at
       FROM xhare_community_members WHERE community_id = $1
       ORDER BY CASE role WHEN 'ADMIN' THEN 1 WHEN 'MODERATOR' THEN 2 ELSE 3 END, joined_at ASC`,
      communityId,
    );
    const userIds = rows.map((r) => r.user_id);
    const users =
      userIds.length > 0
        ? await this.prisma.client.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
          })
        : [];
    const byId = new Map(users.map((u) => [u.id, u]));

    const items = rows.map((r) => {
      const u = byId.get(r.user_id);
      return {
        userId: r.user_id,
        username: u?.username || r.user_id,
        displayName: u?.displayName || u?.username || "Member",
        avatarUrl: u?.avatarKey || "",
        verified: Boolean(u?.isVerified),
        role: r.role || "MEMBER",
        status: r.status || "ACTIVE",
        rulesAccepted: Boolean(r.rules_accepted),
        joinedAt: r.joined_at instanceof Date ? r.joined_at.toISOString() : String(r.joined_at),
      };
    });

    return {
      active: items.filter((m) => m.status === "ACTIVE"),
      pending: items.filter((m) => m.status === "PENDING"),
      banned: items.filter((m) => m.status === "BANNED"),
    };
  }

  async manageCommunityMember(
    communityId: string,
    actorId: string | undefined,
    targetUserId: string,
    action: string,
  ) {
    const actor = await this.resolveAuthor(actorId);
    const officer = await this.isPlatformOfficer(actor.id);
    const actorMem = await this.getCommunityMembership(communityId, actor.id);
    const commRows = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
      `SELECT * FROM xhare_communities WHERE id = $1`,
      communityId,
    );
    const comm = commRows[0];
    if (!comm) throw new NotFoundException("Community not found.");

    const isAdmin = officer || comm.creator_id === actor.id || actorMem?.role === "ADMIN";
    const isMod = isAdmin || actorMem?.role === "MODERATOR";

    if (!isMod) throw new BadRequestException("Moderator or Admin permission required.");
    if (targetUserId === comm.creator_id) {
      throw new BadRequestException("Cannot modify the community founder.");
    }

    switch (action) {
      case "APPROVE_JOIN":
        await this.prisma.client.$executeRawUnsafe(
          `UPDATE xhare_community_members SET status = 'ACTIVE' WHERE community_id = $1 AND user_id = $2`,
          communityId,
          targetUserId,
        );
        return { ok: true, action };
      case "REJECT_JOIN":
      case "REMOVE_MEMBER":
        await this.prisma.client.$executeRawUnsafe(
          `DELETE FROM xhare_community_members WHERE community_id = $1 AND user_id = $2`,
          communityId,
          targetUserId,
        );
        return { ok: true, action };
      case "MAKE_MODERATOR":
        if (!isAdmin) throw new BadRequestException("Only Community Admin can appoint moderators.");
        await this.prisma.client.$executeRawUnsafe(
          `UPDATE xhare_community_members SET role = 'MODERATOR', status = 'ACTIVE' WHERE community_id = $1 AND user_id = $2`,
          communityId,
          targetUserId,
        );
        return { ok: true, action };
      case "REMOVE_MODERATOR":
        if (!isAdmin) throw new BadRequestException("Only Community Admin can demote moderators.");
        await this.prisma.client.$executeRawUnsafe(
          `UPDATE xhare_community_members SET role = 'MEMBER' WHERE community_id = $1 AND user_id = $2`,
          communityId,
          targetUserId,
        );
        return { ok: true, action };
      case "BAN_MEMBER":
        await this.prisma.client.$executeRawUnsafe(
          `UPDATE xhare_community_members SET status = 'BANNED', role = 'MEMBER' WHERE community_id = $1 AND user_id = $2`,
          communityId,
          targetUserId,
        );
        return { ok: true, action };
      case "UNBAN_MEMBER":
        await this.prisma.client.$executeRawUnsafe(
          `DELETE FROM xhare_community_members WHERE community_id = $1 AND user_id = $2`,
          communityId,
          targetUserId,
        );
        return { ok: true, action };
      default:
        throw new BadRequestException(`Unsupported member action: ${action}`);
    }
  }

  async createCommunityPostWithApproval(
    communityId: string,
    userId: string | undefined,
    body: any,
  ) {
    const actor = await this.resolveAuthor(userId);
    const commRows = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
      `SELECT * FROM xhare_communities WHERE id = $1`,
      communityId,
    );
    const comm = commRows[0];
    if (!comm) throw new NotFoundException("Community not found.");

    const mem = await this.getCommunityMembership(communityId, actor.id);
    const officer = await this.isPlatformOfficer(actor.id);
    const isAdminOrMod =
      officer || comm.creator_id === actor.id || mem?.role === "ADMIN" || mem?.role === "MODERATOR";

    if (mem?.status === "BANNED") {
      throw new BadRequestException("You cannot post in this community.");
    }

    const created = await this.createPost(actor.id, { ...body, communityId });
    const needsApproval = Boolean(comm.require_post_approval) && !isAdminOrMod;
    if (needsApproval) {
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_posts SET moderation_status = 'PENDING' WHERE id = $1`,
        created.id,
      );
    }
    return {
      ...created,
      moderationStatus: needsApproval ? "PENDING" : "APPROVED",
    };
  }

  async listCommunityPosts(communityId: string, viewerId?: string, sort: "latest" | "top" = "latest") {
    const actor = viewerId ? await this.resolveAuthor(viewerId) : null;
    const commRows = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
      `SELECT * FROM xhare_communities WHERE id = $1`,
      communityId,
    );
    const comm = commRows[0];
    if (!comm) throw new NotFoundException("Community not found.");

    // Strict private community isolation and moderator-only pending queue
    const isPrivate = comm.privacy === "PRIVATE" || comm.privacy === "RESTRICTED";
    const officer = actor ? await this.isPlatformOfficer(actor.id) : false;
    const mem = actor ? await this.getCommunityMembership(communityId, actor.id) : null;
    const isModOrOfficer = Boolean(
      officer ||
        (actor && comm.creator_id === actor.id) ||
        (mem?.status === "ACTIVE" && (mem.role === "ADMIN" || mem.role === "MODERATOR")),
    );
    if (isPrivate) {
      const isAuthorized = isModOrOfficer || mem?.status === "ACTIVE";
      if (!isAuthorized) {
        return { items: [], pendingItems: [], privateLocked: true };
      }
    }

    const orderSql =
      sort === "top"
        ? `ORDER BY COALESCE(p.is_pinned, FALSE) DESC, (p.like_count * 2 + p.comment_count * 2 + p.save_count * 3) DESC, p.created_at DESC`
        : `ORDER BY COALESCE(p.is_pinned, FALSE) DESC, p.is_collab DESC, p.created_at DESC`;

    const rows = await this.prisma.client.$queryRawUnsafe<
      Array<PostRow & { moderation_status?: string; is_pinned?: boolean; author_comm_role?: string | null }>
    >(
      `SELECT p.*, COALESCE(NULLIF(u.avatar_key, ''), p.author_avatar_url) AS author_avatar_url, m.role AS author_comm_role
       FROM xhare_posts p
       LEFT JOIN users u ON u.id = p.author_id
       LEFT JOIN xhare_community_members m ON m.community_id = p.community_id AND m.user_id = p.author_id
       WHERE p.community_id = $1
         AND COALESCE(p.is_archived, FALSE) = FALSE
         AND p.deleted_at IS NULL
       ${orderSql}`,
      communityId,
    );
    const likedSet = new Set<string>();
    const savedSet = new Set<string>();
    if (actor) {
      const [likes, saves] = await Promise.all([
        this.prisma.client.$queryRawUnsafe<Array<{ post_id: string }>>(
          `SELECT post_id FROM xhare_post_likes WHERE user_id = $1`,
          actor.id,
        ),
        this.prisma.client.$queryRawUnsafe<Array<{ post_id: string }>>(
          `SELECT post_id FROM xhare_post_saves WHERE user_id = $1`,
          actor.id,
        ),
      ]);
      for (const l of likes) likedSet.add(l.post_id);
      for (const s of saves) savedSet.add(s.post_id);
    }
    const all = rows.map((r) => ({
      ...this.mapPost(r, likedSet, savedSet),
      communityName: comm.name,
      communitySlug: comm.slug,
      authorCommunityRole: r.author_id === comm.creator_id ? "ADMIN" : r.author_comm_role || "MEMBER",
      moderationStatus: r.moderation_status || "APPROVED",
      isPinned: Boolean(r.is_pinned),
    }));

    return {
      items: all
        .filter((p) => p.moderationStatus === "APPROVED")
        .map((p) => redactPostForViewer(p, viewerId)),
      pendingItems: isModOrOfficer
        ? all
            .filter((p) => p.moderationStatus === "PENDING")
            .map((p) => redactPostForViewer(p, viewerId))
        : [],
      privateLocked: false,
    };
  }

  async moderateCommunityPost(
    communityId: string,
    postId: string,
    actorId: string | undefined,
    action: string,
  ) {
    const actor = await this.resolveAuthor(actorId);
    const officer = await this.isPlatformOfficer(actor.id);
    const mem = await this.getCommunityMembership(communityId, actor.id);
    const commRows = await this.prisma.client.$queryRawUnsafe<CommunityRow[]>(
      `SELECT * FROM xhare_communities WHERE id = $1`,
      communityId,
    );
    const comm = commRows[0];
    if (!comm) throw new NotFoundException("Community not found.");
    const isMod =
      officer || comm.creator_id === actor.id || mem?.role === "ADMIN" || mem?.role === "MODERATOR";
    if (!isMod) throw new BadRequestException("Only Community Admins or Moderators can moderate posts.");

    if (action === "APPROVE") {
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_posts SET moderation_status = 'APPROVED' WHERE id = $1 AND community_id = $2`,
        postId,
        communityId,
      );
      return { ok: true, moderationStatus: "APPROVED" };
    }
    if (action === "REJECT") {
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_posts SET moderation_status = 'REJECTED' WHERE id = $1 AND community_id = $2`,
        postId,
        communityId,
      );
      return { ok: true, moderationStatus: "REJECTED" };
    }
    if (action === "PIN" || action === "UNPIN") {
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_posts SET is_pinned = $3 WHERE id = $1 AND community_id = $2`,
        postId,
        communityId,
        action === "PIN",
      );
      return { ok: true, isPinned: action === "PIN" };
    }
    if (action === "DELETE") {
      return this.deletePost(postId);
    }
    throw new BadRequestException(`Unknown moderation action: ${action}`);
  }

  async getCommunityAnalytics(communityId: string) {
    const [members, posts, chatCountRows] = await Promise.all([
      this.listCommunityMembers(communityId),
      this.prisma.client.$queryRawUnsafe<
        Array<PostRow & { moderation_status?: string }>
      >(`SELECT * FROM xhare_posts WHERE community_id = $1`, communityId),
      this.prisma.client.$queryRawUnsafe<Array<{ cnt: number }>>(
        `SELECT COUNT(*)::int AS cnt FROM xhare_community_messages WHERE community_id = $1`,
        communityId,
      ),
    ]);

    const approvedPosts = posts.filter((p) => (p.moderation_status || "APPROVED") === "APPROVED");
    const pendingPosts = posts.filter((p) => p.moderation_status === "PENDING");
    const totalViews = approvedPosts.reduce((s, p) => s + (Number(p.view_count) || 0), 0);
    const totalLikes = approvedPosts.reduce((s, p) => s + (Number(p.like_count) || 0), 0);
    const totalComments = approvedPosts.reduce((s, p) => s + (Number(p.comment_count) || 0), 0);
    const totalShares = approvedPosts.reduce((s, p) => s + (Number(p.share_count) || 0), 0);
    const collabCount = approvedPosts.filter((p) => Boolean(p.is_collab)).length;

    const contribMap = new Map<
      string,
      { username: string; displayName: string; posts: number; likes: number; views: number }
    >();
    for (const p of approvedPosts) {
      const cur = contribMap.get(p.author_id) ?? {
        username: p.author_username,
        displayName: p.author_display_name,
        posts: 0,
        likes: 0,
        views: 0,
      };
      cur.posts += 1;
      cur.likes += Number(p.like_count) || 0;
      cur.views += Number(p.view_count) || 0;
      contribMap.set(p.author_id, cur);
    }

    return {
      memberCount: members.active.length,
      moderatorCount: members.active.filter((m) => m.role === "MODERATOR" || m.role === "ADMIN").length,
      pendingMembersCount: members.pending.length,
      bannedCount: members.banned.length,
      publishedPosts: approvedPosts.length,
      pendingPosts: pendingPosts.length,
      collabCount,
      totalViews,
      totalLikes,
      totalComments,
      totalShares,
      chatMessages: chatCountRows?.[0]?.cnt ?? 0,
      topContributors: Array.from(contribMap.values())
        .sort((a, b) => b.posts * 10 + b.likes - (a.posts * 10 + a.likes))
        .slice(0, 6),
    };
  }

  async contributeToCollab(
    communityId: string,
    postId: string,
    userId: string | undefined,
    body: { role?: string; content?: string; videoUrl?: string },
  ) {
    const content = (body.content || "").trim();
    if (!content) throw new BadRequestException("Contribution note is required.");
    const author = await this.resolveAuthor(userId);
    const rows = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT * FROM xhare_posts WHERE id = $1 AND community_id = $2`,
      postId,
      communityId,
    );
    if (!rows[0]) throw new NotFoundException("Collaboration post not found.");
    const mapped = this.mapPost(rows[0]);
    const nextEntries = [
      ...mapped.collabEntries,
      {
        id: `col_${Date.now()}`,
        authorUsername: author.username,
        authorName: author.displayName,
        role: (body.role || "Co-Creator").trim(),
        content,
        videoUrl: body.videoUrl?.trim() || null,
        createdAt: new Date().toISOString(),
      },
    ];

    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_posts SET collab_entries = $2::jsonb, updated_at = NOW() WHERE id = $1`,
      postId,
      JSON.stringify(nextEntries),
    );
    const updated = await this.prisma.client.$queryRawUnsafe<PostRow[]>(
      `SELECT * FROM xhare_posts WHERE id = $1`,
      postId,
    );
    return this.mapPost(updated[0]!);
  }

  async listCommunityChat(communityId: string) {
    const rows = await this.prisma.client.$queryRawUnsafe<
      Array<{
        id: string;
        community_id: string;
        sender_id: string;
        sender_username: string;
        sender_display_name: string;
        sender_avatar_url: string | null;
        sender_verified: boolean;
        body: string;
        topic_tag: string | null;
        created_at: Date | string;
      }>
    >(
      `SELECT * FROM xhare_community_messages WHERE community_id = $1 ORDER BY created_at ASC LIMIT 120`,
      communityId,
    );
    return {
      items: rows.map((m) => ({
        id: m.id,
        communityId: m.community_id,
        sender: {
          id: m.sender_id,
          username: m.sender_username,
          displayName: m.sender_display_name,
          avatarUrl: m.sender_avatar_url || "",
          verified: Boolean(m.sender_verified),
        },
        body: m.body,
        topicTag: m.topic_tag || null,
        createdAt: m.created_at instanceof Date ? m.created_at.toISOString() : String(m.created_at),
      })),
    };
  }

  async postCommunityChat(
    communityId: string,
    userId: string | undefined,
    body: { body?: string; topicTag?: string },
  ) {
    const text = (body.body || "").trim();
    if (!text) throw new BadRequestException("Message cannot be empty.");
    const author = await this.resolveAuthor(userId);
    const id = `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_community_messages (
        id, community_id, sender_id, sender_username, sender_display_name, sender_avatar_url, sender_verified, body, topic_tag
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      id,
      communityId,
      author.id,
      author.username,
      author.displayName,
      author.avatarUrl,
      author.verified,
      text,
      body.topicTag?.trim() || null,
    );

    return {
      id,
      communityId,
      sender: {
        id: author.id,
        username: author.username,
        displayName: author.displayName,
        avatarUrl: author.avatarUrl || "",
        verified: author.verified,
      },
      body: text,
      topicTag: body.topicTag?.trim() || null,
      createdAt: new Date().toISOString(),
    };
  }

  /* -------------------------------------------------------------------------
   * REAL OUTBOUND LINK CLICK TRACKING & STUDIO VIDEO/POST LINK ANALYTICS
   * ----------------------------------------------------------------------- */

  async recordOutboundLinkClick(
    viewerId: string | undefined,
    body: {
      targetType?: string;
      targetId?: string;
      creatorId?: string;
      url?: string;
      label?: string;
      surface?: string;
    },
  ) {
    const url = String(body?.url || "").trim();
    const targetId = String(body?.targetId || "").trim();
    if (!url || !/^https?:\/\//i.test(url) || !targetId) {
      throw new BadRequestException("Valid https:// url and targetId are required.");
    }
    const targetType = String(body?.targetType || "POST").toUpperCase() === "VIDEO" ? "VIDEO" : "POST";
    const id = `lclk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    let creatorId = body?.creatorId?.trim() || null;
    if (!creatorId) {
      if (targetType === "VIDEO") {
        const v = await this.prisma.client.video
          .findUnique({ where: { id: targetId }, select: { authorId: true } })
          .catch(() => null);
        creatorId = v?.authorId || null;
      } else {
        const p = await this.prisma.client
          .$queryRawUnsafe<Array<{ author_id: string }>>(`SELECT author_id FROM xhare_posts WHERE id = $1`, targetId)
          .catch(() => []);
        creatorId = p[0]?.author_id || null;
      }
    }

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_link_clicks (id, target_type, target_id, creator_id, url, label, surface, viewer_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      id,
      targetType,
      targetId,
      creatorId,
      url.slice(0, 1024),
      body?.label ? String(body.label).trim().slice(0, 160) : null,
      body?.surface ? String(body.surface).trim().slice(0, 48) : "reader",
      viewerId || null,
    );

    return { ok: true, id };
  }

  async getStudioLinkAnalytics(userId?: string) {
    const author = await this.resolveAuthor(userId);

    const [videos, postRows, clickRows, wallet] = await Promise.all([
      this.prisma.client.video
        .findMany({
          where: { authorId: author.id, deletedAt: null },
          orderBy: { createdAt: "desc" },
          include: { stats: true },
        })
        .catch(() => []),
      this.prisma.client
        .$queryRawUnsafe<PostRow[]>(
          `SELECT * FROM xhare_posts WHERE author_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC`,
          author.id,
        )
        .catch(() => [] as PostRow[]),
      this.prisma.client
        .$queryRawUnsafe<Array<{ target_type: string; target_id: string; url: string; clicks: number }>>(
          `SELECT target_type, target_id, url, COUNT(*)::int AS clicks
           FROM xhare_link_clicks
           WHERE creator_id = $1
           GROUP BY target_type, target_id, url`,
          author.id,
        )
        .catch(() => []),
      this.prisma.client.wallet
        .findUnique({
          where: { userId: author.id },
          select: { totalEarnedCoins: true },
        })
        .catch(() => null),
    ]);

    const clickMap = new Map<string, number>();
    for (const c of clickRows) {
      clickMap.set(`${c.target_type}:${c.target_id}:${c.url}`, Number(c.clicks) || 0);
    }

    const extractUrlsFromText = (text: string): Array<{ label: string; url: string }> => {
      const found = new Map<string, string>();
      const mdRe = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi;
      let m: RegExpExecArray | null;
      while ((m = mdRe.exec(text)) !== null) {
        if (m[2]) found.set(m[2], m[1] || m[2]);
      }
      const rawRe = /(?<!\()(https?:\/\/[^\s)<>"']+)/gi;
      while ((m = rawRe.exec(text)) !== null) {
        const u = m[1]!;
        if (!found.has(u)) found.set(u, u);
      }
      return Array.from(found.entries()).map(([url, label]) => ({ label, url }));
    };

    const videoLinks: Array<{
      targetId: string;
      targetTitle: string;
      label: string;
      url: string;
      impressions: number;
      views: number;
      clicks: number;
      ctrPct: number;
    }> = [];

    let totalVideoImpressions = 0;
    let totalVideoViews = 0;
    for (const v of videos) {
      const views = Number((v.stats as any)?.viewCount) || 0;
      const impressions = Math.max(views, Number((v.stats as any)?.impressionCount) || views);
      totalVideoViews += views;
      totalVideoImpressions += impressions;
      const urls = extractUrlsFromText(`${v.caption || ""} ${(v as any).seoDescription || ""}`);
      for (const u of urls) {
        const clicks = clickMap.get(`VIDEO:${v.id}:${u.url}`) || 0;
        const ctrPct = views > 0 ? Number(((clicks / views) * 100).toFixed(2)) : 0;
        videoLinks.push({
          targetId: v.id,
          targetTitle: v.title || v.caption?.slice(0, 60) || "Untitled video",
          label: u.label,
          url: u.url,
          impressions,
          views,
          clicks,
          ctrPct,
        });
      }
    }

    const postLinks: Array<{
      targetId: string;
      targetTitle: string;
      label: string;
      url: string;
      provider: string;
      views: number;
      reads: number;
      clicks: number;
      ctrPct: number;
    }> = [];

    let totalPostViews = 0;
    let totalPostReads = 0;
    for (const r of postRows) {
      const mapped = this.mapPost(r);
      totalPostViews += mapped.viewCount;
      totalPostReads += mapped.readCount;

      const seenUrls = new Set<string>();
      for (const att of mapped.attachments) {
        seenUrls.add(att.url);
        const trackedClicks = clickMap.get(`POST:${mapped.id}:${att.url}`) || 0;
        const clicks = Math.max(Number(att.downloads) || 0, trackedClicks);
        const ctrPct = mapped.viewCount > 0 ? Number(((clicks / mapped.viewCount) * 100).toFixed(2)) : 0;
        postLinks.push({
          targetId: mapped.id,
          targetTitle: mapped.title,
          label: att.label,
          url: att.url,
          provider: att.provider || "DIRECT",
          views: mapped.viewCount,
          reads: mapped.readCount,
          clicks,
          ctrPct,
        });
      }

      for (const u of extractUrlsFromText(mapped.body || "")) {
        if (seenUrls.has(u.url)) continue;
        seenUrls.add(u.url);
        const clicks = clickMap.get(`POST:${mapped.id}:${u.url}`) || 0;
        const ctrPct = mapped.viewCount > 0 ? Number(((clicks / mapped.viewCount) * 100).toFixed(2)) : 0;
        postLinks.push({
          targetId: mapped.id,
          targetTitle: mapped.title,
          label: u.label,
          url: u.url,
          provider: detectProviderFromUrl(u.url),
          views: mapped.viewCount,
          reads: mapped.readCount,
          clicks,
          ctrPct,
        });
      }
    }

    const totalVideoLinkClicks = videoLinks.reduce((s, x) => s + x.clicks, 0);
    const totalPostLinkClicks = postLinks.reduce((s, x) => s + x.clicks, 0);
    const earnedCoins = Number(wallet?.totalEarnedCoins ?? 0);
    const earnedUsd = Number((earnedCoins * 0.01).toFixed(2));
    const combinedViews = totalVideoViews + totalPostViews;
    const effectiveRpmUsd = combinedViews > 0 ? Number(((earnedUsd / combinedViews) * 1000).toFixed(2)) : 0;

    return {
      videoSummary: {
        totalVideos: videos.length,
        totalImpressions: totalVideoImpressions,
        totalViews: totalVideoViews,
        totalLinkClicks: totalVideoLinkClicks,
        overallLinkCtrPct:
          totalVideoViews > 0 ? Number(((totalVideoLinkClicks / totalVideoViews) * 100).toFixed(2)) : 0,
      },
      postSummary: {
        totalPosts: postRows.length,
        totalViews: totalPostViews,
        totalReads: totalPostReads,
        totalLinkClicks: totalPostLinkClicks,
        overallLinkCtrPct:
          totalPostViews > 0 ? Number(((totalPostLinkClicks / totalPostViews) * 100).toFixed(2)) : 0,
      },
      monetizationReal: {
        earnedCoins,
        earnedUsd,
        effectiveRpmUsd,
      },
      videoLinks,
      postLinks,
    };
  }

  async streamCommunityImage(
    communityId: string,
    kind: "avatar" | "banner",
    res: Response,
  ) {
    const col = kind === "avatar" ? "avatar_url" : "banner_url";
    const rows = await this.prisma.client.$queryRawUnsafe<Array<{ val: string | null }>>(
      `SELECT ${col} AS val FROM xhare_communities WHERE id = $1 LIMIT 1`,
      communityId,
    );
    const raw = (rows[0]?.val || "").trim();
    if (!raw) {
      return res.status(404).json({ message: "Community image not found." });
    }
    if (!raw.startsWith("data:")) {
      return res.redirect(302, raw);
    }
    const match = raw.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) {
      return res.status(404).json({ message: "Invalid image data." });
    }
    const mime = match[1]!;
    const buf = Buffer.from(match[2]!, "base64");
    const width = kind === "avatar" ? 256 : 1280;
    const optimized = await getOrBuildCachedWebp(
      `comm:${communityId}:${kind}:${buf.length}`,
      width,
      async () => ({ buffer: buf, contentType: mime }),
    );
    const outBuf = optimized?.buffer ?? buf;
    const outType = optimized?.contentType ?? mime;
    res.setHeader("Content-Type", outType);
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(outBuf);
  }
}
