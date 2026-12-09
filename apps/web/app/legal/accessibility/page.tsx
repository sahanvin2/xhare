import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Accessibility' };

const TOC = [
  { id: 'commitment', label: 'Our commitment' },
  { id: 'efforts', label: 'Accessibility efforts' },
  { id: 'feedback', label: 'Feedback and support' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function AccessibilityPage() {
  return (
    <LegalPage
      title="Accessibility"
      summary="Xhare is committed to making our platform accessible to everyone, including people with disabilities."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="commitment" title="1. Our commitment">
        <p>
          We strive to design Xhare to be perceivable, operable, understandable, and robust, consistent with
          the Web Content Accessibility Guidelines (WCAG).
        </p>
      </LegalSection>

      <LegalSection id="efforts" title="2. Accessibility efforts">
        <p>
          We support keyboard navigation, screen-reader labels on icon controls, captions on video content,
          and respect user preferences such as reduced motion. We continuously test and improve accessibility.
        </p>
      </LegalSection>

      <LegalSection id="feedback" title="3. Feedback and support">
        <p>
          If you encounter an accessibility barrier, please contact us at{' '}
          <a className="text-accent underline" href="mailto:accessibility@xhare.cc">accessibility@xhare.cc</a>.
          We will work with you to provide the information or feature you need.
        </p>
      </LegalSection>
    </LegalPage>
  );
}