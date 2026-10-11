"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { createClient } from "@/lib/supabase/client";

import styles from "./AccountSettingsPanel.module.css";

type ProfileDraft = {
  fullName: string;
  username: string;
  age: string;
};

const EMPTY_PROFILE: ProfileDraft = {
  fullName: "",
  username: "",
  age: "",
};

const PROVIDER_LABELS: Record<string, string> = {
  email: "Email & password",
  google: "Google",
  facebook: "Facebook",
};

function initials(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "B";
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

function formatDate(value: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export default function AccountSettingsPanel() {
  const supabase = useMemo(() => createClient(), []);
  const [saved, setSaved] = useState<ProfileDraft>(EMPTY_PROFILE);
  const [draft, setDraft] = useState<ProfileDraft>(EMPTY_PROFILE);
  const [email, setEmail] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [providers, setProviders] = useState<string[]>([]);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [lastSignInAt, setLastSignInAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const passwordEnabled = providers.includes("email");
  const profileDirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const displayName = draft.fullName || email || "Brahma creator";

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Your account details could not be loaded.");
      }

      const [{ data: profile, error: profileError }, identitiesResult] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("full_name,username,age,avatar_url")
            .eq("id", user.id)
            .maybeSingle(),
          supabase.auth.getUserIdentities(),
        ]);

      if (profileError) throw profileError;
      if (identitiesResult.error) throw identitiesResult.error;

      const next: ProfileDraft = {
        fullName:
          profile?.full_name ??
          (typeof user.user_metadata?.full_name === "string"
            ? user.user_metadata.full_name
            : typeof user.user_metadata?.name === "string"
              ? user.user_metadata.name
              : ""),
        username: profile?.username ?? "",
        age: profile?.age ? String(profile.age) : "",
      };

      const identityProviders =
        identitiesResult.data?.identities?.map((identity) => identity.provider) ?? [];
      const metadataProviders = Array.isArray(user.app_metadata?.providers)
        ? user.app_metadata.providers.filter(
            (provider): provider is string => typeof provider === "string"
          )
        : [];

      setSaved(next);
      setDraft(next);
      setEmail(user.email ?? "");
      setNewEmail(user.email ?? "");
      setProviders([...new Set([...identityProviders, ...metadataProviders])]);
      setAvatarUrl(
        profile?.avatar_url ??
          (typeof user.user_metadata?.avatar_url === "string"
            ? user.user_metadata.avatar_url
            : typeof user.user_metadata?.picture === "string"
              ? user.user_metadata.picture
              : "")
      );
      setCreatedAt(user.created_at ?? null);
      setLastSignInAt(user.last_sign_in_at ?? null);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Your account details could not be loaded."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  function clearStatus() {
    setError("");
    setMessage("");
  }

  async function saveProfile() {
    if (!profileDirty || profileSaving) return;
    clearStatus();

    const fullName = draft.fullName.trim();
    const username = draft.username.trim().toLowerCase();
    const age = Number(draft.age);

    if (fullName.length < 2) {
      setError("Enter your full name.");
      return;
    }

    if (!/^[a-z0-9_]{3,30}$/.test(username)) {
      setError("Username must be 3–30 characters using lowercase letters, numbers or underscores.");
      return;
    }

    if (!Number.isInteger(age) || age < 13 || age > 120) {
      setError("Enter a valid age between 13 and 120.");
      return;
    }

    setProfileSaving(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user) throw new Error("Your session has expired.");

      const { error: profileError } = await supabase.from("profiles").upsert({
        id: user.id,
        full_name: fullName,
        username,
        age,
        updated_at: new Date().toISOString(),
      });

      if (profileError) {
        if (profileError.code === "23505") {
          throw new Error("That username is already taken. Choose another one.");
        }
        throw profileError;
      }

      await supabase.auth.updateUser({ data: { full_name: fullName } });

      const next = { fullName, username, age: String(age) };
      setSaved(next);
      setDraft(next);
      setMessage("Profile details saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Profile could not be saved.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function requestEmailChange() {
    if (emailSaving) return;
    clearStatus();

    const nextEmail = newEmail.trim().toLowerCase();
    if (!nextEmail.includes("@")) {
      setError("Enter a valid new email address.");
      return;
    }
    if (nextEmail === email.toLowerCase()) {
      setError("Enter a different email address.");
      return;
    }

    setEmailSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        email: nextEmail,
      });
      if (updateError) throw updateError;
      setMessage(
        "Email change requested. Check the current and new inboxes for verification before the address changes."
      );
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Email change could not be requested."
      );
    } finally {
      setEmailSaving(false);
    }
  }

  async function changePassword() {
    if (passwordSaving) return;
    clearStatus();

    if (passwordEnabled && currentPassword.length < 1) {
      setError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must contain at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    if (currentPassword && currentPassword === newPassword) {
      setError("Choose a password different from your current password.");
      return;
    }

    setPasswordSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
        ...(passwordEnabled ? { current_password: currentPassword } : {}),
      });
      if (updateError) throw updateError;

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setProviders((current) => [...new Set([...current, "email"])]);
      setMessage(
        passwordEnabled
          ? "Password changed securely."
          : "Brahma password added. You can now sign in with email or username too."
      );
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Password could not be changed."
      );
    } finally {
      setPasswordSaving(false);
    }
  }

  async function sendPasswordReset() {
    if (resetSending || !email) return;
    clearStatus();
    setResetSending(true);

    try {
      const { error: resetError } =
        await supabase.auth.resetPasswordForEmail(email, {
          redirectTo:
            `${window.location.origin}/auth/callback?next=${encodeURIComponent(
              "/account/update-password"
            )}`,
        });

      if (resetError) throw resetError;
      setMessage(
        "Secure password reset email sent. Open its link on this device to choose a new password."
      );
    } catch (resetError) {
      setError(
        resetError instanceof Error
          ? resetError.message
          : "Password reset email could not be sent."
      );
    } finally {
      setResetSending(false);
    }
  }

  return (
    <section className={styles.shell} aria-busy={loading}>
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>ACCOUNT & IDENTITY</span>
          <h2>Your Brahma profile</h2>
          <p>Manage your creator identity and secure sign-in methods. YouTube channels and their workspace data are managed separately.</p>
        </div>
        <button type="button" className={styles.refresh} onClick={() => void loadAccount()} disabled={loading}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      {error && <div className={styles.error} role="alert">{error}</div>}
      {message && <div className={styles.success} role="status">{message}</div>}

      <div className={styles.identityCard}>
        <div className={styles.avatar} aria-hidden="true">
          {avatarUrl ? <img src={avatarUrl} alt="" /> : initials(displayName)}
        </div>
        <div className={styles.identityMain}>
          <strong>{displayName}</strong>
          <span>{email || "No account email"}</span>
          <div className={styles.providers}>
            {(providers.length ? providers : ["email"]).map((provider) => (
              <span key={provider}>{PROVIDER_LABELS[provider] ?? provider}</span>
            ))}
          </div>
        </div>
        <div className={styles.accountMeta}>
          <span>Member since <strong>{formatDate(createdAt)}</strong></span>
          <span>Last sign-in <strong>{formatDate(lastSignInAt)}</strong></span>
        </div>
      </div>

      <div className={styles.grid}>
        <div className={styles.panel}>
          <span className={styles.eyebrow}>PUBLIC PROFILE</span>
          <h3>Personal details</h3>
          <p className={styles.description}>Your username is globally unique across Brahma.</p>

          <div className={styles.formGrid}>
            <label>
              <span>Full name</span>
              <input value={draft.fullName} disabled={loading} autoComplete="name" onChange={(event) => setDraft((current) => ({ ...current, fullName: event.target.value }))} />
            </label>
            <label>
              <span>Username</span>
              <div className={styles.usernameInput}>
                <span>@</span>
                <input value={draft.username} disabled={loading} autoComplete="username" maxLength={30} onChange={(event) => setDraft((current) => ({ ...current, username: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") }))} />
              </div>
            </label>
            <label>
              <span>Age</span>
              <input type="number" min={13} max={120} value={draft.age} disabled={loading} onChange={(event) => setDraft((current) => ({ ...current, age: event.target.value }))} />
            </label>
          </div>

          <div className={styles.actions}>
            <button type="button" className={styles.secondary} disabled={!profileDirty || profileSaving} onClick={() => setDraft(saved)}>Discard</button>
            <button type="button" className={styles.primary} disabled={!profileDirty || profileSaving} onClick={() => void saveProfile()}>{profileSaving ? "Saving…" : "Save profile"}</button>
          </div>
        </div>

        <div className={styles.panel}>
          <span className={styles.eyebrow}>PRIMARY EMAIL</span>
          <h3>Email address</h3>
          <p className={styles.description}>
            {passwordEnabled
              ? "A verified email change is delivered through Brahma's secure email service."
              : "This address is currently managed by your connected social sign-in provider."}
          </p>

          <label className={styles.stackedField}>
            <span>{passwordEnabled ? "New email address" : "Account email"}</span>
            <input type="email" value={newEmail} disabled={loading || !passwordEnabled} autoComplete="email" onChange={(event) => setNewEmail(event.target.value)} />
          </label>

          {passwordEnabled ? (
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={emailSaving || newEmail.trim().toLowerCase() === email.toLowerCase()} onClick={() => void requestEmailChange()}>{emailSaving ? "Sending…" : "Verify new email"}</button>
            </div>
          ) : (
            <div className={styles.providerNotice}>Change the email through {providers.map((provider) => PROVIDER_LABELS[provider] ?? provider).join(" or ")}. Add a Brahma password below to enable direct email sign-in.</div>
          )}
        </div>

        <div className={`${styles.panel} ${styles.securityPanel}`}>
          <span className={styles.eyebrow}>SECURITY</span>
          <h3>{passwordEnabled ? "Change password" : "Add a Brahma password"}</h3>
          <p className={styles.description}>For security, Brahma never displays or emails your existing password.</p>

          {passwordEnabled && (
            <div className={styles.securityHint}>
              <div>
                <strong>Don’t know your current password?</strong>
                <span>Use a secure email link instead. This is also the correct option for accounts originally created with Google or Facebook.</span>
              </div>
              <button type="button" className={styles.secondary} disabled={resetSending || !email} onClick={() => void sendPasswordReset()}>
                {resetSending ? "Sending…" : "Email reset link"}
              </button>
            </div>
          )}

          <div className={styles.passwordGrid}>
            {passwordEnabled && (
              <label>
                <span>Current password</span>
                <input type="password" value={currentPassword} autoComplete="current-password" onChange={(event) => setCurrentPassword(event.target.value)} />
              </label>
            )}
            <label>
              <span>New password</span>
              <input type="password" minLength={8} value={newPassword} autoComplete="new-password" onChange={(event) => setNewPassword(event.target.value)} />
            </label>
            <label>
              <span>Confirm new password</span>
              <input type="password" minLength={8} value={confirmPassword} autoComplete="new-password" onChange={(event) => setConfirmPassword(event.target.value)} />
            </label>
          </div>

          <div className={styles.actions}>
            <button type="button" className={styles.primary} disabled={passwordSaving || !newPassword || !confirmPassword} onClick={() => void changePassword()}>{passwordSaving ? "Updating…" : passwordEnabled ? "Change password" : "Add password"}</button>
          </div>
        </div>
      </div>
    </section>
  );
}
