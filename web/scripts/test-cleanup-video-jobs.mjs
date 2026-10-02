import { mkdtemp, mkdir, writeFile, utimes, stat, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { cleanup } from "./cleanup-video-jobs.mjs";
const root = await mkdtemp(path.join(os.tmpdir(), "brahma-cleanup-test-"));
const now = Date.now();
const oldId = "00000000-0000-0000-0000-000000000001";
const freshId = "00000000-0000-0000-0000-000000000002";
const workingId = "00000000-0000-0000-0000-000000000003";
try {
  for (const [id, age, status] of [[oldId, 49, "render-ready"], [freshId, 1, "render-ready"], [workingId, 49, "rendering"]]) {
    await mkdir(path.join(root, id, "thumbnail"), { recursive: true });
    await writeFile(path.join(root, id, "thumbnail", "thumbnail.jpg"), "test-image");
    const manifest = path.join(root, id, "manifest.json");
    await writeFile(manifest, JSON.stringify({ jobId: id, userId: "test-user", status }));
    const timestamp = new Date(now - Number(age) * 3600000);
    await utimes(manifest, timestamp, timestamp);
  }
  await cleanup(root, now, false);
  assert.ok(await stat(path.join(root, oldId, "thumbnail", "thumbnail.jpg")));
  await cleanup(root, now, true);
  await assert.rejects(stat(path.join(root, oldId)));
  assert.ok(await stat(path.join(root, freshId, "thumbnail", "thumbnail.jpg")));
  assert.ok(await stat(path.join(root, workingId)));
  console.log("PASS: dry run preserves thumbnails; expired job removed; fresh and in-progress jobs retained.");
} finally { await rm(root, { recursive: true, force: true }); }
