'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useLanguage } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface MobileTopTabsProps {
  className?: string;
  variant?: 'overlay' | 'bar';
  activeFeedMode?: 'all' | 'videos' | 'articles';
}

/**
 * Borderless mobile top navigation shared across Following, All, Videos,
 * Posts, Community, and LIVE pages so users can move cleanly between sections.
 */
export function MobileTopTabs({ className, variant = 'overlay', activeFeedMode }: MobileTopTabsProps) {
  const pathname = usePathname() || '/';
  const { t } = useLanguage();
  const [urlFeedMode, setUrlFeedMode] = useState<'all' | 'videos' | 'articles'>('videos');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get('tab');
    if (q === 'all' || q === 'videos' || q === 'articles') {
      setUrlFeedMode(q);
    } else {
      setUrlFeedMode('videos');
    }
  }, [pathname]);

  const effectiveMode = activeFeedMode ?? urlFeedMode;

  const navItems: Array<{
    key: string;
    label: string;
    href: string;
    active: boolean;
    feedMode?: 'all' | 'videos';
  }> = [
    {
      key: 'following',
      label: t('nav.following', 'Following'),
      href: '/following',
      active: pathname.startsWith('/following'),
    },
    {
      key: 'all',
      label: 'All',
      href: '/?tab=all',
      active: pathname === '/' && effectiveMode === 'all',
      feedMode: 'all',
    },
    {
      key: 'videos',
      label: 'Videos',
      href: '/?tab=videos',
      active: (pathname === '/' && effectiveMode === 'videos') || pathname.startsWith('/live'),
      feedMode: 'videos',
    },
    {
      key: 'posts',
      label: 'Posts',
      href: '/posts',
      active: pathname.startsWith('/posts') || (pathname === '/' && effectiveMode === 'articles'),
    },
    {
      key: 'community',
      label: 'Community',
      href: '/communities',
      active: pathname.startsWith('/communities') || pathname.startsWith('/community'),
    },
  ];

  return (
    <nav
      aria-label="Feed sections"
      className={cn(
        'flex items-center justify-center gap-4 overflow-x-auto no-scrollbar px-3 md:hidden',
        variant === 'bar'
          ? 'fixed inset-x-0 top-[68px] z-30 bg-bg/95 py-2 backdrop-blur-xl'
          : 'bg-gradient-to-b from-black/75 via-black/35 to-transparent py-2.5',
        className,
      )}
    >
      {navItems.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          onClick={() => {
            if (tab.feedMode && typeof window !== 'undefined') {
              setUrlFeedMode(tab.feedMode);
              window.dispatchEvent(new CustomEvent('xhare:feed-mode', { detail: tab.feedMode }));
            }
          }}
          className={cn(
            'shrink-0 whitespace-nowrap text-[13px] font-bold transition-colors pb-0.5 border-b-2',
            variant === 'bar'
              ? tab.active
                ? 'border-primary text-primary'
                : 'border-transparent text-muted hover:text-fg'
              : tab.active
                ? 'border-primary text-white'
                : 'border-transparent text-white/75 hover:text-white',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
