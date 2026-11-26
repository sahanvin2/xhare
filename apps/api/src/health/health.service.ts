import { Inject, Injectable } from "@nestjs/common";
import type Redis from "ioredis";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS_CLIENT } from "../redis/redis.constants";

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async liveness() {
    return { status: "ok", uptime: Math.floor(process.uptime()), timestamp: new Date().toISOString() };
  }

  async readiness() {
    const db = await this.prisma.client.$queryRaw`SELECT 1`
      .then(() => "up")
      .catch(() => "down");
    const redis = await this.redis
      .ping()
      .then(() => "up")
      .catch(() => "down");

    const healthy = db === "up" && redis === "up";
    return { status: healthy ? "ok" : "degraded", dependencies: { database: db, redis } };
  }
}