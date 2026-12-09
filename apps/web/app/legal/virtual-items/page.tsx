import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Virtual Items' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'coins', label: 'Coins' },
  { id: 'gifts', label: 'Gifts' },
  { id: 'no-value', label: 'No monetary value' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function VirtualItemsPage() {
  return (
    <LegalPage
      title="Virtual Items"
      summary="Coins and gifts are virtual items with no real-world monetary value. This policy explains how they work."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Xhare offers virtual items, including Coins and Gifts, for use within the service. Virtual items
          are licensed to you for personal, non-commercial use only.
        </p>
      </LegalSection>

      <LegalSection id="coins" title="2. Coins">
        <p>
          Coins may be purchased in packs and used to send Gifts or access virtual features. Coins have no
          cash value and cannot be redeemed for money except as required by law.
        </p>
      </LegalSection>

      <LegalSection id="gifts" title="3. Gifts">
        <p>
          Gifts may be sent to creators during live streams. Creators may earn a share of the value of received
          Gifts in accordance with the Monetization Terms.
        </p>
      </LegalSection>

      <LegalSection id="no-value" title="4. No monetary value">
        <p>
          Virtual items are not currency, are non-transferable outside the service, and expire or are removed
          if your account is terminated. Purchases are generally non-refundable, subject to our Refund Policy
          and applicable law.
        </p>
      </LegalSection>
    </LegalPage>
  );
}