import { SupabaseClient } from "@supabase/supabase-js";

type YouTubeAccount = {
  platform_user_id: string;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
};

export class YouTubeClientError extends Error {
  status: number;
  reconnectRequired: boolean;
  neverConnected: boolean;

  constructor(
    message: string,
    status = 500,
    reconnectRequired = false,
    neverConnected = false
  ) {
    super(message);
    this.name = "YouTubeClientError";
    this.status = status;
    this.reconnectRequired = reconnectRequired;
    this.neverConnected = neverConnected;
  }
}

async function refreshAccessToken(refreshToken: string) {
  const clientId = process.env.GOOGLE_YOUTUBE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_YOUTUBE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new YouTubeClientError(
      "Google OAuth credentials are not configured."
    );
  }

  const response = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      cache: "no-store",
    }
  );

  const data = await response.json();

  if (!response.ok) {
    console.error("Google token refresh error:", data);

    throw new YouTubeClientError(
      data?.error_description ??
        data?.error ??
        "Failed to refresh YouTube access token.",
      response.status,
      true
    );
  }

  return {
    accessToken: data.access_token as string,
    expiresIn: Number(data.expires_in ?? 3600),
  };
}

export async function createAuthenticatedYouTubeClient(
  supabase: SupabaseClient,
  userId: string,
  channelId?: string | null
) {
  let accountQuery = supabase
    .from("connected_accounts")
    .select("platform_user_id, access_token, refresh_token, token_expires_at")
    .eq("user_id", userId)
    .eq("platform", "youtube");

  accountQuery = channelId
    ? accountQuery.eq("platform_user_id", channelId)
    : accountQuery.eq("is_active", true);

  const { data: account, error } =
    await accountQuery.maybeSingle<YouTubeAccount>();

  if (error || !account?.access_token) {
    throw new YouTubeClientError(
      "YouTube account is not connected.",
      401,
      true,
      // No account row at all means this user has never connected
      // YouTube; an existing row without a token is an expired
      // connection that needs reconnecting instead.
      !error && !account
    );
  }

  const youtubeAccount = account;
  let accessToken = youtubeAccount.access_token;

  async function refreshAndPersist() {
    if (!youtubeAccount.refresh_token) {
      throw new YouTubeClientError(
        "YouTube refresh token is unavailable.",
        401,
        true
      );
    }

    const refreshed = await refreshAccessToken(
      youtubeAccount.refresh_token
    );

    accessToken = refreshed.accessToken;

    const newExpiry = new Date(
      Date.now() + refreshed.expiresIn * 1000
    ).toISOString();

    const { error: updateError } = await supabase
      .from("connected_accounts")
      .update({
        access_token: accessToken,
        token_expires_at: newExpiry,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("platform", "youtube")
      .eq("platform_user_id", youtubeAccount.platform_user_id);

    if (updateError) {
      console.error(
        "Failed to persist refreshed YouTube token:",
        updateError
      );
    }
  }

  const expiresAt = youtubeAccount.token_expires_at
    ? new Date(youtubeAccount.token_expires_at).getTime()
    : 0;

  if (
    expiresAt > 0 &&
    Date.now() >= expiresAt - 60_000 &&
    youtubeAccount.refresh_token
  ) {
    await refreshAndPersist();
  }

  async function request(
    url: URL,
    init: RequestInit = {}
  ) {
    const buildInit = (): RequestInit => ({
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });

    let response = await fetch(
      url.toString(),
      buildInit()
    );

    if (
      response.status === 401 &&
      youtubeAccount.refresh_token
    ) {
      await refreshAndPersist();

      response = await fetch(
        url.toString(),
        buildInit()
      );
    }

    return response;
  }

  return {
    request,
    channelId: youtubeAccount.platform_user_id,
  };
}
