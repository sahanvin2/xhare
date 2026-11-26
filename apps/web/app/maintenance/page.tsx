import type { Metadata } from 'next';

import { Icon } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = { title: 'Maintenance' };

/**
 * Maintenance page shown during planned downtime.
 */
export default function MaintenancePage() {
  return (
    <PageShell>
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-2 text-accent">
          <Icon name="clock" size="xl" />
        </span>
        <h1 className="mt-4 text-2xl font-bold text-fg">We&apos;ll be right back</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">
          Xhare is undergoing scheduled maintenance. We appreciate your patience and will be back shortly.
        </p>
      </div>
    </PageShell>
  );
}