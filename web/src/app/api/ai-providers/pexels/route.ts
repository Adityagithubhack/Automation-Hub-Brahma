import { NextResponse } from "next/server";

import {
  encryptProviderSecret,
  maskProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";
import { disconnectSafetyError } from "@/lib/ai-providers/routing-server";

export const runtime = "nodejs";

type SavePexelsRequest = {
  apiKey?: string;
};

async function verifyPexelsKey(
  apiKey: string
) {
  const response = await fetch(
    "https://api.pexels.com/v1/curated?per_page=1",
    {
      method: "GET",
      headers: {
        Authorization: apiKey,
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
      throw new Error(
        "Invalid Pexels API key."
      );
    }

    if (response.status === 429) {
      throw new Error(
        "This Pexels API key has reached its request limit."
      );
    }

    throw new Error(
      `Pexels verification failed (${response.status}).`
    );
  }

  return {
    rateLimit:
      response.headers.get(
        "x-ratelimit-limit"
      ),
    rateLimitRemaining:
      response.headers.get(
        "x-ratelimit-remaining"
      ),
    rateLimitReset:
      response.headers.get(
        "x-ratelimit-reset"
      ),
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
        "pexels"
      )
      .maybeSingle();

    if (error) {
      throw error;
    }

    return NextResponse.json({
      provider: "pexels",
      connected:
        credential?.status ===
        "connected",
      credential:
        credential ?? null,
    });
  } catch (error) {
    console.error(
      "Failed to load Pexels provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to load Pexels connection.",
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
        SavePexelsRequest;

    const apiKey =
      body.apiKey?.trim() ?? "";

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Pexels API key is required.",
        },
        { status: 400 }
      );
    }

    if (apiKey.length < 20) {
      return NextResponse.json(
        {
          error:
            "Pexels API key does not look valid.",
        },
        { status: 400 }
      );
    }

    let verification: {
      rateLimit: string | null;
      rateLimitRemaining:
        string | null;
      rateLimitReset: string | null;
    };

    try {
      verification =
        await verifyPexelsKey(
          apiKey
        );
    } catch (verificationError) {
      return NextResponse.json(
        {
          error:
            verificationError instanceof
            Error
              ? verificationError.message
              : "Pexels key verification failed.",
        },
        { status: 400 }
      );
    }

    const encrypted =
      encryptProviderSecret(apiKey);

    const now =
      new Date().toISOString();

    const {
      error: upsertError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .upsert(
        {
          user_id: user.id,
          provider: "pexels",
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
            "Personal Pexels API key",

          provider_metadata: {
            rateLimit:
              verification.rateLimit,
            rateLimitRemaining:
              verification.rateLimitRemaining,
            rateLimitReset:
              verification.rateLimitReset,
          },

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
      provider: "pexels",
      connected: true,
      secretPreview:
        maskProviderSecret(apiKey),
      lastVerifiedAt: now,
      usage: verification,
    });
  } catch (error) {
    console.error(
      "Failed to save Pexels provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to save Pexels connection.",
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

        const safetyError = await disconnectSafetyError(user.id, "pexels");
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
        "pexels"
      );

    if (deleteError) {
      throw deleteError;
    }

    return NextResponse.json({
      success: true,
      provider: "pexels",
      connected: false,
    });
  } catch (error) {
    console.error(
      "Failed to remove Pexels provider:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to remove Pexels connection.",
      },
      { status: 500 }
    );
  }
}
