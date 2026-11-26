'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@xhare/ui';
import { cn } from '@/lib/utils';

interface SidebarGroup {
  heading: string;
  items: { href: string; label: string; icon: IconName; badge?: string }[];
}

const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    heading: 'Overview & Telemetry',
    items: [
      { href: '/admin', label: 'Platform Overview', icon: 'chartMixed' },
      { href: '/admin/discovery', label: 'Discovery Engine', icon: 'sparkles', badge: 'ENGINE' },
      { href: '/admin/visitors', label: 'Live Visitors', icon: 'radar', badge: 'LIVE' },
      { href: '/admin/analytics', label: 'Traffic & Analytics', icon: 'chartLine' },
    ],
  },
  {
    heading: 'Content & Monetization',
    items: [
      { href: '/admin/videos', label: 'Videos & Uploaders', icon: 'videoFile' },
      { href: '/admin/ads', label: 'Ads & SmartLinks', icon: 'sparkles', badge: 'AD TECH' },
      { href: '/admin/finance', label: 'Revenue & Invoices', icon: 'invoice' },
      { href: '/admin/live', label: 'Live Monitor', icon: 'live' },
    ],
  },
  {
    heading: 'Operations & Governance',
    items: [
      { href: '/admin/users', label: 'Users & Officers', icon: 'userGear' },
      { href: '/admin/communities', label: 'Community Approvals', icon: 'communities' },
      { href: '/admin/reports', label: 'Reports & Abuse', icon: 'flag' },
      { href: '/admin/appeals', label: 'Appeals & Disputes', icon: 'shield' },
      { href: '/admin/dmca', label: 'DMCA Claims', icon: 'lock' },
      { href: '/admin/announcements', label: 'Broadcasts & Emails', icon: 'megaphone' },
      { href: '/admin/audit-logs', label: 'Security Audit Logs', icon: 'check' },
      { href: '/admin/sounds', label: 'Sounds', icon: 'music' },
      { href: '/admin/hashtags', label: 'Hashtags', icon: 'link' },
      { href: '/admin/flags', label: 'Feature Flags', icon: 'settings' },
      { href: '/admin/geo', label: 'Geo & Safety', icon: 'globe' },
      { href: '/admin/health', label: 'System Health', icon: 'analytics' },
      { href: '/admin/transparency', label: 'Transparency', icon: 'info' },
    ],
  },
];

/**
 * Grouped enterprise navigation rail for Xhare Admin & Trust/Safety Officers.
 */
export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <nav aria-label="Admin" className="w-[228px] shrink-0">
      <div className="sticky top-5 max-h-[calc(100dvh-40px)] space-y-5 overflow-y-auto pr-1 no-scrollbar">
        {SIDEBAR_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-muted">
              {group.heading}
            </p>
            <div className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const active =
                  item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                      active
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-muted hover:bg-surface-2 hover:text-fg',
                    )}
                  >
                    <Icon name={item.icon} size="sm" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.badge && (
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider',
                          active ? 'bg-white/20 text-white' : 'bg-emerald-500/15 text-emerald-400',
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}
