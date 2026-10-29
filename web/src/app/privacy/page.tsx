import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | Brahma",
  description:
    "Learn how Brahma handles account information, Google and YouTube data, AI-provider processing, retention, and privacy requests.",
};

const sectionStyle = { marginTop: 28 };
const paragraphStyle = { marginTop: 10 };

export default function PrivacyPage() {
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
      <h1 style={{ marginTop: 24 }}>Privacy Policy</h1>
      <p><strong>Last updated:</strong> October 29, 2026</p>

      <p style={paragraphStyle}>
        This Privacy Policy explains how Brahma ("Brahma", "we", "us", or
        "our") handles information when you access or use the Brahma creator
        workspace, including its AI-assisted video creation, YouTube
        management, analytics, and connected-provider features. It applies to
        users in India and other countries, subject to applicable law.
      </p>
      <p style={paragraphStyle}>
        By using Brahma, you acknowledge this policy. Where applicable law
        requires consent for a particular processing activity, this statement
        does not replace that consent.
      </p>

      <section style={sectionStyle}>
        <h2>1. Information We May Process</h2>
        <p>
          The information handled depends on the features you choose to use.
          It may include:
        </p>
        <ul>
          <li>
            <strong>Account and profile information:</strong> information
            associated with authentication, such as your email address,
            profile details, username, and onboarding information that you
            provide.
          </li>
          <li>
            <strong>Workspace information:</strong> project settings, scripts,
            titles, descriptions, tags, scene plans, voice settings, thumbnails,
            media references, drafts, and other information you submit or
            create in the workspace.
          </li>
          <li>
            <strong>YouTube information:</strong> channel and video identifiers,
            permitted channel or video information, authorized analytics
            information, upload or publishing details, and information needed
            to manage connected channels.
          </li>
          <li>
            <strong>Provider connection information:</strong> account or
            credential records needed to connect and use supported AI and
            media providers. Depending on the integration, these may include
            API credentials or authorization tokens.
          </li>
          <li>
            <strong>Operational information:</strong> information associated
            with requests, feature usage, errors, and security or diagnostic
            events where generated or recorded by the service.
          </li>
          <li>
            <strong>Messages to support:</strong> information you choose to
            include when contacting us about your account or a privacy request.
          </li>
        </ul>
        <p>
          We do not assume that every category is collected for every user.
          Some information is processed only when you use the corresponding
          feature or connect the relevant account.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>2. Authentication and Account Access</h2>
        <p>
          Brahma uses Supabase authentication infrastructure and supports
          Google sign-in and email-based authentication. Your authentication
          information is handled through the relevant authentication flow.
          Brahma may receive account identifiers and profile information
          necessary to identify your account and provide the workspace.
        </p>
        <p>
          Do not share passwords, one-time verification codes, API keys, or
          authorization tokens with other people. If you suspect unauthorized
          access, contact us promptly at{" "}
          <a href="mailto:automationhubbrahma@gmail.com">
            automationhubbrahma@gmail.com
          </a>.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>3. Google and YouTube Data</h2>
        <p>
          You may choose to connect a Google or YouTube account to use
          supported features. During authorization, Google displays the
          permissions requested by the integration. Depending on the feature
          and the permissions granted, these can include access related to
          YouTube channels, video uploads, and YouTube Analytics.
        </p>
        <p>When authorized and needed for a feature, Brahma may process:</p>
        <ul>
          <li>Channel and video identifiers and relevant metadata.</li>
          <li>Information needed to select or verify a connected channel.</li>
          <li>Permitted YouTube Analytics information for supported insights.</li>
          <li>
            Video publishing details, such as title, description, tags,
            privacy selection, made-for-kids selection, video identifier,
            and publishing status.
          </li>
          <li>
            Information needed to associate a project with a video you choose
            to track or learn from.
          </li>
        </ul>
        <p>
          We use authorized YouTube data to provide the YouTube-related
          features you request, such as channel connection, video upload,
          publishing, analytics, and performance-learning workflows. Access
          depends on the permissions granted, the connected account, and
          applicable Google and YouTube rules.
        </p>
        <p>
          Brahma is not Google or YouTube. Your use of those platforms is
          also governed by their own terms and policies. You can review or
          revoke third-party account access through your Google Account
          security settings. Revoking access may cause connected features
          to stop working; it does not necessarily remove information already
          stored in Brahma.
        </p>
        <p>
          Google API Services user data is handled in accordance with the
          applicable Google API Services User Data Policy, including its
          Limited Use requirements where applicable.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>4. AI, Voice, Image, and Media Providers</h2>
        <p>
          Brahma integrates with third-party services to provide selected
          workspace features. Depending on your configuration and the action
          you request, these may include Groq, Pollinations, Pexels, ElevenLabs,
          Gemini, OpenAI, OpenRouter, Anthropic, Mistral, DeepSeek, Together,
          xAI, Fireworks, Stability, Replicate, Pixabay, or other supported
          providers.
        </p>
        <p>
          When you request an AI or media operation, relevant input may be
          transmitted to the provider used for that operation. Depending on
          the feature, this may include prompts, script text, project settings,
          voice instructions, image descriptions, or other content needed to
          fulfil the request. A media provider may receive search terms or
          image/video parameters needed to return results.
        </p>
        <p>
          Providers process information under their own service terms and
          privacy practices. Their retention, logging, and use of submitted
          information may differ. Review the policies of a provider before
          connecting or using it, particularly when submitting confidential,
          personal, or copyrighted material.
        </p>
        <p>
          Do not submit sensitive personal information or confidential
          third-party material to an AI provider unless you have the
          necessary rights and have assessed whether that provider is
          appropriate for the information.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>5. Provider Credentials and Connected Accounts</h2>
        <p>
          Some integrations require you to connect an account, authorize
          access, or provide a provider credential. Brahma uses provider
          connection records to determine whether a provider is connected
          and to support authorized requests.
        </p>
        <p>
          Treat API keys and authorization tokens as secrets. Do not include
          them in prompts, published content, screenshots, or support messages.
          Disconnecting or replacing a credential may affect features that
          depend on that provider. Removing a provider connection should not
          be assumed to erase every historical record, request log, or item
          already stored by the provider.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>6. How We Use Information</h2>
        <p>Depending on the feature, information may be used to:</p>
        <ul>
          <li>Authenticate users and maintain account access.</li>
          <li>Provide workspace, project, and creator tools.</li>
          <li>Generate or process scripts, metadata, voiceovers, images, and videos.</li>
          <li>Connect YouTube channels and perform authorized operations.</li>
          <li>Display permitted channel or video performance information.</li>
          <li>Store project state and support continuity between sessions.</li>
          <li>Diagnose errors, protect the service, and prevent misuse.</li>
          <li>Respond to support, privacy, and security requests.</li>
          <li>Meet applicable legal obligations and enforce service terms.</li>
        </ul>
        <p>
          The information used for a particular operation depends on your
          choices, the connected providers, and the permissions you grant.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>7. Storage, Hosting, and Security</h2>
        <p>
          Brahma uses third-party infrastructure to support authentication,
          data storage, hosting, and application operations. Supabase is used
          for authentication and related backend functionality. Other
          infrastructure providers may process information as required to
          operate the service.
        </p>
        <p>
          We aim to use appropriate technical and organizational measures to
          protect information. However, no website, storage system, or
          internet transmission can be guaranteed to be completely secure.
          We cannot promise that unauthorized access, data loss, or service
          interruption will never occur.
        </p>
        <p>
          Do not treat Brahma as a guaranteed archival or backup service.
          Keep independent copies of important source media, project files,
          and published content.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>8. Sharing and Disclosure</h2>
        <p>
          Information may be made available to third parties where needed
          for a feature you request, including authentication, hosting,
          AI generation, media retrieval, and Google or YouTube operations.
          Those services receive information relevant to their role in
          fulfilling the operation.
        </p>
        <p>
          Information may also be disclosed when reasonably necessary to
          respond to a lawful request, protect the rights or security of
          users or the service, investigate abuse, or address a security
          incident, subject to applicable law.
        </p>
        <p>
          This policy does not mean that every provider receives all of your
          information. The information shared depends on the feature and
          service involved.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>9. Retention of Information</h2>
        <p>
          Information may be retained for as long as necessary for the
          relevant service function, to maintain project state, address
          support or security issues, meet legal obligations, or resolve
          disputes. Retention can vary by information type and by the
          third-party service involved.
        </p>
        <p>
          We do not state a fixed retention period in this policy because
          the applicable periods have not been established here for every
          category of information. Information already held by Google,
          YouTube, or another provider is also subject to that provider's
          policies and controls.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>10. Your Choices and Privacy Requests</h2>
        <p>
          You can choose whether to connect supported third-party accounts
          and providers, subject to the features you want to use. You can
          review or revoke Google access through your Google Account settings.
          You can also contact us to ask about personal information associated
          with your account, request a correction, or request deletion.
        </p>
        <p>
          To submit a request, email{" "}
          <a href="mailto:automationhubbrahma@gmail.com">
            automationhubbrahma@gmail.com
          </a>{" "}
          from your account email where possible. Describe the request and
          the account concerned, but do not send passwords, API keys, or
          verification codes. We may ask for reasonable information to verify
          your identity before acting.
        </p>
        <p>
          Brahma does not currently document a self-service account deletion
          workflow in this policy. Requests will be reviewed individually.
          The information that can be deleted, the steps required, and any
          applicable retention exceptions will depend on the systems involved,
          verification, technical constraints, and applicable law. Sending
          a request does not itself confirm that deletion has been completed.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>11. International Users and Legal Rights</h2>
        <p>
          Brahma may be accessed from India and other countries. Information
          may be processed in countries where Brahma or its service providers
          operate. The privacy laws and protections in those countries may
          differ from those in your location.
        </p>
        <p>
          Depending on your location and applicable law, you may have rights
          to request access to, correction of, or deletion of personal
          information, to withdraw consent, or to raise a complaint with a
          relevant authority. These rights may be subject to legal conditions
          and exceptions. Contact us using the details below to make a request.
        </p>
        <p>
          For users in India, requests will be considered under applicable
          Indian data-protection and other relevant laws, as in force and
          applicable to the processing concerned. This policy is not a
          representation that every legal obligation has been independently
          audited or certified.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>12. Children's Privacy</h2>
        <p>
          Brahma is not intended for children under 13. You must also meet
          any higher minimum age or consent requirement that applies to you
          under local law or to a connected third-party service. If you
          believe a child has provided personal information inappropriately,
          contact us so that the situation can be reviewed.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>13. Third-Party Websites and Policies</h2>
        <p>
          Brahma may link to or integrate with third-party platforms. We do
          not control the independent privacy practices, availability, or
          content of those services. Review their policies and authorization
          screens before using them.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>14. Changes to This Policy</h2>
        <p>
          We may revise this policy as Brahma's features, providers, or legal
          requirements change. The latest version will be published on this
          page with a revised date. Where applicable law requires notice or
          consent for a material change, we will follow the applicable
          requirements.
        </p>
      </section>

      <section style={sectionStyle}>
        <h2>15. Contact Us</h2>
        <p>
          For privacy questions, access or correction requests, or account
          and data deletion requests, contact:
        </p>
        <p>
          <strong>Brahma Privacy Contact</strong><br />
          Email:{" "}
          <a href="mailto:automationhubbrahma@gmail.com">
            automationhubbrahma@gmail.com
          </a>
        </p>
        <p>
          Please do not email passwords, API keys, authorization tokens, or
          one-time verification codes.
        </p>
      </section>

      <hr style={{ marginTop: 36, marginBottom: 20 }} />
      <p>
        Also read our <a href="/terms">Terms of Service</a>.
      </p>
    </main>
  );
}
