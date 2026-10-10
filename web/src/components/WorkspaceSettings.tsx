"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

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
  const [confirmAction, setConfirmAction] = useState<"explorer" | "session" | null>(null);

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
    void load();
  }, [load]);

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

  function clearExplorerData() {
    const keys = Object.keys(window.localStorage).filter((key) =>
      key.startsWith("brahma-video-explorer-")
    );
    keys.forEach((key) => window.localStorage.removeItem(key));
    Object.keys(window.sessionStorage)
      .filter((key) => key.startsWith("brahma-video-explorer-") || key.startsWith("brahma-explorer-"))
      .forEach((key) => window.sessionStorage.removeItem(key));
    setConfirmAction(null);
    setMessage("Saved Explorer items and local watch history were cleared from this browser.");
  }

  function clearSessionData() {
    const preferenceKeys = new Set([
      "brahma-workspace-last-tab-v1",
      "brahma-last-project-editor",
    ]);
    Object.keys(window.sessionStorage)
      .filter((key) => key.startsWith("brahma-") || preferenceKeys.has(key))
      .forEach((key) => window.sessionStorage.removeItem(key));
    setConfirmAction(null);
    setMessage("Temporary browser session state was cleared. Database projects were not changed.");
  }

  return (
    <section className={`contentSection ${styles.shell}`}>
      <div className={styles.hero}>
        <div>
          <span className={styles.eyebrow}>WORKSPACE SETTINGS</span>
          <h1>Make Brahma work your way</h1>
          <p>Only workspace-wide behavior lives here. Provider credentials and project-specific controls remain in their dedicated areas.</p>
        </div>
        {!loading && !dirty && <span className={styles.savedPill}>Saved ✓</span>}
      </div>

      {error && <div className={styles.error} role="alert">{error}</div>}
      {message && <div className={styles.success} role="status">{message}</div>}

      <div className={styles.grid} aria-busy={loading}>
        <div className={styles.panel}>
          <span className={styles.eyebrow}>STARTUP & NAVIGATION</span>
          <h2>Opening behavior</h2>
          <p className={styles.description}>Choose where the workspace opens. Last-tab memory is temporary to this browser session.</p>
          <div className={styles.settingList}>
            <label className={styles.setting}>
              <div><strong>Default start page</strong><span>Used when no remembered tab is available.</span></div>
              <select className={styles.select} value={draft.startTab} disabled={loading} onChange={(event) => setDraft((current) => ({ ...current, startTab: event.target.value as WorkspaceTab }))}>
                {START_TABS.map((tab) => <option value={tab.value} key={tab.value}>{tab.label}</option>)}
              </select>
            </label>
            <div className={styles.setting}>
              <div><strong>Remember the last open tab</strong><span>Restore it after refresh; closing the browser clears the temporary position.</span></div>
              <button type="button" className={`${styles.toggle} ${draft.rememberLastTab ? styles.toggleOn : ""}`} role="switch" aria-checked={draft.rememberLastTab} aria-label="Remember the last open tab" disabled={loading} onClick={() => setDraft((current) => ({ ...current, rememberLastTab: !current.rememberLastTab }))} />
            </div>
          </div>
        </div>

        <div className={styles.panel}>
          <span className={styles.eyebrow}>APPEARANCE</span>
          <h2>Interface preferences</h2>
          <p className={styles.description}>These choices apply immediately and are synced to your account after saving.</p>
          <div className={styles.settingList}>
            <label className={styles.setting}>
              <div><strong>Content density</strong><span>Compact mode reduces spacing without removing information.</span></div>
              <select className={styles.select} value={draft.density} disabled={loading} onChange={(event) => setDraft((current) => ({ ...current, density: event.target.value === "compact" ? "compact" : "comfortable" }))}>
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </label>
            <div className={styles.setting}>
              <div><strong>Reduce motion</strong><span>Minimizes interface animation and smooth scrolling.</span></div>
              <button type="button" className={`${styles.toggle} ${draft.reduceMotion ? styles.toggleOn : ""}`} role="switch" aria-checked={draft.reduceMotion} aria-label="Reduce interface motion" disabled={loading} onClick={() => setDraft((current) => ({ ...current, reduceMotion: !current.reduceMotion }))} />
            </div>
          </div>
        </div>

        <div className={styles.panel}>
          <span className={styles.eyebrow}>SAFETY</span>
          <h2>Protected actions</h2>
          <p className={styles.description}>Core safeguards are visible here but cannot be weakened accidentally.</p>
          <div className={styles.settingList}>
            <div className={styles.setting}><div><strong>Human publishing approval</strong><span>Every YouTube publish action requires explicit confirmation.</span></div><span className={styles.locked}>Always required</span></div>
            <div className={styles.setting}><div><strong>Automatic publishing</strong><span>Brahma never publishes generated work silently.</span></div><span className={styles.locked}>Disabled</span></div>
            <div className={styles.setting}><div><strong>Temporary production media</strong><span>Generated voice, visuals and render files follow the existing 48-hour cleanup policy.</span></div><span className={styles.locked}>48-hour retention</span></div>
          </div>
        </div>

        <div className={styles.panel}>
          <span className={styles.eyebrow}>CONNECTIONS</span>
          <h2>Manage dedicated controls</h2>
          <p className={styles.description}>Credentials are intentionally not duplicated in Settings.</p>
          <div className={styles.settingList}>
            <div className={styles.setting}><div><strong>AI providers</strong><span>Keys, connection status, usage and fallback controls.</span></div><button type="button" className={styles.secondary} onClick={() => navigate("providers")}>Open Providers →</button></div>
            <div className={styles.setting}><div><strong>YouTube reporting</strong><span>Connection health and channel reports are available in Analytics.</span></div><button type="button" className={styles.secondary} onClick={() => navigate("analytics")}>Open Analytics →</button></div>
          </div>
        </div>
      </div>

      <div className={styles.dangerPanel}>
        <span className={styles.eyebrow}>LOCAL DATA CONTROLS</span>
        <h2>Browser data</h2>
        <p className={styles.description}>These actions affect only this browser. They do not delete AI Studio projects, published videos or Supabase records.</p>
        <div className={styles.dangerRow}>
          <div><strong>Explorer saved items and watch history</strong><p className={styles.note}>Removes locally saved videos, playlists, custom names and watch history.</p></div>
          {confirmAction === "explorer" ? <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => setConfirmAction(null)}>Cancel</button><button type="button" className={styles.danger} onClick={clearExplorerData}>Confirm clear</button></div> : <button type="button" className={styles.danger} onClick={() => setConfirmAction("explorer")}>Clear Explorer data</button>}
        </div>
        <div className={styles.dangerRow}>
          <div><strong>Temporary session state</strong><p className={styles.note}>Clears current searches, open panels and temporary playback positions.</p></div>
          {confirmAction === "session" ? <div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => setConfirmAction(null)}>Cancel</button><button type="button" className={styles.danger} onClick={clearSessionData}>Confirm clear</button></div> : <button type="button" className={styles.danger} onClick={() => setConfirmAction("session")}>Clear session</button>}
        </div>
      </div>

      <div className={styles.saveBar}>
        <span className={styles.note}>{dirty ? "You have unsaved workspace changes." : "Workspace preferences are up to date."}</span>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} disabled={!dirty || saving} onClick={() => setDraft(saved)}>Discard</button>
          <button type="button" className={styles.secondary} disabled={saving} onClick={() => setDraft(DEFAULT_WORKSPACE_PREFERENCES)}>Reset defaults</button>
          <button type="button" className={styles.primary} disabled={!dirty || saving} onClick={() => void save()}>{saving ? "Saving…" : "Save settings"}</button>
        </div>
      </div>
    </section>
  );
}
