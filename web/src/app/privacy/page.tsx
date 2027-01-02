import type { Metadata } from "next";
import styles from "./LegalPage.module.css";

export const metadata: Metadata = {
  title: "Privacy Policy | Brahma",
  description: "What data Brahma uses, in simple words.",
};

export default function PrivacyPage() {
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
      <h1>Privacy Policy</h1>
      <p><strong>Last updated:</strong> 31 December 2026</p>
      <p>
        This page explains, in simple words, what data Brahma uses and why.
      </p>

      <section>
        <h2>Data we store</h2>
        <p>
          Your name, username, email, profile picture, and app settings.
          Your projects: scripts, titles, images, voiceovers, and videos
          you make or upload. If you add your own AI provider keys, we
          store them so the app can use them for you.
        </p>
      </section>

      <section>
        <h2>YouTube data</h2>
        <p>
          If you connect YouTube, we store the access tokens Google gives
          us and read your channel name, picture, videos, and analytics so
          Brahma can show them to you. We upload or change videos only
          when you ask. You can disconnect YouTube at any time, and you
          can also remove Brahma&apos;s access in your Google account settings.
        </p>
      </section>

      <section>
        <h2>AI services see your prompts</h2>
        <p>
          When you generate a script, voice, or image, the text you enter
          is sent to the AI service doing that job. Each service has its
          own privacy policy. Do not paste passwords or private details
          into prompts.
        </p>
      </section>

      <section>
        <h2>What we do not do</h2>
        <p>
          We do not sell your data. Brahma has no ads and no advertising
          trackers. We do not publish anything to your channel without
          your approval.
        </p>
      </section>

      <section>
        <h2>Where data lives</h2>
        <p>
          Brahma runs on Vercel, and account and project data is stored
          with Supabase. These companies process data only to host the
          app. We use login checks and access controls, but no system is
          100% safe, so keep your password private.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>
          We keep your data while your account exists. Some generated
          media files expire and are deleted automatically. If you want
          your account and data deleted, email us and we will delete them.
        </p>
      </section>

      <section>
        <h2>Your choices</h2>
        <p>
          You can edit your profile, disconnect YouTube, remove provider
          keys, and clear browser data in Settings. For a copy of your
          data or deletion, email us.
        </p>
      </section>

      <section>
        <h2>Children</h2>
        <p>
          Brahma is not made for children under 13, or under the minimum
          age in your country.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          We may update this policy. The date at the top will change when
          we do.
        </p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          Privacy questions? Email{" "}
          <a href="mailto:automationhubbrahma@gmail.com">
            automationhubbrahma@gmail.com
          </a>
          .
        </p>
      </section>
    </main>
  );
}
