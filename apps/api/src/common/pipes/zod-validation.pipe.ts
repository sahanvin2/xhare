import { BadRequestException, Injectable, PipeTransform, ArgumentMetadata } from "@nestjs/common";
import type { ZodError, ZodTypeAny } from "zod";
import type { FieldError } from "@xhare/config";

/**
 * Validates a request body against a shared Zod schema from `@xhare/config`
 * and replaces the body with the parsed (and trimmed/coerced) output. Because
 * the schemas live in the shared package, the API and clients enforce exactly
 * the same contract.
 */
@Injectable()
export class ZodValidationPipe<T extends ZodTypeAny> implements PipeTransform {
  constructor(private readonly schema: T) {}

  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type !== "body") return value;

    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        message: "Validation failed.",
        errors: zodToFieldErrors(result.error),
      });
    }
    return result.data;
  }
}

function zodToFieldErrors(error: ZodError): FieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));
}