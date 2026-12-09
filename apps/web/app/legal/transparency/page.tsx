import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Transparency' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'reporting', label: 'Transparency reporting' },
  { id: 'requests', label: 'Government requests' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function TransparencyPage() {
  return (
    <LegalPage
      title="Transparency"
      summary="Xhare publishes periodic transparency reports describing moderation actions and government requests."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          We believe transparency builds trust. This page describes how we report on content moderation,
          account enforcement, and government requests for user information.
        </p>
      </LegalSection>

      <LegalSection id="reporting" title="2. Transparency reporting">
        <p>
          We publish periodic transparency reports summarizing the volume of content removed, accounts actioned,
          and appeals handled. Aggregate statistics are also available in the admin transparency dashboard.
        </p>
      </LegalSection>

      <LegalSection id="requests" title="3. Government requests">
        <p>
          We disclose the number of government and law enforcement requests we receive and how we respond, to
          the extent permitted by law. See our Law Enforcement page for submission requirements.
        </p>
      </LegalSection>
    </LegalPage>
  );
}