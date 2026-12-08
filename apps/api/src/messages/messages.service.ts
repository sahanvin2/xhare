import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { z } from "zod";
import { MAX_MESSAGE } from "@xhare/config";
import { MessageType, Prisma } from "@xhare/db";
import { optimizeImageBuffer } from "../common/image-optimizer";
import { STORAGE_PROVIDER, type StorageProvider } from "../common/providers/storage.provider";
import { NotificationsService } from "../notifications/notifications.service";
import { PrismaService } from "../prisma/prisma.service";

const execFileAsync = promisify(execFile);

export interface ChatAttachmentPayload {
  id?: string;
  type: "image" | "audio";
  url: string;
  key?: string;
  mimeType?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  durationMs?: number;
}

export type SharedCardKind =
  | "video"
  | "post"
  | "game"
  | "music"
  | "live"
  | "community"
  | "profile";

export interface SharedCardPayload {
  kind: SharedCardKind;
  id: string;
  url: string;
  title: string;
  subtitle?: string;
  thumbUrl?: string;
  avatarUrl?: string;
  durationMs?: number;
  badge?: string;
  meta?: Record<string, string | number | boolean>;
}

export interface MessageReactionSummary {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface ReplyPreviewPayload {
  id: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  body: string;
  sharedCardKind?: SharedCardKind;
  sharedCardTitle?: string;
}

const VALID_MESSAGE_TYPES = new Set<string>([
  "TEXT",
  "IMAGE",
  "VIDEO",
  "AUDIO",
  "FILE",
  "SYSTEM",
  "GIFT",
]);

const sharedCardSchema = z
  .object({
    kind: z.enum(["video", "post", "game", "music", "live", "community", "profile"]),
    id: z.string().min(1).max(160),
    url: z.string().min(1).max(600),
    title: z.string().min(1).max(200),
    subtitle: z.string().max(240).optional(),
    thumbUrl: z.string().max(600).optional(),
    avatarUrl: z.string().max(600).optional(),
    durationMs: z.number().int().min(0).max(86_400_000).optional(),
    badge: z.string().max(40).optional(),
    meta: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
  })
  .optional();

const attachmentInputSchema = z
  .object({
    type: z.enum(["image", "audio"]),
    url: z.string().min(1).max(1200),
    key: z.string().max(400).optional(),
    mimeType: z.string().max(120).optional(),
    sizeBytes: z.number().int().min(0).max(20 * 1024 * 1024).optional(),
    width: z.number().int().min(0).max(12000).optional(),
    height: z.number().int().min(0).max(12000).optional(),
    durationMs: z.number().int().min(0).max(600_000).optional(),
  })
  .optional();

const uploadChatMediaSchema = z.object({
  kind: z.enum(["image", "audio"]),
  dataUri: z.string().min(16).max(22 * 1024 * 1024),
  filename: z.string().max(160).optional(),
  mimeType: z.string().max(120).optional(),
  durationMs: z.number().int().min(0).max(600_000).optional(),
  width: z.number().int().min(0).max(12000).optional(),
  height: z.number().int().min(0).max(12000).optional(),
});

const sendMessageSchema = z.object({
  body: z.string().max(MAX_MESSAGE).optional().default(""),
  type: z.string().optional(),
  replyToId: z.string().min(1).max(120).optional().nullable(),
  sharedCard: sharedCardSchema.nullable(),
  attachment: attachmentInputSchema.nullable(),
});

function formatVoiceDuration(durationMs?: number | null): string {
  const sec = Math.max(0, Math.round((durationMs || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

const toggleReactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

const GAME_META: Record<string, { title: string; subtitle: string; badge: string; accent: string }> = {
  ludo: { title: "Ludo Royal", subtitle: "Classic 4-player board showdown", badge: "BOARD", accent: "#FE2C55" },
  tictactoe: { title: "Tic-Tac-Toe", subtitle: "Fast 1v1 strategy duel", badge: "1v1", accent: "#25F4EE" },
  connect4: { title: "Connect Four", subtitle: "Drop discs & connect 4 in a row", badge: "1v1", accent: "#F59E0B" },
  snake: { title: "Snake Arena", subtitle: "Slither, eat & survive live", badge: "ARCADE", accent: "#10B981" },
  "2048": { title: "2048 Clash", subtitle: "Merge tiles & beat high scores", badge: "PUZZLE", accent: "#8B5CF6" },
  pong: { title: "Neon Pong Duel", subtitle: "Real-time 1v1 rally battle", badge: "1v1", accent: "#06B6D4" },
  memory: { title: "Memory Flip", subtitle: "Match pairs faster than your friend", badge: "BRAIN", accent: "#EC4899" },
  checkers: { title: "Checkers Pro", subtitle: "Jump, crown & outplay live", badge: "BOARD", accent: "#F97316" },
  racing: { title: "Turbo Lane Rush", subtitle: "Dodge traffic & race live", badge: "SPEED", accent: "#EF4444" },
};

function siteOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.SITE_URL ||
    "https://xhare.cc"
  ).replace(/\/+$/, "");
}

function normalizeXhareUrl(raw?: string | null): string {
  const s = (raw || "").trim();
  if (!s) return "";
  return s.replace(/^https?:\/\/a\.xhare\.cc(?=\/|$|\?|#)/i, siteOrigin());
}

function resolveMediaUrl(key?: string | null): string {
  if (!key) return "";
  const clean = normalizeXhareUrl(key);
  if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
  if (clean.startsWith("/")) return `${siteOrigin()}${clean}`;
  const cdnBase = (process.env.S3_PUBLIC_URL || "https://cdn.xhare.cc").replace(/\/+$/, "");
  if (clean.startsWith("library/") || clean.startsWith("subtitles/") || clean.startsWith("thumbs/")) {
    return `${cdnBase}/${clean.replace(/^\/+/, "")}`;
  }
  const apiOrigin = (
    process.env.API_PUBLIC_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://xhare.cc"
  ).replace(/\/+$/, "");
  return `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(clean)}`;
}

interface ParsedUrlRef {
  kind: SharedCardKind;
  id: string;
  rawMatch: string;
  canonicalUrl: string;
  roomCode?: string;
  gameId?: string;
}

function parseSharedUrlFromBody(body: string): ParsedUrlRef | null {
  if (!body) return null;
  const origin = siteOrigin();

  // Match full http(s) URLs or root-relative XHARE paths
  const urlRe =
    /(?:https?:\/\/(?:www\.|a\.)?(?:xhare\.cc|localhost(?::\d+)?|127\.0\.0\.1(?::\d+)?))?(\/(?:watch|videos?|reels?|embed|download|mobile|posts?|games?|music|live|communities|@[a-zA-Z0-9._-]+)[^\s)"'<>]*)/gi;

  let m: RegExpExecArray | null;
  while ((m = urlRe.exec(body)) !== null) {
    const rawMatch = m[0].replace(/[),.;!?]+$/, "");
    const pathAndQuery = (m[1] || "").replace(/[),.;!?]+$/, "");
    if (!pathAndQuery) continue;

    let parsed: URL;
    try {
      parsed = new URL(pathAndQuery, origin);
    } catch {
      continue;
    }
    const p = parsed.pathname.replace(/\/+$/, "");

    // Mobile deep-link: /mobile?video=:id
    if (p.toLowerCase() === "/mobile") {
      const mVid = (parsed.searchParams.get("video") || "").trim();
      if (/^[a-zA-Z0-9_-]{4,100}$/.test(mVid)) {
        return {
          kind: "video",
          id: mVid,
          rawMatch,
          canonicalUrl: `${origin}/watch/${encodeURIComponent(mVid)}`,
        };
      }
      continue;
    }

    // Video / Reel: /watch/:id, /video/:id, /videos/:id, /reel/:id, /reels/:id, /embed/:id, /download/:id
    const vidM = /^\/(?:watch|videos?|reels?|embed|download)\/([a-zA-Z0-9_-]{4,100})$/i.exec(p);
    if (vidM?.[1]) {
      const id = vidM[1];
      return {
        kind: "video",
        id,
        rawMatch,
        canonicalUrl: `${origin}/watch/${encodeURIComponent(id)}`,
      };
    }

    // Post / Article: /posts/:id or /post/:id
    const postM = /^\/posts?\/([a-zA-Z0-9_-]{4,100})$/i.exec(p);
    if (postM?.[1]) {
      const id = postM[1];
      return {
        kind: "post",
        id,
        rawMatch,
        canonicalUrl: `${origin}/posts/${encodeURIComponent(id)}`,
      };
    }

    // Games / 1v1 Room invite: /games?room=CODE or /games?game=ludo or /games/ludo
    const gameM = /^\/games?(?:\/([a-zA-Z0-9_-]+))?$/i.exec(p);
    if (gameM) {
      const roomCode = (parsed.searchParams.get("room") || parsed.searchParams.get("code") || "")
        .trim()
        .toUpperCase();
      const gameId = (gameM[1] || parsed.searchParams.get("game") || parsed.searchParams.get("id") || "")
        .trim()
        .toLowerCase();
      if (roomCode || gameId || p.toLowerCase() === "/games") {
        const canonical = roomCode
          ? `${origin}/games?room=${encodeURIComponent(roomCode)}${gameId ? `&game=${encodeURIComponent(gameId)}` : ""}`
          : gameId
            ? `${origin}/games?game=${encodeURIComponent(gameId)}`
            : `${origin}/games`;
        return {
          kind: "game",
          id: roomCode || gameId || "arcade",
          rawMatch,
          canonicalUrl: canonical,
          roomCode: roomCode || undefined,
          gameId: gameId || undefined,
        };
      }
    }

    // Music track: /music?track=:id or /music/:id
    const musicM = /^\/music(?:\/([a-zA-Z0-9_-]+))?$/i.exec(p);
    if (musicM) {
      const trackId = (musicM[1] || parsed.searchParams.get("track") || "").trim();
      if (trackId) {
        return {
          kind: "music",
          id: trackId,
          rawMatch,
          canonicalUrl: `${origin}/music?track=${encodeURIComponent(trackId)}`,
        };
      }
    }

    // LIVE stream: /live/:id
    const liveM = /^\/live\/([a-zA-Z0-9_-]{4,100})$/i.exec(p);
    if (liveM?.[1]) {
      const id = liveM[1];
      return {
        kind: "live",
        id,
        rawMatch,
        canonicalUrl: `${origin}/live/${encodeURIComponent(id)}`,
      };
    }

    // Community: /communities?group=:slug or /communities/:slug
    const commM = /^\/communities(?:\/([a-zA-Z0-9_-]+))?$/i.exec(p);
    if (commM) {
      const slug = (commM[1] || parsed.searchParams.get("group") || "").trim();
      if (slug) {
        return {
          kind: "community",
          id: slug,
          rawMatch,
          canonicalUrl: `${origin}/communities?group=${encodeURIComponent(slug)}`,
        };
      }
    }

    // Profile: /@username
    const profM = /^\/@([a-zA-Z0-9._-]{2,40})$/i.exec(p);
    if (profM?.[1]) {
      const uname = profM[1];
      return {
        kind: "profile",
        id: uname,
        rawMatch,
        canonicalUrl: `${origin}/@${encodeURIComponent(uname)}`,
      };
    }
  }
  return null;
}

function extractCleanCaption(body: string, card: SharedCardPayload | null): string {
  if (!body) return "";
  if (!card) return body;
  let text = body;
  // Remove parenthesized URLs from Web ShareSheet: ` (https://xhare.cc/watch/...)`
  text = text.replace(
    /\s*\(https?:\/\/(?:www\.|a\.)?(?:xhare\.cc|localhost(?::\d+)?|127\.0\.0\.1(?::\d+)?)[^\s)]*\)/gi,
    "",
  );
  // Remove bare XHARE URLs matching the shared card
  text = text.replace(
    /https?:\/\/(?:www\.|a\.)?(?:xhare\.cc|localhost(?::\d+)?|127\.0\.0\.1(?::\d+)?)\/(?:watch|video|posts?|games?|music|live|communities|@)[^\s)"'<>]*/gi,
    "",
  );
  // Remove default Web boilerplate `Shared "..." with you on Xhare`
  text = text.replace(/^Shared\s+["“].*?["”]\s+with\s+you(?:\s+on\s+Xhare)?[:\s-]*/i, "");
  text = text.replace(/\n{3,}/g, "\n\n").trim();
  // Remove duplicated exact title line from Mobile `${title}\n${url}` format
  if (
    text &&
    (text.toLowerCase() === card.title.trim().toLowerCase() ||
      (card.kind === "game" && /^join my .+ match on xhare!\s*code:\s*[a-z0-9]+$/i.test(text)))
  ) {
    return "";
  }
  return text;
}

function summarizeCardPreview(card: SharedCardPayload): string {
  switch (card.kind) {
    case "video":
      return `🎬 Shared a video · ${card.title}`;
    case "post":
      return `📰 Shared a post · ${card.title}`;
    case "game":
      return card.meta?.roomCode
        ? `🎮 Game invite (${card.meta.roomCode}) · ${card.title}`
        : `🎮 Shared a game · ${card.title}`;
    case "music":
      return `🎵 Shared a song · ${card.title}`;
    case "live":
      return `🔴 Shared a LIVE · ${card.title}`;
    case "community":
      return `👥 Shared a community · ${card.title}`;
    case "profile":
      return `👤 Shared profile · ${card.title}`;
    default:
      return card.title;
  }
}

@Injectable()
export class MessagesService implements OnModuleInit {
  private readonly logger = new Logger(MessagesService.name);
  private schemaReady = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly notifications: NotificationsService,
  ) {}

  async getTotalUnreadCount(userId: string): Promise<{ count: number }> {
    const rows = await this.prisma.client.$queryRaw<Array<{ cnt: bigint | number }>>(Prisma.sql`
      SELECT COUNT(*)::int AS cnt
      FROM messages m
      JOIN conversation_members cm
        ON cm.conversation_id = m.conversation_id AND cm.user_id = ${userId}
      WHERE cm.deleted_at IS NULL
        AND m.deleted_at IS NULL
        AND m.sender_id <> ${userId}
        AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)
    `);
    const count = Math.min(999, Math.max(0, Number(rows[0]?.cnt ?? 0) || 0));
    return { count };
  }

  async uploadChatMedia(userId: string, raw: unknown) {
    const parsed = uploadChatMediaSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException("Invalid chat attachment payload.");
    }
    const { kind, dataUri, durationMs, width, height } = parsed.data;
    const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUri.trim());
    if (!match) {
      throw new BadRequestException("Attachment must be a base64 data URI.");
    }
    const detectedMime = (parsed.data.mimeType || match[1] || "").split(";")[0]!.trim().toLowerCase();
    const rawBuffer = Buffer.from(match[2]!.replace(/\s+/g, ""), "base64");
    if (rawBuffer.length === 0) {
      throw new BadRequestException("Attachment file is empty.");
    }
    const maxBytes = kind === "image" ? 12 * 1024 * 1024 : 12 * 1024 * 1024;
    if (rawBuffer.length > maxBytes) {
      throw new BadRequestException("Attachment exceeds 12 MB limit.");
    }

    const cleanUser = userId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "user";
    const id = randomUUID().replace(/-/g, "").slice(0, 20);
    const apiOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "https://xhare.cc").replace(/\/+$/, "");

