import { SetMetadata } from "@nestjs/common";

export const PERMISSIONS_KEY = "permissions";

/**
 * Declares which permissions a route requires. Evaluated by
 * {@link PermissionsGuard} against the ability built by
 * {@link AbilityFactory}. All listed permissions must be held.
 */
export const Permissions = (...permissions: string[]): MethodDecorator & ClassDecorator =>
  SetMetadata(PERMISSIONS_KEY, permissions);