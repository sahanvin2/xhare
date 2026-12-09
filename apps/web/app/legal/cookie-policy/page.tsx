import type { Metadata } from 'next';

import { LegalPage, LegalSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Cookie Policy' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'what', label: 'What are cookies' },
  { id: 'types', label: 'Types we use' },
  { id: 'choices', label: 'Your choices' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function CookiePolicyPage() {
  return (
    <LegalPage
      title="Cookie Policy"
      summary="This policy explains what cookies are, which ones we use on Xhare, and how you can control them."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Xhare uses cookies and similar technologies (collectively &quot;cookies&quot;) to make the service
          work, to remember your preferences, to measure performance, and to support advertising where
          applicable.
        </p>
      </LegalSection>

      <LegalSection id="what" title="2. What are cookies">
        <p>
          Cookies are small text files stored on your device when you visit a website. They allow the site to
          recognize your browser and remember information over time.
        </p>
      </LegalSection>

      <LegalSection id="types" title="3. Types we use">
        <p>
          <span className="font-semibold text-fg">Strictly necessary:</span> required for core functionality,
          such as keeping you signed in. <span className="font-semibold text-fg">Preferences:</span> remember
          settings such as your theme and language. <span className="font-semibold text-fg">Analytics:</span>{' '}
          help us understand how the service is used. <span className="font-semibold text-fg">Advertising:</span>{' '}
          used to measure and improve advertising where you have not opted out.
        </p>
      </LegalSection>

      <LegalSection id="choices" title="4. Your choices">
        <p>
          Most browsers allow you to block or delete cookies. You can also manage your advertising preferences
          in your account settings. Note that disabling certain cookies may affect functionality.
        </p>
      </LegalSection>
    </LegalPage>
  );
}