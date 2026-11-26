import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { Observable } from "rxjs";
import { tap } from "rxjs/operators";
import { AUDIT_ACTION_KEY } from "../decorators/audit.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedUser } from "../../auth/auth.types";

/**
 * Writes an immutable `audit_logs` entry for every privileged action decorated
 * with `@Audit(action)`. Runs on the success path and is fire-and-forget so a
 * logging failure never breaks the request it describes.
 */
@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();

    const action = this.reflector.getAllAndOverride<string>(AUDIT_ACTION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!action) return next.handle();

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();

    return next.handle().pipe(
      tap(() => {
        const actorId = request.user?.id ?? null;
        const entityId = extractEntityId(request);
        this.prisma.client.auditLog
          .create({
            data: {
              actorId,
              action,
              entityType: request.route?.path ?? request.path,
              entityId,
              ip: request.ip ?? null,
              metadata: {
                method: request.method,
                url: request.originalUrl,
              },
            },
          })
          .catch(() => {
            /* audit write is best-effort; never fail the request */
          });
      }),
    );
  }
}

function extractEntityId(request: Request): string | null {
  const params = (request.params ?? {}) as Record<string, string>;
  for (const key of ["id", "userId", "videoId", "conversationId"]) {
    if (params[key]) return params[key] ?? null;
  }
  const body = (request.body ?? {}) as Record<string, unknown>;
  const bodyId = body.id ?? body.userId ?? body.videoId;
  return typeof bodyId === "string" ? bodyId : null;
}