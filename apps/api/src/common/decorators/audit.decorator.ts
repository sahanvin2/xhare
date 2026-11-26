import { SetMetadata } from "@nestjs/common";

export const AUDIT_ACTION_KEY = "auditAction";

/**
 * Marks a privileged action for the global {@link AuditLogInterceptor}. The
 * provided action string (e.g. `user:role:assign`) is written to `audit_logs`
 * together with the actor id and request metadata.
 */
export const Audit = (action: string): MethodDecorator & ClassDecorator =>
  SetMetadata(AUDIT_ACTION_KEY, action);