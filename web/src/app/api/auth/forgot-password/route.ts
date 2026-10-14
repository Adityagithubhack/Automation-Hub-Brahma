import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const GENERIC_MESSAGE = "If an account matches those details, a verification code will be sent to its registered email.";

function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  if (!domain) return "your registered email";
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 1);
  return `${visible}${"*".repeat(Math.min(6, Math.max(3, local.length - 1)))}@${domain}`;
}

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
    const captchaToken = typeof body?.captchaToken === "string" ? body.captchaToken : "";
    if (!identifier || !captchaToken) return NextResponse.json({ error: "Enter your email or username and complete security verification." }, { status: 400 });

    const email = await resolveEmail(identifier);
    if (!email) return NextResponse.json({ message: GENERIC_MESSAGE });
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, captchaToken },
    });
    if (error) {
      console.error("Brahma recovery OTP request failed:", error.message);
      return NextResponse.json({ message: GENERIC_MESSAGE });
    }
    return NextResponse.json({ message: GENERIC_MESSAGE, maskedEmail: maskEmail(email) });
  } catch (error) {
    console.error("Brahma forgot-password request failed:", error);
    return NextResponse.json({ error: "Unable to send the verification code right now." }, { status: 500 });
  }
}
