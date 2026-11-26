'use client';

import { forwardRef } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { Icon } from '../icons';
import type { IconName, IconSize } from '../icons';

export type IconButtonSize = 'sm' | 'md' | 'lg';
export type IconButtonVariant = 'ghost' | 'filled' | 'outlined';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Icon to render. */
  icon: IconName;
  /** Required accessible label for the icon-only control. */
  label: string;
  /** Control button footprint. */
  size?: IconButtonSize;
  /** Visual container style. */
  variant?: IconButtonVariant;
  /** Active state: icon scales up and tints the primary color. */
  active?: boolean;
  /** Override icon glyph size (defaults to match the button). */
  iconSize?: IconSize;
}

const sizeClasses: Record<IconButtonSize, string> = {
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
};

const iconSizeForButton: Record<IconButtonSize, IconSize> = {
  sm: 'sm',
  md: 'md',
  lg: 'lg',
};

const variantClasses: Record<IconButtonVariant, string> = {
  ghost: 'bg-transparent text-fg hover:bg-fg/10',
  filled: 'bg-surface-2 text-fg hover:bg-surface-2 hover:brightness-110',
  outlined: 'border border-line text-fg hover:bg-fg/10',
};

/**
 * Circular icon-only button. When `active` the glyph scales 1 -> 1.12 over
 * 150 ms and is tinted the primary color (used for likes, saves, etc.).
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      icon,
      label,
      size = 'md',
      variant = 'ghost',
      active = false,
      iconSize,
      className,
      onClick,
      type = 'button',
      ...rest
    },
    ref,
  ) {
    const reduced = useReducedMotion();

    return (
      <motion.button
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={active || undefined}
        onClick={onClick}
        whileTap={reduced ? undefined : { scale: 0.9 }}
        className={cn(
          'inline-flex select-none items-center justify-center rounded-full transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
          'disabled:cursor-not-allowed disabled:opacity-50',
          sizeClasses[size],
          variantClasses[variant],
          active ? 'text-primary' : 'text-fg',
          className,
        )}
        {...(rest as any)}
      >
        <motion.span
          className="inline-flex"
          animate={reduced ? undefined : { scale: active ? 1.12 : 1 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
        >
          <Icon name={icon} size={iconSize ?? iconSizeForButton[size]} />
        </motion.span>
      </motion.button>
    );
  },
);