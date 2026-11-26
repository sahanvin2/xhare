import { Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";

const shareSchema = z.object({
  videoId: z.string().min(1),
  platform: z.string().max(50).optional(),
});

@Injectable()
export class SharesService {
  constructor(private readonly prisma: PrismaService) {}

  async record(userId: string, raw: unknown) {
    const input = shareSchema.parse(raw);
    const video = await this.prisma.client.video.findUnique({ where: { id: input.videoId } });
    if (!video || video.deletedAt) throw new NotFoundException("Video not found.");

    await this.prisma.client.$transaction([
      this.prisma.client.share.create({
        data: { userId, videoId: input.videoId, platform: input.platform ?? null },
      }),
      this.prisma.client.videoStats.upsert({
        where: { videoId: input.videoId },
        create: { videoId: input.videoId, shareCount: 1 },
        update: { shareCount: { increment: 1 } },
      }),
    ]);
    return { ok: true };
  }
}