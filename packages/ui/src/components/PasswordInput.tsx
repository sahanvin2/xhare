'use client';

import { forwardRef, useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { cn } from '../cn';
import { Icon } from '../icons';
import { controlClass } from './FormField';

export interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string;
}

/**
 * Accessible password field featuring a Flaticon `eye` / `eyeOff` visibility toggle.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { className, wrapperClassName, ...props },
  ref,
) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={cn('relative flex items-center', wrapperClassName)}>
      <input
        ref={ref}
        type={visible ? 'text' : 'password'}
        className={cn(controlClass, 'pr-11', className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-3 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Icon name={visible ? 'eyeOff' : 'eye'} size="sm" />
      </button>
    </div>
  );
});
