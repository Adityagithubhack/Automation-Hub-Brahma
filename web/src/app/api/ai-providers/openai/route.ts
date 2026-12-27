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
    "https://api.openai.com/v1/models",
    {
      method: "GET",
      headers: {
        Authorization:
          `Bearer ${apiKey}`,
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
      response.status === 401 ||
      response.status === 403
    ) {
      throw new Error(
        "Invalid OpenAI API key."
      );
    }

    throw new Error(
      `OpenAI verification failed (${response.status}).`
    );
  }

  const models = Array.isArray(data?.data)
    ? data.data
        .map(
          (model: { id?: unknown }) =>
            typeof model.id === "string"
              ? model.id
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
        .eq("provider", "openai")
        .maybeSingle();

    if (error) {
      throw error;
    }

    return NextResponse.json({
      provider: "openai",
      connected:
        credential?.status === "connected",
      credential: credential ?? null,
    });
  } catch (error) {
    console.error(
      "Failed to load OpenAI provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to load OpenAI connection.",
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
            "OpenAI API key is required.",
        },
        { status: 400 }
      );
    }

    if (apiKey.length < 20) {
      return NextResponse.json(
        {
          error:
            "OpenAI API key does not look valid.",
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
              : "OpenAI key verification failed.",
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
            provider: "openai",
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
              "OpenAI API",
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
      provider: "openai",
      connected: true,
      secretPreview:
        maskProviderSecret(apiKey),
      metadata: verification,
      lastVerifiedAt: now,
    });
  } catch (error) {
    console.error(
      "Failed to save OpenAI provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to save OpenAI connection.",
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

        const safetyError = await disconnectSafetyError(user.id, "openai");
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
        .eq("provider", "openai");

    if (deleteError) {
      throw deleteError;
    }

    return NextResponse.json({
      success: true,
      provider: "openai",
      connected: false,
    });
  } catch (error) {
    console.error(
      "Failed to remove OpenAI provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to remove OpenAI connection.",
      },
      { status: 500 }
    );
  }
}
