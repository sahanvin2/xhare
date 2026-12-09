import type { Metadata } from 'next';

import { LegalPage, LegalSection, LegalSubSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Privacy Policy' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'collect', label: 'Information we collect' },
  { id: 'use', label: 'How we use information' },
  { id: 'share', label: 'How we share information' },
  { id: 'retention', label: 'Data retention' },
  { id: 'rights', label: 'Your rights and choices' },
  { id: 'minors', label: 'Children and minors' },
  { id: 'contact', label: 'Contact us' },
];

const VERSIONS = [{ version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' }];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      summary="This policy explains what information we collect, why we collect it, how we use and share it, and the choices you have. We collect information to provide, personalize, and secure Xhare."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Xhare (&quot;we,&quot; &quot;us&quot;) provides a video platform. This Privacy Policy describes our
          practices regarding the collection, use, and disclosure of information when you use our service.
        </p>
      </LegalSection>

      <LegalSection id="collect" title="2. Information we collect">
        <LegalSubSection id="collect-account" title="2.1 Information you provide">
          <p>
            Account information such as your email, username, display name, and date of birth. Content you
            create, including videos, captions, comments, and messages. Information you submit when contacting
            support or filing reports.
          </p>
        </LegalSubSection>
        <LegalSubSection id="collect-auto" title="2.2 Information collected automatically">
          <p>
            Device and usage information, including IP address, browser type, approximate location, and
            interaction data such as videos watched, likes, follows, and search queries. We use cookies and
            similar technologies as described in our Cookie Policy.
          </p>
        </LegalSubSection>
      </LegalSection>

      <LegalSection id="use" title="3. How we use information">
        <p>
          We use information to provide and personalize the service, recommend content, operate our advertising
          and monetization programs, keep the platform safe, and communicate with you about your account and
          the service.
        </p>
      </LegalSection>

      <LegalSection id="share" title="4. How we share information">
        <p>
          We share information with service providers who perform functions on our behalf, with other users as
          directed by your privacy settings, with law enforcement where required by law, and in connection with
          a merger or sale. We do not sell your personal information.
        </p>
      </LegalSection>

      <LegalSection id="retention" title="5. Data retention">
        <p>
          We retain information for as long as necessary to provide the service and fulfill the purposes
          described in this policy, unless a longer retention period is required by law.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="6. Your rights and choices">
        <p>
          Depending on your location, you may have the right to access, correct, delete, or export your data,
          and to object to or restrict certain processing. You can exercise many of these controls in your
          account settings or by contacting us.
        </p>
      </LegalSection>

      <LegalSection id="minors" title="7. Children and minors">
        <p>
          Xhare is not directed to children under 13. We apply additional protections to users under 18,
          including restricted advertising and stricter default privacy. See our Minor Safety policy for more
          information.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="8. Contact us">
        <p>
          For privacy questions, contact <a className="text-accent underline" href="/contact">privacy@xhare.cc</a>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}