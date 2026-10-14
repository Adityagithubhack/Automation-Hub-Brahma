import { NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const GENERIC_MESSAGE =
  "If an account matches those details, a password reset link will be sent to its registered email.";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const identifier =
      typeof body?.identifier === "string"
        ? body.identifier.trim().toLowerCase()
        : "";
    const captchaToken =
      typeof body?.captchaToken === "string"
        ? body.captchaToken
        : "";
    const redirectTo =
      typeof body?.redirectTo === "string"
        ? body.redirectTo
        : "";

    if (!identifier || !captchaToken || !redirectTo) {
      return NextResponse.json(
        { error: "Enter your account email or username and complete the security verification." },
        { status: 400 }
      );
    }

    // Resolve usernames server-side. Never return the account email or reveal
    // whether a username exists; the response remains generic either way.
    let email = identifier;
    if (!identifier.includes("@")) {
      if (!/^[a-z0-9_]{3,30}$/.test(identifier)) {
        return NextResponse.json({ message: GENERIC_MESSAGE });
      }

      const admin = createAdminClient();
      const { data: profile, error: profileError } = await admin
        .from("profiles")
        .select("id")
        .ilike("username", identifier)
        .maybeSingle();

      if (profileError) {
        console.error("Brahma password recovery username lookup failed:", profileError.message);
        return NextResponse.json(
          { error: "Unable to send the reset link right now. Please try again." },
          { status: 500 }
        );
      }

      if (!profile?.id) {
        return NextResponse.json({ message: GENERIC_MESSAGE });
      }

      const { data: userResult, error: userError } =
        await admin.auth.admin.getUserById(profile.id);

      if (userError) {
        console.error("Brahma password recovery account lookup failed:", userError.message);
        return NextResponse.json(
          { error: "Unable to send the reset link right now. Please try again." },
          { status: 500 }
        );
      }

      if (!userResult.user?.email) {
        return NextResponse.json({ message: GENERIC_MESSAGE });
      }

      email = userResult.user.email;
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false,
        captchaToken,
        emailRedirectTo: redirectTo,
      },
    });

    if (error) {
      console.error("Brahma password recovery OTP request failed:", error.message);
      // Keep account existence private; report a generic result to the user.
      return NextResponse.json({ message: GENERIC_MESSAGE });
    }

    return NextResponse.json({ message: GENERIC_MESSAGE });
  } catch (error) {
    console.error("Brahma forgot-password request failed:", error);
    return NextResponse.json(
      { error: "Unable to send the reset link right now." },
      { status: 500 }
    );
  }
}
