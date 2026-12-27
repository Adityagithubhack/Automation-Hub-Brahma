import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { disconnectSafetyError } from "@/lib/ai-providers/routing-server";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const {
      data: credential,
      error,
    } = await supabase
      .from("ai_provider_credentials")
      .select(`
        provider,
        credential_type,
        secret_preview,
        status,
        last_verified_at,
        expires_at,
        account_label,
        created_at,
        updated_at
      `)
      .eq("user_id", user.id)
      .eq("provider", "pollinations")
      .maybeSingle();

    if (error) {
      throw error;
    }

    const isExpired =
      credential?.status === "connected" &&
      credential.expires_at &&
      new Date(credential.expires_at) <= new Date();

    if (isExpired) {
      const now = new Date().toISOString();

      const { error: expireError } = await supabase
        .from("ai_provider_credentials")
        .update({
          status: "expired",
          updated_at: now,
        })
        .eq("user_id", user.id)
        .eq("provider", "pollinations");

      if (expireError) {
        throw expireError;
      }

      return NextResponse.json({
        provider: "pollinations",
        connected: false,
        credential: {
          ...credential,
          status: "expired",
          updated_at: now,
        },
      });
    }

    return NextResponse.json({
      provider: "pollinations",
      connected:
        credential?.status === "connected",
      credential: credential ?? null,
    });
  } catch (error) {
    console.error(
      "Failed to load Pollinations provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to load Pollinations connection.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

        const safetyError = await disconnectSafetyError(user.id, "pollinations");
    if (safetyError) {
      return NextResponse.json(
        { error: safetyError, code: "provider_required_no_alternative" },
        { status: 409 }
      );
    }

const { error: deleteError } = await supabase
      .from("ai_provider_credentials")
      .delete()
      .eq("user_id", user.id)
      .eq("provider", "pollinations");

    if (deleteError) {
      throw deleteError;
    }

    return NextResponse.json({
      success: true,
      provider: "pollinations",
      connected: false,
    });
  } catch (error) {
    console.error(
      "Failed to remove Pollinations provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to remove Pollinations connection.",
      },
      { status: 500 }
    );
  }
}
