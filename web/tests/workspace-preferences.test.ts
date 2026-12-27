import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_WORKSPACE_PREFERENCES,
  isWorkspaceTab,
  normalizeWorkspacePreferences,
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
