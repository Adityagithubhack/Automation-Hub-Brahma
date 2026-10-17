"use client";

import { useCallback, useState } from "react";
import TurnstileWidget from "@/components/TurnstileWidget";
import { createClient } from "@/lib/supabase/client";
import BrahmaMark from "@/components/BrahmaMark";

type AuthMode = "signin" | "signup" | "forgot" | "reset";

export default function LoginPage() {
  const supabase = createClient();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [facebookNoticeOpen, setFacebookNoticeOpen] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  const handleCaptchaToken = useCallback((token: string) => {
    setCaptchaToken(token);
  }, []);

  function clearMessages() {
    setMessage("");
    setError("");
  }

  async function handleEmailAuth(event: React.SubmitEvent) {
    event.preventDefault();

    setLoading(true);
    clearMessages();

    try {
      if (!captchaToken && mode !== "reset") {
        setError("Complete the security verification first.");
        return;
      }

      if (mode === "forgot") {
        if (!email.trim() || !email.includes("@")) { setError("Enter the email address associated with your account."); return; }
        if (!otpSent) {
          const response = await fetch("/api/auth/forgot-password", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identifier: email.trim(), captchaToken, redirectTo: window.location.origin + "/auth/callback?next=" + encodeURIComponent("/account/update-password") }),
          });
          const responseText = await response.text();
          let data: { error?: string; message?: string } = {};
          try { data = JSON.parse(responseText); } catch { throw new Error("The recovery API returned a webpage instead of JSON. Check that the latest code is pulled and the dev server restarted."); }
          if (!response.ok) { setError(data?.error ?? "Unable to send the recovery code."); return; }
          setOtpSent(true); setMessage("If an account matches those details, a recovery code will be sent to its registered email."); return;
        }
        const cleanOtp = otpCode.replace(/\s/g, "");
        if (!/^\d{6,8}$/.test(cleanOtp)) { setError("Enter the recovery code sent to your email."); return; }
        const { error: verifyError } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: cleanOtp, type: "email", options: { captchaToken } });
        if (verifyError) { setError(verifyError.message); return; }
        setMode("reset"); setOtpCode(""); setPassword(""); setMessage("Recovery code verified. Choose a new password."); return;
      }
      if (mode === "reset") {
        if (password.length < 8) { setError("Use a password with at least 8 characters."); return; }
        const { error: updateError } = await supabase.auth.updateUser({ password });
        if (updateError) { setError(updateError.message); return; }
        setMode("signin"); setOtpSent(false); setPassword(""); setOtpCode(""); setMessage("Password updated successfully. You can now sign in."); return;
      }

      if (mode === "signup") {
        if (!email.includes("@")) {
          setError("Enter a valid email address.");
          return;
        }

        if (!otpSent) {
          const { error } = await supabase.auth.signInWithOtp({
            email: email.trim().toLowerCase(),
            options: {
              shouldCreateUser: true,
              captchaToken,
              emailRedirectTo:
                `${window.location.origin}/auth/callback`,
            },
          });

          if (error) {
            setError(error.message);
            return;
          }

          setOtpSent(true);
          setMessage(
            "A verification code was sent to your email. Enter it below to create your account."
          );
          return;
        }

        const cleanOtp = otpCode.replace(/\s/g, "");

        if (!/^\d{6,8}$/.test(cleanOtp)) {
          setError("Enter the code sent to your email.");
          return;
        }

        const { error } = await supabase.auth.verifyOtp({
          email: email.trim().toLowerCase(),
          token: cleanOtp,
          type: "email",
          options: { captchaToken },
        });

        if (error) {
          setError(error.message);
          return;
        }

        window.location.assign("/");
        return;
      }

      const response = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          identifier: email,
          password,
          captchaToken,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data?.error ?? "Unable to sign in.");
        return;
      }

      window.location.href = "/";
    } catch (caught) {
      console.error("Email auth request failed:", caught);
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaResetKey((key) => key + 1);
    }
  }

  async function loginWithProvider(
    provider: "google" | "facebook"
  ) {
    setLoading(true);
    clearMessages();

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        setError(error.message);
        setLoading(false);
      }
    } catch {
      setError("Unable to start social login.");
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    clearMessages();

    if (!captchaToken) {
      setError("Complete the security verification first.");
      return;
    }

    const identifier = email.trim();

    if (!identifier) {
      setError("Enter your account email or username first.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          captchaToken,
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            "/account/update-password"
          )}`,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data?.error ?? "Unable to send the reset link.");
      } else {
        setMessage(
          "If an account matches those details, a password reset link will be sent to its registered email."
        );
      }
    } catch {
      setError("Unable to send the reset link.");
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaResetKey((key) => key + 1);
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    clearMessages();
    setPassword("");
    setOtpCode("");
    setOtpSent(false);
    setCaptchaToken("");
    setCaptchaResetKey((key) => key + 1);
  }

  return (
    <main className="loginPage">
      <section className="loginCard">
        {/* Brand */}
        <div className="loginBrand">
          <BrahmaMark />

          <div>
            <strong>BRAHMA</strong>
            <span>YouTube creator workspace</span>
          </div>
        </div>

        {/* Header */}
        <div className="loginHeader">
          <h1>
            {mode === "signin" ? "Welcome back" : mode === "signup" ? "Create your account" : mode === "reset" ? "Set a new password" : "Find your account"}
          </h1>

          <p>
            {mode === "signin"
              ? "Sign in to continue creating, publishing and growing on YouTube."
              : "Create your Brahma workspace for YouTube creation and growth."}
          </p>
        </div>

        {/* Social Login */}
        {mode !== "forgot" && mode !== "reset" && <div className="socialLoginGrid">
          <button
            className="socialButton"
            type="button"
            onClick={() => loginWithProvider("google")}
            disabled={loading}
          >
            <span>G</span>
            Continue with Google
          </button>

          <button
            className="socialButton"
            type="button"
            onClick={() => setFacebookNoticeOpen(true)}
            disabled={loading}
            aria-haspopup="dialog"
          >
            <span>f</span>
            Continue with Facebook <small className="facebookComingSoonLabel">Coming soon</small>
          </button>
        </div>}

        {/* Divider */}
        <div className="loginDivider">
          <span>or continue with email</span>
        </div>

        {/* Password sign-in or verified email sign-up */}
        <form onSubmit={handleEmailAuth} className="loginForm">
          <label htmlFor="email">
            {mode === "signin"
              ? "Email or username"
              : "Email address"}
          </label>

          <input
            id="email"
            type={mode === "signup" ? "email" : "text"}
            placeholder={
              mode === "signin"
                ? "you@example.com or username"
                : "you@example.com"
            }
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={loading || (mode === "signup" && otpSent)}
            autoComplete="email"
            required
          />

          {(mode === "signin" || mode === "reset") && (
            <>
              <label htmlFor="password">Password</label>

              <input
                id="password"
                type="password"
                placeholder={mode === "reset" ? "Choose a new password" : "Enter your password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === "reset" ? "new-password" : "current-password"}
                minLength={mode === "reset" ? 8 : 6}
                required
              />
            </>
          )}

          {mode === "forgot" && otpSent && (
            <>
              <label htmlFor="recoveryOtp">Recovery code</label>
              <input id="recoveryOtp" type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="Enter your code" value={otpCode} onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, "").slice(0, 8))} minLength={6} maxLength={8} required autoFocus />
            </>
          )}

          {mode === "signup" && otpSent && (
            <>
              <label htmlFor="emailOtp">One-time email code</label>
              <input
                id="emailOtp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Enter your code"
                value={otpCode}
                onChange={(event) =>
                  setOtpCode(
                    event.target.value.replace(/\D/g, "").slice(0, 8)
                  )
                }
                minLength={6}
                maxLength={8}
                required
                autoFocus
              />

              <button
                type="button"
                className="forgotButton"
                onClick={() => {
                  setOtpSent(false);
                  setOtpCode("");
                  clearMessages();
                }}
                disabled={loading}
              >
                Change email or request a new code
              </button>
            </>
          )}

          {/* Forgot Password */}
          {mode === "signin" && (
            <button
              className="forgotButton"
              type="button"
              onClick={() => window.location.assign("/forgot-password")}
              disabled={loading}
            >
              Forgot password?
            </button>
          )}

          <div className="loginCaptcha">
            <TurnstileWidget key={captchaResetKey} onToken={handleCaptchaToken} />
          </div>

          {/* Submit */}
          <button
            className="primaryLoginButton"
            type="submit"
            disabled={loading}
          >
            {loading
              ? "Please wait..."
              : mode === "signin"
                ? "Sign In"
                : mode === "reset"
                  ? "Update password"
                  : otpSent
                    ? "Verify & Continue"
                    : "Send verification code"}
          </button>
        </form>

        {/* Facebook login is temporarily unavailable while provider setup is completed. */}
        {facebookNoticeOpen && (
          <div className="facebookNoticeBackdrop" style={{ position: "fixed", inset: 0, zIndex: 1000, display: "grid", placeItems: "center", padding: 24, background: "rgba(5, 10, 25, 0.72)", backdropFilter: "blur(8px)" }} onClick={() => setFacebookNoticeOpen(false)}>
            <section
              className="facebookNoticeDialog"
              style={{ width: "100%", maxWidth: 420, padding: 28, borderRadius: 20, border: "1px solid rgba(148, 163, 184, 0.28)", background: "#101827", color: "#f8fafc", boxShadow: "0 24px 80px rgba(0,0,0,.45)", textAlign: "center" }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="facebookNoticeTitle"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="facebookNoticeIcon" aria-hidden="true" style={{ width: 48, height: 48, margin: "0 auto 16px", display: "grid", placeItems: "center", borderRadius: 14, background: "#1877f2", color: "white", fontSize: 30, fontWeight: 700 }}>f</div>
              <p className="facebookNoticeEyebrow" style={{ margin: "0 0 8px", color: "#93c5fd", fontSize: 12, fontWeight: 800, letterSpacing: "0.16em" }}>COMING SOON</p>
              <h2 id="facebookNoticeTitle" style={{ margin: "0 0 12px", fontSize: 24, lineHeight: 1.25 }}>Facebook Login is on the way</h2>
              <p style={{ margin: "0 0 24px", color: "#cbd5e1", fontSize: 14, lineHeight: 1.65 }}>We’re working on bringing Facebook sign-in to Brahma. For now, please continue with Google or email.</p>
              <button
                type="button"
                className="primaryLoginButton"
                onClick={() => setFacebookNoticeOpen(false)}
              >
                Got it
              </button>
            </section>
          </div>
        )}

        {/* Messages */}
        {message && <p className="loginMessage">{message}</p>}

        {error && <p className="loginError">{error}</p>}

        {/* Sign In / Sign Up */}
        <div className="authSwitch">
          {mode === "signin" ? (
            <>
              <span>Don't have an account?</span>

              <button
                type="button"
                onClick={() => switchMode("signup")}
                disabled={loading}
              >
                Sign Up
              </button>
            </>
          ) : (
            <>
              <span>Already have an account?</span>

              <button
                type="button"
                onClick={() => switchMode("signin")}
                disabled={loading}
              >
                Sign In
              </button>
            </>
          )}
        </div>

        {/* Safety */}
        <p className="loginFooter">
          AI prepares. You approve. Nothing is published automatically.
        </p>
      </section>
    </main>
  );
}
