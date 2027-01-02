import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_WORKSPACE_PREFERENCES,
  isWorkspaceTab,
  normalizeWorkspacePreferences,
  resolveOpeningTab,
} from "../src/lib/workspace-preferences.ts";

test("isWorkspaceTab accepts known tabs only", () => {
  assert.equal(isWorkspaceTab("growth"), true);
  assert.equal(isWorkspaceTab("ai-studio"), true);
  assert.equal(isWorkspaceTab("nope"), false);
  assert.equal(isWorkspaceTab(42), false);
  assert.equal(isWorkspaceTab(null), false);
});

test("normalize falls back to defaults for junk input", () => {
  assert.deepEqual(
    normalizeWorkspacePreferences(null),
    DEFAULT_WORKSPACE_PREFERENCES
  );
  assert.deepEqual(
    normalizeWorkspacePreferences(undefined),
    DEFAULT_WORKSPACE_PREFERENCES
  );
});

test("normalize keeps valid values, repairs invalid ones", () => {
  const normalized = normalizeWorkspacePreferences({
    startTab: "trends",
    rememberLastTab: false,
    density: "compact",
    reduceMotion: true,
  });

  assert.deepEqual(normalized, {
    startTab: "trends",
    rememberLastTab: false,
    density: "compact",
    reduceMotion: true,
  });

  const repaired = normalizeWorkspacePreferences({
    // @ts-expect-error deliberately invalid values from storage
    startTab: "bogus",
    // @ts-expect-error deliberately invalid values from storage
    density: "roomy",
  });

  assert.equal(
    repaired.startTab,
    DEFAULT_WORKSPACE_PREFERENCES.startTab
  );
  assert.equal(repaired.density, "comfortable");
});

test("default start page opens on a fresh sign-in", () => {
  const preferences = {
    ...DEFAULT_WORKSPACE_PREFERENCES,
    startTab: "trends" as const,
    rememberLastTab: false,
  };
  assert.equal(
    resolveOpeningTab({
      preferences,
      requestedTab: null,
      rememberedTab: "settings",
      navigationType: "navigate",
      returningFromProvider: false,
    }),
    "trends"
  );
  // Refreshing on Settings must not reopen Settings either.
  assert.equal(
    resolveOpeningTab({
      preferences,
      requestedTab: "settings",
      rememberedTab: "settings",
      navigationType: "reload",
      returningFromProvider: false,
    }),
    "trends"
  );
});

test("remember last tab restores after refresh only", () => {
  const preferences = {
    ...DEFAULT_WORKSPACE_PREFERENCES,
    startTab: "trends" as const,
    rememberLastTab: true,
  };
  assert.equal(
    resolveOpeningTab({
      preferences,
      requestedTab: "settings",
      rememberedTab: "settings",
      navigationType: "reload",
      returningFromProvider: false,
    }),
    "settings"
  );
  assert.equal(
    resolveOpeningTab({
      preferences,
      requestedTab: "settings",
      rememberedTab: "settings",
      navigationType: "navigate",
      returningFromProvider: false,
    }),
    "trends"
  );
});

test("deep link and provider return still land on their tab", () => {
  const preferences = {
    ...DEFAULT_WORKSPACE_PREFERENCES,
    startTab: "trends" as const,
    rememberLastTab: false,
  };
  assert.equal(
    resolveOpeningTab({
      preferences,
      requestedTab: "videos",
      rememberedTab: null,
      navigationType: "navigate",
      returningFromProvider: false,
    }),
    "videos"
  );
  assert.equal(
    resolveOpeningTab({
      preferences,
      requestedTab: "videos",
      rememberedTab: "settings",
      navigationType: "navigate",
      returningFromProvider: true,
    }),
    "videos"
  );
});
