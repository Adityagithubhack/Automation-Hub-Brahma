import { NextResponse } from "next/server";
import {
  clientIpFromHeaders,
  sendLoginAlertEmail,
} from "@/lib/login-alert-email";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

async function resolveEmail(identifier: string): Promise<string | null> {
  if (identifier.includes("@")) return identifier;
  if (!/^[a-z0-9_]{3,30}$/i.test(identifier)) return null;
  const admin = createAdminClient();
  const { data: profile, error } = await admin.from("profiles").select("id").ilike("username", identifier).maybeSingle();
  if (error) throw error;
  if (!profile?.id) return null;
  const { data, error: userError } = await admin.auth.admin.getUserById(profile.id);
  if (userError) throw userError;
  return data.user?.email ?? null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const identifier = typeof body?.identifier === "string" ? body.identifier.trim().toLowerCase() : "";
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!identifier || !/^\d{6}$/.test(token)) {
      return NextResponse.json({ error: "Enter your email/username and the 6-digit code." }, { status: 400 });
    }
    const email = await resolveEmail(identifier);
    if (!email) return NextResponse.json({ error: "The code is invalid or expired. Request a new one." }, { status: 400 });

    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error) {
      return NextResponse.json({ error: "The code is invalid or expired. Request a new one." }, { status: 400 });
    }
    // A recovery code signs the account in, so it gets the same
    // security alert as every other sign-in. Never blocks recovery.
    await sendLoginAlertEmail({
      to: email,
      method: "email code",
      userAgent: request.headers.get("user-agent"),
      ip: clientIpFromHeaders(request.headers),
    });
    return NextResponse.json({ verified: true });
  } catch (error) {
    console.error("Brahma recovery OTP verification failed:", error);
    return NextResponse.json({ error: "Unable to verify the code right now. Please try again." }, { status: 500 });
  }
}
