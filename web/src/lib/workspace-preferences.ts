export const WORKSPACE_PREFERENCES_CACHE_KEY =
  "brahma-workspace-preferences-v1";

export const WORKSPACE_LAST_TAB_KEY =
  "brahma-workspace-last-tab-v1";

export const WORKSPACE_TABS = [
  "overview",
  "providers",
  "provider-controls",
  "videos",
  "trends",
  "ai-studio",
  "growth",
  "comments",
  "analytics",
  "settings",
  "help-support",
] as const;

export type WorkspaceTab = (typeof WORKSPACE_TABS)[number];

export type WorkspacePreferences = {
  startTab: WorkspaceTab;
  rememberLastTab: boolean;
  density: "comfortable" | "compact";
  reduceMotion: boolean;
};

export const DEFAULT_WORKSPACE_PREFERENCES: WorkspacePreferences = {
  startTab: "overview",
  rememberLastTab: true,
  density: "comfortable",
  reduceMotion: false,
};

export function isWorkspaceTab(value: unknown): value is WorkspaceTab {
  return typeof value === "string" &&
    (WORKSPACE_TABS as readonly string[]).includes(value);
}

export function normalizeWorkspacePreferences(
  value: Partial<WorkspacePreferences> | null | undefined
): WorkspacePreferences {
  return {
    startTab: isWorkspaceTab(value?.startTab)
      ? value.startTab
      : DEFAULT_WORKSPACE_PREFERENCES.startTab,
    rememberLastTab:
      typeof value?.rememberLastTab === "boolean"
        ? value.rememberLastTab
        : DEFAULT_WORKSPACE_PREFERENCES.rememberLastTab,
    density:
      value?.density === "compact" ? "compact" : "comfortable",
    reduceMotion:
      typeof value?.reduceMotion === "boolean"
        ? value.reduceMotion
        : DEFAULT_WORKSPACE_PREFERENCES.reduceMotion,
  };
}

export function applyWorkspaceAppearance(preferences: WorkspacePreferences) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.brahmaDensity = preferences.density;
  document.documentElement.dataset.brahmaReduceMotion = String(
    preferences.reduceMotion
  );
}

export function cacheWorkspacePreferences(preferences: WorkspacePreferences) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    WORKSPACE_PREFERENCES_CACHE_KEY,
    JSON.stringify(preferences)
  );
  applyWorkspaceAppearance(preferences);
}

export function readCachedWorkspacePreferences() {
  if (typeof window === "undefined") return DEFAULT_WORKSPACE_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_PREFERENCES_CACHE_KEY);
    return normalizeWorkspacePreferences(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_WORKSPACE_PREFERENCES;
  }
}
