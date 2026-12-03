'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Avatar, Icon, type IconName } from '@xhare/ui';

import { useLanguage } from '@/lib/i18n';
import { useAuth, useMessagesStore } from '@/lib/store';
import { cn } from '@/lib/utils';

interface TabItem {
  key: string;
  label: string;
  icon: IconName;
  href: string;
  match: (pathname: string) => boolean;
  avatarUrl?: string;
  avatarName?: string;
  hasUnread?: boolean;
}

/**
 * Five-slot mobile bottom bar with a gradient cyan/pink "+" upload button that
 * offsets upward. Visible below the `md` breakpoint.
 */
export function MobileBottomBar() {
  const pathname = usePathname();
  const me = useAuth((state) => state.me);
  const isLoggedIn = useAuth((state) => state.isLoggedIn);
  const threads = useMessagesStore((state) => state.threads);
  const { t } = useLanguage();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const unreadDmCount = threads.reduce((acc, thread) => acc + (thread.unreadCount || 0), 0);

  const tabs: TabItem[] = [
    { key: 'home', label: t('nav.home', 'Home'), icon: 'home', href: '/', match: (p) => p === '/' || p.startsWith('/following') || p.startsWith('/friends') },
    {
      key: 'discover',
      label: t('nav.discover', 'Discover'),
      icon: 'discover',
      href: '/explore',
      match: (p) =>
        p.startsWith('/explore') ||
        p.startsWith('/games') ||
        p.startsWith('/music') ||
        p.startsWith('/live') ||
        p.startsWith('/communities') ||
        p.startsWith('/community') ||
        p.startsWith('/bazaar') ||
        p.startsWith('/posts'),
    },
    {
      key: 'messages',
      label: t('nav.messages', 'Messages'),
      icon: 'messages',
      href: '/messages',
      match: (p) => p.startsWith('/messages'),
      hasUnread: mounted && isLoggedIn && unreadDmCount > 0,
    },
    {
      key: 'profile',
      label: t('nav.profile', 'Profile'),
      icon: 'profile',
      href: mounted && isLoggedIn && me ? `/profile/${me.username}` : '/login',
      match: (p) => p.startsWith('/profile') || p.startsWith('/@') || p === '/login',
      avatarUrl: mounted && isLoggedIn && me?.avatarUrl ? me.avatarUrl : undefined,
      avatarName: mounted && isLoggedIn && me ? me.displayName : undefined,
    },
  ];

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-50 flex h-[72px] items-stretch justify-around rounded-t-[24px] border-t border-line/70 bg-bg/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl shadow-[0_-10px_28px_rgba(0,0,0,0.42)] md:hidden"
    >
      {tabs.slice(0, 2).map((tab) => (
        <TabButton key={tab.key} tab={tab} active={tab.match(pathname)} />
      ))}

      <div className="relative flex w-[72px] items-start justify-center">
        <Link
          href="/upload"
          data-tour="mobile-upload"
          aria-label="Upload"
          className="absolute -top-5 flex h-[54px] w-[54px] items-center justify-center rounded-full bg-primary text-white shadow-glow-primary ring-4 ring-bg/95 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Icon name="plus" size="xl" />
        </Link>
      </div>

      {tabs.slice(2).map((tab) => (
        <TabButton key={tab.key} tab={tab} active={tab.match(pathname)} />
      ))}
    </nav>
  );
}

function TabButton({ tab, active }: { tab: TabItem; active: boolean }) {
  return (
    <Link
      href={tab.href}
      data-tour={`mobile-${tab.key}`}
      aria-label={tab.label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex flex-1 flex-col items-center justify-center gap-1 rounded-xl text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        active ? 'text-primary' : 'text-muted hover:text-fg',
      )}
    >
      <div
        className={cn(
          'relative flex h-8 w-12 items-center justify-center rounded-2xl transition-colors',
          active && 'bg-primary/15',
        )}
      >
        {tab.avatarUrl ? (
          <Avatar
            src={tab.avatarUrl}
            name={tab.avatarName || tab.label}
            size="xs"
            className={cn('h-6 w-6 ring-1', active ? 'ring-primary' : 'ring-line')}
          />
        ) : (
          <Icon name={tab.icon} size="lg" filled={active} />
        )}
        {tab.hasUnread && (
          <span className="absolute right-1.5 top-0.5 h-2 w-2 rounded-full bg-primary ring-2 ring-bg" />
        )}
      </div>
      <span className="leading-none">{tab.label}</span>
    </Link>
  );
}