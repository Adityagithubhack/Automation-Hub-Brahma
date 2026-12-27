import { NextResponse } from "next/server";

import {
  encryptProviderSecret,
  maskProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";
import { disconnectSafetyError } from "@/lib/ai-providers/routing-server";

export const runtime = "nodejs";

type SaveElevenLabsRequest = {
  apiKey?: string;
};

type ElevenLabsSubscription = {
  tier?: string;
  status?: string;
  character_count?: number;
  character_limit?: number;
  can_extend_character_limit?: boolean;
  next_character_count_reset_unix?: number;
  voice_limit?: number;
  professional_voice_limit?: number;
};

async function verifyElevenLabsKey(
  apiKey: string
) {
  const response = await fetch(
    "https://api.elevenlabs.io/v1/user/subscription",
    {
      method: "GET",
      headers: {
        "xi-api-key": apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
    }
  );

  const data =
    (await response
      .json()
      .catch(() => null)) as
      ElevenLabsSubscription | {
        detail?: {
          message?: string;
        };
      } | null;

  if (!response.ok) {
    if (
      response.status === 401 ||
      response.status === 403
    ) {
      throw new Error(
        "Invalid ElevenLabs API key."
      );
    }

    if (response.status === 429) {
      throw new Error(
        "ElevenLabs rate limit reached. Try again later."
      );
    }

    const message =
      data &&
      "detail" in data &&
      typeof data.detail
        ?.message === "string"
        ? data.detail.message
        : null;

    throw new Error(
      message ||
        `ElevenLabs verification failed (${response.status}).`
    );
  }

  const subscription =
    data as ElevenLabsSubscription;

  const characterCount =
    Number(
      subscription.character_count ??
        0
    );

  const characterLimit =
    Number(
      subscription.character_limit ??
        0
    );

  return {
    tier:
      subscription.tier ??
      "unknown",

    subscriptionStatus:
      subscription.status ??
      "active",

    characterCount:
      Number.isFinite(
        characterCount
      )
        ? characterCount
        : 0,

    characterLimit:
      Number.isFinite(
        characterLimit
      )
        ? characterLimit
        : 0,

    charactersRemaining:
      Number.isFinite(
        characterLimit -
          characterCount
      )
        ? Math.max(
            0,
            characterLimit -
              characterCount
          )
        : null,

    canExtendCharacterLimit:
      Boolean(
        subscription
          .can_extend_character_limit
      ),

    nextResetUnix:
      subscription
        .next_character_count_reset_unix ??
      null,

    voiceLimit:
      subscription.voice_limit ??
      null,

    professionalVoiceLimit:
      subscription
        .professional_voice_limit ??
      null,
  };
}

export async function GET() {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return NextResponse.json(
        {
          error: "Unauthorized",
        },
        { status: 401 }
      );
    }

    const {
      data: credential,
      error,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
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
      .eq(
        "user_id",
        user.id
      )
      .eq(
        "provider",
        "elevenlabs"
      )
      .maybeSingle();

    if (error) {
      throw error;
    }

    return NextResponse.json({
      provider: "elevenlabs",
      connected:
        credential?.status ===
        "connected",
      credential:
        credential ?? null,
    });
  } catch (error) {
    console.error(
      "Failed to load ElevenLabs provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to load ElevenLabs connection.",
      },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request
) {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return NextResponse.json(
        {
          error: "Unauthorized",
        },
        { status: 401 }
      );
    }

    const body =
      (await request.json()) as
        SaveElevenLabsRequest;

    const apiKey =
      body.apiKey?.trim() ?? "";

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "ElevenLabs API key is required.",
        },
        { status: 400 }
      );
    }

    if (apiKey.length < 20) {
      return NextResponse.json(
        {
          error:
            "ElevenLabs API key does not look valid.",
        },
        { status: 400 }
      );
    }

    let verification:
      Awaited<
        ReturnType<
          typeof verifyElevenLabsKey
        >
      >;

    try {
      verification =
        await verifyElevenLabsKey(
          apiKey
        );
    } catch (verificationError) {
      return NextResponse.json(
        {
          error:
            verificationError instanceof
            Error
              ? verificationError.message
              : "ElevenLabs key verification failed.",
        },
        { status: 400 }
      );
    }

    const encrypted =
      encryptProviderSecret(apiKey);

    const now =
      new Date().toISOString();

    const tierLabel =
      verification.tier
        ? verification.tier
            .charAt(0)
            .toUpperCase() +
          verification.tier.slice(1)
        : "Connected";

    const {
      error: upsertError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .upsert(
        {
          user_id: user.id,
          provider:
            "elevenlabs",
          credential_type:
            "api_key",

          encrypted_secret:
            encrypted.encryptedSecret,

          encryption_iv:
            encrypted.encryptionIv,

          encryption_tag:
            encrypted.encryptionTag,

          secret_preview:
            maskProviderSecret(
              apiKey
            ),

          account_label:
            `${tierLabel} ElevenLabs plan`,

          provider_metadata:
            verification,

          status: "connected",
          expires_at: null,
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
      provider: "elevenlabs",
      connected: true,
      secretPreview:
        maskProviderSecret(apiKey),
      lastVerifiedAt: now,
      subscription:
        verification,
    });
  } catch (error) {
    console.error(
      "Failed to save ElevenLabs provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to save ElevenLabs connection.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return NextResponse.json(
        {
          error: "Unauthorized",
        },
        { status: 401 }
      );
    }

        const safetyError = await disconnectSafetyError(user.id, "elevenlabs");
    if (safetyError) {
      return NextResponse.json(
        { error: safetyError, code: "provider_required_no_alternative" },
        { status: 409 }
      );
    }

const {
      error: deleteError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .delete()
      .eq(
        "user_id",
        user.id
      )
      .eq(
        "provider",
        "elevenlabs"
      );

    if (deleteError) {
      throw deleteError;
    }

    return NextResponse.json({
      success: true,
      provider:
        "elevenlabs",
      connected: false,
    });
  } catch (error) {
    console.error(
      "Failed to remove ElevenLabs provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to remove ElevenLabs connection.",
      },
      { status: 500 }
    );
  }
}
