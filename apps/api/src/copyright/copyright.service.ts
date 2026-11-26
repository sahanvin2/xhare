import { Injectable, NotFoundException } from "@nestjs/common";
import { counterNoticeSchema, takedownNoticeSchema } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class CopyrightService {
  constructor(private readonly prisma: PrismaService) {}

  async createClaim(userId: string, raw: unknown) {
    const input = takedownNoticeSchema.parse(raw);
    return this.prisma.client.copyrightClaim.create({
      data: {
        claimantId: userId,
        videoId: extractVideoId(input.infringingUrls),
        status: "PENDING",
        description: input.workIdentification,
        workTitle: input.workIdentification,
        proofUrl: input.infringingUrls[0] ?? null,
      },
    });
  }

  async createCounterNotice(userId: string, claimId: string, raw: unknown) {
    const input = counterNoticeSchema.parse(raw);
    const claim = await this.prisma.client.copyrightClaim.findUnique({ where: { id: claimId } });
    if (!claim) throw new NotFoundException("Copyright claim not found.");

    return this.prisma.client.counterNotice.create({
      data: {
        copyrightClaimId: claimId,
        userId,
        statement: input.fullName,
        contactInfo: input.email,
        status: "PENDING",
      },
    });
  }

  async listClaims(userId: string, cursor?: string, limit = 20) {
    const take = Math.min(limit, 100);
    const items = await this.prisma.client.copyrightClaim.findMany({
      where: { claimantId: userId },
      orderBy: { createdAt: "desc" },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { video: { select: { id: true, caption: true } }, counterNotices: true },
    });
    const hasMore = items.length > take;
    const slice = hasMore ? items.slice(0, take) : items;
    return { items: slice, nextCursor: hasMore ? slice[slice.length - 1]?.id ?? null : null, hasMore };
  }
}

/** Derive a likely video id from an infringing URL path (best-effort). */
function extractVideoId(urls: string[]): string | null {
  for (const url of urls) {
    const match = /\/videos?\/([\w-]+)/.exec(url);
    if (match?.[1]) return match[1];
  }
  return null;
}