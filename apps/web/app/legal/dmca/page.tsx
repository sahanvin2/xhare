import type { Metadata } from 'next';

import { CounterNoticeForm, TakedownNoticeForm } from '@/components/DmcaForms';
import { LegalPage, LegalSection, LegalSubSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'DMCA Policy' };

const TOC = [
  { id: 'policy', label: 'Policy' },
  { id: 'takedown', label: 'File a takedown notice' },
  { id: 'counter', label: 'File a counter-notice' },
  { id: 'agent', label: 'Designated agent' },
  { id: 'repeat', label: 'Repeat infringers' },
  { id: 'misrepresentation', label: 'Misrepresentation (512(f))' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function DmcaPage() {
  return (
    <LegalPage
      title="DMCA Policy"
      summary="Xhare responds to copyright takedown notices under the Digital Millennium Copyright Act (DMCA). This page explains our policy, how to file a takedown notice or counter-notice, and our repeat-infringer policy."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="policy" title="1. Policy">
        <p>
          Xhare respects the intellectual property rights of others and expects its users to do the same. We
          will respond to valid notices of alleged copyright infringement that comply with the DMCA and remove
          or disable access to infringing material expeditiously.
        </p>
      </LegalSection>

      <LegalSection id="takedown" title="2. How to file a takedown notice">
        <p>
          To file a takedown notice, provide the following statutory information under 17 U.S.C. § 512(c)(3):
          identification of the copyrighted work, the infringing URL(s), your contact name, email, and address,
          a good-faith statement, an accuracy statement under penalty of perjury, and your signature.
        </p>
        <TakedownNoticeForm />
      </LegalSection>

      <LegalSection id="counter" title="3. How to file a counter-notice">
        <p>
          If your content was removed in error or as a result of misidentification, you may submit a
          counter-notice under 17 U.S.C. § 512(g)(3).
        </p>
        <CounterNoticeForm />
      </LegalSection>

      <LegalSection id="agent" title="4. Designated agent">
        <p>
          Notices may be sent to our designated copyright agent:
        </p>
        <div className="rounded-lg border border-line bg-surface-2 p-4 text-sm">
          <p className="font-semibold text-fg">Copyright Agent — Xhare, Inc.</p>
          <p className="text-muted">[ADDRESS PLACEHOLDER — TO BE COMPLETED]</p>
          <p className="text-muted">Email: <a className="text-accent underline" href="mailto:copyright@xhare.cc">copyright@xhare.cc</a></p>
        </div>
      </LegalSection>

      <LegalSection id="repeat" title="5. Repeat infringers">
        <p>
          In appropriate circumstances, Xhare will terminate the accounts of users who are repeat infringers.
          We maintain a policy of escalating action for repeat violations, up to and including permanent
          account termination.
        </p>
      </LegalSection>

      <LegalSection id="misrepresentation" title="6. Misrepresentation (17 U.S.C. § 512(f))">
        <p>
          Any person who knowingly materially misrepresents that material is infringing, or that material was
          removed or disabled by mistake or misidentification, may be liable for damages, including costs and
          attorneys&apos; fees, incurred by the alleged infringer, the copyright owner, or the copyright
          owner&apos;s licensee.
        </p>
      </LegalSection>
    </LegalPage>
  );
}