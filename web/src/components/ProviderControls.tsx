"use client";

import { useCallback, useEffect, useState } from "react";

type ChannelUsage = { channelId: string | null; channelTitle: string; requests: number; inputTokens: number; outputTokens: number; generatedImages: number; generatedSeconds: number; lastRequestAt?: string | null };
type Provider = { provider: string; connected: boolean; status: string; isEnabled: boolean; fallbackPriority: number; lastUsedAt?: string | null; lastErrorCode?: string | null; consecutiveFailures?: number; usageLast30Days?: { requests?: number; inputTokens?: number; outputTokens?: number; generatedImages?: number; generatedSeconds?: number; lastRequestAt?: string | null }; usageByChannel?: ChannelUsage[] };
const MANDATORY = new Set(["groq", "pollinations", "pexels"]);
type UsageRange =
  | "24h"
  | "7d"
  | "month"
  | "30d";

const USAGE_RANGES: Array<{
  id: UsageRange;
  label: string;
}> = [
  { id: "24h", label: "24H" },
  { id: "7d", label: "7D" },
  { id: "month", label: "This month" },
  { id: "30d", label: "30D" },
];

function compactNumber(
  value: number
) {
  return new Intl.NumberFormat(
    undefined,
    {
      notation: "compact",
      maximumFractionDigits: 1,
    }
  ).format(value);
}

const NAMES: Record<string, string> = { groq: "Groq", pollinations: "Pollinations", pexels: "Pexels", elevenlabs: "ElevenLabs", pixabay: "Pixabay", stability: "Stability AI", replicate: "Replicate", gemini: "Gemini", openai: "OpenAI", anthropic: "Anthropic", openrouter: "OpenRouter", mistral: "Mistral", deepseek: "DeepSeek", together: "Together AI", xai: "xAI", fireworks: "Fireworks AI" };
function usedTime(value?: string | null) { if (!value) return "No activity yet"; const date = new Date(value); return Number.isNaN(date.getTime()) ? "No activity yet" : `Last used ${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`; }

