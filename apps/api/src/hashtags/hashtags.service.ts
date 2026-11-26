import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class HashtagsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(tag: string) {
    const name = tag.replace(/^#/, "").toLowerCase();
    const hashtag = await this.prisma.client.hashtag.findFirst({
      where: { OR: [{ name }, { slug: name }], deletedAt: null },
    });
    if (!hashtag) throw new NotFoundException("Hashtag not found.");
    return hashtag;
  }

  async trending(limit = 20) {
    return this.prisma.client.hashtag.findMany({
      where: { deletedAt: null },
      orderBy: [{ isTrending: "desc" }, { viewCount: "desc" }, { postCount: "desc" }],
      take: Math.min(limit, 100),
    });
  }

  async videos(tag: string, cursor?: string, limit = 20) {
    const name = tag.replace(/^#/, "").toLowerCase();
    const hashtag = await this.prisma.client.hashtag.findFirst({ where: { OR: [{ name }, { slug: name }] } });
    if (!hashtag) throw new NotFoundException("Hashtag not found.");

    const take = Math.min(limit, 100);
    const items = await this.prisma.client.videoHashtag.findMany({
      where: { hashtagId: hashtag.id, video: { status: "PUBLISHED", visibility: "PUBLIC", deletedAt: null } },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { video: { include: { author: { select: { id: true, username: true, displayName: true, avatarKey: true } }, stats: true } } },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice.map((i) => i.video), nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }
}