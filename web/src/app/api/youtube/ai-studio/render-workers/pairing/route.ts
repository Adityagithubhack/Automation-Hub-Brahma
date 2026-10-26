import { createHash, randomBytes, randomInt } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CODE_TTL_SECONDS = 5 * 60;
const CODE_PATTERN = /^\d{6}$/;

function hashSecret(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    // A short numeric code is intentionally paired with a strict expiry,
    // single-use consumption, and a small active-code limit.
    const admin = createAdminClient();
    const { count, error: countError } = await admin
      .from("youtube_ai_render_worker_pairings")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("consumed_at", null)
      .gt("expires_at", new Date().toISOString());

    if (countError) throw countError;
    if ((count ?? 0) >= 3) {
      return NextResponse.json(
        { error: "You already have three active pairing codes. Wait for one to expire." },
        { status: 429 },
      );
    }

    let code = "";
    let inserted = false;
    for (let attempt = 0; attempt < 5 && !inserted; attempt++) {
      code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const { error: insertError } = await admin
        .from("youtube_ai_render_worker_pairings")
        .insert({
          user_id: user.id,
          code_hash: hashSecret(code),
          expires_at: new Date(Date.now() + CODE_TTL_SECONDS * 1000).toISOString(),
        });
      if (!insertError) {
        inserted = true;
      } else if (!/duplicate|unique/i.test(insertError.message)) {
        throw insertError;
      }
    }

    if (!inserted) throw new Error("Could not create a unique pairing code.");
    return NextResponse.json({ code, expiresInSeconds: CODE_TTL_SECONDS });
  } catch (error) {
    console.error("Render worker pairing code error:", error);
    return NextResponse.json({ error: "Could not create a pairing code." }, { status: 500 });
  }
}

/**
 * A desktop app submits this short-lived code here. The device secret is
 * returned exactly once; only its SHA-256 hash is stored in the database.
 */
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json() as {
      code?: string;
      deviceName?: string;
      platform?: string;
    };
    const code = body.code?.trim() ?? "";
    const deviceName = body.deviceName?.trim() ?? "";
    const platform = body.platform?.trim() ?? "";

    if (!CODE_PATTERN.test(code) || deviceName.length < 1 || deviceName.length > 100 ||
        !["macos", "windows", "linux"].includes(platform)) {
      return NextResponse.json({ error: "Invalid pairing details." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: pairing, error: pairingError } = await admin
      .from("youtube_ai_render_worker_pairings")
      .select("id, user_id, expires_at, consumed_at")
      .eq("code_hash", hashSecret(code))
      .maybeSingle();

    if (pairingError) throw pairingError;
    if (!pairing || pairing.consumed_at || Date.parse(pairing.expires_at) <= Date.now()) {
      return NextResponse.json({ error: "Pairing code is invalid or expired." }, { status: 401 });
    }

    // Conditional update ensures only one concurrent client can consume a code.
    const { data: consumed, error: consumeError } = await admin
      .from("youtube_ai_render_worker_pairings")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", pairing.id)
      .is("consumed_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();

    if (consumeError) throw consumeError;
    if (!consumed) {
      return NextResponse.json({ error: "Pairing code has already been used or expired." }, { status: 409 });
    }

    const credential = randomBytes(32).toString("base64url");
    const { data: device, error: deviceError } = await admin
      .from("youtube_ai_render_worker_devices")
      .insert({
        user_id: pairing.user_id,
        device_name: deviceName,
        platform,
        credential_hash: hashSecret(credential),
      })
      .select("id, device_name, platform, created_at")
      .single();

    if (deviceError || !device) throw deviceError ?? new Error("Device enrollment failed.");
    return NextResponse.json({
      device,
      credential,
      warning: "Save this credential securely. It is shown only once and can be revoked from Brahma.",
    }, { status: 201 });
  } catch (error) {
    console.error("Render worker enrollment error:", error);
    return NextResponse.json({ error: "Could not enroll this device." }, { status: 500 });
  }
}
