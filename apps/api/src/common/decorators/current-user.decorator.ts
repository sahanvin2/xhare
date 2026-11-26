import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { AuthenticatedUser } from "../../auth/auth.types";

/**
 * Injects the authenticated principal attached to the request by
 * {@link JwtAuthGuard}. Use `@CurrentUser()` for the whole principal or
 * `@CurrentUser("id")` to project a single field.
 */
export const CurrentUser = createParamDecorator(
  (field: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
    }>();
    const user = request.user;
    if (!user) return undefined;
    return field ? user[field] : user;
  },
);