import { SetMetadata } from "@nestjs/common";
import type { RoleKey } from "@xhare/config";

export const ROLES_KEY = "roles";

/**
 * Declares which roles may access a route. Evaluated by {@link RolesGuard}.
 * A user matches when they hold at least one of the listed roles.
 */
export const Roles = (...roles: RoleKey[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);