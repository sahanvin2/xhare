import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Law Enforcement' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'requests', label: 'How to submit requests' },
  { id: 'requirements', label: 'Legal requirements' },
  { id: 'emergency', label: 'Emergency requests' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function LawEnforcementPage() {
  return (
    <LegalPage
      title="Law Enforcement"
      summary="This page explains how law enforcement and government authorities can request information from Xhare and the requirements that apply."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Xhare responds to valid legal process from law enforcement and government authorities in
          accordance with applicable law. We may disclose user information when required by a valid subpoena,
          court order, search warrant, or other legal process.
        </p>
      </LegalSection>

      <LegalSection id="requests" title="2. How to submit requests">
        <p>
          Requests should be submitted in writing to <a className="text-accent underline" href="mailto:legal@xhare.cc">legal@xhare.cc</a>{' '}
          and include the requesting authority, the legal basis, the specific information sought, and a
          return contact.
        </p>
      </LegalSection>

      <LegalSection id="requirements" title="3. Legal requirements">
        <p>
          We evaluate each request for legal sufficiency and scope. We notify users before disclosure unless we
          are prohibited from doing so by law or a court order, or where notification would jeopardize an
          ongoing investigation or the safety of others.
        </p>
      </LegalSection>

      <LegalSection id="emergency" title="4. Emergency requests">
        <p>
          For imminent threats to life or safety, authorities may submit an emergency disclosure request. We
          review these on an expedited basis, 24 hours a day, and may disclose limited information to prevent
          death or serious bodily harm.
        </p>
      </LegalSection>
    </LegalPage>
  );
}