import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { JwtStrategy } from "../../auth/jwt.strategy";
import type { AuthenticatedUser } from "../../auth/auth.types";

/**
 * Global authentication guard. Reads the access token from the `Authorization:
 * Bearer` header, falling back to the `access_token` httpOnly cookie. Routes
 * marked `@Public()` bypass authentication entirely.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly strategy: JwtStrategy,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();

    const token = this.extractToken(request);

    if (isPublic) {
      if (token) {
        try {
          const user = await this.strategy.validateAccessToken(token);
          if (!user.isSuspended) {
            request.user = user;
          }
        } catch {
          // Ignore invalid/expired optional token on public routes
        }
      }
      return true;
    }

    if (!token) {
      throw new UnauthorizedException("Missing access token.");
    }

    let user: AuthenticatedUser;
    try {
      user = await this.strategy.validateAccessToken(token);
    } catch {
      throw new UnauthorizedException("Invalid or expired access token.");
    }

    if (user.isSuspended) {
      throw new ForbiddenException("Account suspended.");
    }

    request.user = user;
    return true;
  }

  private extractToken(request: Request): string | undefined {
    const header = request.headers.authorization;
    if (header && header.startsWith("Bearer ")) {
      return header.slice(7);
    }
    const cookies = request.cookies as Record<string, string> | undefined;
    return cookies?.access_token;
  }
}