import assert from "node:assert/strict";
import test from "node:test";

import {
  isNewFormatSupabaseKey,
  stripBearerForNewFormatKey,
} from "../src/lib/supabase/admin.ts";

test("detects new-format keys, not legacy JWTs", () => {
  assert.equal(isNewFormatSupabaseKey("sb_secret_abc123"), true);
  assert.equal(isNewFormatSupabaseKey("sb_publishable_abc123"), true);
  assert.equal(
    isNewFormatSupabaseKey("eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig"),
    false
  );
});

test("sb_secret_ key is sent as apikey only, never Bearer (Storage JWS fix)", async () => {
  const key = "sb_secret_testkey";
  let seen: Headers | null = null;
  const fakeFetch = async (_input: unknown, init?: RequestInit) => {
    seen = new Headers(init?.headers);
    return new Response("{}", { status: 200 });
  };
  const wrapped = stripBearerForNewFormatKey(
    key,
    fakeFetch as typeof fetch
  );
  await wrapped("https://example.supabase.co/storage/v1/object/x", {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  });
  assert.equal(seen!.get("Authorization"), null);
  assert.equal(seen!.get("apikey"), key);
});

test("real user JWT Authorization is preserved with sb_secret_ apikey", async () => {
  const key = "sb_secret_testkey";
  let seen: Headers | null = null;
  const fakeFetch = async (_input: unknown, init?: RequestInit) => {
    seen = new Headers(init?.headers);
    return new Response("{}", { status: 200 });
  };
  const wrapped = stripBearerForNewFormatKey(
    key,
    fakeFetch as typeof fetch
  );
  await wrapped("https://example.supabase.co/rest/v1/x", {
    headers: { Authorization: "Bearer user-jwt-token" },
  });
  assert.equal(seen!.get("Authorization"), "Bearer user-jwt-token");
  assert.equal(seen!.get("apikey"), key);
});

test("legacy service_role JWT keeps Bearer header untouched", async () => {
  const key = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig";
  const baseFetch = (async () =>
    new Response("{}", { status: 200 })) as typeof fetch;
  assert.equal(stripBearerForNewFormatKey(key, baseFetch), baseFetch);
});
