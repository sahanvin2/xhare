import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from "@nestjs/common";
import type { Request } from "express";
import { RedisRateLimiter } from "../rate-limit/redis-rate-limiter";
import type { AuthenticatedUser } from "../../auth/auth.types";

/**
 * Global rate-limiting guard backed by the Redis token bucket. Identifies a
 * caller by user id when authenticated, otherwise by IP. Exceeded buckets
 * produce an RFC 7807 `429 Too Many Requests` response.
 */
@Injectable()
export class ThrottlerGuard implements CanActivate {
  constructor(private readonly rateLimiter: RedisRateLimiter) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser; ip?: string }>();

    const route = `${context.getClass().name}:${context.getHandler().name}`;
    const identity = request.user?.id ?? request.ip ?? request.socket?.remoteAddress ?? "unknown";
    const key = `${identity}:${route}`;

    const { allowed, retryAfterSeconds } = await this.rateLimiter.consume(key);

    if (!allowed) {
      throw new HttpException(
        {
          title: "Too Many Requests",
          detail: "Rate limit exceeded. Retry shortly.",
          status: HttpStatus.TOO_MANY_REQUESTS,
          retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}