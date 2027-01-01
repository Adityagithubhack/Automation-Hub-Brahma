import { NextResponse } from "next/server";

import {
  clientIpFromHeaders,
  sendLoginAlertEmail,
  type LoginMethod,
} from "@/lib/login-alert-email";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext = searchParams.get("next");
  const next =
    requestedNext?.startsWith("/") && !requestedNext.startsWith("//")
      ? requestedNext
      : "/";

  if (code) {
    const supabase = await createClient();

    const { data, error } =
      await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      // Security alert for Google/Facebook sign-in. This callback is
      // only reached from the OAuth buttons, and the alert never
      // blocks or fails the sign-in itself.
      const provider = data.user?.app_metadata?.provider;
      const method: LoginMethod =
        provider === "google"
          ? "google"
          : provider === "facebook"
            ? "facebook"
            : "sign-in";
      if (data.user?.email) {
        await sendLoginAlertEmail({
          to: data.user.email,
          method,
          userAgent: request.headers.get("user-agent"),
          ip: clientIpFromHeaders(request.headers),
        });
      }
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
