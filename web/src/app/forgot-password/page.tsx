"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import TurnstileWidget from "@/components/TurnstileWidget";
import BrahmaMark from "@/components/BrahmaMark";

function maskTypedEmail(identifier: string) {
  const [local, domain] = identifier.split("@");
  if (!local || !domain) return "your registered email";
  return `${local.slice(0, 1)}${"*".repeat(Math.min(6, Math.max(3, local.length - 1)))}@${domain}`;
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [otp, setOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [step, setStep] = useState<"request" | "verify">("request");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleCaptchaToken = useCallback((token: string) => setCaptchaToken(token), []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    if (step === "verify") {
      if (!/^\d{6}$/.test(otp)) {
        setError("Enter the 6-digit code from your email.");
        return;
      }
      setLoading(true);
      try {
        const response = await fetch("/api/auth/verify-recovery-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: identifier.trim(), token: otp }),
        });
        const responseText = await response.text();
        let data: { error?: string } = {};
        try {
          data = JSON.parse(responseText);
        } catch {
          // Non-JSON (e.g. an HTML redirect/error page): never surface it raw.
          throw new Error("Unable to verify the code right now. Please try again.");
        }
        if (!response.ok) throw new Error(data?.error ?? "That code could not be verified.");
        router.push("/account/update-password");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to verify the code. Try again.");
      } finally {
        setLoading(false);
      }
      return;
    }

    const cleanIdentifier = identifier.trim();
    if (!cleanIdentifier) return setError("Enter your account email or username first.");
    if (!captchaToken) return setError("Complete the security verification first.");

    setLoading(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: cleanIdentifier, captchaToken }),
      });
      const responseText = await response.text();
      let data: { error?: string; message?: string } = {};
      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error("Unable to send the code right now. Please try again.");
      }
      if (!response.ok) throw new Error(data?.error ?? "Unable to send the code. Please try again.");
      // Always advance to the verify step, whether or not an account matched,
      // so the response cannot be used to enumerate accounts. Only mask an
      // email the user typed themselves; never display a server-resolved one.
      setMaskedEmail(maskTypedEmail(cleanIdentifier));
      setStep("verify");
      setMessage("If an account matches those details, a verification code will be sent to its registered email.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to send the code. Please try again.");
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaResetKey((key) => key + 1);
    }
  }

  return (
    <main className="loginPage">
      <section className="loginCard">
        <div className="loginBrand"><BrahmaMark /><div><strong>BRAHMA</strong><span>YouTube creator workspace</span></div></div>
        <div className="loginHeader">
          <h1>{step === "request" ? "Find your account" : "Verify your email"}</h1>
          <p>{step === "request"
            ? "Enter the email address or username linked to your Brahma account. We’ll send a one-time code if an account matches."
            : <>Enter the 6-digit code sent to <strong>{maskedEmail}</strong>.</>}</p>
        </div>
        <form onSubmit={handleSubmit} className="loginForm">
          {step === "request" ? <>
            <label htmlFor="accountIdentifier">Email or username</label>
            <input id="accountIdentifier" type="text" placeholder="you@example.com or username" value={identifier}
              onChange={(event) => setIdentifier(event.target.value)} autoComplete="username" disabled={loading} required autoFocus />
            <div className="loginCaptcha"><TurnstileWidget key={captchaResetKey} onToken={handleCaptchaToken} /></div>
          </> : <>
            <label htmlFor="recoveryOtp">6-digit verification code</label>
            <input id="recoveryOtp" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
              placeholder="Enter OTP" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              autoComplete="one-time-code" disabled={loading} required autoFocus />
            <button
              type="button"
              onClick={() => { setStep("request"); setOtp(""); setError(""); setMessage(""); }}
              style={{ width: "fit-content", alignSelf: "flex-start", padding: "9px 13px", border: "1px solid #d8deea", borderRadius: "10px", background: "#f8faff", color: "#3157c8", fontSize: "14px", fontWeight: 600, lineHeight: 1.4, cursor: "pointer", transition: "background 150ms ease" }}
            >
              ← Change email or username
            </button>
          </>}
          <button className="primaryLoginButton" type="submit" disabled={loading}>
            {loading ? "Please wait..." : step === "request" ? "Send verification code" : "Verify code"}
          </button>
        </form>
        {message && <p className="loginMessage" role="status">{message}</p>}
        {error && <p className="loginError" role="alert">{error}</p>}
        <div className="authSwitch"><span>Remember your password?</span><button type="button" onClick={() => router.push("/login")}>Back to login</button></div>
        <p className="loginFooter">AI prepares. You approve. Nothing is published automatically.</p>
      </section>
    </main>
  );
}
