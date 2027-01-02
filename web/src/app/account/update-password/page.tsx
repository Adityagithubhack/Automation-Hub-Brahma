"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import BrahmaMark from "@/components/BrahmaMark";
import { createClient } from "@/lib/supabase/client";

export default function UpdatePasswordPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) throw updateError;
      setComplete(true);
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Your password could not be updated. Request a new reset link."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="loginPage">
      <section className="loginCard">
        <button type="button" className="brahmaBackButton" aria-label="Go back" onClick={() => router.push("/login")}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          <span>Back</span>
        </button>
        <div className="loginBrand">
          <BrahmaMark />
          <div>
            <strong>BRAHMA</strong>
            <span>Secure account recovery</span>
          </div>
        </div>

        <div className="loginHeader">
          <h1>{complete ? "Password updated" : "Choose a new password"}</h1>
          <p>
            {complete
              ? "Your Brahma sign-in password is ready."
              : "Create a new password for direct email or username sign-in."}
          </p>
        </div>

        {complete ? (
          <button
            type="button"
            className="primaryLoginButton"
            onClick={() => router.replace("/?platform=youtube&tab=settings")}
          >
            Continue to Brahma
          </button>
        ) : (
          <form className="loginForm" onSubmit={updatePassword}>
            <label htmlFor="newPassword">New password</label>
            <input
              id="newPassword"
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoFocus
            />

            <label htmlFor="confirmPassword">Confirm new password</label>
            <input
              id="confirmPassword"
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />

            <button
              className="primaryLoginButton"
              type="submit"
              disabled={loading}
            >
              {loading ? "Updating…" : "Update password"}
            </button>
          </form>
        )}

        {error && <p className="loginError" role="alert">{error}</p>}
      </section>
    </main>
  );
}
