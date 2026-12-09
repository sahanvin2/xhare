import type { Metadata } from 'next';

import { LegalPage, LegalSection, LegalSubSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Terms of Service' };

const TOC = [
  { id: 'welcome', label: 'Welcome to Xhare' },
  { id: 'eligibility', label: 'Eligibility and accounts' },
  { id: 'content', label: 'Your content and license' },
  { id: 'rules', label: 'Acceptable use' },
  { id: 'ip', label: 'Intellectual property' },
  { id: 'termination', label: 'Termination' },
  { id: 'disclaimers', label: 'Disclaimers and liability' },
  { id: 'governing', label: 'Governing law' },
  { id: 'contact', label: 'Contact' },
];

const VERSIONS = [
  { version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      summary="These Terms set out the rules for using Xhare: what you can do, what you cannot do, how your content is licensed, and what happens if you break the rules. By using Xhare you agree to these Terms."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="welcome" title="1. Welcome to Xhare">
        <p>
          Xhare (&quot;we,&quot; &quot;us,&quot; or &quot;our&quot;) operates a short- and long-form video
          platform available at xhare.cc. These Terms of Service (&quot;Terms&quot;) govern your access to
          and use of Xhare, including all features, tools, and services made available through the platform.
        </p>
        <p>
          By creating an account or otherwise using the service, you agree to these Terms and to our Privacy
          Policy and Community Guidelines, which are incorporated by reference.
        </p>
      </LegalSection>

      <LegalSection id="eligibility" title="2. Eligibility and accounts">
        <LegalSubSection id="eligibility-age" title="2.1 Age requirements">
          <p>
            You must be at least 13 years old to use Xhare. Users between 13 and 17 are placed in a Teen
            experience with additional privacy defaults. If you are under 13, you may not create an account.
          </p>
        </LegalSubSection>
        <LegalSubSection id="eligibility-account" title="2.2 Account security">
          <p>
            You are responsible for safeguarding your account credentials and for all activity under your
            account. Notify us immediately if you believe your account has been compromised.
          </p>
        </LegalSubSection>
      </LegalSection>

      <LegalSection id="content" title="3. Your content and license">
        <p>
          You retain ownership of the content you upload (&quot;User Content&quot;). By posting User Content,
          you grant Xhare a worldwide, non-exclusive, royalty-free, sublicensable, and transferable license to
          host, store, reproduce, distribute, modify, adapt, and publicly display your content solely for the
          purpose of operating, promoting, and improving the service.
        </p>
        <p>
          You represent that you own or have all necessary rights to the content you upload, and that your
          content does not infringe the rights of any third party.
        </p>
      </LegalSection>

      <LegalSection id="rules" title="4. Acceptable use">
        <p>
          You agree to comply with our Community Guidelines, which detail prohibited and restricted content.
          Without limitation, you may not use Xhare to post content that is illegal, infringing, or that
          endangers minors.
        </p>
        <p>
          You may not attempt to interfere with the security or proper functioning of the service, scrape or
          harvest data at scale without permission, or impersonate others.
        </p>
      </LegalSection>

      <LegalSection id="ip" title="5. Intellectual property">
        <p>
          The Xhare name, logo, and all software and design elements are owned by Xhare or its licensors and
          are protected by intellectual property laws. Nothing in these Terms grants you any right to use our
          trademarks except as permitted by law.
        </p>
      </LegalSection>

      <LegalSection id="termination" title="6. Termination">
        <p>
          You may stop using Xhare and delete your account at any time. We may suspend or terminate your
          access if you violate these Terms or the Community Guidelines, or if we determine, in our reasonable
          judgment, that termination is necessary to protect our users or the platform.
        </p>
      </LegalSection>

      <LegalSection id="disclaimers" title="7. Disclaimers and liability">
        <p>
          Xhare is provided on an &quot;as is&quot; and &quot;as available&quot; basis without warranties of
          any kind, express or implied. To the maximum extent permitted by law, Xhare disclaims all liability
          for indirect, incidental, special, or consequential damages arising out of your use of the service.
        </p>
      </LegalSection>

      <LegalSection id="governing" title="8. Governing law">
        <p>
          These Terms are governed by the laws of the jurisdiction in which Xhare operates, without regard to
          conflict-of-laws principles. Any disputes will be resolved in the courts of that jurisdiction.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="9. Contact">
        <p>
          Questions about these Terms? Contact us at <a className="text-accent underline" href="/contact">legal@xhare.cc</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}