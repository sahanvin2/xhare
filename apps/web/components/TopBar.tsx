'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

import { Avatar, Button, Dropdown, Icon, IconButton, type DropdownItem } from '@xhare/ui';
import { RoleKey } from '@xhare/config';

import { Logo } from './Logo';
import { MobileSearchModal } from './MobileSearchModal';
import { useAuth, useTheme, useUI } from '@/lib/store';
import { getApiBase } from '@/lib/api-base';
import { useLanguage } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const ROUTE_TITLES: Array<{ match: (p: string) => boolean; title: string; subtitle?: string }> = [
  { match: (p) => p.startsWith('/studio'), title: 'Creator Studio', subtitle: 'Analytics, Content & Schedule Planner' },
  { match: (p) => p.startsWith('/explore'), title: 'Explore', subtitle: 'Categories, Trending Topics & Creators' },
  { match: (p) => p.startsWith('/watch'), title: 'Xhare Watch', subtitle: 'Theater Experience' },
  { match: (p) => p.startsWith('/upload'), title: 'Create & Upload', subtitle: 'Publish or schedule HD videos' },
  { match: (p) => p.startsWith('/admin'), title: 'Admin Console', subtitle: 'Platform Operations' },
  { match: (p) => p.startsWith('/settings'), title: 'Settings', subtitle: 'Account, Privacy & Preferences' },
  { match: (p) => p.startsWith('/live'), title: 'Xhare LIVE', subtitle: 'Live Broadcasts & Upcoming Streams' },
  { match: (p) => p.startsWith('/search'), title: 'Search', subtitle: 'Videos, Creators & Topics' },
  { match: (p) => p.startsWith('/wallet'), title: 'Wallet & Coins' },
  { match: (p) => p.startsWith('/messages'), title: 'Messages' },
  { match: (p) => p.startsWith('/inbox'), title: 'Notifications' },
];

