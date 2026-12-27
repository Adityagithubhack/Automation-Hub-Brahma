"use client";

import { useCallback, useEffect, useState } from "react";
import "./provider-hub.css";
import {
  CAPABILITY_LABELS,
  REQUIRED_CAPABILITIES,
  ROUTING_TASKS,
  capabilityCoverage,
  providersForCapability,
  type ProviderState,
  type RoutingTaskId,
  type TaskRouting,
} from "@/lib/ai-providers/routing-core";

const catalog = [
  { id: "groq", name: "Groq", mark: "G", category: "Text", required: true, tasks: ["Scripts", "Titles & descriptions", "Video insights", "Scene queries"], url: "https://console.groq.com/keys" },
  { id: "pollinations", name: "Pollinations", mark: "P", category: "Images", required: true, tasks: ["YouTube thumbnails"], url: "" },
  { id: "pexels", name: "Pexels", mark: "Px", category: "Footage", required: true, tasks: ["Stock video footage"], url: "https://www.pexels.com/api/" },
  ...[
    ["gemini", "Gemini", "https://aistudio.google.com/app/apikey"],
    ["openai", "OpenAI", "https://platform.openai.com/api-keys"],
    ["anthropic", "Anthropic", "https://console.anthropic.com/"],
    ["openrouter", "OpenRouter", "https://openrouter.ai/keys"],
    ["mistral", "Mistral", "https://console.mistral.ai/"],
    ["deepseek", "DeepSeek", "https://platform.deepseek.com/"],
    ["together", "Together AI", "https://api.together.ai/"],
    ["xai", "xAI", "https://console.x.ai/"],
    ["fireworks", "Fireworks AI", "https://fireworks.ai/"],
  ].map(([id, name, url]) => ({ id, name, url, mark: name.slice(0, 2), category: "Text", required: false, tasks: ["Script fallback", "Metadata fallback", "Insights", "Scene queries"] })),
  { id: "elevenlabs", name: "ElevenLabs", mark: "Ⅱ", category: "Audio", required: false, requiredForMusic: true, tasks: ["Voiceovers", "Background music"], url: "https://elevenlabs.io/app/settings/api-keys" },
  { id: "stability", name: "Stability AI", mark: "S", category: "Images", required: false, tasks: ["Thumbnail fallback"], url: "https://platform.stability.ai/account/keys" },
  { id: "replicate", name: "Replicate", mark: "R", category: "Images", required: false, tasks: ["Thumbnail fallback"], url: "https://replicate.com/account/api-tokens" },
  { id: "pixabay", name: "Pixabay", mark: "Pi", category: "Footage", required: false, tasks: ["Stock video fallback"], url: "https://pixabay.com/api/docs/" },
];

type Connection = {
  provider: string;
  connected: boolean;
  status: string;
  secretPreview?: string;
  accountLabel?: string;
  isEnabled?: boolean;
  lastErrorCode?: string | null;
  lastErrorAt?: string | null;
  consecutiveFailures?: number;
  expiresAt?: string | null;
};

function getConnectionHealth(connection?: Connection) {
  if (!connection) {
    return { label: "Not connected", kind: "neutral", detail: "" };
  }

  const status = (connection.status || "").toLowerCase();
  const error = (connection.lastErrorCode || "").toLowerCase();

  if (["invalid", "expired", "revoked"].includes(status)) {
    const detail =
      status === "expired"
        ? "This credential has expired. Reconnect with a valid credential."
        : status === "revoked"
          ? "This credential was revoked. Connect it again to restore access."
          : "The provider rejected this credential. Check the key and reconnect.";
    return { label: "Reconnect required", kind: "attention", detail };
  }

  if (/quota|rate.?limit|http[_ -]?429|http[_ -]?402|credits|resource_exhausted/.test(error)) {
    return {
      label: "Usage limit",
      kind: "warning",
      detail: "The provider reported a usage, credit, or request limit. Check its account plan and usage; reconnect only if the credential itself is invalid."
    };
  }

  if (/timeout|network|econn|http[_ -]?5\d\d|server_error|temporar|fetch_failed/.test(error)) {
    return {
      label: "Temporary issue",
      kind: "warning",
      detail: "The last request may have failed because of a network or provider-server issue. Try again later."
    };
  }

  if ((connection.consecutiveFailures ?? 0) >= 3) {
    return {
      label: "Degraded",
      kind: "warning",
      detail: "Several recent requests failed. Check the provider error details before replacing your key."
    };
  }

  if (connection.connected) {
    return {
      label: connection.isEnabled === false ? "Paused" : "Connected",
      kind: connection.isEnabled === false ? "neutral" : "connected",
      detail: error ? `Last reported provider error: ${connection.lastErrorCode}` : ""
    };
  }

  return {
    label: "Not connected",
    kind: "neutral",
    detail: ""
  };
}

