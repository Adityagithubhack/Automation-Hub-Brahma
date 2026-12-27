import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_VISUAL_BYTES,
  rankVisualFiles,
  visualTooLargeMessage,
} from "../src/lib/youtube/visual-selection.ts";

test("prefers largest clip at or below 1280px, then smaller fallbacks", () => {
  const files = [
    { width: 3840, height: 2160, id: "4k" },
    { width: 1920, height: 1080, id: "1080" },
    { width: 1280, height: 720, id: "720" },
    { width: 960, height: 540, id: "540" },
    { width: 640, height: 360, id: "360" },
  ];
  assert.deepEqual(
    rankVisualFiles(files).map((f) => f.id),
    ["720", "540", "360", "1080", "4k"],
  );
});

test("portrait clips are excluded", () => {
  const files = [
    { width: 720, height: 1280, id: "portrait" },
    { width: 1280, height: 720, id: "landscape" },
  ];
  assert.deepEqual(
    rankVisualFiles(files).map((f) => f.id),
    ["landscape"],
  );
});

test("size cap stays under Supabase free 50 MB object limit", () => {
  assert.ok(MAX_VISUAL_BYTES < 50 * 1024 * 1024);
  assert.match(visualTooLargeMessage(80 * 1024 * 1024), /80\.0 MB/);
});
