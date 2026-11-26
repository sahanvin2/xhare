import { Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";

const appealSchema = z.object({
  reportId: z.string().min(1),
  reason: z.string().min(1).max(2000),
});

@Injectable()
export class AppealsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, raw: unknown) {
    const input = appealSchema.parse(raw);
    const report = await this.prisma.client.report.findUnique({ where: { id: input.reportId } });
    if (!report) throw new NotFoundException("Report not found.");
    if (report.reportedById !== userId) throw new NotFoundException("Report not found.");

    return this.prisma.client.appeal.create({
      data: { reportId: input.reportId, userId, reason: input.reason, status: "PENDING" },
    });
  }

  async listMine(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.appeal.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { report: true },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }
}