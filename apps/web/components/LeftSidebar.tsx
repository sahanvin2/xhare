'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import { Avatar, HashtagChip, Icon, IconButton, type IconName } from '@xhare/ui';

import { Logo } from './Logo';
import { SideSearchDrawer } from './SideSearchDrawer';
import { getApiBase } from '@/lib/api-base';
import { useLanguage } from '@/lib/i18n';
import { io, type Socket } from 'socket.io-client';
import { useAuth, useMessagesStore, useUI } from '@/lib/store';
import { cn } from '@/lib/utils';

const NAV_ITEMS: ReadonlyArray<{ key: string; label: string; icon: IconName; href: string }> = [
  { key: 'for-you', label: 'For You', icon: 'home', href: '/' },
  { key: 'discover', label: 'Discover', icon: 'explore', href: '/explore' },
  { key: 'games', label: 'Games', icon: 'gamepad', href: '/games' },
  { key: 'music', label: 'Music', icon: 'headphones', href: '/music' },
  { key: 'live', label: 'Live', icon: 'live', href: '/live' },
  { key: 'following', label: 'Following', icon: 'following', href: '/following' },
  { key: 'friends', label: 'Friends', icon: 'friends', href: '/friends' },
  { key: 'posts', label: 'Posts', icon: 'posts', href: '/posts' },
  { key: 'communities', label: 'Communities', icon: 'communities', href: '/communities' },
  { key: 'profile', label: 'Profile', icon: 'profile', href: '/profile' },
  { key: 'messages', label: 'Messages', icon: 'messages', href: '/messages' },
];

const FOOTER_LINKS: ReadonlyArray<{ label: string; href: string }> = [
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
  { label: 'Help', href: '/help' },
  { label: 'Safety', href: '/legal/community-guidelines' },
  { label: 'Terms', href: '/legal/terms' },
  { label: 'Privacy', href: '/legal/privacy' },
  { label: 'DMCA', href: '/dmca' },
];

/**
 * Full-height TikTok-inspired left sidebar (`100dvh`):
 * hosts the Xhare logo + collapse toggle, integrated Search bar (freeing full
 * vertical video height on the canvas), primary navigation, creators, and wallet.
 */
