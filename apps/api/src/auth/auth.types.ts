import type { RoleKey } from "@xhare/config";

/** Verified claims carried inside an access (or refresh) JWT. */
export interface JwtPayload {
  /** Subject — the user's cuid. */
  sub: string;
  /** Username at issue time (informational). */
  username?: string;
  /** Roles held at issue time (informational; authoritative roles are re-read). */
  roles?: RoleKey[];
  /** Session id binding access and refresh tokens to revocation state. */
  jti?: string;
  /** Token type discriminator. */
  typ?: "access" | "refresh" | "verify" | "reset";
}

/**
 * The authenticated principal attached to `request.user` after the access
 * token is validated. Roles are re-read from the database so that role
 * changes and suspensions take effect immediately.
 */
export interface AuthenticatedUser {
  id: string;
  username: string;
  email: string;
  roles: RoleKey[];
  isSuspended: boolean;
  sessionId?: string;
}

/** Access/refresh token pair returned to a client. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}
