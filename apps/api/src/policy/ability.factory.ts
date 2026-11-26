import { Injectable } from "@nestjs/common";
import type { RoleKey } from "@xhare/config";
import { ROLE_PERMISSIONS } from "./permissions";

/**
 * A CASL-style authorization ability: a flattened set of permissions granted
 * by the union of a principal's roles, evaluated with `can(...)` predicates.
 * Implemented without a hard dependency on `@casl/ability` so the policy stays
 * a single source of truth shared across the API and worker consumers.
 */
export interface Ability {
  readonly roles: readonly RoleKey[];
  readonly permissions: ReadonlySet<string>;
  /** True when every listed permission is granted. */
  can(...permissions: string[]): boolean;
  /** True when at least one listed permission is granted. */
  canAny(...permissions: string[]): boolean;
}

/**
 * Builds an {@link Ability} from the roles a user currently holds. Empty role
 * sets fall back to the GUEST matrix (unauthenticated visitors).
 */
@Injectable()
export class AbilityFactory {
  buildForRoles(roles: readonly RoleKey[]): Ability {
    const effective: readonly RoleKey[] =
      roles.length > 0 ? roles : (["GUEST"] as const);

    const permissions = new Set<string>(ROLE_PERMISSIONS.GUEST);
    for (const role of effective) {
      const granted = ROLE_PERMISSIONS[role];
      if (granted) for (const p of granted) permissions.add(p);
    }

    return {
      roles: effective,
      permissions,
      can: (...required: string[]) =>
        required.every((p) => permissions.has(p)),
      canAny: (...required: string[]) =>
        required.some((p) => permissions.has(p)),
    };
  }
}