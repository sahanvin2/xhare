import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import type { ApiSuccess } from "@xhare/config";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";

const isEnveloped = (value: unknown): boolean =>
  Boolean(value) &&
  typeof value === "object" &&
  ("success" in (value as object) || "error" in (value as object));

/**
 * Wraps every successful HTTP response in the shared `ApiSuccess` envelope
 * (`{ success: true, data }`). Responses already carrying a `success`/`error`
 * discriminator, `undefined`/`null` bodies (e.g. 204), and non-HTTP (WebSocket)
 * messages pass through unchanged.
 */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const isHttp = context.getType() === "http";
    return next.handle().pipe(
      map((data: unknown) => {
        if (!isHttp || data === undefined || data === null) return data;
        if (isEnveloped(data)) return data;
        return { success: true, data } satisfies ApiSuccess<unknown>;
      }),
    );
  }
}