export default function ProviderHub({ onChange, onControls }: { onChange: () => void; onControls: () => void }) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [routing, setRouting] = useState<TaskRouting>({});
  const [routingAvailable, setRoutingAvailable] = useState(true);
  const [routingBusy, setRoutingBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [editing, setEditing] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [remove, setRemove] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const response = await fetch("/api/ai-providers/summary", { cache: "no-store", signal });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.providers)) throw new Error(data.error || "Could not load providers.");
      if (!signal?.aborted) {
        setConnections(data.providers);
        setRouting(data.routing ?? {});
        setRoutingAvailable(data.routingAvailable !== false);
        setError("");
      }
    } catch (error) {
      if (!signal?.aborted) setError(error instanceof Error ? error.message : "Could not load providers.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  async function mutate(id: string, method: "POST" | "DELETE") {
    if (busy) return;
    setBusy(id); setError("");
    try {
      const response = await fetch(`/api/ai-providers/${id}`, {
        method, headers: { "Content-Type": "application/json" },
        ...(method === "POST" ? { body: JSON.stringify({ apiKey: key.trim() }) } : {}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update connection.");
      setEditing(null); setKey(""); setRemove(null);
      await load(); onChange();
    } catch (error) { setError(error instanceof Error ? error.message : "Connection failed."); }
    finally { setBusy(null); }
  }

  async function toggleProvider(id: string, enable: boolean) {
    if (busy) return;
    setBusy(id); setError("");
    try {
      const response = await fetch("/api/ai-providers/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: id, isEnabled: enable }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update the provider switch.");
      await load(); onChange();
    } catch (error) { setError(error instanceof Error ? error.message : "Could not update the provider switch."); }
    finally { setBusy(null); }
  }

  async function changeRouting(task: RoutingTaskId, provider: string) {
    if (routingBusy) return;
    setRoutingBusy(task); setError("");
    try {
      const response = await fetch("/api/ai-providers/routing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task, provider: provider || null }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save routing.");
      setRouting(data.routing ?? {});
      await load(); onChange();
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save routing."); }
    finally { setRoutingBusy(null); }
  }

  const providerStates: ProviderState[] = connections.map(c => ({
    provider: c.provider,
    connected: c.connected,
    isEnabled: c.isEnabled !== false,
  }));
  const coverage = capabilityCoverage(providerStates);
  const requiredCount = REQUIRED_CAPABILITIES.filter(capability => coverage[capability]).length;
  const missingRequiredProviders =
    catalog.filter(provider => {
      if (!provider.required) return false;
      const capability =
        provider.id === "groq"
          ? "text"
          : provider.id === "pollinations"
            ? "image"
            : "footage";
      return !coverage[capability];
    });
  const visible = catalog.filter(p => (filter === "All" || p.category === filter) && `${p.name} ${p.tasks.join(" ")}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="providerHub" aria-label="AI provider connections">
    <div className="phHero brahmaPageHero">
      <div><span className="phEyebrow">BRAHMA PROVIDER HUB</span><h2>AI Providers</h2><p>Connect the tools behind your YouTube workflow. Your keys stay private to your workspace.</p></div>
      <div className="phHeroStatus"><span className={requiredCount === 3 ? "phDot" : "phDot phAmber"} /><strong>{loading ? "Checking setup…" : `${requiredCount} of 3 ready`}</strong><small>Text · Thumbnail image · Stock footage</small><button className="phButton phHeroButton" onClick={onControls}>Usage & controls <span>↗</span></button></div>
    </div>

    {!loading && missingRequiredProviders.length > 0 && (
      <section
        className="phSetupNotice"
        aria-label="Required provider setup"
        role="status"
      >
        <div className="phSetupCopy">
          <span className="phSetupEyebrow">
            {`SETUP REQUIRED · ${requiredCount} OF 3 CAPABILITIES READY`}
          </span>

          <strong>Unlock your Brahma workspace</strong>

          <p>
            Connect and turn on one provider for each capability:
            text (Groq or an alternative), thumbnail image
            (Pollinations or an alternative), and stock footage (Pexels
            or Pixabay). Then Trends, AI Studio, and Growth will unlock.
          </p>
        </div>

        <div className="phSetupActions">
          {missingRequiredProviders.map(provider =>
            provider.id === "pollinations" ? (
              <a
                key={provider.id}
                className="phSetupAction"
                href="/api/connect/pollinations"
              >
                Connect Pollinations →
              </a>
            ) : (
              <button
                key={provider.id}
                type="button"
                className="phSetupAction"
                onClick={() => {
                  setFilter("All");
                  setSearch("");
                  setEditing(provider.id);
                  setKey("");
                  setRemove(null);
                }}
              >
                Add {provider.name} key →
              </button>
            )
          )}
        </div>
      </section>
    )}

    {!loading && !coverage.music && (
      <section className="phSetupNotice" aria-label="Music provider setup" role="status">
        <div className="phSetupCopy">
          <span className="phSetupEyebrow">REQUIRED FOR MUSIC</span>
          <strong>Connect ElevenLabs for background music (free)</strong>
          <p>This will not block unlocking the app, and videos can still be made without music. If you want AI background music, connect ElevenLabs for free, or use another music provider.</p>
        </div>
        <div className="phSetupActions">
          <button type="button" className="phSetupAction" onClick={() => { setFilter("All"); setSearch(""); setEditing("elevenlabs"); setKey(""); setRemove(null); }}>Add ElevenLabs key →</button>
        </div>
      </section>
    )}

    <section className="phRouting" aria-label="Task routing">
      <h3>Task routing — which provider does what</h3>
      <p>
        You can pin one provider for each task; only the pinned
        provider will do that task, and the others will stay off for
        it. On Auto, Brahma will choose from your connected, turned-on
        providers itself (off providers are skipped). If the pinned
        voice provider is off, the free voice will be used.
      </p>
      {!routingAvailable && (
        <p className="phRoutingNotice" role="status">
          Task routing setup is still pending (the database migration
          has not been applied). The provider on/off switches below
          work; apply the migration to save routing.
        </p>
      )}
      <div className="phRoutingGrid">
        {ROUTING_TASKS.map(task => {
          const options = providersForCapability(task.capability);
          return (
            <div className="phRoutingRow" key={task.id}>
              <label htmlFor={`routing-${task.id}`}>{task.label}</label>
              <small>{task.hint}</small>
              <select
                id={`routing-${task.id}`}
                value={routing[task.id] ?? ""}
                disabled={loading || routingBusy !== null || !routingAvailable}
                onChange={event => void changeRouting(task.id, event.target.value)}
              >
                <option value="">Auto (Brahma will choose)</option>
                {options.map(option => {
                  const connection = connections.find(c => c.provider === option.id);
                  const connected = Boolean(connection?.connected);
                  return (
                    <option key={option.id} value={option.id} disabled={!connected}>
                      {option.name}{connected ? "" : " — connect first"}
                    </option>
                  );
                })}
              </select>
            </div>
          );
        })}
      </div>
    </section>

    <div className="phToolbar"><div className="phFilters" aria-label="Filter providers">{["All", "Text", "Images", "Audio", "Footage"].map(category => <button key={category} aria-pressed={filter === category} className={filter === category ? "selected" : ""} onClick={() => setFilter(category)}>{category}</button>)}</div><input aria-label="Search providers or capabilities" placeholder="Search providers or tasks…" value={search} onChange={e => setSearch(e.target.value)} /></div>
    {error && <div role="alert" className="phError">{error} <button onClick={() => void load()}>Retry loading</button></div>}
    {!visible.length && <p>No providers match this search.</p>}
    {[true, false].map(required => {
      const rows = visible.filter(p => (p.required || Boolean((p as { requiredForMusic?: boolean }).requiredForMusic)) === required);
      if (!rows.length) return null;
      return <section key={String(required)}><div className="phSectionHeading"><h3>{required ? "Core providers" : "Alternatives & extras"}</h3><span>{required ? "3 core providers to unlock + ElevenLabs (free) for music — you can turn one off if an alternative is connected" : "Optional · Your own keys only"}</span></div>
        <div className="phGrid">{rows.map(p => {
          const connection = connections.find(c => c.provider === p.id);
          const connected = connection?.connected;
          const health = getConnectionHealth(connection);
          const status = loading ? "Checking" : health.label;
          const needsReconnect = ["invalid", "expired", "revoked"].includes(
            (connection?.status || "").toLowerCase()
          );
          return <article className="phCard" key={p.id}>
            <div className="phCardHeader"><div className={`phMark phMark-${p.category.toLowerCase()}`} aria-hidden="true">{p.mark}</div><div className="phIdentity"><h4>{p.name}</h4><span>{p.required ? "Required" : (p as { requiredForMusic?: boolean }).requiredForMusic ? "Required for music" : p.category}</span></div><span className={`phBadge ${health.kind === "connected" && !loading ? "phConnected" : ""} ${health.kind !== "connected" && !loading ? `phStatus-${health.kind}` : ""}`}>{status === "Connected" && <span className="phDot" />}{status}</span></div>
            <div className="phTasks">{p.tasks.map(task => <span key={task}>{task}</span>)}</div>
            <p className="phAccount">{connection?.accountLabel || connection?.secretPreview || (p.id === "pollinations" ? "Connect your personal account" : "Connect with your personal API key")}</p>
            {!loading && health.detail && (
              <p className={`phHealthDetail phHealth-${health.kind}`} role="status">
                {health.detail}
              </p>
            )}
            {connected && (
              <div className="phSwitchRow">
                <span>{connection?.isEnabled === false ? "Off — Brahma will not use this" : "On — Brahma can use this"}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={connection?.isEnabled !== false}
                  aria-label={`Turn ${connection?.isEnabled === false ? "on" : "off"} ${p.name}`}
                  className="phSwitch"
                  disabled={!!busy || loading}
                  onClick={() => void toggleProvider(p.id, connection?.isEnabled === false)}
                />
              </div>
            )}
            {editing === p.id ? <form className="phKeyForm" onSubmit={e => { e.preventDefault(); void mutate(p.id, "POST"); }}><label htmlFor={`key-${p.id}`}>{p.name} API key</label><input autoFocus id={`key-${p.id}`} type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} required disabled={!!busy} /><div className="phActions"><button className="phButton" disabled={!!busy || !key.trim()}>{busy ? "Verifying…" : "Save connection"}</button><button className="phButton phSecondary" type="button" disabled={!!busy} onClick={() => { setEditing(null); setKey(""); }}>Cancel</button></div></form> : <div className="phActions">{p.id === "pollinations" ? <a className="phButton" href="/api/connect/pollinations">{needsReconnect ? "Reconnect account" : connected ? "Change account" : "Connect account"}</a> : <button className="phButton" disabled={loading || !!busy} onClick={() => { setEditing(p.id); setKey(""); setRemove(null); }}>{needsReconnect ? "Reconnect key" : connected ? "Replace key" : "Connect"}</button>}{connected && <button className="phIconButton" disabled={!!busy} aria-label={`Disconnect ${p.name}`} onClick={() => setRemove(p.id)}>Disconnect</button>}{p.url && !connected && <a className="phLink" href={p.url} target="_blank" rel="noreferrer">Get API key ↗</a>}</div>}
            {remove === p.id && <div className="phConfirm" role="alert"><p>Disconnect {p.name}? {p.required ? "If no other connected provider covers this capability, disconnecting will be blocked." : "It will no longer be used for generation."}</p><button disabled={!!busy} className="phButton phDanger" onClick={() => void mutate(p.id, "DELETE")}>{busy ? "Disconnecting…" : "Disconnect"}</button><button disabled={!!busy} className="phIconButton" onClick={() => setRemove(null)}>Cancel</button></div>}
          </article>;
        })}</div></section>;
    })}
    <p className="phFootnote">Before turning off a core provider, an alternative for that capability must be connected and turned on ({REQUIRED_CAPABILITIES.map(capability => CAPABILITY_LABELS[capability]).join(", ")}). Provider billing and plan restrictions still apply.</p>
  </section>;
}

