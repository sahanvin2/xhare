import type { Metadata } from 'next';
import Link from 'next/link';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'IP Policy' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'copyright', label: 'Copyright' },
  { id: 'trademark', label: 'Trademark' },
  { id: 'report', label: 'Reporting infringement' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function IpPolicyPage() {
  return (
    <LegalPage
      title="Intellectual Property Policy"
      summary="Xhare respects intellectual property rights. This policy explains how we handle copyright and trademark claims and how you can report infringement."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          You must have the rights to everything you post on Xhare. We respond to valid intellectual property
          claims and may remove content or terminate accounts of repeat infringers.
        </p>
      </LegalSection>

      <LegalSection id="copyright" title="2. Copyright">
        <p>
          Copyright claims are handled under our DMCA Policy. You can file a takedown notice on our{' '}
          <Link href="/legal/copyright" className="text-accent underline">Copyright page</Link>.
        </p>
      </LegalSection>

      <LegalSection id="trademark" title="3. Trademark">
        <p>
          Using another party&apos;s trademark in a way that confuses consumers about the source of goods or
          services is prohibited. You may report trademark infringement through our{' '}
          <Link href="/legal/ip-report" className="text-accent underline">IP report form</Link>.
        </p>
      </LegalSection>

      <LegalSection id="report" title="4. Reporting infringement">
        <p>
          To report infringement, use the appropriate form and provide enough detail for us to evaluate the
          claim. Submitting a false report may expose you to liability.
        </p>
      </LegalSection>
    </LegalPage>
  );
}