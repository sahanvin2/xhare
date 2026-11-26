'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../cn';

export interface FormFieldProps {
  label?: ReactNode;
  /** Id of the wrapped control, used for label association. */
  htmlFor?: string;
  error?: ReactNode;
  helper?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Form field wrapper: label, control (input/textarea/select passed as
 * children), helper text, and error text with accessible association.
 */
export function FormField({ label, htmlFor, error, helper, required, children, className }: FormFieldProps) {
  const generatedId = useId();
  const controlId = htmlFor ?? generatedId;

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {label && (
        <label htmlFor={controlId} className="text-sm font-medium text-fg">
          {label}
          {required && <span className="ml-0.5 text-primary">*</span>}
        </label>
      )}
      <div className="min-w-0">{children}</div>
      {error ? (
        <p id={`${controlId}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : helper ? (
        <p id={`${controlId}-helper`} className="text-xs text-muted">
          {helper}
        </p>
      ) : null}
    </div>
  );
}

/** Shared styling string for consistent curved inputs/textarea/controls. */
export const controlClass =
  'w-full rounded-2xl border border-line/80 bg-surface-2 px-4 py-3 text-sm text-fg placeholder:text-muted transition-all focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50';