export function TopBar() {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const collapsed = useUI((state) => state.isSidebarCollapsed);
  const hasUnreadNotifications = useUI((state) => state.hasUnreadNotifications);
  const [mounted, setMounted] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const isLoggedIn = useAuth((state) => state.isLoggedIn);
  const me = useAuth((state) => state.me);
  const accounts = useAuth((state) => state.accounts);
  const logout = useAuth((state) => state.logout);
  const switchAccount = useAuth((state) => state.switchAccount);

  const theme = useTheme((state) => state.theme);
  const toggleTheme = useTheme((state) => state.toggle);
  const { t } = useLanguage();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || !isLoggedIn || !me) return;
    let active = true;
    const token = useAuth.getState().accessToken;
    fetch(`${getApiBase()}/notifications?limit=15`, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        if (!active || !raw) return;
        const rows = (raw?.data?.items || raw?.items || []) as Array<{ read?: boolean }>;
        useUI.getState().setHasUnreadNotifications(rows.some((n) => !n.read));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mounted, isLoggedIn, me]);

  const otherAccounts = (accounts || []).filter((a) => a.id !== me?.id && a.username !== me?.username);
  const STAFF_ROLES = new Set<string>([
    RoleKey.SUPER_ADMIN,
    RoleKey.ADMIN,
    RoleKey.COMMUNITY_MODERATOR,
    RoleKey.SENIOR_MODERATOR,
    RoleKey.COPYRIGHT_AGENT,
    RoleKey.SUPPORT_AGENT,
    RoleKey.LIVE_MODERATOR,
  ]);
  const isAdmin =
    Boolean(me?.role && STAFF_ROLES.has(me.role)) || me?.username === 'sahan';

  const menuItems: DropdownItem[] = [
    ...(me
      ? [
          {
            key: 'user-header',
            label: (
              <div className="flex w-full items-center gap-2.5 min-w-0 py-0.5">
                <Avatar src={me.avatarUrl} name={me.displayName} size="xs" className="shrink-0" />
                <div className="flex flex-1 flex-col min-w-0 leading-tight">
                  <span className="font-bold text-fg truncate text-sm">{me.displayName}</span>
                  <span className="text-[11px] font-medium text-muted truncate">@{me.username}</span>
                </div>
              </div>
            ),
            onSelect: () => router.push(`/profile/${me.username}`),
          },
        ]
      : []),
    {
      key: 'profile',
      label: t('top.view-profile', 'View profile'),
      icon: 'profile',
      separatorBefore: true,
      onSelect: () => router.push(`/profile/${me?.username ?? 'sahan'}`),
    },
    ...(isAdmin
      ? [
          {
            key: 'admin',
            label: 'Admin Panel',
            icon: 'lock' as const,
            onSelect: () => router.push('/admin'),
          },
        ]
      : []),
    { key: 'studio', label: t('nav.studio', 'Studio'), icon: 'analytics', onSelect: () => router.push('/studio') },
    { key: 'wallet', label: t('top.wallet', 'Wallet'), icon: 'wallet', onSelect: () => router.push('/wallet') },
    { key: 'settings', label: t('top.settings', 'Settings'), icon: 'settings', onSelect: () => router.push('/settings') },
    ...(otherAccounts.length > 0
      ? [
          {
            key: 'switch-header',
            label: (
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted px-2 py-1 block">
                Switch Account
              </span>
            ),
            disabled: true,
            separatorBefore: true,
          },
          ...otherAccounts.slice(0, 3).map((acc) => ({
            key: `switch-${acc.id}`,
            label: (
              <div className="flex items-center gap-2 py-0.5">
                <Avatar src={acc.avatarUrl} name={acc.displayName} size="xs" />
                <div className="flex flex-col min-w-0">
                  <span className="truncate text-xs font-semibold text-fg">{acc.displayName}</span>
                  <span className="truncate text-[10px] text-muted">@{acc.username}</span>
                </div>
              </div>
            ),
            onSelect: () => {
              switchAccount(acc.id);
              router.refresh();
            },
          })),
        ]
      : []),
    {
      key: 'add-account',
      label: t('top.add-account', 'Add another account'),
      icon: 'plus',
      separatorBefore: otherAccounts.length === 0,
      onSelect: () => router.push('/login'),
    },
    { key: 'language', label: t('top.language', 'Language'), icon: 'language', onSelect: () => router.push('/settings/language') },
    {
      key: 'theme',
      label: theme === 'dark' ? 'Light mode' : 'Dark mode',
      icon: theme === 'dark' ? 'sun' : 'moon',
      onSelect: toggleTheme,
    },
    { key: 'help', label: t('top.help', 'Help'), icon: 'help', onSelect: () => router.push('/help') },
    {
      key: 'logout',
      label: t('top.logout', 'Log out'),
      icon: 'logout',
      danger: true,
      separatorBefore: true,
      onSelect: () => {
        logout();
        router.push('/login');
      },
    },
  ];

  const actionControls = !mounted ? (
    <div className="flex shrink-0 items-center gap-2">
      <div className="h-8 w-20 rounded-full bg-surface-2 animate-pulse" />
    </div>
  ) : isLoggedIn && me ? (
    <>
      {isAdmin && !pathname.startsWith('/admin') && (
        <Link href="/admin" className="hidden lg:inline-flex">
          <Button size="sm" variant="secondary" leftIcon="lock" className="rounded-full">
            Admin
          </Button>
        </Link>
      )}
      <Link href="/upload" className="hidden sm:block">
        <Button size="sm" leftIcon="plus" className="rounded-full">
          {t('top.upload', 'Upload')}
        </Button>
      </Link>
      <IconButton
        icon="messages"
        label="Messages"
        size="md"
        onClick={() => router.push('/messages')}
        className="text-fg hover:bg-surface-2"
      />
      <span className="relative">
        <IconButton
          icon="inbox"
          label="Notifications"
          size="md"
          onClick={() => router.push('/inbox')}
          className="text-fg hover:bg-surface-2"
        />
        {mounted && hasUnreadNotifications && (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />
        )}
      </span>
      <Dropdown
        label="Account menu"
        trigger={<Avatar src={me.avatarUrl} name={me.displayName} size="md" />}
        items={menuItems}
      />
    </>
  ) : (
    <div className="flex items-center gap-2">
      <Link href="/login">
        <Button size="sm" variant="primary" className="rounded-full">
          {t('top.login', 'Log in')}
        </Button>
      </Link>
      <Link href="/signup" className="hidden sm:inline-flex">
        <Button size="sm" variant="secondary" className="rounded-full">
          {t('top.signup', 'Sign up')}
        </Button>
      </Link>
    </div>
  );

  return (
    <>
      {/* Desktop: clean floating top-right utility capsule across all routes (no empty full-width navbar border strip) */}
      <div
        data-tour="top-actions"
        style={{ backgroundColor: 'var(--menu-bg)', borderColor: 'var(--menu-border)' }}
        className="fixed right-4 top-3.5 z-[110] hidden items-center gap-1.5 rounded-full border px-2.5 py-1.5 shadow-2xl md:flex"
      >
        {actionControls}
      </div>

      {/* Mobile: Comfortable safe-spaced borderless top bar with Logo, Get App & Search */}
      <header className="fixed inset-x-0 top-0 z-[110] flex min-h-[68px] items-end justify-between bg-bg/95 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 backdrop-blur-xl md:hidden">
        <Link href="/" aria-label="Xhare home" className="flex h-10 shrink-0 items-center">
          <Logo showIcon={true} size={27} />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/app"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-3 text-xs font-bold text-primary transition-colors hover:bg-primary/25 active:scale-95"
          >
            <Icon name="download" size={13} />
            <span>Get App</span>
          </Link>
          <button
            type="button"
            data-tour="mobile-search"
            onClick={() => setMobileSearchOpen(true)}
            aria-label="Search Xhare"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-fg hover:bg-surface-3 transition-colors active:scale-95"
          >
            <Icon name="search" size="md" />
          </button>
        </div>
      </header>

      {/* Full-screen Mobile Search Overlay */}
      <MobileSearchModal
        open={mobileSearchOpen}
        onClose={() => setMobileSearchOpen(false)}
      />
    </>
  );
}
