import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { RoleKey } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthenticatedUser, JwtPayload } from "./auth.types";

/**
 * Verifies access tokens and hydrates the request principal from the database.
 * Roles and suspension state are re-read on every request so that role
 * changes, role expiry, and bans take effect immediately without waiting for
 * the short-lived access token to expire.
 */
@Injectable()
export class JwtStrategy {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async validateAccessToken(token: string): Promise<AuthenticatedUser> {
    const payload = await this.jwt.verifyAsync<JwtPayload>(token).catch(() => {
      throw new UnauthorizedException("Invalid access token.");
    });

    if (payload.typ && payload.typ !== "access") {
      throw new UnauthorizedException("Wrong token type.");
    }

    const user = await this.prisma.client.user.findUnique({
      where: { id: payload.sub },
      include: {
        roles: {
          where: { deletedAt: null },
          include: { role: true },
        },
      },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedException("Account not found.");
    }

    if (payload.jti) {
      const session = await this.prisma.client.session.findUnique({ where: { id: payload.jti } });
      if (!session || session.userId !== user.id || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
        throw new UnauthorizedException("Session expired or revoked.");
      }
    }

    const roles = user.roles.map((ur) => ur.role.key) as RoleKey[];

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      roles,
      isSuspended: user.isSuspended,
      sessionId: payload.jti,
    };
  }
}
