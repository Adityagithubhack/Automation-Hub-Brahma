import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get("brahma_youtube_oauth")?.value;
  const state = searchParams.get("state");

  cookieStore.set("brahma_youtube_oauth", "", {
    maxAge: 0,
    path: "/api/connect/youtube/callback",
  });

  if (!state || savedState !== `${user.id}:${state}`) {
    return NextResponse.redirect(
      `${origin}/?youtube_error=invalid_oauth_state`
    );
  }

  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/?youtube_error=${encodeURIComponent(oauthError)}`
    );
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/?youtube_error=missing_code`);
  }

  const clientId = process.env.GOOGLE_YOUTUBE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_YOUTUBE_CLIENT_SECRET;
  const appUrl = process.env.APP_URL;

  if (!clientId || !clientSecret || !appUrl) {
    return NextResponse.redirect(
      `${origin}/?youtube_error=missing_server_config`
    );
  }

  const redirectUri = `${appUrl}/api/connect/youtube/callback`;

  try {
    const tokenResponse = await fetch(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("YouTube token exchange failed with status", tokenResponse.status);

      return NextResponse.redirect(
        `${origin}/?youtube_error=token_exchange_failed`
      );
    }

    const channelResponse = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
        },
      }
    );

    const channelData = await channelResponse.json();

    if (!channelResponse.ok) {
      console.error("YouTube channel fetch failed with status", channelResponse.status);

      return NextResponse.redirect(
        `${origin}/?youtube_error=channel_fetch_failed`
      );
    }

    const channel = channelData.items?.[0];

    const expiresAt = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
      : null;

    const {
      data: existingAccount,
      error: existingAccountError,
    } = await supabase
      .from("connected_accounts")
      .select("refresh_token")
      .eq("user_id", user.id)
      .eq("platform", "youtube")
      .eq("platform_user_id", channel?.id ?? "")
      .maybeSingle();

    if (existingAccountError) {
      console.error(
        "Loading existing YouTube account failed:",
        existingAccountError
      );

      return NextResponse.redirect(
        `${origin}/?youtube_error=account_lookup_failed`
      );
    }

    const refreshToken =
      tokenData.refresh_token ??
      existingAccount?.refresh_token ??
      null;

    if (!channel?.id) {
      return NextResponse.redirect(
        `${origin}/?youtube_error=channel_missing`
      );
    }

    const { error: saveError } = await supabase
      .from("connected_accounts")
      .upsert(
        {
          user_id: user.id,
          platform: "youtube",
          platform_user_id: channel?.id ?? null,
          platform_username: channel?.snippet?.title ?? "YouTube",
          access_token: tokenData.access_token,
          refresh_token: refreshToken,
          token_expires_at: expiresAt,
          is_active: false,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id,platform,platform_user_id",
        }
      );

    if (saveError) {
      console.error("Saving YouTube account failed:", saveError);

      if (saveError.code === "23505") {
        return NextResponse.redirect(
          `${origin}/?tab=overview&youtube_error=channel_already_connected`
        );
      }

      return NextResponse.redirect(
        `${origin}/?youtube_error=save_failed`
      );
    }

    const { error: activationError } = await supabase.rpc(
      "activate_youtube_channel",
      { channel_id: channel.id }
    );

    if (activationError) {
      console.error(
        "Activating YouTube channel failed:",
        activationError
      );

      return NextResponse.redirect(
        `${origin}/?youtube_error=activation_failed`
      );
    }

    return NextResponse.redirect(
      `${origin}/?platform=youtube&tab=overview&youtube_connected=1`
    );
  } catch (error) {
    console.error("YouTube callback error:", error);

    return NextResponse.redirect(
      `${origin}/?youtube_error=unexpected`
    );
  }
}