export function LeftSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const collapsed = useUI((state) => state.isSidebarCollapsed);
  const setSidebarCollapsed = useUI((state) => state.setSidebarCollapsed);
  const me = useAuth((state) => state.me);
  const isLoggedIn = useAuth((state) => state.isLoggedIn);
  const accessToken = useAuth((state) => state.accessToken);
  const threads = useMessagesStore((state) => state.threads);
  const syncConversations = useMessagesStore((state) => state.syncConversations);
  const applyIncomingMessage = useMessagesStore((state) => state.applyIncomingMessage);
  const applyReadUpdate = useMessagesStore((state) => state.applyReadUpdate);
  const unreadDmCount = threads.reduce((acc, t) => acc + (t.unreadCount || 0), 0);
  const { t } = useLanguage();
  const [mounted, setMounted] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [trendingTags, setTrendingTags] = useState<Array<{ id: string; name: string; slug: string }>>([]);

  useEffect(() => {
    setMounted(true);
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`${getApiBase()}/hashtags/trending?limit=6`)
      .then((res) => (res.ok ? res.json() : null))
      .then((raw) => {
        if (!active || !raw) return;
        const rows = (Array.isArray(raw) ? raw : raw?.data || []) as Array<{
          id?: string;
          name?: string;
          slug?: string;
        }>;
        setTrendingTags(
          rows
            .filter((r) => r?.name)
            .slice(0, 6)
            .map((r, i) => ({
              id: r.id || `tag-${i}`,
              name: String(r.name),
              slug: String(r.slug || r.name).toLowerCase(),
            })),
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Live global DM unread badge sync when user is outside /messages (syncs Mobile <-> Web reads too!)
  useEffect(() => {
    if (!mounted || !isLoggedIn || pathname.startsWith('/messages')) return;
    let cancelled = false;
    let sock: Socket | null = null;
    void syncConversations({ accessToken, myUserId: me?.id });
    void (async () => {
      const token = accessToken || (await useAuth.getState().ensureAccessToken());
      if (!token || cancelled) return;
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://xhare.cc';
      sock = io(`${origin}/messages`, {
        transports: ['websocket', 'polling'],
        auth: { token },
        reconnection: true,
        reconnectionDelay: 2500,
      });
      sock.on('message:new', (raw: any) => {
        applyIncomingMessage(raw, null, me?.id);
      });
      sock.on('read:update', (payload: { conversationId?: string; userId?: string }) => {
        if (payload?.conversationId && payload?.userId) {
          applyReadUpdate(payload.conversationId, payload.userId, me?.id);
        }
      });
    })();
    return () => {
      cancelled = true;
      sock?.disconnect();
    };
  }, [mounted, isLoggedIn, pathname, accessToken, me?.id, syncConversations, applyIncomingMessage, applyReadUpdate]);

  const isActive = (href: string): boolean => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  return (
    <>
    <aside
      className={cn(
        'fixed left-0 top-0 bottom-0 z-40 hidden h-[100dvh] flex-col border-r border-line bg-bg transition-[width] duration-200 md:flex',
        collapsed ? 'w-[76px] px-2 py-3' : 'w-[240px] px-3 py-3',
      )}
    >
      {/* Top Brand Header + Collapse Rail Toggle */}
      <div
        className={cn(
          'mb-3 flex shrink-0 items-center',
          collapsed ? 'flex-col gap-2 justify-center' : 'justify-between px-1',
        )}
      >
        <Link href="/" aria-label="Xhare home" className="flex shrink-0 items-center">
          <Logo showIcon={true} wordmark={!collapsed} size={28} />
        </Link>
        <IconButton
          icon="grid"
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          size="sm"
          onClick={() => setSidebarCollapsed(!collapsed)}
          className="text-muted hover:text-fg"
        />
      </div>

      {/* Integrated Side Search Toggle (Opens Slide-Out Search & Friends Drawer) */}
      <div className="mb-3 shrink-0 px-0.5" data-tour="search">
        {collapsed ? (
          <button
            type="button"
            title="Search Xhare"
            aria-label="Search"
            onClick={() => setSearchOpen((prev) => !prev)}
            className={cn(
              'mx-auto flex h-10 w-10 items-center justify-center rounded-full transition-colors',
              searchOpen
                ? 'bg-primary text-white shadow-md'
                : 'bg-surface-2 text-muted hover:bg-surface-3 hover:text-fg',
            )}
          >
            <Icon name="search" size="md" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            className={cn(
              'flex h-10 w-full items-center gap-2.5 rounded-full border px-3.5 text-left text-xs font-medium transition-all',
              searchOpen
                ? 'border-primary/60 bg-primary/10 text-fg ring-2 ring-primary/20'
                : 'border-line bg-surface-2 text-muted hover:border-fg/25 hover:text-fg',
            )}
          >
            <Icon name="search" size="sm" className={searchOpen ? 'text-primary' : 'text-muted'} />
            <span className="flex-1 truncate">Search creators, posts...</span>
          </button>
        )}
      </div>

      {/* Scrollable interior container keeping footer pinned cleanly inside screen bounds */}
      <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar pr-0.5">
        <nav className="flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const itemHref =
              item.key === 'profile'
                ? mounted && isLoggedIn && me
                  ? `/profile/${me.username}`
                  : '/login'
                : item.href;

            return (
              <Link
                key={item.key}
                href={itemHref}
                data-tour={`nav-${item.key}`}
                title={collapsed ? t(`nav.${item.key}`, item.label) : undefined}
                aria-label={t(`nav.${item.key}`, item.label)}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-1.5 text-[15px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                  isActive(itemHref)
                    ? 'text-primary font-bold bg-primary/10'
                    : item.key === 'messages'
                      ? 'text-fg font-semibold hover:bg-surface-2'
                      : 'text-fg hover:bg-surface-2',
                  collapsed && 'justify-center px-0',
                )}
              >
                <div className="relative flex items-center justify-center">
                  {item.key === 'profile' && mounted && isLoggedIn && me?.avatarUrl ? (
                    <Avatar
                      src={me.avatarUrl}
                      name={me.displayName}
                      size="xs"
                      className="h-6 w-6 ring-1 ring-line"
                    />
                  ) : (
                    <Icon name={item.icon} size="lg" />
                  )}
                  {item.key === 'messages' && mounted && isLoggedIn && unreadDmCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
                    </span>
                  )}
                </div>
                {!collapsed && (
                  <div className="flex flex-1 items-center justify-between">
                    <span>{t(`nav.${item.key}`, item.label)}</span>
                  </div>
                )}
              </Link>
            );
          })}
        </nav>

        {!collapsed && trendingTags.length > 0 && (
          <div className="mt-3 border-t border-line pt-2.5">
            <span className="block px-2.5 text-xs font-semibold uppercase tracking-wide text-muted">
              {t('nav.discover', 'Discover')}
            </span>
            <div className="flex flex-wrap gap-1.5 px-2.5 py-2">
              {trendingTags.map((tag) => (
                <HashtagChip
                  key={tag.id}
                  tag={tag.name}
                  size="sm"
                  onClick={() => router.push(`/tag/${tag.slug}`)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Wallet & Legal Footer */}
      {!collapsed && (
        <div className="mt-2 shrink-0 space-y-2.5 border-t border-line px-1.5 pt-2.5">
          <div className="flex gap-1.5">
            <Link
              href="/wallet"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-3"
            >
              <Icon name="coins" size="sm" className="text-amber-400" />
              {t('nav.get-coins', 'Get Coins')}
            </Link>
            <Link
              href="/studio"
              data-tour="studio"
              className="flex items-center justify-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-3"
            >
              <Icon name="analytics" size="sm" className="text-accent" />
              {t('nav.studio', 'Studio')}
            </Link>
          </div>
          <div className="px-1">
            <div className="flex flex-wrap gap-x-2.5 gap-y-1">
              {FOOTER_LINKS.map((link) => (
                <Link key={link.label} href={link.href} className="text-[11px] text-muted hover:underline">
                  {link.label}
                </Link>
              ))}
            </div>
            <p className="mt-1 text-[11px] leading-snug text-muted">
              © 2026 Xhare Labs · xhare.cc ·{' '}
              <a
                href="https://www.flaticon.com/uicons"
                target="_blank"
                rel="noreferrer noopener"
                className="hover:text-fg hover:underline"
              >
                Icons by Flaticon
              </a>
            </p>
          </div>
        </div>
      )}
    </aside>

    <SideSearchDrawer
      open={searchOpen}
      onClose={() => setSearchOpen(false)}
      sidebarCollapsed={collapsed}
    />
    </>
  );
}
