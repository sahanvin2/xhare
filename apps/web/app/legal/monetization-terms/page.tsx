import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Monetization Terms' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'eligibility', label: 'Eligibility' },
  { id: 'earnings', label: 'Earnings and payouts' },
  { id: 'compliance', label: 'Compliance' },
];

const VERSIONS = [
  { version: '1.1', date: '2026-11-27', notes: 'Clarified revenue shares, earned balances, and the LKR 3,000 payout minimum.' },
  { version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' },
];

export default function MonetizationTermsPage() {
  return (
    <LegalPage
      title="Monetization Terms"
      summary="These terms govern participation in Xhare's monetization programs, including eligibility, earnings, and payouts."
      lastUpdated="2026-11-27"
      version="1.1"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Xhare offers eligible creators the opportunity to earn revenue through gifts, ad-revenue sharing,
          and other programs. These Monetization Terms apply to your participation.
        </p>
      </LegalSection>

      <LegalSection id="eligibility" title="2. Eligibility">
        <p>
          To participate, you must meet minimum account, content, and follower thresholds, comply with our
          Community Guidelines and these Terms, and maintain a verified payout method.
        </p>
      </LegalSection>

      <LegalSection id="earnings" title="3. Earnings and payouts">
        <p>
          The standard revenue allocation is 60% to the creator and 40% to Xhare. Gift earnings round down
          to whole creator coins, with the remainder assigned to Xhare. Verified advertising earnings retain
          fractional coin amounts until a whole coin can be credited. Previously recorded transactions keep
          their original allocation.
        </p>
        <p>
          Payout requests require at least LKR 3,000 in withdrawable earnings, converted using the current
          configured settlement rate. Purchased coins and bonuses are excluded. Requests reserve the earned
          balance and remain pending for review and payment processing; submitting a request does not mean a
          bank transfer has completed. Payout requests are unavailable without a current settlement rate.
          Earnings may be withheld or reversed if they arise from fraudulent activity or invalid engagement.
        </p>
      </LegalSection>

      <LegalSection id="compliance" title="4. Compliance">
        <p>
          You are responsible for any taxes on your earnings and for complying with all applicable laws,
          including disclosure of branded content.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
