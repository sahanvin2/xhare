import type { Metadata } from 'next';

import { LegalPage, LegalSection, LegalSubSection } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Community Guidelines' };

const TOC = [
  { id: 'overview', label: 'Overview' },
  { id: 'prohibited', label: 'Prohibited content (Section 17.1)' },
  { id: 'restricted', label: 'Restricted content' },
  { id: 'ai', label: 'AI and synthetic media' },
  { id: 'minor-safety', label: 'Zero-tolerance minor safety' },
  { id: 'enforcement', label: 'Enforcement' },
  { id: 'appeals', label: 'Appeals' },
];

const VERSIONS = [
  { version: '1.0', date: '2026-10-31', notes: 'Published platform policy.' },
];

const PROHIBITED = [
  { name: 'Child sexual abuse material (CSAM) and sexualization of minors', detail: 'Any content depicting or sexualizing a minor, including nudity, suggestive imagery, or solicitation, is removed and reported to authorities.' },
  { name: 'Sexual exploitation and non-consensual intimate imagery (NCII)', detail: 'Intimate content shared without consent, revenge imagery, and deepfake intimate media are prohibited.' },
  { name: 'Violent extremism and terrorism', detail: 'Content that promotes, glorifies, or provides instruction for terrorism or violent extremism.' },
  { name: 'Incitement to violence and credible threats', detail: 'Direct threats of physical harm against individuals or groups.' },
  { name: 'Hate speech and hateful behavior', detail: 'Attacks on people based on race, ethnicity, religion, caste, sexual orientation, gender identity, disability, or national origin.' },
  { name: 'Harassment and bullying', detail: 'Targeted abuse, doxxing, and coordinated harassment.' },
  { name: 'Illegal activities and regulated goods', detail: 'Sales of drugs, weapons, counterfeit goods, or services that are illegal.' },
  { name: 'Suicide and self-harm', detail: 'Content that promotes, glorifies, or encourages suicide or self-harm.' },
  { name: 'Graphic violence and gore', detail: 'Gratuitous depictions of extreme violence, gore, or death.' },
  { name: 'Sexually explicit adult content', detail: 'Pornography and sexually explicit material are not permitted on Xhare.' },
  { name: 'Spam, fraud, and scams', detail: 'Misleading content, phishing, fake engagement, and financial exploitation.' },
  { name: 'Impersonation and deception', detail: 'Pretending to be another person, brand, or organization in a misleading way.' },
  { name: 'Dangerous acts and challenges', detail: 'Content that encourages dangerous activities likely to cause serious harm.' },
];

export default function CommunityGuidelinesPage() {
  return (
    <LegalPage
      title="Community Guidelines"
      summary="These Guidelines explain what is and is not allowed on Xhare. We prohibit certain categories of content outright (Section 17.1), restrict others, require labeling for realistic AI content, and take a zero-tolerance approach to minor safety."
      lastUpdated="2026-10-31"
      version="1.0"
      toc={TOC}
      versions={VERSIONS}
    >
      <LegalSection id="overview" title="1. Overview">
        <p>
          Our goal is to keep Xhare a safe, respectful, and creative place. These Guidelines apply to all
          content, including videos, comments, messages, live streams, sounds, and profile information. They
          also apply to off-platform behavior that poses a risk to the Xhare community.
        </p>
        <p>
          Violations may result in removal of content, reduced distribution, strikes, suspension, or permanent
          account bans, depending on severity and history.
        </p>
      </LegalSection>

      <LegalSection id="prohibited" title="2. Prohibited content (Section 17.1)">
        <p>
          The following categories are prohibited on Xhare. Content in these categories is removed and may
          lead to immediate account action.
        </p>
        <ul className="list-inside space-y-3">
          {PROHIBITED.map((item) => (
            <li key={item.name} className="text-sm text-muted">
              <span className="font-semibold text-fg">{item.name}.</span> {item.detail}
            </li>
          ))}
        </ul>
      </LegalSection>

      <LegalSection id="restricted" title="3. Restricted content">
        <p>
          Some content is allowed only with limitations, such as age-gating, reduced distribution, or removal
          from recommendation surfaces. Restricted content includes:
        </p>
        <LegalSubSection id="restricted-mature" title="3.1 Mature and sensitive content">
          <p>
            Content depicting mild violence, suggestive themes, or adult situations may be age-restricted to
            viewers 18 and older and excluded from recommendation.
          </p>
        </LegalSubSection>
        <LegalSubSection id="restricted-educational" title="3.2 Educational and documentary context">
          <p>
            Nudity or violence shown for clearly educational, documentary, or newsworthy purposes may be
            permitted with age restrictions, provided it is not gratuitous or exploitative.
          </p>
        </LegalSubSection>
        <LegalSubSection id="restricted-regulated" title="3.3 Regulated goods and gambling">
          <p>
            Content involving gambling, weapons, or other regulated activities may be restricted or require
            additional disclosures where permitted by law.
          </p>
        </LegalSubSection>
      </LegalSection>

      <LegalSection id="ai" title="4. AI and synthetic media">
        <LegalSubSection id="ai-disclosure" title="4.1 Disclosure requirement">
          <p>
            You must label any realistic content that is generated or materially edited with AI in a way that
            could mislead viewers about real events, people, or places. Use the &quot;AI-generated
            content&quot; toggle in the publish form. We automatically add a visible badge.
          </p>
        </LegalSubSection>
        <LegalSubSection id="ai-prohibited" title="4.2 Prohibited synthetic media">
          <p>
            The following synthetic media is prohibited regardless of labeling: sexualized deepfakes of real
            people, synthetic child sexual abuse material, and synthetic media used to impersonate someone for
            fraud or to deceive about elections or public health.
          </p>
        </LegalSubSection>
      </LegalSection>

      <LegalSection id="minor-safety" title="5. Zero-tolerance minor safety">
        <p>
          Xhare has zero tolerance for any content or behavior that sexualizes, exploits, or endangers minors.
        </p>
        <LegalSubSection id="minor-prohibited" title="5.1 What is prohibited">
          <p>
            Any sexualization of minors, grooming, solicitation, or content depicting a minor in a sexualized
            context is removed immediately. We report suspected child sexual abuse material to the National
            Center for Missing &amp; Exploited Children (NCMEC) or the relevant authority and permanently ban
            the account.
          </p>
        </LegalSubSection>
        <LegalSubSection id="minor-protections" title="5.2 Protections for minors">
          <p>
            Accounts for users under 18 receive enhanced privacy defaults, restricted messaging, and are
            excluded from certain discovery surfaces. We do not serve personalized advertising to known minors.
          </p>
        </LegalSubSection>
      </LegalSection>

      <LegalSection id="enforcement" title="6. Enforcement">
        <p>
          We enforce these Guidelines through automated detection, human moderation, and user reports. Action
          is proportional to severity and account history, ranging from content removal to permanent bans.
        </p>
      </LegalSection>

      <LegalSection id="appeals" title="7. Appeals">
        <p>
          If you believe we made a mistake, you may appeal a decision through the in-app appeal flow or by
          contacting us. We review appeals in the order they are received.
        </p>
      </LegalSection>
    </LegalPage>
  );
}