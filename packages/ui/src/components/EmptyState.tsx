import type { ReactNode } from 'react';
import { cn } from '../cn';
import { Icon } from '../icons';
import type { IconName } from '../icons';

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  description?: string;
  /** Optional call-to-action (e.g. a Button). */
  action?: ReactNode;
  className?: string;
}

/**
 * Centered placeholder for empty lists and error states: an icon, a title,
 * a description, and an optional action.
 */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-16 text-center', className)}>
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-2 text-muted">
        <Icon name={icon} size="xl" />
      </div>
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-xs text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}