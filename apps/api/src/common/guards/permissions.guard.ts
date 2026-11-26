import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PERMISSIONS_KEY } from "../decorators/permissions.decorator";
import { AbilityFactory } from "../../policy/ability.factory";
import type { AuthenticatedUser } from "../../auth/auth.types";

/**
 * Permission guard evaluated after {@link JwtAuthGuard}. Routes declaring
 * `@Permissions(...)` must have every listed permission granted by the
 * ability built from the user's current roles.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly abilityFactory: AbilityFactory,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const permissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!permissions || permissions.length === 0) return true;

    const user = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>().user;

    const ability = this.abilityFactory.buildForRoles(user?.roles ?? []);
    return ability.can(...permissions);
  }
}