import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { randomBytes } from "crypto";
import * as path from "node:path";
import { z } from "zod";
import { LiveStreamStatus } from "@xhare/config";
import { VideoKind, VideoStatus, Visibility } from "@xhare/db";
import { STORAGE_PROVIDER, StorageProvider } from "../common/providers/storage.provider";
import { PrismaService } from "../prisma/prisma.service";

function normalizeTags(raw?: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const cleaned = raw
    .map((t) => t.replace(/^#+/, "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, ""))
    .filter((t) => t.length >= 2 && t.length <= 32);
  return Array.from(new Set(cleaned)).slice(0, 10);
}

const startSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  categoryId: z.string().optional(),
  category: z.string().max(80).optional(),
  tags: z.array(z.string()).max(15).optional(),
  thumbKey: z.string().max(300).optional(),
  scheduledFor: z.string().datetime().optional(),
});

const scheduleSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  categoryId: z.string().optional(),
  category: z.string().max(80).optional(),
  tags: z.array(z.string()).max(15).optional(),
  thumbKey: z.string().max(300).optional(),
  scheduledFor: z.string().datetime(),
});

const chatSchema = z
  .object({
    body: z.string().trim().min(1).max(300).optional(),
    message: z.string().trim().min(1).max(300).optional(),
  })
  .refine((v) => Boolean(v.body || v.message), { message: "Chat message cannot be empty." });

const publicHostSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarKey: true,
  isVerified: true,
} as const;

function serializeStream<
  T extends { thumbKey?: string | null; playbackUrl?: string | null; startedAt?: Date | null; endedAt?: Date | null },
>(stream: T) {
  const thumbUrl = stream.thumbKey
    ? stream.thumbKey.startsWith("http://") || stream.thumbKey.startsWith("https://")
      ? stream.thumbKey
      : `/api/v1/media/view?key=${encodeURIComponent(stream.thumbKey)}`
    : null;
  const durationSeconds =
    stream.startedAt
      ? Math.max(
          0,
          Math.floor(((stream.endedAt ?? new Date()).getTime() - new Date(stream.startedAt).getTime()) / 1000),
        )
      : 0;
  const replayReady = Boolean(
    stream.playbackUrl &&
      !stream.playbackUrl.startsWith("https://cdn.xhare.cc/live/"),
  );
  return {
    ...stream,
    thumbUrl,
    durationSeconds,
    replayReady,
  };
}

