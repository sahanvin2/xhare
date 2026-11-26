import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { REDIS_CLIENT } from "./redis.constants";

/**
 * Provides a single shared ioredis client. Consumers (rate limiter, queues,
 * realtime presence) inject it via the {@link REDIS_CLIENT} token.
 */
@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Redis => {
        const url = config.get<string>("REDIS_URL", "redis://localhost:6379");
        const client = new Redis(url, {
          maxRetriesPerRequest: null,
          enableReadyCheck: true,
          lazyConnect: false,
        });
        client.on("error", (err: Error) => {
          // Redis failures must not crash the API; the health endpoint reports them.
          // eslint-disable-next-line no-console
          console.error("[redis] connection error", err.message);
        });
        return client;
      },
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule {}