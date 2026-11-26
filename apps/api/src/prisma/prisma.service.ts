import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { prisma, PrismaClient } from "@xhare/db";

/**
 * Thin wrapper around the shared {@link PrismaClient} singleton exported by
 * `@xhare/db`. Reusing one client (rather than instantiating a new pool per
 * module) keeps the API and any co-located worker/consumer from exhausting
 * Postgres connections during hot-reload cycles.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  /** The shared Prisma client singleton. */
  readonly client: PrismaClient = prisma;

  async onModuleInit(): Promise<void> {
    await this.client.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}