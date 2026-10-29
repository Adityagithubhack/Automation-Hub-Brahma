import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service | Brahma",
  description:
    "Terms governing access to and use of the Brahma AI-assisted creator workspace.",
};

const sectionStyle = { marginTop: 28 };
const paragraphStyle = { marginTop: 10 };

export default function TermsPage() {
  return (
    <main
      style={{
        maxWidth: 860,
        margin: "0 auto",
        padding: "40px 24px 72px",
        lineHeight: 1.8,
        overflowWrap: "anywhere",
      }}
    >
      <a href="/login">← Back to Brahma</a>
      <h1 style={{ marginTop: 24 }}>Terms of Service</h1>
      <p><strong>Last updated:</strong> October 29, 2026</p>

      <p style={paragraphStyle}>
        These Terms of Service ("Terms") govern your access to and use of
        Brahma, an AI-assisted creator workspace with video creation,
        project management, media, voice, and YouTube-related features.
        "Brahma", "we", "us", and "our" refer to the operator of the service.
        "You" refers to the person accessing or using it.
      </p>
      <p style={paragraphStyle}>
        By accessing or using Brahma, you agree to these Terms to the extent
        permitted by applicable law. If you do not agree, do not use the
        service. If you use Brahma on behalf of an organization, you represent
        that you are authorized to do so.
      </p>

      <section style={sectionStyle}>
        <h2>1. Eligibility and Account Information</h2>
        <p>
          You must be legally permitted to use Brahma and any connected
          third-party service. You must meet applicable minimum-age
          requirements and provide accurate information when creating or
          maintaining an account.
        </p>
        <p>
          You are responsible for protecting your account credentials,
          verification codes, API keys, and connected accounts. You are
          responsible for activity carried out through your account, subject
          to applicable law. Notify us promptly if you suspect unauthorized
          access.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>2. Description of the Service</h2>
        <p>
          Brahma may provide tools for AI-assisted script and metadata
          generation, voiceover creation, image and media retrieval, video
          assembly, project persistence, YouTube channel connection,
          publishing, analytics, and performance-learning workflows.
        </p>
        <p>
          Features may depend on your account, required provider connections,
          provider availability, authorization scopes, usage limits, and
          technical conditions. We may add, modify, restrict, or discontinue
          features as reasonably necessary, subject to applicable law.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>3. Third-Party Providers and Accounts</h2>
        <p>
          Certain features rely on third parties, including Google, YouTube,
          authentication and hosting providers, AI services, voice services,
          and image or video providers. Their services may have separate
          terms, privacy policies, licensing rules, rate limits, charges,
          and eligibility requirements.
        </p>
        <p>
          You are responsible for reviewing those terms and obtaining any
          required accounts, permissions, licenses, or subscriptions. We do
          not control third-party services and cannot guarantee that they
          will remain available, accurate, or compatible with Brahma.
        </p>
        <p>
          You must not bypass provider restrictions, misuse credentials,
          exceed permitted access, or use integrations in a way that violates
          the provider's terms or applicable law.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>4. Google and YouTube Authorization</h2>
        <p>
          When you connect Google or YouTube, you authorize the requested
          operations within the permissions displayed and granted during
          the authorization process. Depending on the feature, this may
          include reading permitted channel or video information, accessing
          authorized analytics, uploading a video, or publishing video
          metadata.
        </p>
        <p>
          You are responsible for choosing the correct channel, reviewing
          the permissions you grant, and maintaining access to your account.
          You can revoke access through your Google Account settings.
          Revocation may interrupt Brahma features that rely on that access.
        </p>
        <p>
          When using a publishing feature, you are responsible for reviewing
          the video and its metadata, selecting appropriate privacy settings,
          making accurate audience or made-for-kids declarations, and
          confirming that you want the requested publishing action performed.
          Do not assume that every generated draft is published automatically.
        </p>
        <p>
          Your use of Google and YouTube is subject to their applicable terms,
          policies, and community guidelines. Brahma does not guarantee that
          Google or YouTube will accept, retain, recommend, or monetize
          any content.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>5. AI-Generated and Third-Party Content</h2>
        <p>
          Brahma may use AI or third-party services to produce scripts,
          titles, descriptions, tags, voiceovers, images, media selections,
          scene plans, and other outputs. Outputs may be inaccurate,
          incomplete, repetitive, similar to existing material, unsuitable
          for a particular purpose, or subject to provider restrictions.
        </p>
        <p>
          You must review, edit, and verify generated content before using
          or publishing it. You are responsible for factual accuracy,
          disclosures, required permissions, and compliance with applicable
          laws and platform rules. Do not treat generated content as legal,
          financial, medical, or other professional advice.
        </p>
        <p>
          A provider may impose separate terms on its output or media.
          Access to a result through Brahma does not by itself guarantee
          that you have an unrestricted right to reproduce, modify,
          redistribute, commercially exploit, or publish it.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>6. Your Content and Permissions</h2>
        <p>
          You retain whatever rights you already hold in content you submit,
          subject to the rights of other parties and the terms of any
          applicable provider. You are responsible for ensuring that you
          have the rights, licenses, permissions, and lawful basis needed
          to submit, process, adapt, upload, or publish content through
          Brahma.
        </p>
        <p>
          Do not upload or use material that infringes copyright, trademarks,
          privacy, publicity, confidentiality, or other rights. Do not
          submit another person's personal data, voice, likeness, or
          confidential information without the necessary authority.
        </p>
        <p>
          You authorize Brahma and the relevant connected providers to
          process the content and instructions you submit as reasonably
          necessary to perform the feature you request, subject to the
          Privacy Policy and the applicable provider terms. This does not
          transfer ownership of your content to Brahma.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>7. Acceptable Use</h2>
        <p>You must not use Brahma to:</p>
        <ul>
          <li>Violate applicable law, court orders, or third-party rights.</li>
          <li>Infringe intellectual property, privacy, or confidentiality.</li>
          <li>Mislead viewers, impersonate others, or commit fraud.</li>
          <li>
            Create or distribute unlawful, abusive, deceptive, or otherwise
            prohibited content.
          </li>
          <li>
            Circumvent authentication, access controls, provider restrictions,
            rate limits, or security measures.
          </li>
          <li>
            Introduce malware, interfere with service operations, or attempt
            unauthorized access to accounts, systems, or data.
          </li>
          <li>
            Abuse provider credentials, APIs, or connected accounts.
          </li>
          <li>
            Use the service in a way that violates Google, YouTube, or another
            connected platform's applicable policies.
          </li>
        </ul>
        <p>
          We may investigate suspected misuse and take proportionate action,
          including restricting access where reasonably necessary and
          permitted by law.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>8. Fees, Usage Limits, and Provider Availability</h2>
        <p>
          Some features may depend on third-party usage quotas, credits,
          subscriptions, or rate limits. A provider may reject a request,
          change its pricing, impose restrictions, or become unavailable.
          Such events may prevent a feature from completing or may require
          you to address the issue with the relevant provider.
        </p>
        <p>
          Any price or payment terms expressly presented to you for a
          particular feature will apply to that transaction. Do not assume
          that a third-party service is free merely because it is accessible
          through Brahma. You are responsible for charges you incur directly
          with a third-party provider under your agreement with it.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>9. Privacy and Data Requests</h2>
        <p>
          Our handling of account information, connected account data,
          provider processing, retention, and privacy requests is described
          in the <a href="/privacy">Privacy Policy</a>, which should be read
          together with these Terms.
        </p>
        <p>
          For privacy questions or account/data requests, contact{" "}
          <a href="mailto:automationhubbrahma@gmail.com">
            automationhubbrahma@gmail.com
          </a>. Requests may require identity verification and review.
          These Terms do not promise a self-service deletion function or
          a fixed deletion timeline.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>10. Intellectual Property and Service Feedback</h2>
        <p>
          Brahma's software, interface, branding, and service materials may
          be protected by intellectual property laws. Except for rights
          expressly granted to you or rights that cannot lawfully be
          restricted, these Terms do not grant you ownership of the service
          or its underlying technology.
        </p>
        <p>
          If you send suggestions or feedback, you permit us to consider and
          use that feedback to improve the service, without creating an
          obligation to implement it or pay compensation, subject to
          applicable law and any separate written agreement.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>11. Availability, Changes, and Suspension</h2>
        <p>
          We aim to operate Brahma responsibly, but do not guarantee
          uninterrupted, error-free, or permanently available service.
          Maintenance, technical failures, security issues, provider
          changes, network problems, or other circumstances may interrupt
          access or affect results.
        </p>
        <p>
          We may restrict or suspend access where reasonably necessary to
          protect users, investigate suspected misuse, comply with law,
          address a security issue, or respond to a provider restriction.
          Where appropriate and permitted, we may provide notice or an
          opportunity to resolve the issue.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>12. Disclaimers</h2>
        <p>
          To the extent permitted by applicable law, Brahma is provided on
          an "as is" and "as available" basis. We do not warrant that the
          service will satisfy every requirement, that generated content
          will be accurate or original, that media will remain available,
          or that every operation will succeed.
        </p>
        <p>
          Brahma does not guarantee views, subscribers, audience growth,
          rankings, revenue, monetization, or any particular creator
          outcome. You remain responsible for decisions made using the
          service and for reviewing content before publication.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>13. Limitation of Liability</h2>
        <p>
          To the extent permitted by applicable law, Brahma and its operator
          will not be liable for indirect, incidental, special, consequential,
          or punitive losses, or for loss of profits, revenue, audience,
          data, goodwill, or business opportunities arising from use of or
          inability to use the service.
        </p>
        <p>
          Nothing in these Terms excludes or limits liability where such
          exclusion or limitation is prohibited by applicable law. Any
          limitation is subject to mandatory consumer protections and other
          non-waivable rights that apply to you.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>14. Changes to These Terms</h2>
        <p>
          We may update these Terms as the service evolves or legal
          requirements change. The revised version will be published on this
          page with an updated date. Where required by applicable law, we
          will provide notice or seek consent for material changes.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>15. Governing Law and Disputes</h2>
        <p>
          These Terms are subject to applicable law. Mandatory consumer
          protections and rights available under the laws of your country
          of residence continue to apply where required. Any governing-law
          or jurisdiction question must be determined consistently with
          applicable law and any mandatory forum protections.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>16. Contact</h2>
        <p>
          For questions about these Terms, account access, or the service,
          contact:
        </p>
        <p>
          <strong>Brahma Support</strong><br />
          Email:{" "}
          <a href="mailto:automationhubbrahma@gmail.com">
            automationhubbrahma@gmail.com
          </a>
        </p>
      </section>

      <hr style={{ marginTop: 36, marginBottom: 20 }} />
      <p>
        Also read our <a href="/privacy">Privacy Policy</a>.
      </p>
    </main>
  );
}
