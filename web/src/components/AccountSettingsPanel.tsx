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
  const [hasBrahmaPassword, setHasBrahmaPassword] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [lastSignInAt, setLastSignInAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [securityError, setSecurityError] = useState("");
  const [securityMessage, setSecurityMessage] = useState("");

  const passwordEnabled = hasBrahmaPassword;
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
            .select("full_name,username,age,avatar_url,has_brahma_password")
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
      setHasBrahmaPassword(profile?.has_brahma_password === true);
      const storedAvatar =
        profile?.avatar_url ??
        (typeof user.user_metadata?.avatar_url === "string"
          ? user.user_metadata.avatar_url
          : typeof user.user_metadata?.picture === "string"
            ? user.user_metadata.picture
            : "");

      if (storedAvatar.startsWith("profile-avatars:")) {
        const objectPath = storedAvatar.slice("profile-avatars:".length);
        const { data: signedAvatar } = await supabase.storage
          .from("profile-avatars")
          .createSignedUrl(objectPath, 60 * 60 * 24 * 7);
        setAvatarUrl(signedAvatar?.signedUrl ?? "");
      } else {
        setAvatarUrl(storedAvatar);
      }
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    void loadAccount();
  }, [loadAccount]);

  useEffect(() => {
    if (!message) return;

    const timer = window.setTimeout(() => {
      setMessage("");
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!securityMessage) return;

    const timer = window.setTimeout(() => {
      setSecurityMessage("");
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [securityMessage]);

  useEffect(() => {
    if (!error) return;

    const timer = window.setTimeout(() => {
      setError("");
    }, 6000);

    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    if (!securityError) return;

    const timer = window.setTimeout(() => {
      setSecurityError("");
    }, 6000);

    return () => window.clearTimeout(timer);
  }, [securityError]);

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
      window.dispatchEvent(
        new CustomEvent("brahma-profile-updated", {
          detail: { fullName, username, avatarUrl },
        })
      );
      setMessage("Profile details saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Profile could not be saved.");
    } finally {
      setProfileSaving(false);
    }
  }

  async function uploadAvatar(file: File | null) {
    if (!file || avatarSaving) return;
    clearStatus();

    if (!file.type.startsWith("image/")) {
      setError("Choose a PNG, JPG, WEBP or GIF image.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Profile photo must be 5 MB or smaller.");
      return;
    }

    setAvatarSaving(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) throw new Error("Your session has expired.");

      const extension =
        file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ||
        file.type.split("/").pop()?.replace(/[^a-z0-9]/g, "") ||
        "jpg";
      const objectPath = `${user.id}/profile-${Date.now()}.${extension}`;
      const bucket = supabase.storage.from("profile-avatars");
      const { error: uploadError } = await bucket.upload(objectPath, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: false,
      });

      if (uploadError) throw uploadError;

      const storedAvatar = `profile-avatars:${objectPath}`;
      const { data: signedData, error: signedError } =
        await bucket.createSignedUrl(objectPath, 60 * 60 * 24 * 7);

      if (signedError || !signedData?.signedUrl) {
        await bucket.remove([objectPath]);
        throw signedError ?? new Error("Profile photo could not be secured.");
      }

      const nextAvatarUrl = signedData.signedUrl;

      // Remember the current avatar from the profile record (source of
      // truth) so its file can be deleted once the new one is saved.
      const { data: currentProfile } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("id", user.id)
        .maybeSingle();

      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          avatar_url: storedAvatar,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);

      if (profileError) {
        await bucket.remove([objectPath]);
        throw profileError;
      }

      await supabase.auth.updateUser({
        data: { avatar_url: storedAvatar },
      });

      // Delete the previous avatar file(s): whatever the profile record
      // pointed to, plus the auth-metadata copy if it differed.
      const previousStoredAvatars = [
        typeof currentProfile?.avatar_url === "string"
          ? currentProfile.avatar_url
          : "",
        typeof user.user_metadata?.avatar_url === "string"
          ? user.user_metadata.avatar_url
          : "",
      ];
      const previousPaths = [
        ...new Set(
          previousStoredAvatars
            .filter((value) => value.startsWith("profile-avatars:"))
            .map((value) => value.slice("profile-avatars:".length))
            .filter((path) => path && path !== objectPath)
        ),
      ];

      if (previousPaths.length > 0) {
        await bucket.remove(previousPaths);
      }

      setAvatarUrl(nextAvatarUrl);
      window.dispatchEvent(
        new CustomEvent("brahma-profile-updated", {
          detail: {
            fullName: draft.fullName,
            username: draft.username,
            avatarUrl: nextAvatarUrl,
          },
        })
      );
      setMessage("Profile photo updated.");
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Profile photo could not be updated."
      );
    } finally {
      setAvatarSaving(false);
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
    setSecurityError("");
    setSecurityMessage("");

    if (newPassword.length < 8) {
      setSecurityError("New password must contain at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityError("New passwords do not match.");
      return;
    }

    setPasswordSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateError) throw updateError;

      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) throw new Error("Your session has expired.");

      const { error: statusError } = await supabase
        .from("profiles")
        .update({ has_brahma_password: true, updated_at: new Date().toISOString() })
        .eq("id", user.id);
      if (statusError) throw statusError;

      setHasBrahmaPassword(true);
      setNewPassword("");
      setConfirmPassword("");
      setProviders((current) => [...new Set([...current, "email"])]);
      setSecurityMessage(
        passwordEnabled
          ? "Password changed securely."
          : "Brahma password added. You can now sign in with email or username too."
      );
    } catch (updateError) {
      setSecurityError(
        updateError instanceof Error
          ? updateError.message
          : "Password could not be changed."
      );
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <section className={`${styles.shell} mAccountSettings`} aria-busy={loading}>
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

      <div className={`${styles.identityCard} mIdentityCard`}>
        <div className={styles.avatar}>
          {
            avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable
              <img src={avatarUrl} alt="" />
            ) : (
              initials(displayName)
            )
          }
          <label className={styles.avatarAction} title="Change profile photo">
            <span aria-hidden="true">✎</span>
            <span className={styles.srOnly}>Change profile photo</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={avatarSaving}
              onChange={(event) => {
                void uploadAvatar(event.target.files?.[0] ?? null);
                event.currentTarget.value = "";
              }}
            />
          </label>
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

      <div className={`${styles.grid} mSettingsGrid`}>
        <div className={`${styles.panel} mSettingsPanel`}>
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

          {profileDirty && (
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} disabled={profileSaving} onClick={() => setDraft(saved)}>Discard</button>
            <button type="button" className={styles.primary} disabled={profileSaving} onClick={() => void saveProfile()}>{profileSaving ? "Saving…" : "Save profile"}</button>
          </div>
          )}
        </div>

        <div className={`${styles.panel} mSettingsPanel`}>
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

          <div className={styles.passwordGrid}>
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

          {securityError && <div className={styles.error} role="alert">{securityError}</div>}
          {securityMessage && <div className={styles.success} role="status">{securityMessage}</div>}
        </div>
      </div>
    </section>
  );
}
