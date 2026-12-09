import type { Metadata } from 'next';

import { CounterNoticeForm, TakedownNoticeForm } from '@/components/DmcaForms';
import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Copyright' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'takedown', label: 'Takedown notice' },
  { id: 'counter', label: 'Counter-notice' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function CopyrightPage() {
  return (
    <LegalPage
      title="Copyright"
      summary="Use the forms below to submit a DMCA takedown notice or a counter-notice. Your submission must include all statutory fields and is validated before it can be sent."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          If you believe content on Xhare infringes your copyright, you may submit a takedown notice. If your
          content was removed and you believe it was a mistake, you may submit a counter-notice. See our DMCA
          Policy for full details.
        </p>
      </LegalSection>

      <LegalSection id="takedown" title="2. Takedown notice">
        <TakedownNoticeForm />
      </LegalSection>

      <LegalSection id="counter" title="3. Counter-notice">
        <CounterNoticeForm />
      </LegalSection>
    </LegalPage>
  );
}