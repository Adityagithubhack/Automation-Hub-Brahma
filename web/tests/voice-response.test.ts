import assert from "node:assert/strict";
import test from "node:test";

import {
  friendlyVoiceError,
  parseVoiceJsonResponse,
} from "../src/lib/voice-response.ts";

test("parses JSON voice response (Andrew -5/-3 queued)", async () => {
  const response = new Response(
    JSON.stringify({
      queued: true,
      queueId: "abc",
      voice: { name: "en-US-AndrewNeural", rate: -5, pitch: -3 },
    }),
    { status: 202, headers: { "Content-Type": "application/json" } }
  );
  const data = await parseVoiceJsonResponse(response);
  assert.equal(data.queued, true);
});

test("HTML error page becomes friendly message, not Safari pattern error", async () => {
  const response = new Response("<!DOCTYPE html><html>error</html>", {
    status: 500,
    headers: { "Content-Type": "text/html" },
  });
  await assert.rejects(
    () => parseVoiceJsonResponse(response),
    /unexpected response \(HTTP 500\)/
  );
});

test("empty body becomes friendly message", async () => {
  const response = new Response("", { status: 504 });
  await assert.rejects(
    () => parseVoiceJsonResponse(response),
    /empty response \(HTTP 504\)/
  );
});

test("raw Safari pattern error maps to friendly text", () => {
  assert.match(
    friendlyVoiceError(
      new Error("The string did not match the expected pattern.")
    ),
    /could not reach the server/
  );
  assert.equal(
    friendlyVoiceError(new Error("Unsupported voice.")),
    "Unsupported voice."
  );
});
