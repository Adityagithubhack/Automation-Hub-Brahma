// Persistent "already shown" memory for Explorer feeds.
// Videos/Shorts the user has already been shown are remembered across
// reopening the site, so feeds keep bringing new items instead of
// repeating the same first page every time. Only when the pool is
// exhausted (everything fetched is already seen) may items repeat.

export type SeenKind = "videos" | "shorts";

const KEYS: Record<SeenKind, string> = {
  videos: "brahma-seen-videos-v1",
  shorts: "brahma-seen-shorts-v1",
};

const MAX_SEEN = 3000;

function scopedKey(kind: SeenKind, scope?: string) {
  const clean = (scope ?? "").trim().toLowerCase();
  if (!clean || clean === "trending") return KEYS[kind];
  // Small stable hash so each custom feed keeps its own seen memory.
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  return `${KEYS[kind]}-${hash.toString(36)}`;
}

export function loadSeen(kind: SeenKind, scope?: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(scopedKey(kind, scope));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === "string"));
  } catch {
    return new Set();
  }
}

export function markSeen(kind: SeenKind, ids: Iterable<string>, scope?: string): Set<string> {
  const seen = loadSeen(kind, scope);
  for (const id of ids) {
    if (!id) continue;
    // Re-insert so the most recent stay at the end (FIFO trim).
    seen.delete(id);
    seen.add(id);
  }
  const trimmed = Array.from(seen).slice(-MAX_SEEN);
  try {
    window.localStorage.setItem(scopedKey(kind, scope), JSON.stringify(trimmed));
  } catch {
    /* storage optional */
  }
  return new Set(trimmed);
}

export function clearSeen(kind: SeenKind, scope?: string) {
  try {
    window.localStorage.removeItem(scopedKey(kind, scope));
  } catch {
    /* storage optional */
  }
}

export function filterUnseen<T extends { id: string }>(
  kind: SeenKind,
  items: T[],
  extraSeen?: Set<string>,
  scope?: string
): T[] {
  const seen = loadSeen(kind, scope);
  const out: T[] = [];
  const local = new Set<string>();
  for (const item of items) {
    if (!item.id || seen.has(item.id) || extraSeen?.has(item.id) || local.has(item.id)) continue;
    local.add(item.id);
    out.push(item);
  }
  return out;
}
