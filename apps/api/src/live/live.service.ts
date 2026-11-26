import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomBytes } from "crypto";
import * as path from "node:path";
import { z } from "zod";
import { LiveStreamStatus } from "@xhare/config";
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
  tags: z.array(z.string()).max(15).optional(),
  thumbKey: z.string().max(300).optional(),
  scheduledFor: z.string().datetime().optional(),
});

const scheduleSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  categoryId: z.string().optional(),
  tags: z.array(z.string()).max(15).optional(),
  thumbKey: z.string().max(300).optional(),
  scheduledFor: z.string().datetime(),
});

const chatSchema = z.object({
  body: z.string().trim().min(1).max(300),
});

const publicHostSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarKey: true,
  isVerified: true,
} as const;

function serializeStream<T extends { thumbKey?: string | null; startedAt?: Date | null; endedAt?: Date | null }>(
  stream: T,
) {
  const thumbUrl = stream.thumbKey
    ? `/api/v1/media/view?key=${encodeURIComponent(stream.thumbKey)}`
    : null;
  const durationSeconds =
    stream.startedAt
      ? Math.max(
          0,
          Math.floor(((stream.endedAt ?? new Date()).getTime() - new Date(stream.startedAt).getTime()) / 1000),
        )
      : 0;
  return {
    ...stream,
    thumbUrl,
    durationSeconds,
  };
}

@Injectable()
export class LiveService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async listCategories() {
    const categories = await this.prisma.client.category.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
    });
    return { items: categories };
  }

  async listLive(cursor?: string, limit = 30) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.liveStream.findMany({
      where: {
        deletedAt: null,
        status: { in: [LiveStreamStatus.LIVE, LiveStreamStatus.SCHEDULED, LiveStreamStatus.ENDED] },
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
    if (viewerId && stream.userId === viewerId) {
      return serializeStream(stream);
    }
    const { streamKey: _sk, rtmpUrl: _rtmp, ...publicStream } = stream;
    return serializeStream(publicStream);
  }

  async start(userId: string, raw: unknown) {
    const input = startSchema.parse(raw);
    const streamKey = randomBytes(24).toString("hex");
    const created = await this.prisma.client.liveStream.create({
      data: {
        userId,
        title: input.title.trim(),
        description: input.description?.trim(),
        categoryId: input.categoryId || null,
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
        categoryId: input.categoryId || null,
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
      data: { status: LiveStreamStatus.ENDED, endedAt: new Date(), viewerCount: 0 },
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

  async postChat(userId: string, id: string, raw: unknown) {
    const input = chatSchema.parse(raw);
    const stream = await this.prisma.client.liveStream.findUnique({
      where: { id },
      select: { id: true, deletedAt: true },
    });
    if (!stream || stream.deletedAt) throw new NotFoundException("Live stream not found.");
    return this.prisma.client.liveChatMessage.create({
      data: {
        liveStreamId: id,
        userId,
        body: input.body,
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
