import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Advertising Policy' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'disclosure', label: 'Disclosure requirements' },
  { id: 'prohibited', label: 'Prohibited advertising' },
  { id: 'minors', label: 'Advertising to minors' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function AdvertisingPolicyPage() {
  return (
    <LegalPage
      title="Advertising Policy"
      summary="This policy sets out the rules for advertising and branded content on Xhare, including disclosure requirements and prohibited categories."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Advertisers and creators must comply with all applicable advertising laws and with this policy.
          Paid or otherwise sponsored content must be clearly identified as such.
        </p>
      </LegalSection>

      <LegalSection id="disclosure" title="2. Disclosure requirements">
        <p>
          Creators posting branded content must enable the &quot;Branded content&quot; disclosure so viewers
          can clearly see that the content is a paid or sponsored promotion. Native advertising must not be
          disguised as editorial content.
        </p>
      </LegalSection>

      <LegalSection id="prohibited" title="3. Prohibited advertising">
        <p>
          Advertising for illegal products, counterfeit goods, or deceptive offers is prohibited. Advertising
          for regulated categories such as alcohol, gambling, and financial products must comply with local
          law and our age restrictions.
        </p>
      </LegalSection>

      <LegalSection id="minors" title="4. Advertising to minors">
        <p>
          We do not serve personalized advertising to users we know to be under 18. Advertising directed to
          minors is restricted in accordance with applicable law.
        </p>
      </LegalSection>
    </LegalPage>
  );
}