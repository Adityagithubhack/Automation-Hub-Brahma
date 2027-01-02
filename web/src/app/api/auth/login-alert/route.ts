import { NextResponse } from "next/server";

import {
  clientIpFromHeaders,
  sendLoginAlertEmail,
  shouldAlertEmailCodeSignIn,
} from "@/lib/login-alert-email";
import { createClient } from "@/lib/supabase/server";

/**
 * Login alert for the email-code sign-in, which happens in the
 * browser (Supabase verifyOtp) and so never passed through a server
 * route that could send the alert. The login page calls this right
 * after a successful code verification.
 *
 * The alert only ever goes to the signed-in account's own email, and
 * only for a fresh sign-in on an account that already existed (a
 * brand-new account gets the welcome email instead). It never blocks
 * or fails the sign-in itself.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.email) {
      return NextResponse.json({ sent: false }, { status: 401 });
    }

    // A profile row means onboarding already happened, so this is an
    // existing account signing in again, however young the account is.
    const { data: profile } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (!shouldAlertEmailCodeSignIn(user, new Date(), Boolean(profile))) {
      console.info(
        "Brahma login alert not sent: brand-new or stale sign-in",
        { hasProfile: Boolean(profile) }
      );
      return NextResponse.json({ sent: false });
    }

    const result = await sendLoginAlertEmail({
      to: user.email,
      method: "email code",
      userAgent: request.headers.get("user-agent"),
      ip: clientIpFromHeaders(request.headers),
    });

    return NextResponse.json(
      { sent: result === "sent" },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("Brahma login alert request failed:", error);
    return NextResponse.json({ sent: false });
  }
}
