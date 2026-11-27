'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Icon, type IconName } from '@xhare/ui';

import { useLanguage } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const NAV_ITEMS: { href: string; key: string; fallback: string; icon: IconName }[] = [
  { href: '/settings/account', key: 'settings.account', fallback: 'Account', icon: 'profile' },
  { href: '/settings/activity', key: 'settings.activity', fallback: 'Activity & Reports', icon: 'history' },
  { href: '/settings/privacy', key: 'settings.privacy', fallback: 'Privacy', icon: 'lock' },
  { href: '/settings/security', key: 'settings.security', fallback: 'Security', icon: 'shield' },
  { href: '/settings/notifications', key: 'settings.notifications', fallback: 'Notifications', icon: 'notifications' },
  { href: '/settings/content', key: 'settings.content', fallback: 'Content preferences', icon: 'settings' },
  { href: '/settings/language', key: 'settings.language', fallback: 'Language', icon: 'language' },
  { href: '/settings/linked', key: 'settings.linked', fallback: 'Linked accounts', icon: 'link' },
  { href: '/settings/data', key: 'settings.data', fallback: 'Your data', icon: 'download' },
  { href: '/settings/delete', key: 'settings.delete', fallback: 'Delete account', icon: 'trash' },
];

/**
 * Left / Mobile navigation rail for the settings area.
 */
export function SettingsSidebar({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  const { t } = useLanguage();

  if (mobile) {
    return (
      <nav aria-label="Settings mobile" className="mb-4 flex gap-1.5 overflow-x-auto no-scrollbar pb-1 md:hidden">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all',
                active
                  ? 'border-primary bg-primary text-white shadow-sm'
                  : 'border-line bg-surface-1 text-muted hover:text-fg',
              )}
            >
              <Icon name={item.icon} size="sm" />
              {t(item.key, item.fallback)}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label="Settings" className="w-[200px] shrink-0">
      <div className="sticky top-[80px] flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                active ? 'bg-primary/15 text-primary shadow-sm font-bold' : 'text-muted hover:bg-surface-2 hover:text-fg',
              )}
            >
              <Icon name={item.icon} size="md" />
              {t(item.key, item.fallback)}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
