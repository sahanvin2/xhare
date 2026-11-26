import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";

const consentSchema = z.object({
  type: z.string().min(1).max(100),
  version: z.string().min(1).max(50),
  consentText: z.string().optional(),
});

@Injectable()
export class LegalService {
  constructor(private readonly prisma: PrismaService) {}

  async accept(userId: string, raw: unknown, meta?: { ip?: string; userAgent?: string }) {
    const input = consentSchema.parse(raw);
    return this.prisma.client.consentRecord.create({
      data: {
        userId,
        type: input.type,
        version: input.version,
        granted: true,
        ip: meta?.ip ?? null,
        userAgent: meta?.userAgent ?? null,
        consentText: input.consentText ?? null,
      },
    });
  }

  async withdraw(userId: string, type: string) {
    await this.prisma.client.consentRecord.create({
      data: { userId, type, version: "withdraw", granted: false },
    });
    return { ok: true };
  }

  async listMine(userId: string) {
    return this.prisma.client.consentRecord.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }
}