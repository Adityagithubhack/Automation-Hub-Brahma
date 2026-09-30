import { createClient } from "@/lib/supabase/server";

type ProviderCredential = {
  provider: "groq" | "pollinations";
  credential_type: "api_key" | "oauth_token";
  status: "connected" | "invalid" | "revoked" | "expired";
  expires_at: string | null;
};

export async function getCoreProviderAccess() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      authenticated: false,
      unlocked: false,
      user: null,
      missing: ["groq", "pollinations"],
    } as const;
  }

  const { data, error } = await supabase
    .from("ai_provider_credentials")
    .select(`
      provider,
      credential_type,
      status,
      expires_at
    `)
    .eq("user_id", user.id)
    .in("provider", ["groq", "pollinations"]);

  if (error) {
    throw error;
  }

  const credentials =
    (data ?? []) as ProviderCredential[];

  const groq = credentials.find(
    (item) => item.provider === "groq"
  );

  const pollinations = credentials.find(
    (item) => item.provider === "pollinations"
  );

  const groqConnected =
    groq?.credential_type === "api_key" &&
    groq.status === "connected";

  const pollinationsExpired =
    Boolean(pollinations?.expires_at) &&
    new Date(
      pollinations?.expires_at as string
    ).getTime() <= Date.now();

  const pollinationsConnected =
    pollinations?.credential_type === "oauth_token" &&
    pollinations.status === "connected" &&
    !pollinationsExpired;

  const missing: Array<"groq" | "pollinations"> = [];

  if (!groqConnected) {
    missing.push("groq");
  }

  if (!pollinationsConnected) {
    missing.push("pollinations");
  }

  return {
    authenticated: true,
    unlocked:
      groqConnected && pollinationsConnected,
    user,
    missing,
    groqConnected,
    pollinationsConnected,
  } as const;
}
