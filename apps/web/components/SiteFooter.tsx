'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { Avatar, Icon, type IconName } from '@xhare/ui';

import { Logo } from './Logo';
import { useLanguage } from '@/lib/i18n';
import { useAuth } from '@/lib/store';

interface FooterDestination {
  labelKey: string;
  fallback: string;
  href: string;
  icon: IconName;
}

const PRIMARY_DESTINATIONS: ReadonlyArray<FooterDestination> = [
  { labelKey: 'nav.home', fallback: 'Home', href: '/', icon: 'home' },
  { labelKey: 'nav.explore', fallback: 'Explore', href: '/explore', icon: 'explore' },
  { labelKey: 'nav.games', fallback: 'Games', href: '/games', icon: 'gamepad' },
  { labelKey: 'nav.music', fallback: 'Music', href: '/music', icon: 'music' },
  { labelKey: 'nav.live', fallback: 'Live', href: '/live', icon: 'live' },
  { labelKey: 'nav.communities', fallback: 'Communities', href: '/communities', icon: 'communities' },
  { labelKey: 'nav.bazaar', fallback: 'Bazaar', href: '/bazaar', icon: 'bazaar' },
];

const CREATOR_DESTINATIONS: ReadonlyArray<FooterDestination> = [
  { labelKey: 'nav.studio', fallback: 'Studio', href: '/studio', icon: 'analytics' },
  { labelKey: 'nav.wallet', fallback: 'Wallet', href: '/wallet', icon: 'wallet' },
  { labelKey: 'nav.create', fallback: 'Create', href: '/upload', icon: 'plus' },
];

const LEGAL_LINKS: ReadonlyArray<{ label: string; href: string }> = [
  { label: 'Help Center', href: '/help' },
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
  { label: 'Safety', href: '/legal/community-guidelines' },
  { label: 'Terms', href: '/legal/terms' },
  { label: 'Privacy', href: '/legal/privacy' },
  { label: 'DMCA', href: '/dmca' },
];

export function SiteFooter() {
  const { t } = useLanguage();
  const me = useAuth((state) => state.me);
  const isLoggedIn = useAuth((state) => state.isLoggedIn);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <footer
      aria-label="Xhare footer"
      className="relative mt-10 overflow-hidden border-t border-line bg-gradient-to-b from-surface-1/60 via-bg to-bg px-4 pb-36 pt-10 md:px-8 md:pb-24 md:pt-12"
    >
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 left-1/4 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />

      <div className="relative mx-auto w-full max-w-[1320px]">
        <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-4">
            <Link href="/" aria-label="Xhare home" className="inline-flex items-center">
              <Logo showIcon wordmark size={30} />
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">
              Short videos, stories, live rooms, games and creator tools — one community built for creators and the people who love their work.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/app"
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-1.5 text-[11px] font-bold text-primary transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Icon name="mobile" size={13} />
                Get Android App (APK)
              </Link>
              <a
                href="https://www.flaticon.com/uicons"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-[11px] font-semibold text-muted transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Icon name="sparkles" size={12} />
                Icons by Flaticon
              </a>
            </div>

            <div className="mt-5 min-h-[86px] rounded-2xl border border-line bg-surface-1/70 p-3.5">
              {!mounted ? (
                <div className="h-[56px] animate-pulse rounded-xl bg-surface-2" />
              ) : isLoggedIn && me ? (
                <div className="flex items-center gap-3">
                  <Avatar src={me.avatarUrl} name={me.displayName} size="sm" className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-fg">{me.displayName}</p>
                    <p className="truncate text-[11px] text-muted">@{me.username}</p>
                  </div>
                  <Link
                    href={`/profile/${me.username}`}
                    className="shrink-0 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-fg transition-colors hover:border-primary/40 hover:text-primary"
                  >
                    View
                  </Link>
                </div>
              ) : (
                <>
                  <p className="text-xs font-bold text-fg">Create your Xhare account</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                    Upload videos, go live and earn coins with your community.
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <Link
                      href="/signup"
                      className="flex-1 rounded-full bg-primary px-3 py-1.5 text-center text-[11px] font-bold text-white transition-opacity hover:opacity-90"
                    >
                      Join free
                    </Link>
                    <Link
                      href="/login"
                      className="flex-1 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-center text-[11px] font-bold text-fg transition-colors hover:bg-surface-3"
                    >
                      Log in
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>

          <nav aria-label="Discover Xhare destinations" className="lg:col-span-4">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-muted">Explore Xhare</h2>
            <div className="mt-3 grid grid-cols-2 gap-1">
              {PRIMARY_DESTINATIONS.map((destination) => (
                <Link
                  key={destination.href}
                  href={destination.href}
                  className="group flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-semibold text-fg transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/70 bg-surface-2 text-primary transition-colors group-hover:border-primary/40 group-hover:bg-primary/10">
                    <Icon name={destination.icon} size="sm" />
                  </span>
                  <span className="truncate">{t(destination.labelKey, destination.fallback)}</span>
                </Link>
              ))}
            </div>
          </nav>

          <nav aria-label="Creator destinations" className="lg:col-span-2">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-muted">Create &amp; Earn</h2>
            <div className="mt-3 flex flex-col gap-1">
              {CREATOR_DESTINATIONS.map((destination) => (
                <Link
                  key={destination.href}
                  href={destination.href}
                  className="group flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 text-sm font-semibold text-fg transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line/70 bg-surface-2 text-accent transition-colors group-hover:border-accent/40 group-hover:bg-accent/10">
                    <Icon name={destination.icon} size="sm" />
                  </span>
                  <span className="truncate">{t(destination.labelKey, destination.fallback)}</span>
                </Link>
              ))}
            </div>
          </nav>

          <nav aria-label="Help and legal" className="lg:col-span-2">
            <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-muted">Help &amp; Legal</h2>
            <div className="mt-3 flex flex-col gap-0.5">
              {LEGAL_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Icon name="chevronRight" size={10} className="shrink-0 text-muted/70" />
                  <span>{link.label}</span>
                </Link>
              ))}
            </div>
          </nav>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-line/70 pt-5 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Xhare · xhare.cc</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>Made for creators, live communities and playful competition.</span>
            <Link href="/legal/terms" className="font-semibold text-fg/80 hover:text-primary">
              Terms
            </Link>
            <Link href="/legal/privacy" className="font-semibold text-fg/80 hover:text-primary">
              Privacy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}