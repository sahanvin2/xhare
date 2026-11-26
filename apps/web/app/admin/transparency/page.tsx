import { StatCard } from '@/components/StatCard';
import { formatCount } from '@/lib/utils';

/**
 * Transparency report: aggregate moderation and safety statistics.
 */
export default function AdminTransparencyPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-fg">Transparency</h1>
        <p className="text-sm text-muted">Moderation and safety statistics since Xhare clean launch.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Reports received" value={formatCount(0)} icon="flag" />
        <StatCard label="Content removed" value={formatCount(0)} icon="trash" />
        <StatCard label="Accounts banned" value={formatCount(0)} icon="block" />
        <StatCard label="Appeals granted" value={formatCount(0)} icon="check" />
      </div>

      <div className="rounded-lg border border-line bg-surface-1 p-4">
        <h2 className="text-sm font-semibold text-fg">Removals by category</h2>
        <dl className="mt-3 space-y-2 text-sm">
          {[
            { label: 'Spam or misleading', value: '0%' },
            { label: 'Harassment or bullying', value: '0%' },
            { label: 'Minor safety', value: '0%' },
            { label: 'Non-consensual content', value: '0%' },
            { label: 'Hate speech', value: '0%' },
            { label: 'Other', value: '0%' },
          ].map((row) => (
            <div key={row.label} className="flex items-center gap-3">
              <dt className="w-52 text-muted">{row.label}</dt>
              <dd className="flex-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: row.value }}
                    aria-label={row.value}
                  />
                </div>
              </dd>
              <dd className="w-10 text-right tabular-nums text-fg">{row.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
