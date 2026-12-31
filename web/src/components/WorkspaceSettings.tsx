"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import AccountSettingsPanel from "./AccountSettingsPanel";
import ThemeToggle from "./ThemeToggle";

import {
  DEFAULT_WORKSPACE_PREFERENCES,
  WorkspacePreferences,
  WorkspaceTab,
  applyWorkspaceAppearance,
  cacheWorkspacePreferences,
  normalizeWorkspacePreferences,
} from "@/lib/workspace-preferences";

import styles from "./WorkspaceSettings.module.css";

type Props = {
  onNavigate: (tab: WorkspaceTab) => void;
};

type ConfirmAction =
  | "cache"
  | "explorer"
  | "session"
  | "all-local"
  | null;

function formatStorageBytes(bytes: number | null) {
  if (bytes === null || !Number.isFinite(bytes)) return "Unavailable";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

const START_TABS: Array<{ value: WorkspaceTab; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "videos", label: "Videos" },
  { value: "trends", label: "Trends" },
  { value: "ai-studio", label: "AI Studio" },
  { value: "growth", label: "Growth" },
  { value: "comments", label: "Video Explorer" },
  { value: "analytics", label: "Analytics" },
];

export default function WorkspaceSettings({ onNavigate }: Props) {
  const [saved, setSaved] = useState<WorkspacePreferences>(
    DEFAULT_WORKSPACE_PREFERENCES
  );
  const [draft, setDraft] = useState<WorkspacePreferences>(
    DEFAULT_WORKSPACE_PREFERENCES
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  // BRAHMA_STORAGE_CONTROLS_V1
  const [confirmAction, setConfirmAction] =
    useState<ConfirmAction>(null);
  const [storageUsage, setStorageUsage] =
    useState<number | null>(null);
  const [storageQuota, setStorageQuota] =
    useState<number | null>(null);
  const [storageBusy, setStorageBusy] =
    useState(false);

  function navigate(tab: WorkspaceTab) {
    onNavigate(tab);

    window.requestAnimationFrame(() => {
      window.scrollTo({
        top: 0,
        behavior:
          draft.reduceMotion
            ? "auto"
            : "smooth",
      });
    });
  }

  const dirty = useMemo(
    () => JSON.stringify(saved) !== JSON.stringify(draft),
    [saved, draft]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/workspace/settings", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error ?? "Settings could not be loaded.");
      const next = normalizeWorkspacePreferences(data.settings);
      setSaved(next);
      setDraft(next);
      cacheWorkspacePreferences(next);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Settings could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    void load();
  }, [load]);

  const refreshStorageEstimate = useCallback(async () => {
    try {
      if (!navigator.storage?.estimate) {
        setStorageUsage(null);
        setStorageQuota(null);
        return;
      }

      const estimate = await navigator.storage.estimate();
      setStorageUsage(
        typeof estimate.usage === "number" ? estimate.usage : null
      );
      setStorageQuota(
        typeof estimate.quota === "number" ? estimate.quota : null
      );
    } catch {
      setStorageUsage(null);
      setStorageQuota(null);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    void refreshStorageEstimate();
  }, [refreshStorageEstimate]);

  useEffect(() => {
    applyWorkspaceAppearance(draft);
    return () => applyWorkspaceAppearance(saved);
  }, [draft, saved]);

  async function save() {
    if (!dirty || saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/workspace/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error ?? "Settings could not be saved.");
      const next = normalizeWorkspacePreferences(data.settings);
      setSaved(next);
      setDraft(next);
      cacheWorkspacePreferences(next);
      setMessage("Workspace preferences saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Settings could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function clearTemporaryCache() {
    if (storageBusy) return;
    setStorageBusy(true);
    setError("");
    setMessage("");

    try {
      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(
          names.map((name) => caches.delete(name))
        );
      }

      setConfirmAction(null);
      setMessage(
        "Temporary app files were cleared. Your account, saved items and cloud-saved projects remain safe."
      );
      await refreshStorageEstimate();
    } catch (cacheError) {
      setError(
        cacheError instanceof Error
          ? cacheError.message
          : "Temporary cache could not be cleared."
      );
    } finally {
      setStorageBusy(false);
    }
  }

  async function clearExplorerData() {
    const keys = Object.keys(window.localStorage).filter((key) =>
      key.startsWith("brahma-video-explorer-")
    );
    keys.forEach((key) => window.localStorage.removeItem(key));
    Object.keys(window.sessionStorage)
      .filter((key) => key.startsWith("brahma-video-explorer-") || key.startsWith("brahma-explorer-"))
      .forEach((key) => window.sessionStorage.removeItem(key));
    setConfirmAction(null);
    setMessage("Saved Explorer items and local watch history were cleared from this browser.");
    await refreshStorageEstimate();
  }

  async function clearSessionData() {
    const preferenceKeys = new Set([
      "brahma-workspace-last-tab-v1",
      "brahma-last-project-editor",
    ]);
    Object.keys(window.sessionStorage)
      .filter((key) => key.startsWith("brahma-") || preferenceKeys.has(key))
      .forEach((key) => window.sessionStorage.removeItem(key));
    setConfirmAction(null);
    setMessage("Temporary session data was cleared. Projects saved to your account were not changed.");
    await refreshStorageEstimate();
  }

  async function clearAllLocalData() {
    if (storageBusy) return;
    setStorageBusy(true);
    setError("");
    setMessage("");

    try {
      Object.keys(window.localStorage)
        .filter(
          (key) =>
            key.startsWith("brahma-") &&
            !key.startsWith("brahma-scope-v1:")
        )
        .forEach((key) => window.localStorage.removeItem(key));

      Object.keys(window.sessionStorage)
        .filter((key) => key.startsWith("brahma-"))
        .forEach((key) => window.sessionStorage.removeItem(key));

      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(
          names.map((name) => caches.delete(name))
        );
      }

      setConfirmAction(null);
      setMessage(
        "Local data for this signed-in workspace was cleared. Other Brahma accounts on this device, your account and cloud-saved projects remain safe."
      );
      await refreshStorageEstimate();
    } catch (clearError) {
      setError(
        clearError instanceof Error
          ? clearError.message
          : "Local app data could not be cleared."
      );
    } finally {
      setStorageBusy(false);
    }
  }

  const storagePercent =
    storageUsage !== null &&
    storageQuota !== null &&
    storageQuota > 0
      ? Math.min(100, (storageUsage / storageQuota) * 100)
      : 0;

  return (
    <section className={`contentSection mSettings ${styles.shell}`}>
      <div className={`${styles.hero} brahmaPageHero`}>
        <div>
          <span className={styles.eyebrow}>WORKSPACE SETTINGS</span>
          <h1>Make Brahma work your way</h1>
          <p>Only workspace-wide behavior lives here. Provider credentials and project-specific controls remain in their dedicated areas.</p>
        </div>
        {!loading && !dirty && <span className={styles.savedPill}>Saved ✓</span>}
      </div>

      {error && <div className={styles.error} role="alert">{error}</div>}
      {message && <div className={styles.success} role="status">{message}</div>}

      <AccountSettingsPanel />

      <div className={`${styles.grid} mSettingsGrid`} aria-busy={loading}>
        <div className={`${styles.panel} mSettingsPanel`}>
          <span className={styles.eyebrow}>STARTUP & NAVIGATION</span>
          <h2>Opening behavior</h2>
          <p className={styles.description}>Choose where the workspace opens. Last-tab memory is temporary to this browser session.</p>
          <div className={`${styles.settingList} mSettingList`}>
            <label className={`${styles.setting} mSettingRow`}>
              <div><strong>Default start page</strong><span>Used when no remembered tab is available.</span></div>
              <select className={styles.select} value={draft.startTab} disabled={loading} onChange={(event) => setDraft((current) => ({ ...current, startTab: event.target.value as WorkspaceTab }))}>
                {START_TABS.map((tab) => <option value={tab.value} key={tab.value}>{tab.label}</option>)}
              </select>
            </label>
            <div className={`${styles.setting} mSettingRow`}>
              <div><strong>Remember the last open tab</strong><span>Restore it after refresh; closing the browser clears the temporary position.</span></div>
              <button type="button" className={`${styles.toggle} ${draft.rememberLastTab ? styles.toggleOn : ""}`} role="switch" aria-checked={draft.rememberLastTab} aria-label="Remember the last open tab" disabled={loading} onClick={() => setDraft((current) => ({ ...current, rememberLastTab: !current.rememberLastTab }))} />
            </div>
          </div>
        </div>

        <div className={`${styles.panel} mSettingsPanel`}>
          <span className={styles.eyebrow}>APPEARANCE</span>
          <h2>Interface preferences</h2>
          <p className={styles.description}>These choices apply immediately and are synced to your account after saving.</p>
          <div className={`${styles.settingList} mSettingList`}>
            <div className={`${styles.setting} mSettingRow`}>
              <div><strong>Theme</strong><span>Light or dark appearance. Applies instantly on this device.</span></div>
              <ThemeToggle />
            </div>
            <label className={`${styles.setting} mSettingRow`}>
              <div><strong>Content density</strong><span>Compact mode reduces spacing without removing information.</span></div>
              <select className={styles.select} value={draft.density} disabled={loading} onChange={(event) => setDraft((current) => ({ ...current, density: event.target.value === "compact" ? "compact" : "comfortable" }))}>
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </label>
            <div className={`${styles.setting} mSettingRow`}>
              <div><strong>Reduce motion</strong><span>Minimizes interface animation and smooth scrolling.</span></div>
              <button type="button" className={`${styles.toggle} ${draft.reduceMotion ? styles.toggleOn : ""}`} role="switch" aria-checked={draft.reduceMotion} aria-label="Reduce interface motion" disabled={loading} onClick={() => setDraft((current) => ({ ...current, reduceMotion: !current.reduceMotion }))} />
            </div>
          </div>
        </div>

        <div className={`${styles.panel} mSettingsPanel`}>
          <span className={styles.eyebrow}>SAFETY</span>
          <h2>Protected actions</h2>
          <p className={styles.description}>Core safeguards are visible here but cannot be weakened accidentally.</p>
          <div className={`${styles.settingList} mSettingList`}>
            <div className={`${styles.setting} mSettingRow`}><div><strong>Human publishing approval</strong><span>Every YouTube publish action requires explicit confirmation.</span></div><span className={styles.locked}>Always required</span></div>
            <div className={`${styles.setting} mSettingRow`}><div><strong>Automatic publishing</strong><span>Brahma never publishes generated work silently.</span></div><span className={styles.locked}>Disabled</span></div>
            <div className={`${styles.setting} mSettingRow`}><div><strong>Temporary production media</strong><span>Generated voice, visuals and render files follow the existing 48-hour cleanup policy.</span></div><span className={styles.locked}>48-hour retention</span></div>
          </div>
        </div>

        <div className={`${styles.panel} mSettingsPanel`}>
          <span className={styles.eyebrow}>CONNECTIONS</span>
          <h2>Manage dedicated controls</h2>
          <p className={styles.description}>Credentials are intentionally not duplicated in Settings.</p>
          <div className={`${styles.settingList} mSettingList`}>
            <div className={`${styles.setting} mSettingRow`}><div><strong>AI providers</strong><span>Keys, connection status, usage and fallback controls.</span></div><button type="button" className={styles.secondary} onClick={() => navigate("providers")}>Open Providers →</button></div>
            <div className={`${styles.setting} mSettingRow`}><div><strong>AI Controls</strong><span>Choose which provider handles each task.</span></div><button type="button" className={styles.secondary} onClick={() => navigate("provider-controls")}>Open AI Controls →</button></div>
            <div className={`${styles.setting} mSettingRow`}><div><strong>YouTube reporting</strong><span>Connection health and channel reports are available in Analytics.</span></div><button type="button" className={styles.secondary} onClick={() => navigate("analytics")}>Open Analytics →</button></div>
          </div>
        </div>
      </div>

      <div className={`${styles.dangerPanel} mSettingsPanel mDangerPanel`}>
        <span className={styles.eyebrow}>STORAGE & DATA</span>
        <h2>Browser storage controls</h2>
        <p className={styles.description}>These controls only remove browser data for the signed-in workspace. Other Brahma accounts on this device, connected services, published videos and cloud-saved projects remain safe.</p>

        <div className={styles.storageSummary}>
          <div>
            <strong>Local storage usage</strong>
            <span>
              {formatStorageBytes(storageUsage)} used
              {storageQuota !== null
                ? ` of approximately ${formatStorageBytes(storageQuota)} available`
                : " in this browser"}
            </span>
          </div>
          <div className={styles.storageMeter} aria-hidden="true">
            <span style={{ width: `${Math.max(storagePercent > 0 ? 2 : 0, storagePercent)}%` }} />
          </div>
        </div>

        <div className={`${styles.dangerRow} mSettingRow mDangerRow`}>
          <div><strong>Temporary app cache</strong><p className={styles.note}>Removes temporary app files from this device. Your account, saved items and projects remain safe.</p></div>
          {confirmAction === "cache" ? <div className={styles.actions}><button type="button" className={styles.secondary} disabled={storageBusy} onClick={() => setConfirmAction(null)}>Cancel</button><button type="button" className={styles.danger} disabled={storageBusy} onClick={() => void clearTemporaryCache()}>{storageBusy ? "Clearing…" : "Confirm clear"}</button></div> : <button type="button" className={styles.secondary} disabled={storageBusy} onClick={() => setConfirmAction("cache")}>Clear cache</button>}
        </div>

        <div className={`${styles.dangerRow} mSettingRow mDangerRow`}>
          <div><strong>Explorer saved items and watch history</strong><p className={styles.note}>Removes locally saved videos, playlists, custom names and watch history.</p></div>
          {confirmAction === "explorer" ? <div className={styles.actions}><button type="button" className={styles.secondary} disabled={storageBusy} onClick={() => setConfirmAction(null)}>Cancel</button><button type="button" className={styles.danger} disabled={storageBusy} onClick={() => void clearExplorerData()}>Confirm clear</button></div> : <button type="button" className={styles.danger} disabled={storageBusy} onClick={() => setConfirmAction("explorer")}>Clear Explorer data</button>}
        </div>
        <div className={`${styles.dangerRow} mSettingRow mDangerRow`}>
          <div><strong>Temporary session state</strong><p className={styles.note}>Clears current searches, open panels and temporary playback positions.</p></div>
          {confirmAction === "session" ? <div className={styles.actions}><button type="button" className={styles.secondary} disabled={storageBusy} onClick={() => setConfirmAction(null)}>Cancel</button><button type="button" className={styles.danger} disabled={storageBusy} onClick={() => void clearSessionData()}>Confirm clear</button></div> : <button type="button" className={styles.danger} disabled={storageBusy} onClick={() => setConfirmAction("session")}>Clear session</button>}
        </div>
        <div className={styles.dangerRow + " " + styles.criticalRow}>
          <div><strong>Current workspace data</strong><p className={styles.note}>Removes saved items, watch history, playback positions, temporary files and interface state for this signed-in workspace. Other accounts on this device remain separate and safe.</p></div>
          {confirmAction === "all-local" ? <div className={styles.actions}><button type="button" className={styles.secondary} disabled={storageBusy} onClick={() => setConfirmAction(null)}>Cancel</button><button type="button" className={styles.danger} disabled={storageBusy} onClick={() => void clearAllLocalData()}>{storageBusy ? "Clearing…" : "Yes, clear local data"}</button></div> : <button type="button" className={styles.danger} disabled={storageBusy} onClick={() => setConfirmAction("all-local")}>Clear all local data</button>}
        </div>
      </div>

      <div className={`${styles.saveBar} ${dirty ? styles.saveBarFloating : ""}`}>
        <span className={styles.note}>{dirty ? "You have unsaved workspace changes." : "Workspace preferences are up to date."}</span>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={!dirty || saving} onClick={() => setDraft(saved)}>Discard</button>
          <button type="button" className={styles.secondary} disabled={saving} onClick={() => setDraft(DEFAULT_WORKSPACE_PREFERENCES)}>Reset defaults</button>
          <button type="button" className={styles.primary} disabled={!dirty || saving} onClick={() => void save()}>{saving ? "Saving…" : "Save settings"}</button>
        </div>
      </div>

      <div className={`${styles.legalPanel} mSettingsPanel mLegalPanel`}>
        <div>
          <span className={styles.eyebrow}>ABOUT</span>
          <h2>Brahma</h2>
          <p className={styles.description}>AI YouTube creation workspace. Your projects, providers and channel tools in one place.</p>
        </div>
        <div className={styles.legalLinks}>
          <button type="button" className={styles.secondary} onClick={() => navigate("help-support")}>Help &amp; Support</button>
          <button type="button" className={styles.secondary} onClick={() => navigate("overview")}>Back to Home</button>
        </div>
      </div>

      <div className={`${styles.legalPanel} mSettingsPanel mLegalPanel`}>
        <div>
          <span className={styles.eyebrow}>LEGAL & POLICIES</span>
          <h2>Transparency matters</h2>
          <p className={styles.description}>
            Review how Brahma handles your information and the terms for using the workspace.
          </p>
        </div>
        <div className={styles.legalLinks}>
          <a href="/privacy">Privacy Policy <span aria-hidden="true">↗</span></a>
          <a href="/terms">Terms &amp; Conditions <span aria-hidden="true">↗</span></a>
        </div>
      </div>

    </section>
  );
}

