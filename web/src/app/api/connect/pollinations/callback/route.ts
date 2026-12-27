import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

import {
  encryptProviderSecret,
  maskProviderSecret,
} from "@/lib/ai-providers/credentials";

export const runtime = "nodejs";

const OAUTH_COOKIE = "brahma_pollinations_oauth";

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  scope?: string;
};

type PollinationsProfile = {
  sub?: string;
  preferred_username?: string;
  name?: string;
  email?: string;
};

function redirectToApp(
  appUrl: string,
  key: string,
  value: string
) {
  const url = new URL(
  "/?platform=youtube&tab=providers",
  appUrl
);

  url.searchParams.set(key, value);

  const response = NextResponse.redirect(
    url.toString()
  );

  response.cookies.set(OAUTH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });

  return response;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);

  const appUrl =
    process.env.APP_URL ??
    requestUrl.origin;

  const clientId = process.env.POLLINATIONS_APP_KEY;

  const code =
    requestUrl.searchParams.get("code");

  const returnedState =
    requestUrl.searchParams.get("state");

  const oauthError =
    requestUrl.searchParams.get("error");

  if (oauthError) {
    return redirectToApp(
      appUrl,
      "pollinations_error",
      oauthError
    );
  }

  if (!code || !returnedState) {
    return redirectToApp(
      appUrl,
      "pollinations_error",
      "missing_code"
    );
  }

  if (!clientId) {
    return redirectToApp(
      appUrl,
      "pollinations_error",
      "missing_server_config"
    );
  }

  const cookieValue = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) =>
      part.startsWith(`${OAUTH_COOKIE}=`)
    )
    ?.slice(`${OAUTH_COOKIE}=`.length);

  const [boundUserAndState, codeVerifier] =
    cookieValue?.split(".") ?? [];
  const separator =
    boundUserAndState?.lastIndexOf(":") ?? -1;
  const boundUserId =
    separator > 0
      ? boundUserAndState.slice(0, separator)
      : "";
  const expectedState =
    separator > 0
      ? boundUserAndState.slice(separator + 1)
      : "";

  if (
    !boundUserId ||
    !expectedState ||
    !codeVerifier ||
    returnedState !== expectedState
  ) {
    return redirectToApp(
      appUrl,
      "pollinations_error",
      "invalid_state"
    );
  }

  const redirectUri =
    `${appUrl}/api/connect/pollinations/callback`;

  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user || user.id !== boundUserId) {
      return redirectToApp(
        appUrl,
        "pollinations_error",
        "unauthorized"
      );
    }

    const tokenResponse = await fetch(
      "https://enter.pollinations.ai/api/oauth/token",
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          client_id: clientId,
          redirect_uri: redirectUri,
          code_verifier: codeVerifier,
        }),
        cache: "no-store",
      }
    );

    const tokenData =
      (await tokenResponse.json()) as TokenResponse;

    if (
      !tokenResponse.ok ||
      !tokenData.access_token
    ) {
      console.error(
        "Pollinations token exchange failed with status",
        tokenResponse.status
      );

      return redirectToApp(
        appUrl,
        "pollinations_error",
        "token_exchange_failed"
      );
    }

    const profileResponse = await fetch(
      "https://enter.pollinations.ai/api/oauth/userinfo",
      {
        headers: {
          Authorization:
            `Bearer ${tokenData.access_token}`,
          Accept: "application/json",
        },
        cache: "no-store",
      }
    );

    if (!profileResponse.ok) {
      console.error(
        "Pollinations token verification failed:",
        profileResponse.status
      );

      return redirectToApp(
        appUrl,
        "pollinations_error",
        "token_verification_failed"
      );
    }

    const profile =
      (await profileResponse.json()) as PollinationsProfile;

    const accountLabel =
      profile.name ??
      profile.preferred_username ??
      profile.email ??
      "Pollinations account";

    const now = new Date().toISOString();

    const expiresAt =
      typeof tokenData.expires_in === "number"
        ? new Date(
            Date.now() +
              tokenData.expires_in * 1000
          ).toISOString()
        : null;

    const encrypted = encryptProviderSecret(
      tokenData.access_token
    );

    const { error: upsertError } = await supabase
      .from("ai_provider_credentials")
      .upsert(
        {
          user_id: user.id,
          provider: "pollinations",
          account_label: accountLabel,
          provider_metadata: {
            pollinationsUserId: profile.sub ?? null,
            scope: tokenData.scope ?? null,
          },
          credential_type: "oauth_token",

          encrypted_secret:
            encrypted.encryptedSecret,

          encryption_iv:
            encrypted.encryptionIv,

          encryption_tag:
            encrypted.encryptionTag,

          secret_preview:
            maskProviderSecret(
              tokenData.access_token
            ),

          status: "connected",
          last_verified_at: now,
          expires_at: expiresAt,
          updated_at: now,
        },
        {
          onConflict: "user_id,provider",
        }
      );

    if (upsertError) {
      throw upsertError;
    }

    return redirectToApp(
      appUrl,
      "pollinations_connected",
      "1"
    );
  } catch (error) {
    console.error(
      "Pollinations callback failed:",
      error
    );

    return redirectToApp(
      appUrl,
      "pollinations_error",
      "unexpected"
    );
  }
}
