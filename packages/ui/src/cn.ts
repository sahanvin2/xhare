import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Composes class names with `clsx` and resolves Tailwind conflicts with
 * `tailwind-merge`. Use this everywhere a component accepts a `className`
 * prop so consumer overrides win over internal defaults.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}