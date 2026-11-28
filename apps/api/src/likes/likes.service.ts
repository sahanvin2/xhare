import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationsService } from "../notifications/notifications.service";

@Injectable()
export class LikesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async toggle(userId: string, videoId: string) {
    const video = await this.prisma.client.video.findUnique({ where: { id: videoId } });
    if (!video || video.deletedAt) throw new NotFoundException("Video not found.");

    const existing = await this.prisma.client.like.findUnique({
      where: { userId_videoId: { userId, videoId } },
    });
    if (existing) {
      await this.prisma.client.like.delete({ where: { id: existing.id } });
      await this.prisma.client.videoStats.upsert({
        where: { videoId },
        create: { videoId },
        update: { likeCount: { decrement: 1 } },
      });
      return { liked: false };
    }

    await this.prisma.client.like.create({ data: { userId, videoId } });
    await this.prisma.client.videoStats.upsert({
      where: { videoId },
      create: { videoId, likeCount: 1 },
      update: { likeCount: { increment: 1 } },
    });

    if (video.authorId !== userId) {
      await this.notifications.dispatch({
        userId: video.authorId,
        type: "LIKE",
        actorId: userId,
        title: "New like on Xhare",
        body: "Someone liked your video.",
        data: { videoId },
      });
    }
    return { liked: true };
  }

  async list(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.like.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { video: { include: { author: { select: { id: true, username: true, displayName: true, avatarKey: true } }, stats: true } } },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }
}