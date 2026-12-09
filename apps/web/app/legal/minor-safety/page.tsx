import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Minor Safety' };

const TOC = [
  { id: 'commitment', label: 'Our commitment' },
  { id: 'protections', label: 'Protections for minors' },
  { id: 'parents', label: 'For parents and guardians' },
  { id: 'reporting', label: 'Reporting and response' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function MinorSafetyPage() {
  return (
    <LegalPage
      title="Minor Safety"
      summary="Xhare has zero tolerance for content that sexualizes, exploits, or endangers minors. This policy explains our protections for younger users and how we respond to safety concerns."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="commitment" title="1. Our commitment">
        <p>
          The safety of minors is our highest priority. We prohibit any sexualization or exploitation of
          minors, grooming, solicitation, and any content that depicts a minor in a sexualized context. Such
          content is removed immediately and, where required, reported to the National Center for Missing &amp;
          Exploited Children (NCMEC) or the relevant local authority.
        </p>
      </LegalSection>

      <LegalSection id="protections" title="2. Protections for minors">
        <p>
          Users under 18 receive enhanced protections: accounts default to restricted visibility, direct
          messages are limited, personalized advertising is disabled for known minors, and certain discovery
          surfaces are unavailable. Users under 13 are not permitted on Xhare.
        </p>
      </LegalSection>

      <LegalSection id="parents" title="3. For parents and guardians">
        <p>
          Parents and guardians can use in-app controls and device-level tools to manage a minor&apos;s
          experience. We encourage open conversations about online safety and provide resources in our Help
          Center.
        </p>
      </LegalSection>

      <LegalSection id="reporting" title="4. Reporting and response">
        <p>
          If you see content or behavior that endangers a minor, report it immediately using the in-app report
          flow. High-priority minor-safety reports are escalated for expedited review.
        </p>
      </LegalSection>
    </LegalPage>
  );
}