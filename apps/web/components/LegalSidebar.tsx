'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { cn } from '@/lib/utils';

const LEGAL_LINKS = [
  { href: '/legal/terms', label: 'Terms of Service' },
  { href: '/legal/privacy', label: 'Privacy Policy' },
  { href: '/legal/community-guidelines', label: 'Community Guidelines' },
  { href: '/legal/dmca', label: 'DMCA Policy' },
  { href: '/legal/copyright', label: 'Copyright' },
  { href: '/legal/cookie-policy', label: 'Cookie Policy' },
  { href: '/legal/minor-safety', label: 'Minor Safety' },
  { href: '/legal/law-enforcement', label: 'Law Enforcement' },
  { href: '/legal/advertising-policy', label: 'Advertising Policy' },
  { href: '/legal/ip-policy', label: 'IP Policy' },
  { href: '/legal/ip-report', label: 'IP Report' },
  { href: '/legal/monetization-terms', label: 'Monetization Terms' },
  { href: '/legal/live-terms', label: 'Live Terms' },
  { href: '/legal/virtual-items', label: 'Virtual Items' },
  { href: '/legal/refund-policy', label: 'Refund Policy' },
  { href: '/legal/accessibility', label: 'Accessibility' },
  { href: '/legal/transparency', label: 'Transparency' },
];

/**
 * Left navigation for the legal center, highlighting the active document.
 */
export function LegalSidebar() {
  const pathname = usePathname();

  return (
    <nav aria-label="Legal documents" className="w-[220px] shrink-0">
      <div className="sticky top-[80px] flex flex-col gap-1">
        {LEGAL_LINKS.map((link) => {
          const active = pathname === link.href;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                active ? 'bg-primary/15 text-primary' : 'text-muted hover:bg-surface-2 hover:text-fg',
              )}
            >
              {link.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}