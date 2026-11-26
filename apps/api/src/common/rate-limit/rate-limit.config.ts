/** Environment-driven defaults for the Redis token-bucket rate limiter. */
export interface RateLimitOptions {
  /** Bucket capacity (max burst). */
  capacity: number;
  /** Token refill rate per second. */
  refillPerSecond: number;
  /** Cache prefix used to namespace Redis keys. */
  prefix: string;
}

/** Default global limits. Individual routes can override via config. */
export const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  capacity: 60,
  refillPerSecond: 2,
  prefix: "rl",
};