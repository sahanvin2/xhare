import type { ReactNode } from 'react';
import { cn } from '../cn';
import { Icon } from '../icons';
import type { IconName } from '../icons';

export type BadgeVariant = 'verified' | 'creator' | 'mod' | 'live' | 'default';

export interface BadgeProps {
  /** Preset style. */
  variant?: BadgeVariant;
  /** Optional leading icon (overrides the variant's default icon). */
  icon?: IconName;
  /** Accessible label when the badge is purely decorative. */
  label?: string;
  children?: ReactNode;
  className?: string;
}

const variantStyles: Record<
  BadgeVariant,
  { className: string; icon: IconName; text: string }
> = {
  verified: { className: 'bg-accent/15 text-accent', icon: 'verified', text: 'Verified' },
  creator: { className: 'bg-primary/15 text-primary', icon: 'sparkles', text: 'Creator' },
  mod: { className: 'bg-warning/15 text-warning', icon: 'shield', text: 'Mod' },
  live: { className: 'bg-danger/15 text-danger', icon: 'live', text: 'LIVE' },
  default: { className: 'bg-surface-2 text-fg', icon: 'dot', text: '' },
};

/**
 * Small pill badge for roles and states (Verified, Creator, Mod, LIVE, or a
 * generic default).
 */
export function Badge({ variant = 'default', icon, label, children, className }: BadgeProps) {
  const preset = variantStyles[variant];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
        preset.className,
        className,
      )}
    >
      <Icon name={icon ?? preset.icon} size="sm" />
      <span>{children ?? label ?? preset.text}</span>
    </span>
  );
}