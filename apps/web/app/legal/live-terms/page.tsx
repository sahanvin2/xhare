import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Live Terms' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'conduct', label: 'Streamer conduct' },
  { id: 'moderation', label: 'Moderation' },
  { id: 'gifts', label: 'Gifts during live' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function LiveTermsPage() {
  return (
    <LegalPage
      title="Live Terms"
      summary="These terms apply when you broadcast or watch live streams on Xhare, including conduct rules and moderation."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Live streaming is subject to the Community Guidelines and these Live Terms. By going live, you agree
          to broadcast responsibly and to comply with our rules in real time.
        </p>
      </LegalSection>

      <LegalSection id="conduct" title="2. Streamer conduct">
        <p>
          You may not stream prohibited content, stream while driving or in dangerous situations, or broadcast
          from private spaces without consent. Violations may result in immediate stream termination and
          account action.
        </p>
      </LegalSection>

      <LegalSection id="moderation" title="3. Moderation">
        <p>
          We may monitor live streams and apply automated or human moderation, including muting, removing, or
          ending streams that violate our policies. Hosts and appointed moderators may mute or remove viewers.
        </p>
      </LegalSection>

      <LegalSection id="gifts" title="4. Gifts during live">
        <p>
          Virtual gifts sent during live streams are governed by our Virtual Items policy. Gifts are
          non-refundable except as required by law.
        </p>
      </LegalSection>
    </LegalPage>
  );
}