"use client";

import { useState, type FormEvent } from "react";
import styles from "./HelpSupport.module.css";

const SUPPORT_EMAIL = "automationhubbrahma@gmail.com";

const categories = [
  "Help request",
  "Report a problem",
  "Billing or usage question",
  "Provider connection issue",
  "Feature request",
  "Privacy or account request",
  "Other feedback",
];

export default function HelpSupport() {
  const [category, setCategory] = useState(categories[0]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const body = [
      `Category: ${category}`,
      "",
      message.trim(),
      "",
      "Sent from the Brahma Help & Support workspace.",
    ].join("\n");

    const params = new URLSearchParams({
      subject: `[Brahma Support] ${subject.trim()}`,
      body,
    });

    window.location.href =
      `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SUPPORT_EMAIL)}&${params.toString()}`;
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.eyebrow}>BRAHMA SUPPORT</span>
        <h1>How can we help?</h1>
        <p>
          Tell us what you need. We’ll prepare an email that you can review
          and send from your own account.
        </p>
      </header>

      <div className={styles.layout}>
        <section className={styles.formCard}>
          <div className={styles.cardHeading}>
            <span className={styles.icon} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
            </span>
            <div>
              <h2>Contact support</h2>
              <p>Describe your question or feedback below.</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            <label>
              What do you need help with?
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {categories.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>

            <label>
              Subject
              <input
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Briefly describe your request"
                maxLength={160}
                required
              />
            </label>

            <label>
              Message
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Include what happened, what you expected, and any relevant details."
                rows={7}
                maxLength={5000}
                required
              />
              <span className={styles.counter}>{message.length}/5000</span>
            </label>

            <p className={styles.notice}>
              For your security, do not include passwords, API keys,
              verification codes, or other confidential credentials.
            </p>

            <button type="submit" className={styles.submit}>
              Open email draft <span aria-hidden="true">↗</span>
            </button>
            <p className={styles.footnote}>
              This opens Gmail with your message prefilled. Nothing is sent
              automatically.
            </p>
          </form>
        </section>

        <aside className={styles.side}>
          <section className={styles.infoCard}>
            <span className={styles.infoIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M9.5 9.3a2.6 2.6 0 1 1 3.4 2.4c-.6.25-.9.7-.9 1.3" /><path d="M12 17h.01" /></svg>
            </span>
            <h2>What can we help with?</h2>
            <ul>
              <li>Account and workspace questions</li>
              <li>AI provider connection issues</li>
              <li>Unexpected errors or broken features</li>
              <li>Suggestions and feature requests</li>
              <li>Privacy and account-related requests</li>
            </ul>
          </section>

          <section className={styles.infoCard}>
            <span className={styles.infoIcon} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4" /><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" /></svg>
            </span>
            <h2>Email support</h2>
            <p>Prefer to contact us directly?</p>
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </section>
        </aside>
      </div>

      <footer className={styles.legalLinks} aria-label="Legal policies">
        <span>© {new Date().getFullYear()} Brahma</span>
        <a href="/privacy">Privacy Policy</a>
        <span aria-hidden="true">·</span>
        <a href="/terms">Terms &amp; Conditions</a>
      </footer>
    </main>
  );
}
