import type { ReactNode } from 'react';

import { Icon, type IconName } from '@xhare/ui';

import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon?: IconName;
  /** Optional delta text, e.g. "+12.4%". */
  trend?: string;
  /** When true the trend is tinted success; otherwise muted. */
  trendUp?: boolean;
  className?: string;
}

/**
 * Compact KPI card used on the Creator Studio and admin dashboards: an icon,
 * a large value, a label, and an optional trend delta.
 */
export function StatCard({ label, value, icon, trend, trendUp = true, className }: StatCardProps) {
  return (
    <div className={cn('rounded-lg border border-line bg-surface-1 p-4', className)}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted">{label}</span>
        {icon && (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-accent">
            <Icon name={icon} size="sm" />
          </span>
        )}
      </div>
      <div className="mt-2 text-2xl font-bold tabular-nums text-fg">{value}</div>
      {trend && (
        <div className={cn('mt-1 text-xs font-semibold', trendUp ? 'text-success' : 'text-danger')}>
          {trend}
        </div>
      )}
    </div>
  );
}