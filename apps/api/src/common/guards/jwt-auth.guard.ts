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

    const tokens = this.extractTokens(request);

    if (isPublic) {
      const user = await this.validateFirstValid(tokens);
      if (user && !user.isSuspended) {
        request.user = user;
      }
      return true;
    }

    if (tokens.length === 0) {
      throw new UnauthorizedException("Missing access token.");
    }

    const user = await this.validateFirstValid(tokens);
    if (!user) {
      throw new UnauthorizedException("Invalid or expired access token.");
    }

    if (user.isSuspended) {
      throw new ForbiddenException("Account suspended.");
    }

    request.user = user;
    return true;
  }

  private async validateFirstValid(tokens: string[]): Promise<AuthenticatedUser | null> {
    for (const token of tokens) {
      try {
        return await this.strategy.validateAccessToken(token);
      } catch {
        // Try fallback token (e.g. valid httpOnly cookie when a stale Bearer header was sent)
      }
    }
    return null;
  }

  private extractTokens(request: Request): string[] {
    const tokens: string[] = [];
    const header = request.headers.authorization;
    if (header && header.startsWith("Bearer ")) {
      const bearer = header.slice(7).trim();
      if (bearer) tokens.push(bearer);
    }
    const cookies = request.cookies as Record<string, string> | undefined;
    const cookieToken = cookies?.access_token?.trim();
    if (cookieToken && !tokens.includes(cookieToken)) {
      tokens.push(cookieToken);
    }
    return tokens;
  }
}