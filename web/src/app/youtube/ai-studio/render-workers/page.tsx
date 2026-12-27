"use client";

import { useCallback, useEffect, useState } from "react";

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

  const loadDevices = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const response = await fetch("/api/youtube/ai-studio/render-workers/devices", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load devices.");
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
      if (!response.ok) throw new Error(body.error || "Could not create pairing code.");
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
      if (!response.ok) throw new Error(body.error || "Could not update device.");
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
      if (!response.ok) throw new Error(body.error || "Could not revoke device.");
      setNotice(`Access revoked for ${device.device_name}.`);
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke device.");
    } finally {
      setBusy(false);
    }
  }

  async function copyPairingCode() {
    try {
      await navigator.clipboard.writeText(pairingCode);
      setNotice("Pairing code copied. Treat it like a temporary secret.");
    } catch {
      setError("Clipboard access failed. Select and copy the pairing code manually.");
    }
  }

  const activeDevices = devices.filter((device) => !device.revoked_at);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <header className="space-y-2">
        <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">AI Studio</p>
        <h1 className="text-3xl font-semibold">Desktop render workers</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Let an opted-in computer render your approved videos locally with FFmpeg. Rendering pauses when that
          computer is offline or asleep. No cloud render server is provisioned by this page.
        </p>
      </header>

      {error ? <p role="alert" className="rounded-lg border border-red-500/40 p-3 text-sm">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p> : null}

      <section className="space-y-3 rounded-xl border p-5">
        <h2 className="text-xl font-semibold">Pair a computer</h2>
        <p className="text-sm text-muted-foreground">
          Create a single-use code that expires in five minutes. Only enter it into the official Brahma desktop
          pairing command. Never share the device credential generated by pairing.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void createPairingCode()}
          className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-50"
        >
          {busy ? "Please wait…" : "Generate pairing code"}
        </button>
        {pairingCode ? (
          <div className="space-y-2 rounded-lg bg-muted p-4">
            <p className="break-all font-mono text-lg tracking-wider">{pairingCode}</p>
            <p className="text-xs text-muted-foreground">
              {pairingExpiresAt
                ? `Expires at ${new Date(pairingExpiresAt).toLocaleTimeString()} (local time). Generate a new code if this one expires.`
                : "This code expires in five minutes."}
            </p>
            <button type="button" onClick={() => void copyPairingCode()} className="rounded-lg border px-3 py-2 text-sm">
              Copy code
            </button>
          </div>
        ) : null}
      </section>

      <section className="space-y-3 rounded-xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Your computers</h2>
            <p className="text-sm text-muted-foreground">Disable a device to pause it, or revoke access permanently.</p>
          </div>
          <button type="button" onClick={() => void loadDevices()} disabled={loading || busy} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
            Refresh
          </button>
        </div>
        {loading ? <p className="text-sm text-muted-foreground">Loading devices…</p> : null}
        {!loading && devices.length === 0 ? <p className="text-sm text-muted-foreground">No devices paired yet.</p> : null}
        <div className="space-y-3">
          {devices.map((device) => (
            <article key={device.id} className="space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-medium">{device.device_name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {device.platform} · {device.revoked_at ? "Revoked" : device.enabled ? "Enabled" : "Paused"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Last seen: {device.last_seen_at ? new Date(device.last_seen_at).toLocaleString() : "Not connected yet"}
                  </p>
                </div>
                {!device.revoked_at ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy} onClick={() => void updateDevice(device, { enabled: !device.enabled })} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
                      {device.enabled ? "Pause" : "Enable"}
                    </button>
                    <button type="button" disabled={busy} onClick={() => void revokeDevice(device)} className="rounded-lg border border-red-500/40 px-3 py-2 text-sm disabled:opacity-50">
                      Revoke
                    </button>
                  </div>
                ) : null}
              </div>
              {!device.revoked_at ? (
                <label className="flex flex-wrap items-center gap-3 text-sm">
                  FFmpeg thread limit
                  <select
                    value={String(device.resource_limit_percent)}
                    disabled={busy}
                    onChange={(event) => void updateDevice(device, { resourceLimitPercent: Number(event.target.value) })}
                    className="rounded-lg border bg-background px-3 py-2"
                  >
                    {[10, 25, 50, 75, 100].map((value) => <option key={value} value={value}>{value}%</option>)}
                  </select>
                  <span className="text-xs text-muted-foreground">Best-effort thread cap, not a strict CPU quota.</span>
                </label>
              ) : null}
            </article>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{activeDevices.length} active device(s).</p>
      </section>
    </main>
  );
}
