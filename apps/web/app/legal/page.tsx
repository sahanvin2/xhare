import type { Metadata } from 'next';
import Link from 'next/link';

import { Icon } from '@xhare/ui';

export const metadata: Metadata = { title: 'Legal' };

const DOCUMENTS = [
  { href: '/legal/terms', label: 'Terms of Service', description: 'The rules for using Xhare.' },
  { href: '/legal/privacy', label: 'Privacy Policy', description: 'How we collect and use your data.' },
  { href: '/legal/community-guidelines', label: 'Community Guidelines', description: 'What is and is not allowed.' },
  { href: '/legal/dmca', label: 'DMCA Policy', description: 'Copyright takedown procedures.' },
  { href: '/legal/copyright', label: 'Copyright', description: 'File a takedown or counter-notice.' },
  { href: '/legal/cookie-policy', label: 'Cookie Policy', description: 'How we use cookies.' },
  { href: '/legal/minor-safety', label: 'Minor Safety', description: 'Our commitments to minors.' },
  { href: '/legal/law-enforcement', label: 'Law Enforcement', description: 'Requests from authorities.' },
  { href: '/legal/advertising-policy', label: 'Advertising Policy', description: 'Rules for advertisers.' },
  { href: '/legal/ip-policy', label: 'IP Policy', description: 'Intellectual property rules.' },
  { href: '/legal/ip-report', label: 'IP Report', description: 'Report trademark infringement.' },
  { href: '/legal/monetization-terms', label: 'Monetization Terms', description: 'Creator earning rules.' },
  { href: '/legal/live-terms', label: 'Live Terms', description: 'Rules for live streaming.' },
  { href: '/legal/virtual-items', label: 'Virtual Items', description: 'Coins and gifts.' },
  { href: '/legal/refund-policy', label: 'Refund Policy', description: 'How refunds work.' },
  { href: '/legal/accessibility', label: 'Accessibility', description: 'Our accessibility commitments.' },
  { href: '/legal/transparency', label: 'Transparency', description: 'Our transparency reporting.' },
];

/**
 * Legal center index: a directory of every legal document.
 */
export default function LegalIndexPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-0">
      <h1 className="text-3xl font-bold text-fg">Legal center</h1>
      <p className="mt-2 text-sm text-muted">
        Everything you need to know about using Xhare, our policies, and your rights.
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {DOCUMENTS.map((document) => (
          <Link
            key={document.href}
            href={document.href}
            className="flex items-start gap-3 rounded-lg border border-line bg-surface-1 p-4 transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name="info" size="md" className="mt-0.5 shrink-0 text-accent" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-fg">{document.label}</span>
              <span className="mt-0.5 block text-xs text-muted">{document.description}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}