import { Injectable } from "@nestjs/common";
import { reportSchema } from "@xhare/config";
import { ReportCategory } from "@xhare/db";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../queue/queue.service";

const CATEGORY_MAP: Record<string, ReportCategory> = {
  spam: ReportCategory.SPAM,
  harassment: ReportCategory.HARASSMENT,
  hate_speech: ReportCategory.HATE_SPEECH,
  violence: ReportCategory.VIOLENCE,
  nudity: ReportCategory.NUDITY,
  minor_safety: ReportCategory.MINOR_SAFETY,
  copyright: ReportCategory.COPYRIGHT,
  impersonation: ReportCategory.IMPERSONATION,
  suicide_self_harm: ReportCategory.SELF_HARM,
  illegal_goods: ReportCategory.ILLEGAL_ACTIVITY,
  scam: ReportCategory.SCAM,
  misinformation: ReportCategory.MISINFORMATION,
  other: ReportCategory.OTHER,
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
  ) {}

  async create(userId: string | undefined, raw: unknown) {
    const input = reportSchema.parse(raw);
    const report = await this.prisma.client.report.create({
      data: {
        targetType: input.targetType,
        targetId: input.targetId,
        category: CATEGORY_MAP[input.reasonCategory] ?? ReportCategory.OTHER,
        reason: input.reason ?? input.reasonCategory,
        details: input.details ?? null,
        reportedById: userId ?? null,
      },
    });
    // Escalate minors-safety and illegal content to high priority automatically.
    if (input.reasonCategory === "minor_safety" || input.reasonCategory === "illegal_goods") {
      await this.prisma.client.report.update({ where: { id: report.id }, data: { priority: 10 } });
    }
    await this.queue.enqueueModeration({ targetType: input.targetType, targetId: input.targetId });
    return report;
  }

  async listMine(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.report.findMany({
      where: { reportedById: userId },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }
}