    if (kind === "image") {
      const allowedImg = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]);
      const inMime = allowedImg.has(detectedMime) ? (detectedMime === "image/jpg" ? "image/jpeg" : detectedMime) : "image/jpeg";
      let outBuf: Buffer = rawBuffer;
      let outMime = inMime;
      let outExt = inMime === "image/png" ? ".png" : inMime === "image/webp" ? ".webp" : inMime === "image/gif" ? ".gif" : ".jpg";

      if (inMime !== "image/gif") {
        try {
          const opt = await optimizeImageBuffer(rawBuffer, inMime, { maxWidth: 1600, quality: 84 });
          outBuf = opt.buffer;
          outMime = opt.contentType;
          outExt = outMime === "image/webp" ? ".webp" : outMime === "image/png" ? ".png" : ".jpg";
        } catch {
          // Keep original image buffer if sharp cannot transform (e.g. exotic HEIC).
        }
      }

      const key = `uploads/chat-images/${cleanUser}/${Date.now()}-${id}${outExt}`;
      await this.storage.uploadBuffer(key, outBuf, outMime);
      const url = `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`;
      return {
        ok: true,
        type: "image" as const,
        key,
        url,
        mimeType: outMime,
        sizeBytes: outBuf.length,
        ...(width ? { width } : {}),
        ...(height ? { height } : {}),
      };
    }

    // Voice note (audio)
    const allowedAudio = new Set([
      "audio/mp4",
      "audio/m4a",
      "audio/x-m4a",
      "audio/aac",
      "audio/mpeg",
      "audio/mp3",
      "audio/webm",
      "audio/ogg",
      "audio/opus",
      "audio/wav",
      "audio/x-wav",
      "audio/3gpp",
      "video/webm", // Chrome occasionally labels audio-only MediaRecorder blob as video/webm
    ]);
    if (!allowedAudio.has(detectedMime)) {
      throw new BadRequestException(`Unsupported voice note format: ${detectedMime || "unknown"}`);
    }

    let outBuf: Buffer = rawBuffer;
    let outMime = detectedMime === "video/webm" ? "audio/webm" : detectedMime === "audio/x-m4a" || detectedMime === "audio/m4a" ? "audio/mp4" : detectedMime;
    let outExt =
      outMime === "audio/mp4"
        ? ".m4a"
        : outMime === "audio/aac"
          ? ".aac"
          : outMime === "audio/mpeg" || outMime === "audio/mp3"
            ? ".mp3"
            : outMime === "audio/ogg" || outMime === "audio/opus"
              ? ".ogg"
              : outMime === "audio/wav" || outMime === "audio/x-wav"
                ? ".wav"
                : outMime === "audio/3gpp"
                  ? ".3gp"
                  : ".webm";

    // Transcode webm/ogg/wav/3gp voice notes to universal AAC .m4a so Android, iOS, Safari,
    // Chrome, Edge, and Firefox all play voice notes with zero codec failures.
    if (outExt === ".webm" || outExt === ".ogg" || outExt === ".wav" || outExt === ".3gp") {
      const tmpIn = path.join(os.tmpdir(), `xhare_vn_${id}_in${outExt}`);
      const tmpOut = path.join(os.tmpdir(), `xhare_vn_${id}_out.m4a`);
      try {
        await fs.writeFile(tmpIn, rawBuffer);
        await execFileAsync(
          "ffmpeg",
          ["-y", "-i", tmpIn, "-vn", "-c:a", "aac", "-b:a", "64k", "-ac", "1", "-ar", "44100", "-movflags", "+faststart", tmpOut],
          { timeout: 20_000 },
        );
        const transcoded = await fs.readFile(tmpOut);
        if (transcoded.length > 256) {
          outBuf = transcoded;
          outMime = "audio/mp4";
          outExt = ".m4a";
        }
      } catch (err) {
        this.logger.warn(`Voice note ffmpeg transcode skipped (${outExt}): ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        await fs.unlink(tmpIn).catch(() => {});
        await fs.unlink(tmpOut).catch(() => {});
      }
    }

    const key = `uploads/chat-audio/${cleanUser}/${Date.now()}-${id}${outExt}`;
    await this.storage.uploadBuffer(key, outBuf, outMime);
    const url = `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`;
    return {
      ok: true,
      type: "audio" as const,
      key,
      url,
      mimeType: outMime,
      sizeBytes: outBuf.length,
      durationMs: Math.max(0, Math.min(600_000, Number(durationMs) || 0)),
    };
  }

  async onModuleInit(): Promise<void> {
    await this.ensureExtendedSchema();
  }

  private async ensureExtendedSchema(): Promise<void> {
    if (this.schemaReady) return;
    try {
      await this.prisma.client.$executeRawUnsafe(`
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_id text REFERENCES messages(id) ON DELETE SET NULL;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS shared_card jsonb;
        CREATE INDEX IF NOT EXISTS messages_reply_to_id_idx ON messages(reply_to_id);
        CREATE TABLE IF NOT EXISTS message_reactions (
          id text PRIMARY KEY,
          message_id text NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
          user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          emoji text NOT NULL,
          created_at timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (message_id, user_id, emoji)
        );
        CREATE INDEX IF NOT EXISTS message_reactions_message_id_idx ON message_reactions(message_id);
      `);
      this.schemaReady = true;
    } catch (err) {
      this.logger.warn(`Chat extended schema check note: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async listContacts(userId: string, q?: string) {
    const clean = q?.trim().replace(/^@+/, "");
    const userSelect = {
      id: true,
      username: true,
      displayName: true,
      avatarKey: true,
      isVerified: true,
    } as const;

    const [blocks, follows, peerMembers] = await Promise.all([
      this.prisma.client.block.findMany({
        where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
        select: { blockerId: true, blockedId: true },
      }),
      this.prisma.client.follow.findMany({
        where: { followerId: userId },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { targetUserId: true },
      }),
      this.prisma.client.conversationMember.findMany({
        where: {
          userId: { not: userId },
          deletedAt: null,
          conversation: {
            members: { some: { userId, deletedAt: null } },
          },
        },
        orderBy: { conversation: { lastMessageAt: "desc" } },
        take: 40,
        select: { userId: true },
      }),
    ]);

    const blockedIds = new Set<string>();
    for (const b of blocks) {
      blockedIds.add(b.blockerId === userId ? b.blockedId : b.blockerId);
    }

    const followedSet = new Set(follows.map((f) => f.targetUserId));
    const knownIds = Array.from(
      new Set([...follows.map((f) => f.targetUserId), ...peerMembers.map((p) => p.userId)]),
    ).filter((id) => id !== userId && !blockedIds.has(id));

    const mapContact = (u: {
      id: string;
      username: string;
      displayName: string;
      avatarKey: string | null;
      isVerified: boolean;
    }) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      avatarUrl: resolveMediaUrl(u.avatarKey),
      verified: Boolean(u.isVerified),
    });

    if (!clean || clean.length < 2) {
      if (knownIds.length === 0) return { items: [] };
      const knownUsers = await this.prisma.client.user.findMany({
        where: {
          id: { in: knownIds },
          deletedAt: null,
          isSuspended: false,
        },
        orderBy: [{ isVerified: "desc" }, { displayName: "asc" }],
        take: 20,
        select: userSelect,
      });
      const lc = clean?.toLowerCase();
      const filtered = lc
        ? knownUsers.filter(
            (u) => u.username.toLowerCase().includes(lc) || u.displayName.toLowerCase().includes(lc),
          )
        : knownUsers;
      return { items: filtered.map(mapContact) };
    }

    const matches = await this.prisma.client.user.findMany({
      where: {
        id: { notIn: [userId, ...blockedIds] },
        deletedAt: null,
        isSuspended: false,
        OR: [
          { username: { contains: clean, mode: "insensitive" } },
          { displayName: { contains: clean, mode: "insensitive" } },
        ],
      },
      orderBy: [{ isVerified: "desc" }, { displayName: "asc" }],
      take: 15,
      select: userSelect,
    });

    const ranked = matches
      .sort((a, b) => Number(followedSet.has(b.id)) - Number(followedSet.has(a.id)))
      .slice(0, 10);

    return { items: ranked.map(mapContact) };
  }

  /** Fast cross-platform picker payload so users can share videos/games directly from inside chat. */
  async quickShareCatalog(q?: string) {
    const clean = (q || "").trim();
    const origin = siteOrigin();

    const videos = await this.prisma.client.video.findMany({
      where: {
        status: "PUBLISHED",
        visibility: "PUBLIC",
        deletedAt: null,
        ...(clean
          ? {
              OR: [
                { title: { contains: clean, mode: "insensitive" } },
                { caption: { contains: clean, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ publishedAt: "desc" }],
      take: 12,
      select: {
        id: true,
        title: true,
        thumbKey: true,
        durationMs: true,
        kind: true,
        author: { select: { username: true, displayName: true, avatarKey: true } },
      },
    });

    const videoIds = videos.map((v) => v.id);
    const siSet = new Set<string>();
    if (videoIds.length > 0) {
      const siRows = await this.prisma.client.videoAsset.findMany({
        where: { videoId: { in: videoIds }, type: "subtitle", key: { endsWith: "/si-ai.vtt" } },
        select: { videoId: true },
      });
      for (const r of siRows) siSet.add(r.videoId);
    }

    const games = Object.entries(GAME_META)
      .filter(([id, g]) => {
        if (!clean) return true;
        const lc = clean.toLowerCase();
        return id.includes(lc) || g.title.toLowerCase().includes(lc) || g.subtitle.toLowerCase().includes(lc);
      })
      .map(([id, g]): SharedCardPayload => ({
        kind: "game",
        id,
        url: `${origin}/games?game=${encodeURIComponent(id)}`,
        title: g.title,
        subtitle: g.subtitle,
        badge: g.badge,
        meta: { gameId: id, accent: g.accent },
      }));

    return {
      videos: videos.map((v): SharedCardPayload => ({
        kind: "video",
        id: v.id,
        url: `${origin}/watch/${encodeURIComponent(v.id)}`,
        title: (v.title || "Watch on XHARE").slice(0, 140),
        subtitle: v.author ? `@${v.author.username}` : "XHARE",
        thumbUrl: resolveMediaUrl(v.thumbKey),
        avatarUrl: resolveMediaUrl(v.author?.avatarKey),
        durationMs: v.durationMs ?? 0,
        badge: siSet.has(v.id) ? "සිංහල AI" : v.kind === "LONG" ? "VIDEO" : "REEL",
        meta: {
          videoKind: v.kind || "SHORT",
          hasSinhalaAi: siSet.has(v.id),
        },
      })),
      games,
    };
  }

  async listConversations(userId: string, cursor?: string, limit = 20) {
    await this.ensureExtendedSchema();
    const take = Math.min(limit, 100);
    const memberships = await this.prisma.client.conversationMember.findMany({
      where: { userId, deletedAt: null },
      orderBy: { conversation: { lastMessageAt: "desc" } },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        conversation: {
          include: {
            members: {
              include: {
                user: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
              },
            },
            messages: {
              where: { deletedAt: null },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
      },
    });
    const hasMore = memberships.length > take;
    const slice = hasMore ? memberships.slice(0, take) : memberships;

    const lastMsgIds = slice
      .map((m) => m.conversation.messages[0]?.id)
      .filter((id): id is string => Boolean(id));
    const cardByMsgId = new Map<string, SharedCardPayload>();
    const attByMsgId = new Map<string, { type: string; durationMs: number | null }>();
    if (lastMsgIds.length > 0) {
      const [cardRows, attRows] = await Promise.all([
        this.prisma.client.$queryRaw<
          Array<{ id: string; shared_card: SharedCardPayload | null }>
        >(Prisma.sql`
          SELECT id, shared_card
          FROM messages
          WHERE id IN (${Prisma.join(lastMsgIds)})
            AND shared_card IS NOT NULL
        `),
        this.prisma.client.messageAttachment.findMany({
          where: { messageId: { in: lastMsgIds } },
          select: { messageId: true, type: true, durationMs: true },
        }),
      ]);
      for (const r of cardRows) {
        if (r.shared_card) cardByMsgId.set(r.id, r.shared_card);
      }
      for (const a of attRows) {
        if (!attByMsgId.has(a.messageId)) {
          attByMsgId.set(a.messageId, { type: a.type, durationMs: a.durationMs });
        }
      }
    }

    // Batch compute exact unread counts (capped at 99)
    const convIds = slice.map((m) => m.conversationId);
    const unreadMap = new Map<string, number>();
    if (convIds.length > 0) {
      const unreadRows = await this.prisma.client.$queryRaw<
        Array<{ conversation_id: string; cnt: bigint | number }>
      >(Prisma.sql`
        SELECT m.conversation_id, COUNT(*)::int AS cnt
        FROM messages m
        JOIN conversation_members cm
          ON cm.conversation_id = m.conversation_id AND cm.user_id = ${userId}
        WHERE m.conversation_id IN (${Prisma.join(convIds)})
          AND m.deleted_at IS NULL
          AND m.sender_id <> ${userId}
          AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)
        GROUP BY m.conversation_id
      `);
      for (const r of unreadRows) {
        unreadMap.set(r.conversation_id, Math.min(99, Number(r.cnt) || 0));
      }
    }

    const items = slice.map((m) => {
      const conv = m.conversation;
      const lastMsg = conv.messages[0];
      const storedCard = lastMsg ? cardByMsgId.get(lastMsg.id) ?? null : null;
      const storedAtt = lastMsg ? attByMsgId.get(lastMsg.id) ?? null : null;
      let lastMessagePreview = lastMsg?.body || "";
      if (storedAtt) {
        const rawNote = (lastMsg?.body || "").trim();
        const isPlaceholder = rawNote === "📷 Photo" || rawNote.startsWith("🎤 Voice message");
        if (storedAtt.type.toLowerCase() === "image" || lastMsg?.type === MessageType.IMAGE) {
          lastMessagePreview = rawNote && !isPlaceholder ? `📷 ${rawNote.slice(0, 80)}` : "📷 Photo";
        } else {
          const dur = storedAtt.durationMs ? ` (${formatVoiceDuration(storedAtt.durationMs)})` : "";
          lastMessagePreview = `🎤 Voice message${dur}`;
        }
      } else if (lastMsg?.type === MessageType.IMAGE && !lastMessagePreview.trim()) {
        lastMessagePreview = "📷 Photo";
      } else if (lastMsg?.type === MessageType.AUDIO && !storedCard && !lastMessagePreview.trim()) {
        lastMessagePreview = "🎤 Voice message";
      } else if (storedCard) {
        lastMessagePreview = summarizeCardPreview(storedCard);
      } else if (lastMsg?.body) {
        const ref = parseSharedUrlFromBody(lastMsg.body);
        if (ref) {
          const icon =
            ref.kind === "video"
              ? "🎬 Shared a video"
              : ref.kind === "post"
                ? "📰 Shared a post"
                : ref.kind === "game"
                  ? ref.roomCode
                    ? `🎮 Game invite (${ref.roomCode})`
                    : "🎮 Shared a game"
                  : ref.kind === "music"
                    ? "🎵 Shared a song"
                    : ref.kind === "live"
                      ? "🔴 Shared a LIVE"
                      : ref.kind === "community"
                        ? "👥 Shared a community"
                        : "👤 Shared a profile";
          lastMessagePreview = icon;
        }
      }
      return {
        ...conv,
        unreadCount: unreadMap.get(conv.id) ?? 0,
        lastMessagePreview,
        messages: lastMsg
          ? [
              {
                ...lastMsg,
                sharedCard: storedCard,
                previewText: lastMessagePreview,
              },
            ]
          : [],
        members: conv.members.map((mem) => ({
          ...mem,
          user: mem.user
            ? {
                id: mem.user.id,
                username: mem.user.username,
                displayName: mem.user.displayName,
                avatarKey: mem.user.avatarKey,
                avatarUrl: resolveMediaUrl(mem.user.avatarKey),
                verified: Boolean(mem.user.isVerified),
              }
            : mem.user,
        })),
      };
    });
    return { items, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async getOrCreateDirectConversation(userId: string, otherUserId: string) {
    if (userId === otherUserId) throw new ForbiddenException("Cannot message yourself.");
    const other = await this.prisma.client.user.findUnique({ where: { id: otherUserId } });
    if (!other || other.deletedAt || other.isSuspended) {
      throw new NotFoundException("User not found.");
    }
    const blocked = await this.prisma.client.block.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: otherUserId },
          { blockerId: otherUserId, blockedId: userId },
        ],
      },
      select: { id: true },
    });
    if (blocked) {
      throw new ForbiddenException("Messaging this user is unavailable.");
    }

    const existing = await this.prisma.client.conversation.findFirst({
      where: {
        type: "DIRECT",
        members: { some: { userId } },
        AND: [{ members: { some: { userId: otherUserId } } }],
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
          },
        },
      },
    });
    if (existing) {
      return {
        ...existing,
        members: existing.members.map((mem) => ({
          ...mem,
          user: mem.user
            ? {
                ...mem.user,
                avatarUrl: resolveMediaUrl(mem.user.avatarKey),
                verified: Boolean(mem.user.isVerified),
              }
            : mem.user,
        })),
      };
    }

    const created = await this.prisma.client.conversation.create({
      data: {
        type: "DIRECT",
        members: { create: [{ userId }, { userId: otherUserId }] },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true } },
          },
        },
      },
    });
    return {
      ...created,
      members: created.members.map((mem) => ({
        ...mem,
        user: mem.user
          ? {
              ...mem.user,
              avatarUrl: resolveMediaUrl(mem.user.avatarKey),
              verified: Boolean(mem.user.isVerified),
            }
          : mem.user,
      })),
    };
  }

  /** Hydrates a parsed XHARE link into a rich Instagram-style visual card from live Postgres data. */
  private async hydrateCardFromRef(ref: ParsedUrlRef, rawBody: string): Promise<SharedCardPayload> {
    try {
      if (ref.kind === "video") {
        const video = await this.prisma.client.video.findUnique({
          where: { id: ref.id },
          select: {
            id: true,
            title: true,
            thumbKey: true,
            durationMs: true,
            kind: true,
            deletedAt: true,
            author: { select: { username: true, displayName: true, avatarKey: true } },
            category: { select: { name: true, slug: true } },
            assets: {
              where: { type: { in: ["subtitle", "thumbnail", "poster", "thumb"] } },
              select: { type: true, key: true, url: true },
            },
          },
        });
        if (video && !video.deletedAt) {
          const hasSi = video.assets.some((a) => a.type === "subtitle" && a.key.endsWith("/si-ai.vtt"));
          const thumbAsset = video.assets.find(
            (a) => a.type === "thumbnail" || a.type === "poster" || a.type === "thumb",
          );
          const rawThumb =
            video.thumbKey ||
            (thumbAsset?.url?.startsWith("http") ? thumbAsset.url : thumbAsset?.key) ||
            "";
          const authorHandle = video.author ? `@${video.author.username}` : "XHARE";
          const catName = video.category?.name ? ` · ${video.category.name}` : "";
          return {
            kind: "video",
            id: video.id,
            url: ref.canonicalUrl,
            title: (video.title || "Watch video on XHARE").slice(0, 160),
            subtitle: `${authorHandle}${catName}`,
            thumbUrl: resolveMediaUrl(rawThumb),
            avatarUrl: resolveMediaUrl(video.author?.avatarKey),
            durationMs: video.durationMs ?? 0,
            badge: hasSi ? "සිංහල AI" : video.kind === "LONG" ? "VIDEO" : "REEL",
            meta: {
              videoKind: video.kind || "SHORT",
              hasSinhalaAi: hasSi,
            },
          };
        }
        return {
          kind: "video",
          id: ref.id,
          url: ref.canonicalUrl,
          title: "Shared video on XHARE",
          subtitle: "Tap to watch in app",
          badge: "VIDEO",
        };
      }

      if (ref.kind === "post") {
        const rows = await this.prisma.client.$queryRaw<
          Array<{
            id: string;
            title: string | null;
            subtitle: string | null;
            kind: string | null;
            category: string | null;
            cover_url: string | null;
            video_poster_url: string | null;
            author_username: string | null;
            author_avatar_url: string | null;
          }>
        >(Prisma.sql`
          SELECT id, title, subtitle, kind, category, cover_url, video_poster_url, author_username, author_avatar_url
          FROM xhare_posts
          WHERE id = ${ref.id}
          LIMIT 1
        `);
        const p = rows[0];
        if (p) {
          return {
            kind: "post",
            id: p.id,
            url: ref.canonicalUrl,
            title: (p.title || "Shared post on XHARE").slice(0, 160),
            subtitle: [p.author_username ? `@${p.author_username}` : null, p.category || p.subtitle]
              .filter(Boolean)
              .join(" · ")
              .slice(0, 180),
            thumbUrl: resolveMediaUrl(p.cover_url || p.video_poster_url),
            avatarUrl: resolveMediaUrl(p.author_avatar_url),
            badge: (p.kind || "POST").toUpperCase().slice(0, 16),
          };
        }
        return {
          kind: "post",
          id: ref.id,
          url: ref.canonicalUrl,
          title: "Shared article on XHARE",
          subtitle: "Tap to read in app",
          badge: "ARTICLE",
        };
      }

      if (ref.kind === "game") {
        // Infer gameId from body text when only ?room=CODE was sent
        let inferredGameId = ref.gameId || "";
        if (!inferredGameId) {
          const lc = rawBody.toLowerCase();
          for (const [gid, gm] of Object.entries(GAME_META)) {
            if (lc.includes(gid) || lc.includes(gm.title.toLowerCase())) {
              inferredGameId = gid;
              break;
            }
          }
        }
        const gm = GAME_META[inferredGameId];
        const title = gm ? gm.title : ref.roomCode ? "Multiplayer Game Match" : "XHARE Arcade Games";
        const subtitle = ref.roomCode
          ? `Live Match · Room Code ${ref.roomCode} · Tap to join`
          : gm
            ? `${gm.subtitle} · Tap to play`
            : "9 built-in arcade mini-games · Tap to play";
        return {
          kind: "game",
          id: ref.roomCode || inferredGameId || "arcade",
          url: ref.canonicalUrl,
          title,
          subtitle,
          badge: ref.roomCode ? "GAME INVITE" : gm?.badge || "ARCADE",
          meta: {
            ...(ref.roomCode ? { roomCode: ref.roomCode } : {}),
            ...(inferredGameId ? { gameId: inferredGameId } : {}),
            accent: gm?.accent || "#FE2C55",
          },
        };
      }

      if (ref.kind === "music") {
        const rows = await this.prisma.client.$queryRaw<
          Array<{ id: string; title: string; artist: string | null; cover_key: string | null; duration_ms: number | null }>
        >(Prisma.sql`
          SELECT id, title, artist, cover_key, duration_ms
          FROM sounds
          WHERE id = ${ref.id} AND deleted_at IS NULL
          LIMIT 1
        `);
        const s = rows[0];
        return {
          kind: "music",
          id: ref.id,
          url: ref.canonicalUrl,
          title: (s?.title || "Shared song on XHARE").slice(0, 160),
          subtitle: s?.artist ? `${s.artist} · XHARE Music` : "Tap to listen in app",
          thumbUrl: resolveMediaUrl(s?.cover_key),
          durationMs: s?.duration_ms ?? 0,
          badge: "MUSIC",
        };
      }

      if (ref.kind === "live") {
        const rows = await this.prisma.client.$queryRaw<
          Array<{
            id: string;
            title: string;
            thumb_key: string | null;
            status: string;
            viewer_count: number;
            username: string | null;
            avatar_key: string | null;
          }>
        >(Prisma.sql`
          SELECT ls.id, ls.title, ls.thumb_key, ls.status, ls.viewer_count, u.username, u.avatar_key
          FROM live_streams ls
          LEFT JOIN users u ON u.id = ls.user_id
          WHERE ls.id = ${ref.id}
          LIMIT 1
        `);
        const ls = rows[0];
        return {
          kind: "live",
          id: ref.id,
          url: ref.canonicalUrl,
          title: (ls?.title || "LIVE Stream on XHARE").slice(0, 160),
          subtitle: ls?.username
            ? `@${ls.username} · ${ls.status === "LIVE" ? `${ls.viewer_count} watching` : ls.status}`
            : "Tap to join LIVE room",
          thumbUrl: resolveMediaUrl(ls?.thumb_key),
          avatarUrl: resolveMediaUrl(ls?.avatar_key),
          badge: ls?.status === "LIVE" ? "LIVE NOW" : "LIVE",
        };
      }

      if (ref.kind === "community") {
        const rows = await this.prisma.client.$queryRaw<
          Array<{
            id: string;
            slug: string;
            name: string;
            tagline: string | null;
            avatar_url: string | null;
            banner_url: string | null;
            member_count: number | null;
          }>
        >(Prisma.sql`
          SELECT id, slug, name, tagline, avatar_url, banner_url, member_count
          FROM xhare_communities
          WHERE slug = ${ref.id} OR id = ${ref.id}
          LIMIT 1
        `);
        const c = rows[0];
        return {
          kind: "community",
          id: c?.slug || ref.id,
          url: ref.canonicalUrl,
          title: (c?.name || ref.id).slice(0, 140),
          subtitle: c?.tagline || `${c?.member_count ?? 1} members · XHARE Community`,
          thumbUrl: resolveMediaUrl(c?.banner_url || c?.avatar_url),
          avatarUrl: resolveMediaUrl(c?.avatar_url),
          badge: "COMMUNITY",
        };
      }

      if (ref.kind === "profile") {
        const u = await this.prisma.client.user.findFirst({
          where: { username: { equals: ref.id, mode: "insensitive" }, deletedAt: null },
          select: { id: true, username: true, displayName: true, avatarKey: true, bio: true, isVerified: true },
        });
        return {
          kind: "profile",
          id: u?.username || ref.id,
          url: ref.canonicalUrl,
          title: u?.displayName || `@${ref.id}`,
          subtitle: u?.bio ? `@${u.username} · ${u.bio.slice(0, 80)}` : `@${u?.username || ref.id}`,
          avatarUrl: resolveMediaUrl(u?.avatarKey),
          badge: u?.isVerified ? "VERIFIED" : "PROFILE",
        };
      }
    } catch (err) {
      this.logger.warn(`Card hydration fallback (${ref.kind}/${ref.id}): ${err instanceof Error ? err.message : String(err)}`);
    }

    return {
      kind: ref.kind,
      id: ref.id,
      url: ref.canonicalUrl,
      title: `Shared ${ref.kind} on XHARE`,
      subtitle: "Tap to open in app",
      badge: ref.kind.toUpperCase(),
    };
  }

  private async getReactionSummaries(messageIds: string[]): Promise<Map<string, MessageReactionSummary[]>> {
    const out = new Map<string, MessageReactionSummary[]>();
    if (messageIds.length === 0) return out;
    const rows = await this.prisma.client.$queryRaw<
      Array<{ message_id: string; user_id: string; emoji: string }>
    >(Prisma.sql`
      SELECT message_id, user_id, emoji
      FROM message_reactions
      WHERE message_id IN (${Prisma.join(messageIds)})
      ORDER BY created_at ASC
    `);
    const grouped = new Map<string, Map<string, string[]>>();
    for (const r of rows) {
      let byEmoji = grouped.get(r.message_id);
      if (!byEmoji) {
        byEmoji = new Map();
        grouped.set(r.message_id, byEmoji);
      }
      const list = byEmoji.get(r.emoji) ?? [];
      list.push(r.user_id);
      byEmoji.set(r.emoji, list);
    }
    for (const [mid, byEmoji] of grouped.entries()) {
      out.set(
        mid,
        Array.from(byEmoji.entries()).map(([emoji, userIds]) => ({
          emoji,
          count: userIds.length,
          userIds,
        })),
      );
    }
    return out;
  }

  private async enrichMessages<
    T extends {
      id: string;
      conversationId: string;
      senderId: string;
      type: MessageType;
      body: string | null;
      createdAt: Date;
      updatedAt: Date;
      sender?: {
        id: string;
        username: string;
        displayName: string;
        avatarKey: string | null;
        isVerified?: boolean;
      } | null;
    },
  >(rows: T[]) {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const [extRows, reactionMap, attachmentRows] = await Promise.all([
      this.prisma.client.$queryRaw<
        Array<{ id: string; reply_to_id: string | null; shared_card: SharedCardPayload | null }>
      >(Prisma.sql`
        SELECT id, reply_to_id, shared_card
        FROM messages
        WHERE id IN (${Prisma.join(ids)})
      `),
      this.getReactionSummaries(ids),
      this.prisma.client.messageAttachment.findMany({
        where: { messageId: { in: ids } },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const attachmentsByMsgId = new Map<string, ChatAttachmentPayload[]>();
    for (const a of attachmentRows) {
      const list = attachmentsByMsgId.get(a.messageId) ?? [];
      const resolvedUrl = a.url ? resolveMediaUrl(a.url) || a.url : (a.key ? resolveMediaUrl(a.key) || "" : "");
      if (resolvedUrl) {
        list.push({
          id: a.id,
          type: a.type.toLowerCase() === "audio" ? "audio" : "image",
          url: resolvedUrl,
          ...(a.key ? { key: a.key } : {}),
          ...(a.mimeType ? { mimeType: a.mimeType } : {}),
          ...(a.sizeBytes != null ? { sizeBytes: a.sizeBytes } : {}),
          ...(a.width != null ? { width: a.width } : {}),
          ...(a.height != null ? { height: a.height } : {}),
          ...(a.durationMs != null ? { durationMs: a.durationMs } : {}),
        });
        attachmentsByMsgId.set(a.messageId, list);
      }
    }

    const extById = new Map(extRows.map((e) => [e.id, e]));
    const replyIds = Array.from(
      new Set(extRows.map((e) => e.reply_to_id).filter((id): id is string => Boolean(id))),
    );

    const replyMap = new Map<string, ReplyPreviewPayload>();
    if (replyIds.length > 0) {
      const rRows = await this.prisma.client.$queryRaw<
        Array<{
          id: string;
          sender_id: string;
          type: string | null;
          body: string | null;
          deleted_at: Date | null;
          shared_card: SharedCardPayload | null;
          display_name: string | null;
          username: string | null;
        }>
      >(Prisma.sql`
        SELECT m.id, m.sender_id, m.type::text AS type, m.body, m.deleted_at, m.shared_card, u.display_name, u.username
        FROM messages m
        LEFT JOIN users u ON u.id = m.sender_id
        WHERE m.id IN (${Prisma.join(replyIds)})
      `);
      for (const rr of rRows) {
        const card = rr.shared_card;
        const rType = (rr.type || "TEXT").toUpperCase();
        const text = rr.deleted_at
          ? "Message unsent"
          : rType === "IMAGE"
            ? (rr.body && rr.body !== "📷 Photo" ? `📷 ${rr.body}` : "📷 Photo")
            : rType === "AUDIO" && !card
              ? "🎤 Voice message"
              : card
                ? extractCleanCaption(rr.body || "", card) || summarizeCardPreview(card)
                : (rr.body || "").slice(0, 140);
        replyMap.set(rr.id, {
          id: rr.id,
          senderId: rr.sender_id,
          senderName: rr.display_name || rr.username || "User",
          senderUsername: rr.username || "user",
          body: text.slice(0, 140),
          ...(card ? { sharedCardKind: card.kind, sharedCardTitle: card.title } : {}),
        });
      }
    }

    // Lazily hydrate legacy & encrypted messages that contain XHARE share URLs
    const hydratedCards = new Map<string, SharedCardPayload | null>();
    await Promise.all(
      rows.map(async (row) => {
        const plainBody = this.decryptBody(row.body || "");
        const ext = extById.get(row.id);
        if (ext?.shared_card) {
          let card: SharedCardPayload = {
            ...ext.shared_card,
            url: normalizeXhareUrl(ext.shared_card.url),
            thumbUrl: ext.shared_card.thumbUrl ? resolveMediaUrl(ext.shared_card.thumbUrl) : undefined,
            avatarUrl: ext.shared_card.avatarUrl ? resolveMediaUrl(ext.shared_card.avatarUrl) : undefined,
          };
          if (
            (card.kind === "video" || card.kind === "post") &&
            (!card.thumbUrl || card.title.startsWith("Shared "))
          ) {
            const ref = parseSharedUrlFromBody(card.url || plainBody);
            if (ref) {
              const fresh = await this.hydrateCardFromRef(ref, plainBody);
              card = {
                ...card,
                title: card.title.startsWith("Shared ") && fresh.title ? fresh.title : card.title,
                subtitle: card.subtitle || fresh.subtitle,
                thumbUrl: card.thumbUrl || fresh.thumbUrl,
                avatarUrl: card.avatarUrl || fresh.avatarUrl,
                durationMs: card.durationMs || fresh.durationMs,
                badge: card.badge || fresh.badge,
              };
            }
          }
          hydratedCards.set(row.id, card);
          return;
        }
        const ref = plainBody ? parseSharedUrlFromBody(plainBody) : null;
        if (!ref) {
          hydratedCards.set(row.id, null);
          return;
        }
        const card = await this.hydrateCardFromRef(ref, plainBody);
        hydratedCards.set(row.id, card);
        // Backfill shared_card quietly so future fetches are instant O(1)
        this.prisma.client
          .$executeRaw(
            Prisma.sql`UPDATE messages SET shared_card = ${JSON.stringify(card)}::jsonb WHERE id = ${row.id} AND shared_card IS NULL`,
          )
          .catch(() => {});
      }),
    );

    return rows.map((row) => {
      const ext = extById.get(row.id);
      const card = hydratedCards.get(row.id) ?? null;
      const body = this.decryptBody(row.body || "");
      const attachments = attachmentsByMsgId.get(row.id) ?? [];
      let cleanBody = extractCleanCaption(body, card);
      if (attachments.length > 0) {
        const trimmed = cleanBody.trim();
        if (trimmed === "📷 Photo" || /^🎤 Voice message(?:\s*\(\d+:\d{2}\))?$/.test(trimmed)) {
          cleanBody = "";
        }
      }
      const replyToId = ext?.reply_to_id ?? null;
      return {
        ...row,
        body,
        cleanBody,
        replyToId,
        replyTo: replyToId ? replyMap.get(replyToId) ?? null : null,
        sharedCard: card,
        attachments,
        reactions: reactionMap.get(row.id) ?? [],
        sender: row.sender
          ? {
              id: row.sender.id,
              username: row.sender.username,
              displayName: row.sender.displayName,
              avatarKey: row.sender.avatarKey,
              avatarUrl: resolveMediaUrl(row.sender.avatarKey),
              verified: Boolean(row.sender.isVerified),
            }
          : row.sender,
      };
    });
  }

  async listMessages(userId: string, conversationId: string, cursor?: string, limit = 20) {
    await this.ensureExtendedSchema();
    await this.assertMember(userId, conversationId);
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.message.findMany({
      where: { conversationId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        sender: {
          select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
        },
      },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    const enriched = await this.enrichMessages(slice);
    return { items: enriched, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async sendMessage(userId: string, conversationId: string, raw: unknown) {
    await this.ensureExtendedSchema();
    await this.assertMember(userId, conversationId);
    const input = sendMessageSchema.parse(raw);

    let resolvedCard: SharedCardPayload | null = null;
    if (input.sharedCard) {
      const normalizedUrl = normalizeXhareUrl(input.sharedCard.url);
      const ref = parseSharedUrlFromBody(normalizedUrl);
      // Enrich server-side when possible so thumbnails/titles/badges are always authoritative & fresh
      if (ref && (ref.kind === "video" || ref.kind === "post" || ref.kind === "music" || ref.kind === "live")) {
        const dbCard = await this.hydrateCardFromRef(ref, input.body || input.sharedCard.title);
        resolvedCard = {
          ...dbCard,
          title: dbCard.title.startsWith("Shared ") ? input.sharedCard.title : dbCard.title,
          subtitle: dbCard.subtitle || input.sharedCard.subtitle,
          thumbUrl: dbCard.thumbUrl || (input.sharedCard.thumbUrl ? resolveMediaUrl(input.sharedCard.thumbUrl) : undefined),
          meta: { ...(input.sharedCard.meta || {}), ...(dbCard.meta || {}) },
        };
      } else {
        resolvedCard = {
          ...input.sharedCard,
          url: normalizedUrl,
          thumbUrl: input.sharedCard.thumbUrl ? resolveMediaUrl(input.sharedCard.thumbUrl) : undefined,
          avatarUrl: input.sharedCard.avatarUrl ? resolveMediaUrl(input.sharedCard.avatarUrl) : undefined,
        };
      }
    } else if (input.body.trim()) {
      const ref = parseSharedUrlFromBody(input.body);
      if (ref) {
        resolvedCard = await this.hydrateCardFromRef(ref, input.body);
      }
    }

    const attachmentInput = input.attachment ?? null;
    if (attachmentInput) {
      const u = attachmentInput.url.trim();
      const allowedUrl =
        u.startsWith("https://xhare.cc/") ||
        u.startsWith("https://cdn.xhare.cc/") ||
        u.startsWith("/api/v1/media/view?");
      if (!allowedUrl) {
        throw new BadRequestException("Invalid chat attachment URL.");
      }
    }

    const attachmentFallbackText = attachmentInput
      ? attachmentInput.type === "image"
        ? "📷 Photo"
        : `🎤 Voice message${attachmentInput.durationMs ? ` (${formatVoiceDuration(attachmentInput.durationMs)})` : ""}`
      : "";

    const bodyText =
      input.body.trim() ||
      (resolvedCard ? `${resolvedCard.title}\n${resolvedCard.url}` : "") ||
      attachmentFallbackText;
    if (!bodyText) {
      throw new BadRequestException("Message cannot be empty.");
    }

    let validReplyToId: string | null = null;
    if (input.replyToId) {
      const target = await this.prisma.client.message.findFirst({
        where: { id: input.replyToId, conversationId },
        select: { id: true },
      });
      if (target) validReplyToId = target.id;
    }

    const reqType = (input.type || "").toUpperCase();
    const messageType: MessageType = attachmentInput
      ? attachmentInput.type === "image"
        ? MessageType.IMAGE
        : MessageType.AUDIO
      : VALID_MESSAGE_TYPES.has(reqType)
        ? (reqType as MessageType)
        : resolvedCard?.kind === "video"
          ? MessageType.VIDEO
          : resolvedCard?.kind === "music"
            ? MessageType.AUDIO
            : MessageType.TEXT;

    const message = await this.prisma.client.message.create({
      data: {
        conversationId,
        senderId: userId,
        body: this.encryptBody(bodyText.slice(0, MAX_MESSAGE)),
        type: messageType,
      },
      include: {
        sender: {
          select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
        },
      },
    });

    if (attachmentInput) {
      const normalizedAttUrl = attachmentInput.url.startsWith("/")
        ? `${(process.env.NEXT_PUBLIC_SITE_URL || "https://xhare.cc").replace(/\/+$/, "")}${attachmentInput.url}`
        : attachmentInput.url;
      await this.prisma.client.messageAttachment.create({
        data: {
          messageId: message.id,
          type: attachmentInput.type,
          url: normalizedAttUrl,
          key: attachmentInput.key ?? null,
          mimeType: attachmentInput.mimeType ?? null,
          sizeBytes: attachmentInput.sizeBytes ?? null,
          width: attachmentInput.width ?? null,
          height: attachmentInput.height ?? null,
          durationMs: attachmentInput.durationMs ?? null,
        },
      });
    }

    if (validReplyToId || resolvedCard) {
      await this.prisma.client.$executeRaw(Prisma.sql`
        UPDATE messages
        SET reply_to_id = ${validReplyToId},
            shared_card = ${resolvedCard ? JSON.stringify(resolvedCard) : null}::jsonb
        WHERE id = ${message.id}
      `);
    }

    await this.prisma.client.conversation.update({
      where: { id: conversationId },
      data: { lastMessageId: message.id, lastMessageAt: message.createdAt },
    });

    // Dispatch non-blocking push notifications (FCM + Web Push + in-app) to other non-muted members.
    const senderName = message.sender?.displayName || message.sender?.username || "Someone";
    const senderUsername = message.sender?.username || "user";
    const senderAvatar = resolveMediaUrl(message.sender?.avatarKey) || "";
    const rawCaption = input.body.trim();
    const pushBody = attachmentInput
      ? attachmentInput.type === "image"
        ? rawCaption
          ? `📷 ${rawCaption.slice(0, 120)}`
          : "📷 Sent a photo"
        : `🎤 Voice message${attachmentInput.durationMs ? ` (${formatVoiceDuration(attachmentInput.durationMs)})` : ""}`
      : resolvedCard
        ? summarizeCardPreview(resolvedCard).slice(0, 140)
        : bodyText.slice(0, 140);

    void this.prisma.client.conversationMember
      .findMany({
        where: { conversationId, userId: { not: userId }, deletedAt: null, muted: false },
        select: { userId: true },
      })
      .then((recipients) =>
        Promise.all(
          recipients.map((rec) =>
            this.notifications
              .dispatch({
                userId: rec.userId,
                type: "MESSAGE",
                actorId: userId,
                title: senderName,
                body: pushBody,
                data: {
                  type: "MESSAGE",
                  targetType: "conversation",
                  targetId: conversationId,
                  targetUrl: `/messages?conv=${encodeURIComponent(conversationId)}`,
                  url: `/messages?conv=${encodeURIComponent(conversationId)}`,
                  conversationId,
                  messageId: message.id,
                  senderId: userId,
                  senderName,
                  senderUsername,
                  senderAvatar,
                },
              })
              .catch(() => {}),
          ),
        ),
      )
      .catch(() => {});

    const [enriched] = await this.enrichMessages([message]);
    return (
      enriched ?? {
        ...message,
        body: bodyText,
        cleanBody: attachmentInput ? rawCaption : bodyText,
        replyToId: validReplyToId,
        replyTo: null,
        sharedCard: resolvedCard,
        attachments: [],
        reactions: [],
      }
    );
  }

  /**
   * Instagram / WhatsApp-style single reaction toggle per user on a message:
   * - Same emoji again -> removes reaction
   * - Different emoji -> replaces user's previous reaction with the new emoji
   * - No previous reaction -> adds reaction
   */
  async toggleReaction(userId: string, conversationId: string, messageId: string, raw: unknown) {
    await this.ensureExtendedSchema();
    await this.assertMember(userId, conversationId);
    const parsed = toggleReactionSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException("Provide a valid emoji reaction.");
    }
    const emoji = parsed.data.emoji;

    const target = await this.prisma.client.message.findFirst({
      where: { id: messageId, conversationId, deletedAt: null },
      select: { id: true },
    });
    if (!target) {
      throw new NotFoundException("Message not found.");
    }

    const existing = await this.prisma.client.$queryRaw<Array<{ id: string; emoji: string }>>(Prisma.sql`
      SELECT id, emoji
      FROM message_reactions
      WHERE message_id = ${messageId} AND user_id = ${userId}
    `);

    const hadSame = existing.some((e) => e.emoji === emoji);
    if (existing.length > 0) {
      await this.prisma.client.$executeRaw(Prisma.sql`
        DELETE FROM message_reactions
        WHERE message_id = ${messageId} AND user_id = ${userId}
      `);
    }
    if (!hadSame) {
      const id = `rx_${randomUUID().replace(/-/g, "").slice(0, 22)}`;
      await this.prisma.client.$executeRaw(Prisma.sql`
        INSERT INTO message_reactions (id, message_id, user_id, emoji)
        VALUES (${id}, ${messageId}, ${userId}, ${emoji})
        ON CONFLICT (message_id, user_id, emoji) DO NOTHING
      `);
    }

    const map = await this.getReactionSummaries([messageId]);
    return {
      conversationId,
      messageId,
      emoji,
      active: !hadSame,
      reactions: map.get(messageId) ?? [],
    };
  }

  async deleteMessage(userId: string, conversationId: string, messageId: string) {
    await this.assertMember(userId, conversationId);
    const existing = await this.prisma.client.message.findFirst({
      where: { id: messageId, conversationId, deletedAt: null },
      select: { id: true, senderId: true },
    });
    if (!existing) throw new NotFoundException("Message not found.");
    if (existing.senderId !== userId) {
      throw new ForbiddenException("You can only unsend your own messages.");
    }
    await this.prisma.client.message.update({
      where: { id: messageId },
      data: { deletedAt: new Date() },
    });
    return { ok: true, conversationId, messageId };
  }

  async markRead(userId: string, conversationId: string) {
    await this.assertMember(userId, conversationId);
    await this.prisma.client.conversationMember.updateMany({
      where: { conversationId, userId },
      data: { lastReadAt: new Date() },
    });
    return { ok: true };
  }

  async getMemberUserIds(conversationId: string): Promise<string[]> {
    const members = await this.prisma.client.conversationMember.findMany({
      where: { conversationId, deletedAt: null },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  async assertMember(userId: string, conversationId: string): Promise<void> {
    const membership = await this.prisma.client.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!membership || membership.deletedAt) {
      throw new ForbiddenException("Not a member of this conversation.");
    }
  }

  /** At-rest encryption hook (no-op until CryptoService is wired in). */
  private encryptBody(body: string): string {
    return body;
  }

  /** At-rest decryption hook (no-op until CryptoService is wired in). */
  private decryptBody(body: string): string {
    return body;
  }
}
