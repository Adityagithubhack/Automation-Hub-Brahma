import { createClient } from "@supabase/supabase-js";

/**
 * New-format Supabase secret keys (sb_secret_…) are not JWTs. They
 * belong only in the `apikey` header; the gateway maps them to the
 * service_role. supabase-js also sends the key as
 * `Authorization: Bearer <key>`, and the Storage API tries to parse
 * that as a JWS and rejects every upload/download with
 * "Invalid Compact JWS" (observed in production 2026-12-27, voice
 * generate HTTP 500). Legacy service_role JWTs keep the Bearer
 * header, which Storage and PostgREST both accept.
 */
export function isNewFormatSupabaseKey(key: string) {
  return (
    key.startsWith("sb_secret_") ||
    key.startsWith("sb_publishable_")
  );
}

export function stripBearerForNewFormatKey(
  key: string,
  baseFetch: typeof fetch = fetch
): typeof fetch {
  if (!isNewFormatSupabaseKey(key)) {
    return baseFetch;
  }
  return async (input, init) => {
    const headers = new Headers(init?.headers);
    const authorization = headers.get("Authorization");
    if (
      authorization &&
      authorization.replace(/^Bearer\s+/i, "") === key
    ) {
      headers.delete("Authorization");
    }
    if (!headers.has("apikey")) {
      headers.set("apikey", key);
    }
    return baseFetch(input, { ...init, headers });
  };
}

export function createAdminClient() {
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL;

  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL is not configured."
    );
  }

  if (!serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is not configured."
    );
  }

  return createClient(
    supabaseUrl,
    serviceRoleKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        fetch: stripBearerForNewFormatKey(serviceRoleKey),
      },
    }
  );
}
