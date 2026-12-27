import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { resolveVideoJobsRoot } from "../src/lib/youtube/media-storage.ts";

test("Vercel read-only filesystem uses /tmp scratch dir", () => {
  const root = resolveVideoJobsRoot({ VERCEL: "1" }, "/var/task/web");
  assert.equal(root, path.join(os.tmpdir(), "brahma", "video-jobs"));
  assert.ok(!root.startsWith("/var/task"));
});

test("read-only /var/task cwd detected even without VERCEL env", () => {
  const root = resolveVideoJobsRoot({}, "/var/task");
  assert.ok(root.startsWith(os.tmpdir()));
});

test("local dev keeps .brahma folder, override wins", () => {
  assert.match(
    resolveVideoJobsRoot({}, "/home/user/brahma/web"),
    /\.brahma[\\/]video-jobs$/
  );
  assert.equal(
    resolveVideoJobsRoot({ BRAHMA_VIDEO_JOBS_ROOT: "/data/jobs", VERCEL: "1" }, "/var/task"),
    path.resolve("/data/jobs")
  );
});
