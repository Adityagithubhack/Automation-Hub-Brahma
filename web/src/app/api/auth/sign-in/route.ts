import { NextResponse } from "next/server";

import {
  clientIpFromHeaders,
  sendLoginAlertEmail,
} from "@/lib/login-alert-email";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const GENERIC_AUTH_ERROR =
  "Invalid email/username or password.";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const identifier =
      typeof body?.identifier === "string"
        ? body.identifier.trim().toLowerCase()
        : "";
    const password =
      typeof body?.password === "string"
        ? body.password
        : "";
    const captchaToken =
      typeof body?.captchaToken === "string"
        ? body.captchaToken
        : "";

    if (!identifier || !password || !captchaToken) {
      return NextResponse.json(
        { error: GENERIC_AUTH_ERROR },
        { status: 400 }
      );
    }

    let email = identifier;

    if (!identifier.includes("@")) {
      if (!/^[a-z0-9_]{3,30}$/.test(identifier)) {
        return NextResponse.json(
          { error: GENERIC_AUTH_ERROR },
          { status: 401 }
        );
      }

      const admin = createAdminClient();
      const { data: profile, error: profileError } = await admin
        .from("profiles")
        .select("id")
        .ilike("username", identifier)
        .maybeSingle();

      if (profileError || !profile?.id) {
        return NextResponse.json(
          { error: GENERIC_AUTH_ERROR },
          { status: 401 }
        );
      }

      const { data: userResult, error: userError } =
        await admin.auth.admin.getUserById(profile.id);

      if (userError || !userResult.user?.email) {
        return NextResponse.json(
          { error: GENERIC_AUTH_ERROR },
          { status: 401 }
        );
      }

      email = userResult.user.email;
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken },
    });

    if (error) {
      return NextResponse.json(
        { error: GENERIC_AUTH_ERROR },
        { status: 401 }
      );
    }

    // Security alert: never blocks or fails the sign-in itself.
    await sendLoginAlertEmail({
      to: email,
      method: "password",
      userAgent: request.headers.get("user-agent"),
      ip: clientIpFromHeaders(request.headers),
    });

    return NextResponse.json(
      { success: true },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("Brahma sign-in failed:", error);

    return NextResponse.json(
      { error: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
