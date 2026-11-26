/**
 * Shared API envelope types used by both the NestJS backend and the Next.js
 * clients.
 */

/** A page of results from a cursor-paginated collection. */
export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/** A single field-level validation problem inside an {@link ApiError}. */
export interface FieldError {
  field: string;
  message: string;
}

/**
 * RFC 7807 problem-details error payload.
 * @see https://datatracker.ietf.org/doc/html/rfc7807
 */
export interface ApiError {
  /** A URI reference identifying the problem type. */
  type: string;
  /** A short, human-readable summary of the problem. */
  title: string;
  /** The HTTP status code for this occurrence. */
  status: number;
  /** A human-readable explanation specific to this occurrence. */
  detail: string;
  /** A URI reference identifying the specific occurrence. */
  instance?: string;
  /** Optional field-level validation errors. */
  errors?: FieldError[];
}

/** Success arm of an {@link ApiResponse}. */
export interface ApiSuccess<T> {
  success: true;
  data: T;
}

/** Failure arm of an {@link ApiResponse}. */
export interface ApiFailure {
  success: false;
  error: ApiError;
}

/** Discriminated union wrapping a successful payload or an RFC 7807 error. */
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;