'use client';

import { useRef } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { cn } from '../cn';

export interface OTPInputProps {
  /** Number of digits (default 6). */
  length?: number;
  /** Current digit string. */
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/**
 * One-time-code input with a box per digit, auto-advance on entry, backspace
 * navigation, and paste support.
 */
export function OTPInput({
  length = 6,
  value,
  onChange,
  onComplete,
  disabled = false,
  autoFocus = true,
  className,
}: OTPInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const handleChange = (index: number, raw: string) => {
    const digit = raw.replace(/\D/g, '').slice(-1);
    const chars = value.split('');
    chars[index] = digit;
    const next = chars.slice(0, length).join('');
    onChange(next);
    if (digit && index < length - 1) {
      refs.current[index + 1]?.focus();
    }
    if (next.length === length) {
      onComplete?.(next);
    }
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !value[index] && index > 0) {
      event.preventDefault();
      refs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < length - 1) {
      refs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const text = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    onChange(text);
    if (text.length === length) {
      onComplete?.(text);
    }
    refs.current[Math.min(text.length, length - 1)]?.focus();
  };

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {Array.from({ length }).map((_, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={1}
          value={value[index] ?? ''}
          onChange={(event) => handleChange(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          disabled={disabled}
          autoFocus={autoFocus && index === 0}
          aria-label={`Digit ${index + 1}`}
          className={cn(
            'h-12 w-10 rounded-md border border-line bg-surface-2 text-center text-lg font-semibold text-fg transition-colors',
            'focus:outline-none focus:ring-2 focus:ring-accent',
            value[index] && 'border-accent',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
        />
      ))}
    </div>
  );
}