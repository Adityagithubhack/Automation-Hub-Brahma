import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDispatchRequest,
  shouldRedispatchQueuedJob,
} from "../src/lib/render-worker-dispatch.ts";

test("dispatch request targets the worker workflow on main", () => {
  const { url, init } = buildDispatchRequest(
    "token-value",
    "Adityagithubhack/Automation-Hub-Brahma"
  );
  assert.equal(
    url,
    "https://api.github.com/repos/Adityagithubhack/Automation-Hub-Brahma/actions/workflows/brahma-render-worker.yml/dispatches"
  );
  assert.equal(init.method, "POST");
  assert.equal(init.body, JSON.stringify({ ref: "main" }));
  const headers = init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer token-value");
  assert.equal(headers.Accept, "application/vnd.github+json");
});

test("queued job re-dispatch windows", () => {
  const created = new Date("2026-12-27T11:00:00Z").getTime();
  const at = (seconds: number) =>
    shouldRedispatchQueuedJob(
      new Date(created).toISOString(),
      created + seconds * 1000
    );
  assert.equal(at(10), false); // just queued, first dispatch may land
  assert.equal(at(50), true); // first re-wake window
  assert.equal(at(120), false); // between windows, no spam
  assert.equal(at(350), true); // ~5 minute window
  assert.equal(at(600), false);
  assert.equal(shouldRedispatchQueuedJob("not-a-date"), false);
});
