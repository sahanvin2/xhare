import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Refund Policy' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'coins', label: 'Coin purchases' },
  { id: 'how', label: 'How to request a refund' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function RefundPolicyPage() {
  return (
    <LegalPage
      title="Refund Policy"
      summary="This policy explains when you may be eligible for a refund of coin purchases and how to request one."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Virtual item purchases, including Coins, are generally final. Refunds are provided only where
          required by law or where a purchase was made in error or as the result of a technical failure.
        </p>
      </LegalSection>

      <LegalSection id="coins" title="2. Coin purchases">
        <p>
          If a coin purchase was not delivered, was charged incorrectly, or was made without authorization, you
          may be eligible for a refund or credit. Refunds are issued to the original payment method where
          possible.
        </p>
      </LegalSection>

      <LegalSection id="how" title="3. How to request a refund">
        <p>
          Contact support through the Help Center within 30 days of the purchase. Include your receipt, the
          date, and a description of the issue. We review requests on a case-by-case basis.
        </p>
      </LegalSection>
    </LegalPage>
  );
}