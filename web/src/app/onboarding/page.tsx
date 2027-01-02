"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import BrahmaMark from "@/components/BrahmaMark";

export default function OnboardingPage() {
  const supabase = createClient();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [age, setAge] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadProfile() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/login");
        return;
      }

      setAccountEmail(user.email ?? "");

      const suggestedName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : typeof user.user_metadata?.name === "string"
            ? user.user_metadata.name
            : "";

      if (suggestedName) {
        setFullName((current) => current || suggestedName);
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("username, full_name, age")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.full_name) {
        setFullName(profile.full_name);
      }

      if (profile?.username) {
        setUsername(profile.username);
      }

      if (profile?.age) {
        setAge(String(profile.age));
      }

      setLoading(false);
    }

    loadProfile();
  }, [router, supabase]);

  async function handleSubmit(event: React.SubmitEvent) {
    event.preventDefault();

    setError("");

    const cleanName = fullName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const numericAge = Number(age);

    if (cleanName.length < 2) {
      setError("Please enter your full name.");
      return;
    }

    if (!/^[a-z0-9_]+$/.test(cleanUsername)) {
      setError(
        "Username can only contain lowercase letters, numbers and underscores."
      );
      return;
    }

    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
      setError("Username must be between 3 and 30 characters.");
      return;
    }

    if (!Number.isInteger(numericAge) || numericAge < 13 || numericAge > 120) {
      setError("Please enter a valid age.");
      return;
    }

    if (password.length < 8) {
      setError("Create a password with at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/login");
        return;
      }

      // First-time password setup also triggers Supabase's
      // "password changed" security email. Mark it beforehand so the
      // email template can send the welcome version instead. The mark
      // is cleared once setup completes, so a later real password
      // change still gets the security version.
      const { data: existingProfile } = await supabase
        .from("profiles")
        .select("has_brahma_password")
        .eq("id", user.id)
        .maybeSingle();

      const isFirstPassword = !existingProfile?.has_brahma_password;

      if (isFirstPassword) {
        await supabase.auth.updateUser({
          data: { brahma_first_password: "yes" },
        });
      }

      const { error: passwordError } =
        await supabase.auth.updateUser({ password });

      if (passwordError) {
        setError(passwordError.message);
        return;
      }

      const { error: saveError } = await supabase.from("profiles").upsert({
        id: user.id,
        full_name: cleanName,
        username: cleanUsername,
        age: numericAge,
        has_brahma_password: true,
        updated_at: new Date().toISOString(),
      });

      if (saveError) {
        if (saveError.code === "23505") {
          setError("That username is already taken. Please choose another.");
        } else {
          setError(saveError.message);
        }

        return;
      }

      const { error: completionError } = await supabase
        .from("brahma_account_onboarding")
        .upsert({
          user_id: user.id,
          completed_at: new Date().toISOString(),
        });

      if (completionError) {
        setError(
          "Your profile was saved, but setup could not be completed. Please try again."
        );
        return;
      }

      if (isFirstPassword) {
        // Best effort: setup is already complete, so a failure here
        // must not block entering Brahma.
        await supabase.auth.updateUser({
          data: { brahma_first_password: "" },
        });
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await supabase.auth.signOut();
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  if (loading) {
    return (
      <main className="loginPage workspaceLoading" aria-busy="true">
        <section className="loginCard">
          <BrahmaMark />
          <span className="cardEyebrow">BRAHMA WORKSPACE</span>
          <h1>Loading your profile…</h1>
          <p>Please wait a moment.</p>
          <span className="workspaceLoadingSpinner" aria-hidden="true" />
        </section>
      </main>
    );
  }

  return (
    <main className="loginPage">
      <section className="loginCard onboardingCard">
        <button type="button" className="brahmaBackButton" aria-label="Go back" onClick={handleSignOut} disabled={signingOut || saving}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          <span>Back</span>
        </button>
        <div className="loginBrand">
          <BrahmaMark />

          <div>
            <strong>BRAHMA</strong>
            <span>YouTube creator workspace</span>
          </div>
        </div>

        <div className="loginHeader">
          <h1>Let&apos;s set up your profile</h1>
          <p>
            Tell us a little about yourself. You can change these details
            later.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="loginForm">
          <label htmlFor="fullName">Full name</label>

          <input
            id="fullName"
            type="text"
            placeholder="Your full name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            autoComplete="name"
            required
          />

          <label htmlFor="username">Username</label>

          <input
            id="username"
            type="text"
            placeholder="your_username"
            value={username}
            onChange={(event) =>
              setUsername(event.target.value.toLowerCase())
            }
            autoComplete="username"
            minLength={3}
            maxLength={30}
            required
          />

          <p className="fieldHint">
            Your username must be unique and can contain letters, numbers and
            underscores.
          </p>

          <label htmlFor="brahmaPassword">Create Brahma password</label>

          <input
            id="brahmaPassword"
            type="password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />

          <label htmlFor="confirmBrahmaPassword">Confirm password</label>

          <input
            id="confirmBrahmaPassword"
            type="password"
            placeholder="Enter it again"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />

          <p className="fieldHint">
            You can later sign in as {username || "your username"} or {accountEmail || "your email"}.
          </p>

          <label htmlFor="age">Age</label>

          <input
            id="age"
            type="number"
            placeholder="Your age"
            value={age}
            onChange={(event) => setAge(event.target.value)}
            min={13}
            max={120}
            required
          />

          {error && <p className="loginError">{error}</p>}

          <button
            className="primaryLoginButton"
            type="submit"
            disabled={saving}
          >
            {saving ? "Saving..." : "Continue →"}
          </button>
        </form>

        <p className="loginFooter">
          {accountEmail
            ? `Signed in as ${accountEmail}. Wrong account?`
            : "Wrong account?"}
        </p>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut || saving}
          style={{
            width: "100%",
            marginTop: 8,
            padding: "12px 16px",
            borderRadius: 12,
            border: "1px solid rgba(148, 163, 184, 0.45)",
            background: "transparent",
            color: "inherit",
            fontSize: 15,
            fontWeight: 600,
            cursor: signingOut ? "wait" : "pointer",
          }}
        >
          {signingOut ? "Signing out..." : "Sign out / Use another account"}
        </button>
      </section>
    </main>
  );
}
