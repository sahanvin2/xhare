import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { ApiError, FieldError } from "@xhare/config";

const STATUS_TITLES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: "Bad Request",
  [HttpStatus.UNAUTHORIZED]: "Unauthorized",
  [HttpStatus.FORBIDDEN]: "Forbidden",
  [HttpStatus.NOT_FOUND]: "Not Found",
  [HttpStatus.CONFLICT]: "Conflict",
  [HttpStatus.UNPROCESSABLE_ENTITY]: "Unprocessable Entity",
  [HttpStatus.TOO_MANY_REQUESTS]: "Too Many Requests",
  [HttpStatus.INTERNAL_SERVER_ERROR]: "Internal Server Error",
};

/**
 * Maps every exception to an RFC 7807 problem-details payload. Field-level
 * validation problems (thrown by the Zod pipe or the global ValidationPipe)
 * are surfaced in the `errors` array.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = "Internal Server Error";
    let detail = "An unexpected error occurred.";
    let errors: FieldError[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      title = STATUS_TITLES[status] ?? "Error";
      const body = exception.getResponse();
      if (typeof body === "string") {
        detail = body;
      } else if (body && typeof body === "object") {
        const b = body as Record<string, unknown>;
        detail =
          typeof b.message === "string"
            ? b.message
            : Array.isArray(b.message)
              ? String(b.message[0])
              : (b.detail as string) ?? title;
        errors = normalizeErrors(b.errors);
        if (b.title) title = String(b.title);
      }
    } else if (exception instanceof Error) {
      detail = exception.message;
    }

    const problem: ApiError = {
      type: "about:blank",
      title,
      status,
      detail,
      instance: request.url,
      ...(errors ? { errors } : {}),
    };

    response.status(status).json(problem);
  }
}

function normalizeErrors(value: unknown): FieldError[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .map((entry) => {
      if (!entry || typeof entry !== "object") return undefined;
      const e = entry as Record<string, unknown>;
      const field = String(e.field ?? e.property ?? e.path ?? "");
      const message = String(e.message ?? e.constraints ?? "");
      return field || message ? ({ field, message } as FieldError) : undefined;
    })
    .filter((x): x is FieldError => Boolean(x));
}