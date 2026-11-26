import type { Metadata } from 'next';

import { PageShell } from '@/components/PageShell';
import { LiveDiscoveryClient } from '@/components/LiveDiscoveryClient';

export const metadata: Metadata = {
  title: 'LIVE',
  description: 'Watch live streams, scheduled premieres, and creator broadcasts on Xhare.',
};

export default function LivePage() {
  return (
    <PageShell className="!pt-12 md:!pt-20 pb-24 md:pb-16">
      <LiveDiscoveryClient />
    </PageShell>
  );
}
