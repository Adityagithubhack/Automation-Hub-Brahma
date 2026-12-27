import assert from "node:assert/strict";
import test from "node:test";

import { exceedsDeclaredUploadLimit } from "../src/lib/upload-limits.ts";

function requestWithLength(length?: string) {
  return new Request("http://localhost/upload", {
    method: "POST",
    headers: length ? { "content-length": length } : {},
  });
}

test("declared length above cap plus overhead is rejected", () => {
  assert.equal(
    exceedsDeclaredUploadLimit(requestWithLength("3000000"), 1024),
    true
  );
});

test("declared length within cap plus overhead passes", () => {
  assert.equal(
    exceedsDeclaredUploadLimit(requestWithLength("2048"), 1024),
    false
  );
});

test("missing or invalid length defers to per-file checks", () => {
  assert.equal(exceedsDeclaredUploadLimit(requestWithLength(), 1024), false);
  assert.equal(
    exceedsDeclaredUploadLimit(requestWithLength("not-a-number"), 1024),
    false
  );
});
