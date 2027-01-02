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

export type OpeningTabInput = {
  preferences: WorkspacePreferences;
  requestedTab: string | null;
  rememberedTab: string | null;
  navigationType: string | null;
  returningFromProvider: boolean;
};

/**
 * Which tab Brahma opens on.
 *
 * The URL always carries ?tab= once the app has run, so treating it as an
 * explicit request made the Default start page setting do nothing: a
 * refresh on Settings reopened Settings whatever start page was saved.
 * The two settings now mean what their labels say:
 *
 * - Default start page: the first page on a fresh open / sign-in.
 * - Remember the last open tab: a refresh restores where you were.
 *
 * A provider return (YouTube connect / channel switch) and browser
 * back/forward still land on the tab in the URL, and a fresh deep link
 * with no remembered tab opens the linked tab.
 */
export function resolveOpeningTab({
  preferences,
  requestedTab,
  rememberedTab,
  navigationType,
  returningFromProvider,
}: OpeningTabInput): WorkspaceTab {
  if (returningFromProvider && isWorkspaceTab(requestedTab)) {
    return requestedTab;
  }

  if (navigationType === "back_forward" && isWorkspaceTab(requestedTab)) {
    return requestedTab;
  }

  if (navigationType === "reload") {
    if (preferences.rememberLastTab && isWorkspaceTab(rememberedTab)) {
      return rememberedTab;
    }
    if (preferences.rememberLastTab && isWorkspaceTab(requestedTab)) {
      return requestedTab;
    }
    return preferences.startTab;
  }

  // Fresh open or sign-in. A remembered tab means this browser session
  // already ran Brahma, so the saved start page wins over the stale
  // ?tab= left in the address bar. With no remembered tab, a ?tab= link
  // is a genuine deep link and is honoured.
  if (
    !isWorkspaceTab(rememberedTab) &&
    isWorkspaceTab(requestedTab)
  ) {
    return requestedTab;
  }

  return preferences.startTab;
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

/* ===== Theme (light / dark), stored on this device =====
   Brahma opens in dark mode by default. Only an explicit saved
   choice of light keeps the app in light mode. */
export const BRAHMA_THEME_KEY = "brahma-theme-v1";
export type BrahmaTheme = "light" | "dark";

export function readBrahmaTheme(): BrahmaTheme {
  if (typeof window === "undefined") return "dark";
  try {
    return window.localStorage.getItem(BRAHMA_THEME_KEY) === "light"
      ? "light"
      : "dark";
  } catch {
    return "dark";
  }
}

export function applyBrahmaTheme(theme: BrahmaTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.brahmaTheme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function setBrahmaTheme(theme: BrahmaTheme) {
  applyBrahmaTheme(theme);
  try {
    window.localStorage.setItem(BRAHMA_THEME_KEY, theme);
  } catch {
    /* storage unavailable; theme still applies for this session */
  }
  window.dispatchEvent(
    new CustomEvent<BrahmaTheme>("brahma-theme-change", { detail: theme })
  );
}
