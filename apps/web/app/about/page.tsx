import type { Metadata } from 'next';
import Link from 'next/link';

import { Icon } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = {
  title: 'About Xhare · Xhare Labs',
  description:
    'Xhare (built by Xhare Labs) is an AI-powered short- and long-form video platform with automated multilingual subtitles and natural voice dubbing.',
};

/**
 * About page: Xhare Labs identity, AI-powered localization mission, and core values.
 */
export default function AboutPage() {
  return (
    <PageShell className="max-w-[820px]">
      <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        <Icon name="sparkles" size="sm" />
        Built by Xhare Labs · Sri Lanka
      </div>

      <h1 className="mt-4 text-3xl font-bold text-fg">About Xhare</h1>
      <p className="mt-4 text-base leading-7 text-fg">
        Xhare (built by <strong>Xhare Labs</strong>) is an AI-powered short- and long-form video platform designed
        to break language barriers and bring global content to local audiences. We combine the energy of short-form
        discovery with the depth of long-form storytelling, enabling creators to express themselves and audiences
        to learn, laugh, and connect without language limits.
      </p>
      <p className="mt-4 text-base leading-7 text-fg">
        Our core technology uses AI-driven video localization — automatically generating synchronized subtitles and
        natural voice dubbing (starting with Sinhala for Sri Lanka) — so educational, tech, and entertainment videos
        from around the world become accessible to everyone.
      </p>
      <p className="mt-4 text-base leading-7 text-fg">
        Our mission is to make creation accessible, global knowledge borderless, and community safe. We invest in AI
        creator tools, smart recommendation systems, and safety-by-design infrastructure.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: 'sparkles' as const, label: 'AI-Powered Localization', desc: 'Synchronized subtitles & natural AI dubbing' },
          { icon: 'following' as const, label: 'Community first', desc: 'Built for Sri Lankan & global creators' },
          { icon: 'play' as const, label: 'Creativity for everyone', desc: 'Short-form & long-form HD streaming' },
          { icon: 'shield' as const, label: 'Safety by design', desc: 'Trust, moderation & minor protection' },
        ].map((value) => (
          <div key={value.label} className="rounded-xl border border-line bg-surface-1 p-4 text-center">
            <Icon name={value.icon} size="xl" className="mx-auto text-accent" />
            <p className="mt-2.5 text-sm font-semibold text-fg">{value.label}</p>
            <p className="mt-1 text-xs text-muted">{value.desc}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap gap-2 text-sm">
        <Link href="/careers" className="font-semibold text-accent hover:underline">Careers</Link>
        <span className="text-muted">·</span>
        <Link href="/about/credits" className="font-semibold text-accent hover:underline">Credits</Link>
        <span className="text-muted">·</span>
        <Link href="/contact" className="font-semibold text-accent hover:underline">Contact</Link>
        <span className="text-muted">·</span>
        <Link href="/legal" className="font-semibold text-accent hover:underline">Legal &amp; Policies</Link>
      </div>
    </PageShell>
  );
}
