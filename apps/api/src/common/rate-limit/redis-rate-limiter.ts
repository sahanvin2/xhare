import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Inject } from "@nestjs/common";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "../../redis/redis.constants";
import { DEFAULT_RATE_LIMIT, RateLimitOptions } from "./rate-limit.config";

/**
 * Atomic Redis token-bucket rate limiter. Refill and consume happen inside a
 * single Lua script so concurrent requests never over-allow, and Redis remains
 * the only shared source of truth across horizontally-scaled API instances.
 */
@Injectable()
export class RedisRateLimiter {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly config: ConfigService,
  ) {}

  /**
   * Attempt to consume `tokens` from the bucket named `key`.
   * @returns `true` when the request is allowed, `false` when throttled.
   */
  async consume(
    key: string,
    tokens = 1,
    options: Partial<RateLimitOptions> = {},
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
    const opts: RateLimitOptions = {
      ...DEFAULT_RATE_LIMIT,
      ...options,
      prefix: options.prefix ?? DEFAULT_RATE_LIMIT.prefix,
    };

    const tokensKey = `${opts.prefix}:${key}:tokens`;
    const timestampKey = `${opts.prefix}:${key}:ts`;
    const now = Math.floor(Date.now() / 1000);

    // KEYS[1]=tokens, KEYS[2]=timestamp; ARGV[1]=refill/s, ARGV[2]=capacity,
    // ARGV[3]=now, ARGV[4]=requested tokens.
    const script = `
      local tokensKey = KEYS[1]
      local timestampKey = KEYS[2]
      local refill = tonumber(ARGV[1])
      local capacity = tonumber(ARGV[2])
      local now = tonumber(ARGV[3])
      local requested = tonumber(ARGV[4])

      local lastTokens = tonumber(redis.call('get', tokensKey))
      if lastTokens == nil then lastTokens = capacity end
      local lastRefreshed = tonumber(redis.call('get', timestampKey))
      if lastRefreshed == nil then lastRefreshed = now end

      local elapsed = math.max(0, now - lastRefreshed)
      local filled = math.min(capacity, lastTokens + (elapsed * refill))
      local allowed = filled >= requested
      local newTokens = filled
      if allowed then newTokens = filled - requested end

      redis.call('set', tokensKey, newTokens)
      redis.call('expire', tokensKey, 60)
      redis.call('set', timestampKey, now)
      redis.call('expire', timestampKey, 60)

      return { allowed and 1 or 0, newTokens }
    `;

    let result: [number, number];
    try {
      result = (await this.redis.eval(
        script,
        2,
        tokensKey,
        timestampKey,
        String(opts.refillPerSecond),
        String(opts.capacity),
        String(now),
        String(tokens),
      )) as [number, number];
    } catch {
      // Fail open: a Redis outage must not take the API down with it.
      return { allowed: true, remaining: 0, retryAfterSeconds: 0 };
    }

    const allowed = result[0] === 1;
    const remaining = Math.floor(result[1] ?? 0);
    const retryAfterSeconds = allowed
      ? 0
      : Math.max(1, Math.ceil(tokens / Math.max(0.0001, opts.refillPerSecond)));

    return { allowed, remaining, retryAfterSeconds };
  }
}