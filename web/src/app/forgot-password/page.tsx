"use client";

import { useCallback, useState } from "react";
import TurnstileWidget from "@/components/TurnstileWidget";
import BrahmaMark from "@/components/BrahmaMark";

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleCaptchaToken = useCallback((token: string) => {
    setCaptchaToken(token);
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier) {
      setError("Enter your account email or username first.");
      return;
    }
    if (!captchaToken) {
      setError("Complete the security verification first.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: cleanIdentifier,
          captchaToken,
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/account/update-password")}`,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Unable to send the reset link. Please try again.");
      } else {
        setMessage(
          data?.message ??
            "If an account matches those details, a password reset link will be sent to its registered email."
        );
      }
    } catch {
      setError("Unable to send the reset link. Please try again.");
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaResetKey((key) => key + 1);
    }
  }

  return (
    <main className="loginPage">
      <section className="loginCard">
        <div className="loginBrand">
          <BrahmaMark />
          <div>
            <strong>BRAHMA</strong>
            <span>YouTube creator workspace</span>
          </div>
        </div>

        <div className="loginHeader">
          <h1>Find your account</h1>
          <p>Enter the email address or username linked to your Brahma account and we’ll send a password reset link if an account matches.</p>
        </div>

        <form onSubmit={handleSubmit} className="loginForm">
          <label htmlFor="accountIdentifier">Email or username</label>
          <input
            id="accountIdentifier"
            type="text"
            placeholder="you@example.com or username"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
            disabled={loading}
            required
            autoFocus
          />

          <div className="loginCaptcha">
            <TurnstileWidget key={captchaResetKey} onToken={handleCaptchaToken} />
          </div>

          <button className="primaryLoginButton" type="submit" disabled={loading}>
            {loading ? "Please wait..." : "Send reset link"}
          </button>
        </form>

        {message && <p className="loginMessage">{message}</p>}
        {error && <p className="loginError">{error}</p>}

        <div className="authSwitch">
          <span>Remember your password?</span>
          <button type="button" onClick={() => window.location.assign("/login")}>
            Back to login
          </button>
        </div>

        <p className="loginFooter">
          AI prepares. You approve. Nothing is published automatically.
        </p>
      </section>
    </main>
  );
}
