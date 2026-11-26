import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface SettingsCardProps {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Grouped card used across the settings pages: a titled section with an
 * optional description wrapping a set of rows or form fields.
 */
export function SettingsCard({ title, description, children, className }: SettingsCardProps) {
  return (
    <section className={cn('rounded-2xl border border-line/80 bg-surface-1 p-5 md:p-6 shadow-sm', className)}>
      <h2 className="text-base font-semibold text-fg">{title}</h2>
      {description && <p className="mt-1 text-xs text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

interface SettingRowProps {
  label: string;
  description?: string;
  /** Control rendered on the right (e.g. a Toggle or Button). */
  control: ReactNode;
}

/**
 * A labeled row with an optional description and a right-aligned control.
 */
export function SettingRow({ label, description, control }: SettingRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm text-fg">{label}</p>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}