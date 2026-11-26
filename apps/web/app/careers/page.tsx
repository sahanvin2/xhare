import type { Metadata } from 'next';

import { Badge, Button } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = { title: 'Careers' };

const OPEN_ROLES = [
  { title: 'Senior Frontend Engineer', team: 'Web', location: 'Remote' },
  { title: 'Backend Engineer (NestJS)', team: 'Platform', location: 'Remote' },
  { title: 'Trust & Safety Specialist', team: 'Safety', location: 'Hybrid' },
  { title: 'Machine Learning Engineer', team: 'Recommendations', location: 'Remote' },
  { title: 'Product Designer', team: 'Design', location: 'Remote' },
];

/**
 * Careers page with open roles and a values summary.
 */
export default function CareersPage() {
  return (
    <PageShell className="max-w-[760px]">
      <h1 className="text-3xl font-bold text-fg">Careers</h1>
      <p className="mt-3 text-base leading-7 text-fg">
        Help us build the next generation of video. We are a small, distributed team building a platform that
        respects creators and prioritizes safety.
      </p>

      <div className="mt-8">
        <h2 className="text-lg font-semibold text-fg">Open roles</h2>
        <div className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface-1">
          {OPEN_ROLES.map((role) => (
            <div key={role.title} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg">{role.title}</p>
                <p className="text-xs text-muted">
                  {role.team} · {role.location}
                </p>
              </div>
              <Badge>{role.team}</Badge>
              <Button size="sm" variant="secondary">
                Apply
              </Button>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted">
          Don&apos;t see your role? Email{' '}
          <a className="text-accent underline" href="mailto:jobs@xhare.cc">jobs@xhare.cc</a>.
        </p>
      </div>
    </PageShell>
  );
}