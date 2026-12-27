import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hashSecret(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function bearerToken(request: NextRequest) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9_-]{40,100})$/.exec(header);
  return match?.[1] ?? null;
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { data, error: queryError } = await supabase
      .from("youtube_ai_render_worker_devices")
      .select("id, device_name, platform, enabled, resource_limit_percent, last_seen_at, created_at, revoked_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (queryError) throw queryError;
    return NextResponse.json({ devices: data ?? [] });
  } catch (error) {
    console.error("Render worker device list error:", error);
    return NextResponse.json({ error: "Could not load render worker devices." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = await request.json() as {
      deviceId?: string;
      enabled?: boolean;
      resourceLimitPercent?: number;
    };
    if (!body.deviceId || !/^[0-9a-f-]{36}$/i.test(body.deviceId)) {
      return NextResponse.json({ error: "Invalid device ID." }, { status: 400 });
    }
    if (body.enabled !== undefined && typeof body.enabled !== "boolean") {
      return NextResponse.json({ error: "Enabled must be a boolean." }, { status: 400 });
    }
    if (body.resourceLimitPercent !== undefined &&
        (typeof body.resourceLimitPercent !== "number" ||
         !Number.isInteger(body.resourceLimitPercent) ||
         body.resourceLimitPercent < 10 || body.resourceLimitPercent > 100)) {
      return NextResponse.json({ error: "Resource limit must be an integer from 10 to 100." }, { status: 400 });
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
    if (typeof body.resourceLimitPercent === "number") patch.resource_limit_percent = body.resourceLimitPercent;
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "Provide enabled or resourceLimitPercent to update." }, { status: 400 });
    }

    const { data, error: updateError } = await createAdminClient()
      .from("youtube_ai_render_worker_devices")
      .update(patch)
      .eq("id", body.deviceId)
      .eq("user_id", user.id)
      .is("revoked_at", null)
      .select("id, device_name, enabled, resource_limit_percent")
      .maybeSingle();

    if (updateError) throw updateError;
    if (!data) return NextResponse.json({ error: "Active device not found." }, { status: 404 });
    return NextResponse.json({ device: data });
  } catch (error) {
    console.error("Render worker device update error:", error);
    return NextResponse.json({ error: "Could not update render worker device." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const deviceId = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(deviceId)) {
      return NextResponse.json({ error: "Invalid device ID." }, { status: 400 });
    }

    const { data, error: updateError } = await createAdminClient()
      .from("youtube_ai_render_worker_devices")
      .update({ enabled: false, revoked_at: new Date().toISOString() })
      .eq("id", deviceId)
      .eq("user_id", user.id)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();

    if (updateError) throw updateError;
    if (!data) return NextResponse.json({ error: "Active device not found." }, { status: 404 });
    return NextResponse.json({ revoked: true, deviceId });
  } catch (error) {
    console.error("Render worker device revocation error:", error);
    return NextResponse.json({ error: "Could not revoke render worker device." }, { status: 500 });
  }
}

/** Desktop-only liveness endpoint; credentials are never accepted in query strings. */
export async function POST(request: NextRequest) {
  const credential = bearerToken(request);
  if (!credential) {
    return NextResponse.json({ error: "Device bearer credential required." }, { status: 401 });
  }

  try {
    const digest = hashSecret(credential);
    const admin = createAdminClient();
    const { data: device, error } = await admin
      .from("youtube_ai_render_worker_devices")
      .select("id, user_id, enabled, revoked_at")
      .eq("credential_hash", digest)
      .maybeSingle();

    if (error) throw error;
    if (!device || !device.enabled || device.revoked_at) {
      return NextResponse.json({ error: "Device credential is invalid or revoked." }, { status: 401 });
    }

    const { error: updateError } = await admin
      .from("youtube_ai_render_worker_devices")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", device.id)
      .eq("credential_hash", digest)
      .eq("enabled", true)
      .is("revoked_at", null);

    if (updateError) throw updateError;
    return NextResponse.json({ ok: true, deviceId: device.id });
  } catch (error) {
    console.error("Render worker heartbeat error:", error);
    return NextResponse.json({ error: "Could not validate render worker." }, { status: 500 });
  }
}
