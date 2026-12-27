import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { disconnectSafetyError } from "@/lib/ai-providers/routing-server";
import {
  encryptProviderSecret,
  maskProviderSecret,
} from "@/lib/ai-providers/credentials";

export const runtime = "nodejs";

type SaveProviderRequest = {
  apiKey?: string;
};

async function verifyProviderKey(
  apiKey: string
) {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=20",
    {
      method: "GET",
      headers: {
        "x-goog-api-key": apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
    }
  );

  const data = await response
    .json()
    .catch(() => null);

  if (!response.ok) {
    if (
      response.status === 400 ||
      response.status === 401 ||
      response.status === 403
    ) {
      throw new Error(
        "Invalid Gemini API key."
      );
    }

    throw new Error(
      `Gemini verification failed (${response.status}).`
    );
  }

  const models = Array.isArray(data?.models)
    ? data.models
        .map(
          (model: { name?: unknown }) =>
            typeof model.name === "string"
              ? model.name.replace(
                  /^models\//,
                  ""
                )
              : ""
        )
        .filter(Boolean)
        .slice(0, 12)
    : [];

  return {
    verified: true,
    availableModels: models,
  };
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

    const { data: credential, error } =
      await supabase
        .from("ai_provider_credentials")
        .select(`
          provider,
          credential_type,
          secret_preview,
          account_label,
          provider_metadata,
          status,
          last_verified_at,
          created_at,
          updated_at
        `)
        .eq("user_id", user.id)
        .eq("provider", "gemini")
        .maybeSingle();

    if (error) {
      throw error;
    }

    return NextResponse.json({
      provider: "gemini",
      connected:
        credential?.status === "connected",
      credential: credential ?? null,
    });
  } catch (error) {
    console.error(
      "Failed to load Gemini provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to load Gemini connection.",
      },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request
) {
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
      (await request.json()) as
        SaveProviderRequest;

    const apiKey =
      body.apiKey?.trim() ?? "";

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Gemini API key is required.",
        },
        { status: 400 }
      );
    }

    if (apiKey.length < 20) {
      return NextResponse.json(
        {
          error:
            "Gemini API key does not look valid.",
        },
        { status: 400 }
      );
    }

    let verification;

    try {
      verification =
        await verifyProviderKey(apiKey);
    } catch (verificationError) {
      return NextResponse.json(
        {
          error:
            verificationError instanceof Error
              ? verificationError.message
              : "Gemini key verification failed.",
        },
        { status: 400 }
      );
    }

    const encrypted =
      encryptProviderSecret(apiKey);

    const now =
      new Date().toISOString();

    const { error: upsertError } =
      await supabase
        .from("ai_provider_credentials")
        .upsert(
          {
            user_id: user.id,
            provider: "gemini",
            credential_type: "api_key",
            encrypted_secret:
              encrypted.encryptedSecret,
            encryption_iv:
              encrypted.encryptionIv,
            encryption_tag:
              encrypted.encryptionTag,
            secret_preview:
              maskProviderSecret(apiKey),
            account_label:
              "Gemini API",
            provider_metadata:
              verification,
            status: "connected",
            last_verified_at: now,
            updated_at: now,
          },
          {
            onConflict:
              "user_id,provider",
          }
        );

    if (upsertError) {
      throw upsertError;
    }

    return NextResponse.json({
      success: true,
      provider: "gemini",
      connected: true,
      secretPreview:
        maskProviderSecret(apiKey),
      metadata: verification,
      lastVerifiedAt: now,
    });
  } catch (error) {
    console.error(
      "Failed to save Gemini provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to save Gemini connection.",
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

        const safetyError = await disconnectSafetyError(user.id, "gemini");
    if (safetyError) {
      return NextResponse.json(
        { error: safetyError, code: "provider_required_no_alternative" },
        { status: 409 }
      );
    }

const { error: deleteError } =
      await supabase
        .from("ai_provider_credentials")
        .delete()
        .eq("user_id", user.id)
        .eq("provider", "gemini");

    if (deleteError) {
      throw deleteError;
    }

    return NextResponse.json({
      success: true,
      provider: "gemini",
      connected: false,
    });
  } catch (error) {
    console.error(
      "Failed to remove Gemini provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to remove Gemini connection.",
      },
      { status: 500 }
    );
  }
}
