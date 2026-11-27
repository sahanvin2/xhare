'use client';

import Link from 'next/link';
import { Badge, Button, Icon } from '@xhare/ui';
import { PageShell } from '@/components/PageShell';

const BAZAAR_DROPS = [
  {
    id: 'bz-1',
    title: 'Cinema LUTs & Color Grade Pack (25 Presets)',
    creator: '@sahan_cinema',
    price: 'Free Creator Drop',
    category: 'Filmmaking',
    gradient: 'from-rose-500/20 to-indigo-500/20',
  },
  {
    id: 'bz-2',
    title: 'Sinhala Subtitles & Premiere Pro Templates',
    creator: '@xhare_vault',
    price: '120 Coins',
    category: 'Creator Assets',
    gradient: 'from-cyan-500/20 to-emerald-500/20',
  },
  {
    id: 'bz-3',
    title: 'Lo-Fi & Arcade Beat Stems Bundle',
    creator: '@sahan',
    price: 'Free Community Pack',
    category: 'Music & Audio',
    gradient: 'from-purple-500/20 to-pink-500/20',
  },
  {
    id: 'bz-4',
    title: 'XHARE Verified Creator Merch Hoodie',
    creator: 'XHARE Official',
    price: 'LKR 4,900 · Pre-Order',
    category: 'Apparel',
    gradient: 'from-amber-500/20 to-orange-500/20',
  },
];

export default function BazaarPage() {
  return (
    <PageShell className="max-w-[1280px] pb-24 md:pt-14">
      <div className="rounded-2xl border border-line bg-gradient-to-br from-[#1d1216] via-surface-1 to-[#0e1b1f] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
              <Icon name="bazaar" size={26} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black text-fg">XHARE Bazaar</h1>
                <Badge variant="creator">CREATOR MARKETPLACE</Badge>
              </div>
              <p className="mt-1 text-xs text-muted sm:text-sm">
                Discover creator digital packs, beats, templates, and community drops — powered by XHARE Coins &amp; PayHere.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link href="/explore">
              <Button size="sm" variant="secondary" leftIcon="back" className="rounded-full">
                Back to Discover
              </Button>
            </Link>
            <Link href="/music">
              <Button size="sm" variant="primary" leftIcon="headphones" className="rounded-full">
                Free Music Hub
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {BAZAAR_DROPS.map((item) => (
          <div
            key={item.id}
            className="flex flex-col justify-between rounded-2xl border border-line bg-surface-1 p-4 transition-all hover:border-primary/50"
          >
            <div>
              <div className={`mb-3 flex h-36 items-center justify-center rounded-xl bg-gradient-to-br ${item.gradient}`}>
                <Icon name="bazaar" size={36} className="text-fg/80" />
              </div>
              <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[10px] font-bold text-accent">
                {item.category}
              </span>
              <h2 className="mt-2 text-sm font-extrabold text-fg">{item.title}</h2>
              <p className="mt-1 text-xs text-muted">by {item.creator}</p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-line/60 pt-3">
              <span className="text-xs font-extrabold text-primary">{item.price}</span>
              <Link href="/communities" className="text-xs font-bold text-accent hover:underline">
                Explore →
              </Link>
            </div>
          </div>
        ))}
      </div>
    </PageShell>
  );
}
