"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import BrahmaMark from "@/components/BrahmaMark";

type AuthMode = "signin" | "signup";

export default function LoginPage() {
  const supabase = createClient();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function clearMessages() {
    setMessage("");
    setError("");
  }

  async function handleEmailAuth(event: React.SubmitEvent) {
    event.preventDefault();

    setLoading(true);
    clearMessages();

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo:
              `${window.location.origin}/auth/callback`,
          },
        });

        if (error) {
          setError(error.message);
          return;
        }

        if (data.session) {
          window.location.assign("/onboarding");
          return;
        }

        setMessage(
          "Account created. Confirm your email to continue to your name and username setup."
        );
      } else {
        const response = await fetch("/api/auth/sign-in", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            identifier: email,
            password,
          }),
        });
        const data = await response.json();

        if (!response.ok) {
          setError(data?.error ?? "Unable to sign in.");
          return;
        }

        window.location.href = "/";
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function loginWithProvider(
    provider: "google" | "github" | "facebook"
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

    if (!email || !email.includes("@")) {
      setError("Enter your account email address first.");
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback`,
      });

      if (error) {
        setError(error.message);
      } else {
        setMessage("Password reset link sent. Check your email.");
      }
    } catch {
      setError("Unable to send the reset link.");
    } finally {
      setLoading(false);
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    clearMessages();
    setPassword("");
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
            {mode === "signin" ? "Welcome back" : "Create your account"}
          </h1>

          <p>
            {mode === "signin"
              ? "Sign in to continue creating, publishing and growing on YouTube."
              : "Create your Brahma workspace for YouTube creation and growth."}
          </p>
        </div>

        {/* Social Login */}
        <div className="socialLoginGrid">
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
            onClick={() => loginWithProvider("github")}
            disabled={loading}
          >
            <span>⌘</span>
            Continue with GitHub
          </button>

          <button
            className="socialButton"
            type="button"
            onClick={() => loginWithProvider("facebook")}
            disabled={loading}
          >
            <span>f</span>
            Continue with Facebook
          </button>
        </div>

        {/* Divider */}
        <div className="loginDivider">
          <span>or continue with email</span>
        </div>

        {/* Email / Password */}
        <form onSubmit={handleEmailAuth} className="loginForm">
          <label htmlFor="email">
            {mode === "signin" ? "Email or username" : "Email address"}
          </label>

          <input
            id="email"
            type={mode === "signin" ? "text" : "email"}
            placeholder={
              mode === "signin"
                ? "you@example.com or username"
                : "you@example.com"
            }
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />

          <label htmlFor="password">Password</label>

          <input
            id="password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={
              mode === "signin" ? "current-password" : "new-password"
            }
            minLength={6}
            required
          />

          {/* Forgot Password */}
          {mode === "signin" && (
            <button
              className="forgotButton"
              type="button"
              onClick={handleForgotPassword}
              disabled={loading}
            >
              Forgot password?
            </button>
          )}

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
                : "Create Account"}
          </button>
        </form>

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