@Injectable()
export class LiveService {
  private readonly logger = new Logger(LiveService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  private async resolveCategoryId(categoryId?: string, categoryNameOrSlug?: string): Promise<string | null> {
    if (categoryId && categoryId.trim()) return categoryId.trim();
    const raw = (categoryNameOrSlug || "").trim();
    if (!raw || raw.toLowerCase() === "all" || raw.toLowerCase() === "live") return null;
    const slugGuess = raw.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const match = await this.prisma.client.category
      .findFirst({
        where: {
          OR: [
            { slug: slugGuess },
            { name: { equals: raw, mode: "insensitive" } },
          ],
        },
        select: { id: true },
      })
      .catch(() => null);
    return match?.id ?? null;
  }

  async listCategories() {
    const categories = await this.prisma.client.category.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
    });
    return { items: categories };
  }

  async listLive(cursor?: string, limit = 30, category?: string) {
    const take = Math.min(limit, 100);
    const cleanCat = (category || "").trim();
    const catFilter =
      cleanCat && cleanCat.toLowerCase() !== "all"
        ? {
            category: {
              OR: [
                { slug: { equals: cleanCat.toLowerCase().replace(/[^a-z0-9]+/g, "-") } },
                { name: { equals: cleanCat, mode: "insensitive" as const } },
              ],
            },
          }
        : {};
    const items = await this.prisma.client.liveStream.findMany({
      where: {
        deletedAt: null,
        status: { in: [LiveStreamStatus.LIVE, LiveStreamStatus.SCHEDULED, LiveStreamStatus.ENDED] },
        ...catFilter,
      },
      orderBy: [{ status: "asc" }, { viewerCount: "desc" }, { scheduledFor: "asc" }, { createdAt: "desc" }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        user: { select: publicHostSelect },
        category: true,
        _count: { select: { chatMessages: true } },
      },
    });
    const hasMore = items.length > take;
    const rawSlice = hasMore ? items.slice(0, take) : items;
    // Strip private streamKey/rtmpUrl from public discovery list (ZERO secret leaks!)
    const slice = rawSlice.map(({ streamKey: _sk, rtmpUrl: _rtmp, ...rest }) => serializeStream(rest));
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async get(id: string, viewerId?: string) {
    const stream = await this.prisma.client.liveStream.findUnique({
      where: { id },
      include: {
        user: { select: publicHostSelect },
        category: true,
      },
    });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");

    // Check if an archived Bunny Stream VOD is still transcoding and provide a fast raw fallback
    let replayFallbackUrl: string | null = null;
    if (stream.playbackUrl && stream.playbackUrl.includes(".b-cdn.net/")) {
      const m = /b-cdn\.net\/([a-f0-9-]+)\//i.exec(stream.playbackUrl);
      if (m?.[1]) {
        const info = await this.storage.getBunnyVideo(m[1]).catch(() => null);
        if (!info || info.status !== 4) {
          const asset = await this.prisma.client.videoAsset
            .findFirst({
              where: {
                type: "raw",
                key: { contains: `/live/${stream.id}/` },
              },
              orderBy: { createdAt: "desc" },
              select: { key: true },
            })
            .catch(() => null);
          if (asset?.key) {
            replayFallbackUrl = `/api/v1/media/view?key=${encodeURIComponent(asset.key)}`;
          }
        }
      }
    }

    const serialized =
      viewerId && stream.userId === viewerId
        ? serializeStream(stream)
        : (() => {
            const { streamKey: _sk, rtmpUrl: _rtmp, ...publicStream } = stream;
            return serializeStream(publicStream);
          })();
    return {
      ...serialized,
      ...(replayFallbackUrl ? { replayFallbackUrl } : {}),
    };
  }

  async start(userId: string, raw: unknown) {
    const input = startSchema.parse(raw);
    const resolvedCategoryId = await this.resolveCategoryId(input.categoryId, input.category);
    const streamKey = randomBytes(24).toString("hex");
    const created = await this.prisma.client.liveStream.create({
      data: {
        userId,
        title: input.title.trim(),
        description: input.description?.trim(),
        categoryId: resolvedCategoryId,
        tags: normalizeTags(input.tags),
        thumbKey: input.thumbKey || null,
        status: LiveStreamStatus.LIVE,
        startedAt: new Date(),
        scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null,
        viewerCount: 1,
        peakViewerCount: 1,
        totalViews: 1,
        streamKey,
        rtmpUrl: `rtmp://live.xhare.cc/live/${streamKey}`,
        playbackUrl: `https://cdn.xhare.cc/live/${streamKey}/index.m3u8`,
      },
      include: { user: { select: publicHostSelect }, category: true },
    });
    return serializeStream(created);
  }

  async schedule(userId: string, raw: unknown) {
    const input = scheduleSchema.parse(raw);
    const resolvedCategoryId = await this.resolveCategoryId(input.categoryId, input.category);
    const when = new Date(input.scheduledFor);
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      throw new BadRequestException("Scheduled time must be in the future.");
    }
    const streamKey = randomBytes(24).toString("hex");
    const created = await this.prisma.client.liveStream.create({
      data: {
        userId,
        title: input.title.trim(),
        description: input.description?.trim(),
        categoryId: resolvedCategoryId,
        tags: normalizeTags(input.tags),
        thumbKey: input.thumbKey || null,
        status: LiveStreamStatus.SCHEDULED,
        scheduledFor: when,
        streamKey,
        rtmpUrl: `rtmp://live.xhare.cc/live/${streamKey}`,
        playbackUrl: `https://cdn.xhare.cc/live/${streamKey}/index.m3u8`,
      },
      include: { user: { select: publicHostSelect }, category: true },
    });
    return serializeStream(created);
  }

  async uploadThumbnailBinary(
    userId: string,
    streamId: string,
    buffer: Buffer,
    contentType: string,
    filename?: string,
  ) {
    const stream = await this.prisma.client.liveStream.findUnique({ where: { id: streamId } });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    if (stream.userId !== userId) throw new ForbiddenException("Only the host can update the broadcast thumbnail.");

    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const ext = path.extname(filename || "cover.jpg").toLowerCase() || ".jpg";
    const key = `users/${cleanUserId}/live/${streamId}/thumb-${Date.now()}${ext}`;
    await this.storage.uploadBuffer(key, buffer, contentType || "image/jpeg");

    await this.prisma.client.liveStream.update({
      where: { id: streamId },
      data: { thumbKey: key },
    });

    return {
      ok: true,
      id: streamId,
      thumbKey: key,
      thumbUrl: `/api/v1/media/view?key=${encodeURIComponent(key)}`,
    };
  }

  async goLiveNow(userId: string, id: string) {
    const stream = await this.prisma.client.liveStream.findUnique({ where: { id } });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    if (stream.userId !== userId) throw new ForbiddenException("Not the stream owner.");
    const updated = await this.prisma.client.liveStream.update({
      where: { id },
      data: {
        status: LiveStreamStatus.LIVE,
        startedAt: stream.startedAt ?? new Date(),
        viewerCount: Math.max(stream.viewerCount, 1),
        peakViewerCount: Math.max(stream.peakViewerCount, 1),
        totalViews: Math.max(stream.totalViews, 1),
      },
      include: { user: { select: publicHostSelect }, category: true },
    });
    return serializeStream(updated);
  }

  async end(userId: string, id: string) {
    const stream = await this.prisma.client.liveStream.findUnique({ where: { id } });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    if (stream.userId !== userId) throw new ForbiddenException("Not the stream owner.");
    const updated = await this.prisma.client.liveStream.update({
      where: { id },
      data: {
        status: LiveStreamStatus.ENDED,
        endedAt: new Date(),
        viewerCount: 0,
        playbackUrl: null,
      },
    });
    return serializeStream(updated);
  }

  async remove(userId: string, id: string) {
    const stream = await this.prisma.client.liveStream.findUnique({ where: { id } });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    if (stream.userId !== userId) throw new ForbiddenException("Only the host can delete this live stream.");
    await this.prisma.client.liveStream.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: LiveStreamStatus.ENDED,
        endedAt: stream.endedAt ?? new Date(),
        viewerCount: 0,
      },
    });
    return { ok: true, id };
  }

  async recordView(id: string) {
    const stream = await this.prisma.client.liveStream.findUnique({
      where: { id },
      select: { id: true, deletedAt: true },
    });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    return this.prisma.client.liveStream.update({
      where: { id },
      data: { totalViews: { increment: 1 } },
      select: { id: true, totalViews: true },
    });
  }

  async listChat(id: string, cursor?: string, limit = 50) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.liveChatMessage.findMany({
      where: { liveStreamId: id },
      orderBy: { createdAt: "asc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { user: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }

  async saveRecording(
    userId: string,
    streamId: string,
    buffer: Buffer,
    contentType: string,
    filename?: string,
    publishToFeed = true,
  ) {
    const stream = await this.prisma.client.liveStream.findUnique({ where: { id: streamId } });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    if (stream.userId !== userId) throw new ForbiddenException("Only the host can save this broadcast recording.");

    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const rawExt = path.extname(filename || "").toLowerCase();
    const ext =
      rawExt && [".mp4", ".webm", ".mov", ".m4v", ".mkv"].includes(rawExt)
        ? rawExt
        : contentType.includes("mp4")
          ? ".mp4"
          : ".webm";
    const key = `users/${cleanUserId}/live/${streamId}/replay-${Date.now()}${ext}`;

    await this.storage.uploadBuffer(key, buffer, contentType || "video/webm");
    const viewUrl = `/api/v1/media/view?key=${encodeURIComponent(key)}`;

    let bunnyInfo: {
      guid: string;
      libraryId: string;
      hlsUrl: string;
      thumbUrl: string;
      previewUrl: string;
    } | null = null;
    let bunnyUploaded = false;
    try {
      bunnyInfo = await this.storage.createBunnyVideo(`${stream.title} — LIVE Replay`);
      const up = await this.storage.uploadBunnyVideo(bunnyInfo.guid, buffer);
      bunnyUploaded = up.success;
    } catch (err) {
      this.logger.warn(`Bunny Stream upload fallback for live replay ${streamId}: ${err}`);
    }

    const durationMs = stream.startedAt
      ? Math.max(1000, (stream.endedAt ?? new Date()).getTime() - new Date(stream.startedAt).getTime())
      : 0;

    const finalPlaybackUrl = bunnyUploaded && bunnyInfo?.hlsUrl ? bunnyInfo.hlsUrl : viewUrl;
    const finalThumb = stream.thumbKey ?? bunnyInfo?.thumbUrl ?? null;

    const video = await this.prisma.client.video.create({
      data: {
        authorId: userId,
        categoryId: stream.categoryId ?? null,
        kind: durationMs >= 60_000 ? VideoKind.LONG : VideoKind.SHORT,
        title: stream.title,
        caption: `${stream.title}${stream.description ? ` — ${stream.description}` : ""} #live #replay`,
        status: VideoStatus.PUBLISHED,
        visibility: publishToFeed ? Visibility.PUBLIC : Visibility.UNLISTED,
        durationMs,
        hlsKey: finalPlaybackUrl,
        thumbKey: finalThumb,
        publishedAt: new Date(),
      },
    });

    await this.prisma.client.videoStats.upsert({
      where: { videoId: video.id },
      create: { videoId: video.id },
      update: {},
    });

    const assets: Array<{ videoId: string; type: string; key: string; url: string; sizeBytes?: number }> = [
      {
        videoId: video.id,
        type: "raw",
        key,
        url: viewUrl,
        sizeBytes: buffer.length,
      },
    ];
    if (bunnyInfo) {
      assets.push(
        { videoId: video.id, type: "hls", key: bunnyInfo.guid, url: bunnyInfo.hlsUrl },
        { videoId: video.id, type: "preview", key: `${bunnyInfo.guid}/preview.webp`, url: bunnyInfo.previewUrl },
      );
    }
    await this.prisma.client.videoAsset.createMany({ data: assets });

    await this.prisma.client.liveStream.update({
      where: { id: streamId },
      data: {
        playbackUrl: finalPlaybackUrl,
        ...(stream.thumbKey ? {} : finalThumb ? { thumbKey: finalThumb } : {}),
      },
    });

    return {
      ok: true,
      id: streamId,
      videoId: video.id,
      bunnyGuid: bunnyInfo?.guid ?? null,
      bunnyUploaded,
      playbackUrl: finalPlaybackUrl,
      viewUrl,
      replayFallbackUrl: viewUrl,
    };
  }

  async postChat(userId: string, id: string, raw: unknown) {
    const input = chatSchema.parse(raw);
    const cleanBody = (input.body ?? input.message ?? "").trim();
    const stream = await this.prisma.client.liveStream.findUnique({
      where: { id },
      select: { id: true, deletedAt: true },
    });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    return this.prisma.client.liveChatMessage.create({
      data: {
        liveStreamId: id,
        userId,
        body: cleanBody,
      },
      include: { user: { select: { id: true, username: true, displayName: true, avatarKey: true } } },
    });
  }

  async like(id: string, userId?: string) {
    const stream = await this.prisma.client.liveStream.findUnique({
      where: { id },
      select: { id: true, userId: true, status: true, deletedAt: true },
    });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    if (userId && stream.userId === userId) {
      throw new BadRequestException("Hosts cannot cheer their own live stream.");
    }
    if (stream.status === LiveStreamStatus.ENDED) {
      throw new BadRequestException("Cannot cheer an ended live stream.");
    }
    return this.prisma.client.liveStream.update({
      where: { id },
      data: { likeCount: { increment: 1 } },
      select: { id: true, likeCount: true },
    });
  }
}