export default function ProviderControls() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [usageRange, setUsageRange] =
    useState<UsageRange>("month");
  const load = useCallback(async (signal?: AbortSignal) => { setLoading(true); setError(""); try { const response = await fetch(
    `/api/ai-providers/summary?range=${usageRange}`,
    { cache: "no-store", signal }
  ); const data = await response.json(); if (!response.ok || !Array.isArray(data.providers)) throw new Error(data.error || "Unable to load controls."); if (!signal?.aborted) setProviders(data.providers); } catch (cause) { if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Unable to load controls."); } finally { if (!signal?.aborted) setLoading(false); } }, [usageRange]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  async function toggle(provider: Provider) { if (MANDATORY.has(provider.provider)) return; setSaving(provider.provider); setError(""); try { const response = await fetch("/api/ai-providers/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: provider.provider, isEnabled: provider.isEnabled === false }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Unable to update provider."); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update provider."); } finally { setSaving(null); } }
  const visible = providers.filter((provider) => provider.connected || ["invalid", "expired"].includes(provider.status)); const required = visible.filter((provider) => MANDATORY.has(provider.provider)); const optional = visible.filter((provider) => !MANDATORY.has(provider.provider)); const busy = loading || saving !== null;
  return <section className="providerControls" aria-label="AI controls"><header className="pcHero brahmaPageHero"><div><span className="pcEyebrow">BRAHMA OPERATIONS</span><h2>Usage & controls</h2><p>Monitor the providers currently powering your workspace. Connections are managed in AI Providers.</p></div><div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: "10px",
          flexWrap: "wrap",
        }}
      >
        <div
          role="group"
          aria-label="Usage period"
          style={{
            display: "inline-flex",
            gap: "3px",
            padding: "3px",
            borderRadius: "11px",
            background:
              "rgba(148,163,184,0.10)",
            border:
              "1px solid rgba(148,163,184,0.16)",
          }}
        >
          {USAGE_RANGES.map(
            (range) => (
              <button
                key={range.id}
                type="button"
                aria-pressed={
                  usageRange === range.id
                }
                disabled={busy}
                onClick={() =>
                  setUsageRange(range.id)
                }
                style={{
                  border: 0,
                  padding: "7px 8px",
                  borderRadius: "8px",
                  cursor: busy
                    ? "wait"
                    : "pointer",
                  fontSize: "11px",
                  fontWeight: 800,
                  color:
                    usageRange === range.id
                      ? "#ffffff"
                      : "rgba(51,65,85,0.78)",
                  background:
                    usageRange === range.id
                      ? "linear-gradient(135deg, #2563eb, #7c3aed)"
                      : "transparent",
                }}
              >
                {range.label}
              </button>
            )
          )}
        </div>

        <button
          type="button"
          className="pcRefresh"
          disabled={busy}
          onClick={() => void load()}
          aria-label="Refresh provider usage"
          title="Refresh provider usage"
          style={{
            width: "40px",
            minWidth: "40px",
            height: "40px",
            minHeight: "40px",
            padding: 0,
            display: "grid",
            placeItems: "center",
            borderRadius: "10px",
            fontSize: "20px",
            lineHeight: 1,
          }}
        >
          {loading ? "…" : "↻"}
        </button>
      </div></header>{error && <p className="pcError" role="alert">{error}</p>}<section className="pcSection"><div className="pcSectionHead"><div><span>CORE SETUP</span><h3>Required providers</h3></div><p>These keep Trends, AI Studio and Growth available.</p></div><div className="pcGrid">{required.map((provider) => <ProviderCard key={provider.provider} provider={provider} saving={saving} onToggle={toggle} />)}</div></section>{optional.length > 0 && <section className="pcSection"><div className="pcSectionHead"><div><span>OPTIONAL PROVIDERS</span><h3>Additional capacity</h3></div><p>Pause a tool if you do not want Brahma to choose it for future work.</p></div><div className="pcGrid">{optional.map((provider) => <ProviderCard key={provider.provider} provider={provider} saving={saving} onToggle={toggle} />)}</div></section>}{!loading && !visible.length && <div className="pcEmpty">No provider activity yet. Connect providers in AI Providers to see their status here.</div>}<p className="pcFootnote">Usage reflects the selected activity period. “This month” resets automatically each calendar month. It is not a live provider billing balance.</p></section>;
}
function ProviderCard({ provider, saving, onToggle }: { provider: Provider; saving: string | null; onToggle: (provider: Provider) => Promise<void> }) { const mandatory = MANDATORY.has(provider.provider); const usage = provider.usageLast30Days; const active = provider.isEnabled !== false; const failed = provider.status === "invalid" || provider.status === "expired"; const status = failed ? "Needs attention" : mandatory || active ? "Active" : "Paused"; return <article className="pcCard"><div className="pcCardTop"><div><h4>{NAMES[provider.provider] || provider.provider}</h4><p>{mandatory ? "Required connection" : "Optional connection"}</p></div><span className={`pcStatus ${failed ? "attention" : active || mandatory ? "active" : "paused"}`}>{status}</span></div><div className="pcMetrics"><div><strong
    title={String(usage?.requests ?? 0)}
  >
    {compactNumber(
      usage?.requests ?? 0
    )}
  </strong><span>requests</span></div><div><strong
    title={(
      (usage?.inputTokens ?? 0) +
      (usage?.outputTokens ?? 0)
    ).toLocaleString()}
  >
    {compactNumber(
      (usage?.inputTokens ?? 0) +
      (usage?.outputTokens ?? 0)
    )}
  </strong><span>tokens</span></div><div><strong
    title={String(
      usage?.generatedImages ?? 0
    )}
  >
    {compactNumber(
      usage?.generatedImages ?? 0
    )}
  </strong><span>images</span></div></div>{Boolean(provider.usageByChannel?.length) && <details style={{ marginTop: "12px" }}><summary style={{ cursor: "pointer", fontSize: "12px", fontWeight: 800 }}>Usage by YouTube channel</summary><div style={{ display: "grid", gap: "7px", marginTop: "9px" }}>{provider.usageByChannel?.map((channel) => <div key={channel.channelId ?? "legacy"} style={{ display: "flex", justifyContent: "space-between", gap: "12px", padding: "8px 10px", borderRadius: "10px", background: "rgba(148,163,184,0.08)", fontSize: "12px" }}><span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{channel.channelTitle}</span><span style={{ whiteSpace: "nowrap", opacity: 0.7 }}>{compactNumber(channel.requests)} req · {compactNumber(channel.inputTokens + channel.outputTokens)} tokens</span></div>)}</div></details>}<div className="pcCardBottom"><span>{provider.lastErrorCode ? `Issue: ${provider.lastErrorCode}` : usedTime(usage?.lastRequestAt || provider.lastUsedAt)}</span>{!mandatory && <button type="button" disabled={saving !== null} onClick={() => void onToggle(provider)}>{saving === provider.provider ? "Saving…" : active ? "Pause" : "Resume"}</button>}</div></article>; }

