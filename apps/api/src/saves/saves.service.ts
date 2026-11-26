import { Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";

const collectionSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().optional(),
});

@Injectable()
export class SavesService {
  constructor(private readonly prisma: PrismaService) {}

  async toggle(userId: string, videoId: string, collectionId?: string) {
    const video = await this.prisma.client.video.findUnique({ where: { id: videoId } });
    if (!video || video.deletedAt) throw new NotFoundException("Video not found.");

    const existing = await this.prisma.client.save.findUnique({
      where: { userId_videoId: { userId, videoId } },
    });
    if (existing) {
      await this.prisma.client.save.delete({ where: { id: existing.id } });
      await this.prisma.client.videoStats.upsert({
        where: { videoId },
        create: { videoId },
        update: { saveCount: { decrement: 1 } },
      });
      return { saved: false };
    }

    await this.prisma.client.save.create({
      data: { userId, videoId, collectionId: collectionId ?? null },
    });
    await this.prisma.client.videoStats.upsert({
      where: { videoId },
      create: { videoId, saveCount: 1 },
      update: { saveCount: { increment: 1 } },
    });
    return { saved: true };
  }

  async list(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.save.findMany({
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

  async collections(userId: string) {
    return this.prisma.client.collection.findMany({
      where: { ownerId: userId, deletedAt: null },
      orderBy: { createdAt: "desc" },
    });
  }

  async createCollection(userId: string, raw: unknown) {
    const input = collectionSchema.parse(raw);
    return this.prisma.client.collection.create({
      data: { ownerId: userId, name: input.name, description: input.description, isPublic: input.isPublic ?? false },
    });
  }

  async updateCollection(userId: string, collectionId: string, raw: unknown) {
    const input = collectionSchema.parse(raw);
    const existing = await this.prisma.client.collection.findFirst({ where: { id: collectionId, ownerId: userId } });
    if (!existing) throw new NotFoundException("Collection not found.");
    return this.prisma.client.collection.update({ where: { id: collectionId }, data: input });
  }

  async deleteCollection(userId: string, collectionId: string) {
    await this.prisma.client.collection.updateMany({
      where: { id: collectionId, ownerId: userId },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }
}