import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

const GENERIC_MESSAGE =
  "If an account matches that email, a verification code will be sent.";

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

    if (!identifier.includes("@")) {
      return NextResponse.json(
        { error: "Enter the email address associated with your account." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: identifier,
      options: { shouldCreateUser: false, captchaToken, emailRedirectTo: redirectTo },
    });

    if (error) {
      console.error("Brahma password recovery OTP request failed:", error.message);
      return NextResponse.json(
        { error: "Unable to send the verification code right now. Check the email and try again." },
        { status: 400 }
      );
    }

    return NextResponse.json({ message: GENERIC_MESSAGE });
  } catch (error) {
    console.error("Brahma forgot-password request failed:", error);
    return NextResponse.json(
      { error: "Unable to send the verification code right now." },
      { status: 500 }
    );
  }
}
