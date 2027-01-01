"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./RenderWorkers.module.css";

type RenderWorkerDevice = {
  id: string;
  device_name: string;
  platform: string;
  enabled: boolean;
  resource_limit_percent: number;
  last_seen_at: string | null;
  created_at: string;
  revoked_at: string | null;
};

export default function RenderWorkersPage() {
  const [devices, setDevices] = useState<RenderWorkerDevice[]>([]);
  const [pairingCode, setPairingCode] = useState("");
  const [pairingExpiresAt, setPairingExpiresAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const loadDevices = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const response = await fetch("/api/youtube/ai-studio/render-workers/devices", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(response.status === 401 ? "Please sign in again to see your computers." : "Could not load your computers. Please tap Refresh.");
      setDevices(body.devices ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load devices.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDevices(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadDevices]);

  async function createPairingCode() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/youtube/ai-studio/render-workers/pairing", { method: "POST" });
      const body = await response.json();
      if (!response.ok) throw new Error(response.status === 401 ? "Please sign in again, then create a code." : response.status === 429 ? "You already have three fresh codes. Please wait five minutes, then try again." : "Could not create a code. Please try again.");
      setPairingCode(body.code);
      setPairingExpiresAt(Date.now() + Number(body.expiresInSeconds || 300) * 1000);
      setNotice("Pairing code created. Use it once in the desktop worker pairing command before it expires.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create pairing code.");
    } finally {
      setBusy(false);
    }
  }

  async function updateDevice(device: RenderWorkerDevice, patch: { enabled?: boolean; resourceLimitPercent?: number }) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/youtube/ai-studio/render-workers/devices", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId: device.id, ...patch }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error("Could not save that change. Please try again.");
      setNotice("Device settings updated.");
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update device.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeDevice(device: RenderWorkerDevice) {
    if (!window.confirm(`Revoke render access for "${device.device_name}"? This cannot be undone.`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/youtube/ai-studio/render-workers/devices?id=${encodeURIComponent(device.id)}`, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) throw new Error("Could not remove that computer. Please try again.");
      setNotice(`Access revoked for ${device.device_name}.`);
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke device.");
    } finally {
      setBusy(false);
    }
  }

  async function copyText(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(message);
    } catch {
      setError("Copy did not work. Please select the text and copy it manually.");
    }
  }

  const pairCommand = [
    "git clone https://github.com/Adityagithubhack/Automation-Hub-Brahma.git",
    "cd Automation-Hub-Brahma/web/desktop-render-worker",
    "npm install",
    "BRAHMA_API_BASE_URL=https://automation-hub-brahma.vercel.app npm run pair",
  ].join("\n");

  useEffect(() => {
    if (!pairingExpiresAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [pairingExpiresAt]);

  const secondsLeft = pairingExpiresAt ? Math.max(0, Math.ceil((pairingExpiresAt - now) / 1000)) : 0;
  const activeDevices = devices.filter((device) => !device.revoked_at);

  return (
    <main className={styles.page}>
      <a className={styles.back} href="/dashboard">‹ Back to Brahma</a>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>AI Studio</p>
        <h1>Desktop render worker</h1>
        <p>
          Use your own computer to make your finished videos. It is optional and free.
          Brahma already makes videos without it — this only helps when your computer is on.
        </p>
      </header>

      {error ? <p role="alert" className={styles.alert}>{error}</p> : null}
      {notice ? <p role="status" className={styles.notice}>{notice}</p> : null}

      <section className={styles.card}>
        <h2>How it works</h2>
        <p className={styles.sub}>Three simple steps. You only do this once for each computer.</p>
        <div className={styles.steps}>
          <div className={styles.step}>
            <span className={styles.stepNum}>1</span>
            <h3>Create a code</h3>
            <p>Tap the button below. You will get a one-time code that works for five minutes.</p>
          </div>
          <div className={styles.step}>
            <span className={styles.stepNum}>2</span>
            <h3>Connect your computer</h3>
            <p>On your computer, paste the ready-made lines below in Terminal, then paste your code when it asks.</p>
          </div>
          <div className={styles.step}>
            <span className={styles.stepNum}>3</span>
            <h3>Videos render there</h3>
            <p>When that computer is on, it can make your approved videos. Turn it off any time below.</p>
          </div>
        </div>
        <div className={styles.actions}>
          <button type="button" disabled={busy} onClick={() => void createPairingCode()} className={styles.primary}>
            {busy ? "Please wait…" : pairingCode ? "Create a new code" : "Create pairing code"}
          </button>
        </div>
        {pairingCode ? (
          <div className={styles.codeBox}>
            <p className={styles.codeLabel}>Your one-time code</p>
            <p className={styles.code}>{pairingCode}</p>
            <p className={styles.codeHint}>
              {secondsLeft > 0
                ? `Works for ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")} more. Do not share it with anyone.`
                : "This code has expired. Create a new one."}
            </p>
            <div className={styles.actions} style={{ justifyContent: "center" }}>
              <button type="button" onClick={() => void copyText(pairingCode, "Code copied. Paste it on your computer.")} className={styles.secondary}>Copy code</button>
            </div>
          </div>
        ) : null}

        <div className={styles.cmdBox}>
          <p><strong>On your computer</strong> — open Terminal (Mac/Linux) and paste these lines one by one. You need Node.js and FFmpeg installed first. When it asks for the code, paste the code from above.</p>
          <pre className={styles.cmd}>{pairCommand}</pre>
          <div className={styles.actions}>
            <button type="button" onClick={() => void copyText(pairCommand, "Computer lines copied. Paste them in Terminal on your computer.")} className={styles.secondary}>Copy computer lines</button>
          </div>
          <p style={{ marginTop: 16 }}>After pairing, it shows a secret key once. Keep it safe, then start the worker with <strong>npm start</strong> using that key as shown in the worker README. Your computer then appears under “Your computers” below.</p>
        </div>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <h2>Your computers</h2>
            <p className={styles.sub}>Pause a computer to stop it for now, or remove it forever.</p>
          </div>
          <button type="button" onClick={() => void loadDevices()} disabled={loading || busy} className={styles.secondary}>
            Refresh
          </button>
        </div>

        {loading ? (
          <div className={styles.skeleton} aria-label="Loading your computers"><div /><div /></div>
        ) : devices.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyIcon} aria-hidden="true">🖥️</div>
            <h3>No computer connected yet</h3>
            <p>That is completely fine. Brahma still makes your videos. Connect a computer only if you want it to help.</p>
          </div>
        ) : (
          <div className={styles.deviceList}>
            {devices.map((device) => (
              <article key={device.id} className={styles.device}>
                <div className={styles.deviceTop}>
                  <div>
                    <h3>{device.device_name}</h3>
                    <p className={styles.meta}>
                      {device.platform === "macos" ? "Mac" : device.platform === "windows" ? "Windows" : "Linux"}
                      {" · Last seen: "}
                      {device.last_seen_at ? new Date(device.last_seen_at).toLocaleString() : "not connected yet"}
                    </p>
                    <span className={`${styles.pill} ${device.revoked_at ? styles.pillDead : device.enabled ? styles.pillOn : styles.pillOff}`}>
                      <span className={styles.dot} />
                      {device.revoked_at ? "Removed" : device.enabled ? "Ready to render" : "Paused"}
                    </span>
                  </div>
                  {!device.revoked_at ? (
                    <div className={styles.deviceActions}>
                      <button type="button" disabled={busy} onClick={() => void updateDevice(device, { enabled: !device.enabled })} className={styles.secondary}>
                        {device.enabled ? "Pause" : "Turn on"}
                      </button>
                      <button type="button" disabled={busy} onClick={() => void revokeDevice(device)} className={styles.danger}>
                        Remove
                      </button>
                    </div>
                  ) : null}
                </div>
                {!device.revoked_at ? (
                  <label className={styles.limitRow}>
                    Computer power to use
                    <select
                      value={String(device.resource_limit_percent)}
                      disabled={busy}
                      onChange={(event) => void updateDevice(device, { resourceLimitPercent: Number(event.target.value) })}
                      className={styles.select}
                    >
                      {[10, 25, 50, 75, 100].map((value) => <option key={value} value={value}>{value}%</option>)}
                    </select>
                    <span className={styles.limitHint}>Lower keeps your computer smooth for other work.</span>
                  </label>
                ) : null}
              </article>
            ))}
          </div>
        )}
        {!loading && devices.length > 0 ? (
          <p className={styles.sub}>{activeDevices.length} connected computer{activeDevices.length === 1 ? "" : "s"}.</p>
        ) : null}
      </section>
    </main>
  );
}
