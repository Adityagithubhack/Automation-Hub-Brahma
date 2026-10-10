const ACTIVE_SCOPE_KEY = "brahma-scope-v1:active";
const SNAPSHOT_PREFIX = "brahma-scope-v1:snapshot:";

type BrowserScope = {
  userId: string;
  channelId: string;
};

function isBrahmaKey(key: string) {
  return key.startsWith("brahma-") &&
    !key.startsWith("brahma-scope-v1:");
}

function isChannelKey(key: string) {
  return (
    key.startsWith("brahma-video-") ||
    key.startsWith("brahma-explorer-") ||
    key.startsWith("brahma-channel-analytics") ||
    key.startsWith("brahma-last-project-editor")
  );
}

function snapshotKey(kind: "user" | "channel", id: string) {
  return `${SNAPSHOT_PREFIX}${kind}:${id}`;
}

function readScope(): BrowserScope | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_SCOPE_KEY);
    const value = raw ? JSON.parse(raw) : null;

    return typeof value?.userId === "string" &&
      typeof value?.channelId === "string"
      ? value
      : null;
  } catch {
    return null;
  }
}

function archiveLocalKeys(
  kind: "user" | "channel",
  id: string
) {
  const snapshot: Record<string, string> = {};

  for (const key of Object.keys(window.localStorage)) {
    if (!isBrahmaKey(key)) continue;

    const belongsToKind =
      kind === "channel" ? isChannelKey(key) : !isChannelKey(key);

    if (!belongsToKind) continue;

    const value = window.localStorage.getItem(key);

    if (value !== null) snapshot[key] = value;
    window.localStorage.removeItem(key);
  }

  window.localStorage.setItem(
    snapshotKey(kind, id),
    JSON.stringify(snapshot)
  );
}

function restoreLocalKeys(
  kind: "user" | "channel",
  id: string
) {
  try {
    const raw = window.localStorage.getItem(snapshotKey(kind, id));
    const snapshot = raw ? JSON.parse(raw) : null;

    if (!snapshot || typeof snapshot !== "object") return;

    for (const [key, value] of Object.entries(snapshot)) {
      if (isBrahmaKey(key) && typeof value === "string") {
        window.localStorage.setItem(key, value);
      }
    }
  } catch {
    // A damaged optional browser snapshot must not block account access.
  }
}

function clearTemporarySession() {
  for (const key of Object.keys(window.sessionStorage)) {
    if (isBrahmaKey(key)) {
      window.sessionStorage.removeItem(key);
    }
  }
}

export function activateBrahmaBrowserScope(
  userId: string,
  youtubeChannelId?: string | null
) {
  const next: BrowserScope = {
    userId,
    channelId: youtubeChannelId || "no-channel",
  };
  const previous = readScope();

  if (!previous) {
    // Existing unscoped data belongs to the account already signed in when
    // this isolation upgrade first runs. Nothing is deleted or copied away.
    window.localStorage.setItem(ACTIVE_SCOPE_KEY, JSON.stringify(next));
    return;
  }

  if (
    previous.userId === next.userId &&
    previous.channelId === next.channelId
  ) {
    return;
  }

  if (previous.userId !== next.userId) {
    archiveLocalKeys("user", previous.userId);
    restoreLocalKeys("user", next.userId);
  }

  archiveLocalKeys(
    "channel",
    `${previous.userId}:${previous.channelId}`
  );
  restoreLocalKeys("channel", `${next.userId}:${next.channelId}`);
  clearTemporarySession();

  window.localStorage.setItem(ACTIVE_SCOPE_KEY, JSON.stringify(next));
}
