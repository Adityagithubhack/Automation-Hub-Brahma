import { createHash, randomBytes } from "node:crypto";

import { NextResponse } from "next/server";

export const runtime = "nodejs";

const OAUTH_COOKIE = "brahma_pollinations_oauth";

function toBase64Url(value: Buffer) {
  return value
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export async function GET() {
  const clientId = process.env.POLLINATIONS_APP_KEY;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;

  if (!clientId || !appUrl) {
    return NextResponse.json(
      {
        error:
          "Pollinations OAuth is not configured.",
      },
      { status: 500 }
    );
  }

  const redirectUri =
    `${appUrl}/api/connect/pollinations/callback`;

  const state = toBase64Url(randomBytes(32));
  const codeVerifier = toBase64Url(randomBytes(64));
  const codeChallenge = toBase64Url(
    createHash("sha256")
      .update(codeVerifier)
      .digest()
  );

  const authUrl = new URL(
    "https://enter.pollinations.ai/authorize"
  );

  authUrl.searchParams.set(
    "response_type",
    "code"
  );
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set(
    "redirect_uri",
    redirectUri
  );
  authUrl.searchParams.set(
    "scope",
    "profile usage"
  );
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set(
    "code_challenge",
    codeChallenge
  );
  authUrl.searchParams.set(
    "code_challenge_method",
    "S256"
  );

  const response = NextResponse.redirect(
    authUrl.toString()
  );

  response.cookies.set(
    OAUTH_COOKIE,
    `${state}.${codeVerifier}`,
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 10 * 60,
      path: "/",
    }
  );

  return response;
}
