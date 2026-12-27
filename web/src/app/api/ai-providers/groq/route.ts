import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { disconnectSafetyError } from "@/lib/ai-providers/routing-server";

import {
  encryptProviderSecret,
  maskProviderSecret,
} from "@/lib/ai-providers/credentials";

export const runtime = "nodejs";

type SaveGroqRequest = {
  apiKey?: string;
};

async function verifyGroqKey(apiKey: string) {
  const response = await fetch(
    "https://api.groq.com/openai/v1/models",
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
    }
  );

  if (!response.ok) {
    if (
      response.status === 401 ||
      response.status === 403
    ) {
      throw new Error("Invalid Groq API key.");
    }

    throw new Error(
      `Groq verification failed (${response.status}).`
    );
  }

  return true;
}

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
        created_at,
        updated_at
      `)
      .eq("user_id", user.id)
      .eq("provider", "groq")
      .maybeSingle();

    if (error) {
      throw error;
    }

    return NextResponse.json({
      provider: "groq",
      connected:
        credential?.status === "connected",
      credential: credential ?? null,
    });
  } catch (error) {
    console.error(
      "Failed to load Groq provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to load Groq connection.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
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

    const body =
      (await request.json()) as SaveGroqRequest;

    const apiKey = body.apiKey?.trim() ?? "";

    if (!apiKey) {
      return NextResponse.json(
        {
          error: "Groq API key is required.",
        },
        { status: 400 }
      );
    }

    if (apiKey.length < 20) {
      return NextResponse.json(
        {
          error:
            "Groq API key does not look valid.",
        },
        { status: 400 }
      );
    }

    try {
      await verifyGroqKey(apiKey);
    } catch (verificationError) {
      return NextResponse.json(
        {
          error:
            verificationError instanceof Error
              ? verificationError.message
              : "Groq key verification failed.",
        },
        { status: 400 }
      );
    }

    const encrypted =
      encryptProviderSecret(apiKey);

    const now = new Date().toISOString();

    const {
      error: upsertError,
    } = await supabase
      .from("ai_provider_credentials")
      .upsert(
        {
          user_id: user.id,
          provider: "groq",
          credential_type: "api_key",

          encrypted_secret:
            encrypted.encryptedSecret,

          encryption_iv:
            encrypted.encryptionIv,

          encryption_tag:
            encrypted.encryptionTag,

          secret_preview:
            maskProviderSecret(apiKey),

          status: "connected",
          last_verified_at: now,
          updated_at: now,
        },
        {
          onConflict: "user_id,provider",
        }
      );

    if (upsertError) {
      throw upsertError;
    }

    return NextResponse.json({
      success: true,
      provider: "groq",
      connected: true,
      secretPreview:
        maskProviderSecret(apiKey),
      lastVerifiedAt: now,
    });
  } catch (error) {
    console.error(
      "Failed to save Groq provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to save Groq connection.",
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

        const safetyError = await disconnectSafetyError(user.id, "groq");
    if (safetyError) {
      return NextResponse.json(
        { error: safetyError, code: "provider_required_no_alternative" },
        { status: 409 }
      );
    }

const {
      error: deleteError,
    } = await supabase
      .from("ai_provider_credentials")
      .delete()
      .eq("user_id", user.id)
      .eq("provider", "groq");

    if (deleteError) {
      throw deleteError;
    }

    return NextResponse.json({
      success: true,
      provider: "groq",
      connected: false,
    });
  } catch (error) {
    console.error(
      "Failed to remove Groq provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to remove Groq connection.",
      },
      { status: 500 }
    );
  }
}
