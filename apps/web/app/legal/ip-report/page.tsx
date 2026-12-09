import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';
import { TrademarkReportForm } from '@/components/TrademarkReportForm';

export const metadata: Metadata = { title: 'IP Report' };

const TOC = [{ id: 'form', label: 'Trademark report form' }];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function IpReportPage() {
  return (
    <LegalPage
      title="Report intellectual property infringement"
      summary="Use this form to report a suspected trademark or other intellectual property violation. Provide as much detail as possible so we can evaluate your claim."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="form" title="1. Trademark report form">
        <TrademarkReportForm />
      </LegalSection>
    </LegalPage>
  );
}