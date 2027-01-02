import type { Metadata } from "next";
import styles from "./LegalPage.module.css";

export const metadata: Metadata = {
  title: "Terms of Service | Brahma",
  description: "Simple terms for using Brahma, the AI video workspace.",
};

export default function TermsPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <a className={styles.brand} href="/" aria-label="Brahma home">
          <img
            className={styles.logo}
            src="/icons/icon-192.png?v=4"
            alt=""
            width={38}
            height={38}
          />
          <span>BRAHMA</span>
        </a>
        <a href="/login">← Back to Brahma</a>
      </header>
      <h1>Terms of Service</h1>
      <p><strong>Last updated:</strong> 31 December 2026</p>
      <p>
        These are the rules for using Brahma. By using Brahma, you agree to
        them. If you do not agree, please do not use the app.
      </p>

      <section>
        <h2>What Brahma does</h2>
        <p>
          Brahma helps you plan and make YouTube videos. It can write
          scripts, make voiceovers and images, build videos, show trends,
          and help you publish to your own YouTube channel. You always
          review and approve before anything is published.
        </p>
      </section>

      <section>
        <h2>Your account</h2>
        <p>
          Keep your password and login codes safe. You are responsible for
          what happens in your account. Give correct details when you sign
          up. You must be old enough to use Brahma and YouTube in your
          country.
        </p>
      </section>

      <section>
        <h2>YouTube and Google</h2>
        <p>
          If you connect YouTube, Brahma uses Google sign-in and the
          YouTube API to read your channel and, only when you ask, upload
          or manage your videos. You can disconnect YouTube at any time in
          the app or in your Google account settings. Your use of YouTube
          must also follow YouTube&apos;s own terms.
        </p>
      </section>

      <section>
        <h2>AI services</h2>
        <p>
          Brahma uses outside AI services for text, voice, images, and
          video. Some need your own API key. AI results can be wrong, so
          check scripts, facts, and captions before you publish. Brahma
          does not promise views, income, or channel growth.
        </p>
      </section>

      <section>
        <h2>Your content</h2>
        <p>
          Your scripts, videos, and uploads are yours. You give Brahma
          permission to store and process them only to run the app for you.
          Only upload content you have the right to use. Do not copy other
          creators&apos; videos, music, or images without permission.
        </p>
      </section>

      <section>
        <h2>Fair use of the app</h2>
        <p>
          Do not use Brahma for spam, fake engagement, scams, hate,
          harassment, or anything illegal. Do not try to break, overload,
          or get into accounts that are not yours. We may stop accounts
          that break these rules.
        </p>
      </section>

      <section>
        <h2>Cost and limits</h2>
        <p>
          Brahma is free to use right now, but outside AI services may
          charge you or set limits on your own keys. Features can change,
          pause, or stop if a provider stops working.
        </p>
      </section>

      <section>
        <h2>No warranty</h2>
        <p>
          Brahma is given &quot;as is&quot;. We try to keep it working, but we cannot
          promise it will always be online or error-free. To the extent
          the law allows, we are not responsible for losses from using the
          app, such as lost videos or lost income. Keep your own copies of
          important work.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          We may update these terms. The date at the top will change when
          we do. If you keep using Brahma after a change, you accept the
          new terms.
        </p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          Questions? Email{" "}
          <a href="mailto:automationhubbrahma@gmail.com">
            automationhubbrahma@gmail.com
          </a>
          .
        </p>
      </section>
    </main>
  );
}
