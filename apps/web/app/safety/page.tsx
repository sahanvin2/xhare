import type { Metadata } from 'next';
import Link from 'next/link';

import { Button, Icon } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = {
  title: 'Safety Center · Xhare',
  description: 'Xhare community safety, parental controls, reporting, and creator protections.',
};

const SAFETY_RESOURCES = [
  {
    title: 'Community Guidelines',
    description: 'Standards on harassment, authentic engagement, and respectful interaction.',
    href: '/legal/community-guidelines',
    icon: 'shield' as const,
  },
  {
    title: 'Privacy & Interaction Controls',
    description: 'Manage Private Account, who can comment, Duet, Stitch, or direct message you.',
    href: '/settings/privacy',
    icon: 'lock' as const,
  },
  {
    title: 'Account Security & 2FA',
    description: 'Protect your login with real SMS OTP verification, TOTP apps, and passkeys.',
    href: '/settings/security',
    icon: 'verified' as const,
  },
  {
    title: 'Report Content & Appeals',
    description: 'Flag violations, review moderation policies, or contact Xhare Trust & Safety.',
    href: '/help/report-content',
    icon: 'flag' as const,
  },
];

export default function SafetyPage() {
  return (
    <PageShell className="max-w-[880px] pb-16">
      <h1 className="text-3xl font-bold text-fg">Xhare Safety Center</h1>
      <p className="mt-2 text-sm text-muted">
        Tools, policies, and controls designed to keep your Xhare creator and viewer experience safe.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {SAFETY_RESOURCES.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-start gap-3.5 rounded-2xl border border-line bg-surface-1 p-5 transition-all hover:border-primary/40 hover:bg-surface-2"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Icon name={item.icon} size="md" />
            </span>
            <div>
              <p className="text-base font-bold text-fg">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">{item.description}</p>
            </div>
          </Link>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/help">
          <Button variant="secondary" leftIcon="help">Browse Help Center</Button>
        </Link>
        <Link href="/contact">
          <Button leftIcon="messages">Contact Trust & Safety</Button>
        </Link>
      </div>
    </PageShell>
  );
}
