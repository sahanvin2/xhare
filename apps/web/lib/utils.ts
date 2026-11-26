import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

import { relativeTime } from '@xhare/config';

/**
 * Composes class names and resolves Tailwind conflicts. Re-exported from the
 * `@xhare/ui` convention so route/components code has one `cn` to import.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export { formatCount, formatDuration, relativeTime } from '@xhare/config';

/**
 * Compact human-readable relative timestamp (alias of `relativeTime` kept for
 * a friendlier local name in component code).
 */
export function timeAgo(iso: string): string {
  return relativeTime(iso);
}