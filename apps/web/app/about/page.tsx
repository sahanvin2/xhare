import type { Metadata } from 'next';
import Link from 'next/link';

import { Icon } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = {
  title: 'About',
  description: 'Learn about Xhare, our mission, and our values.',
};

/**
 * About page: mission, values, and stats.
 */
export default function AboutPage() {
  return (
    <PageShell className="max-w-[760px]">
      <h1 className="text-3xl font-bold text-fg">About Xhare</h1>
      <p className="mt-4 text-base leading-7 text-fg">
        Xhare is a short- and long-form video platform for every vibe. We bring the energy of short-form
        discovery together with the depth of long-form storytelling, so creators can express themselves and
        audiences can find their people.
      </p>
      <p className="mt-4 text-base leading-7 text-fg">
        Our mission is to make creation accessible, discovery delightful, and community safe. We invest in
        creator tools, recommendation systems, and industry-leading safety infrastructure.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          { icon: 'following' as const, label: 'Community first' },
          { icon: 'sparkles' as const, label: 'Creativity for everyone' },
          { icon: 'shield' as const, label: 'Safety by design' },
        ].map((value) => (
          <div key={value.label} className="rounded-lg border border-line bg-surface-1 p-4 text-center">
            <Icon name={value.icon} size="xl" className="mx-auto text-accent" />
            <p className="mt-2 text-sm font-semibold text-fg">{value.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap gap-2 text-sm">
        <Link href="/careers" className="font-semibold text-accent hover:underline">Careers</Link>
        <span className="text-muted">·</span>
        <Link href="/about/credits" className="font-semibold text-accent hover:underline">Credits</Link>
        <span className="text-muted">·</span>
        <Link href="/contact" className="font-semibold text-accent hover:underline">Contact</Link>
      </div>
    </PageShell>
  );
}