import { NextResponse } from "next/server";

import {
  encryptProviderSecret,
  maskProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";
import { disconnectSafetyError } from "@/lib/ai-providers/routing-server";

export const runtime = "nodejs";

const PROVIDERS = {
  openrouter: {
    display: "OpenRouter",
  },
  anthropic: {
    display: "Anthropic",
  },
  mistral: {
    display: "Mistral",
  },
  deepseek: {
    display: "DeepSeek",
  },
  together: {
    display: "Together AI",
  },
  xai: {
    display: "xAI",
  },
  fireworks: {
    display: "Fireworks AI",
  },
  stability: {
    display: "Stability AI",
  },
  replicate: {
    display: "Replicate",
  },
  pixabay: {
    display: "Pixabay",
  },
} as const;

type ProviderName =
  keyof typeof PROVIDERS;

type RouteContext = {
  params: Promise<{
    provider: string;
  }>;
};

function getProvider(
  value: string
): ProviderName | null {
  return value in PROVIDERS
    ? (value as ProviderName)
    : null;
}

function modelIds(
  payload: unknown
) {
  const record =
    payload !== null &&
    typeof payload === "object"
      ? (payload as {
          data?: unknown;
          models?: unknown;
        })
      : null;

  const values: unknown[] = Array.isArray(payload)
    ? payload
    : Array.isArray(record?.data)
      ? record.data
      : Array.isArray(record?.models)
        ? record.models
        : [];

  return values
    .map((item) => {
      const entry =
        item !== null &&
        typeof item === "object"
          ? (item as {
              id?: unknown;
              name?: unknown;
            })
          : null;

      return typeof entry?.id === "string"
        ? entry.id
        : typeof entry?.name === "string"
          ? entry.name
          : "";
    })
    .filter(Boolean)
    .slice(0, 30);
}

async function checkedJson(
  provider: ProviderName,
  response: Response
) {
  const display =
    PROVIDERS[provider].display;

  const payload =
    await response
      .json()
      .catch(() => null);

  if (
    response.status === 401 ||
    response.status === 403 ||
    response.status === 400
  ) {
    throw new Error(
      `Invalid ${display} API key.`
    );
  }

  if (
    response.status === 402 ||
    response.status === 429
  ) {
    return {
      payload,
      limited: true,
      status: response.status,
    };
  }

  if (!response.ok) {
    throw new Error(
      `${display} verification failed (${response.status}).`
    );
  }

  return {
    payload,
    limited: false,
    status: response.status,
  };
}

async function verifyProviderKey(
  provider: ProviderName,
  apiKey: string
) {
  const bearerHeaders = {
    Authorization:
      `Bearer ${apiKey}`,
    Accept: "application/json",
  };

  let response: Response;

  switch (provider) {
    case "openrouter":
      response = await fetch(
        "https://openrouter.ai/api/v1/key",
        {
          headers: bearerHeaders,
          cache: "no-store",
        }
      );
      break;

    case "anthropic":
      response = await fetch(
        "https://api.anthropic.com/v1/models",
        {
          headers: {
            "x-api-key": apiKey,
            "anthropic-version":
              "2023-06-01",
            Accept:
              "application/json",
          },
          cache: "no-store",
        }
      );
      break;

    case "mistral":
      response = await fetch(
        "https://api.mistral.ai/v1/models",
        {
          headers: bearerHeaders,
          cache: "no-store",
        }
      );
      break;

    case "deepseek":
      response = await fetch(
        "https://api.deepseek.com/models",
        {
          headers: bearerHeaders,
          cache: "no-store",
        }
      );
      break;

    case "together":
      response = await fetch(
        "https://api.together.xyz/v1/models",
        {
          headers: bearerHeaders,
          cache: "no-store",
        }
      );
      break;

    case "xai":
      response = await fetch(
        "https://api.x.ai/v1/models",
        {
          headers: bearerHeaders,
          cache: "no-store",
        }
      );
      break;

    case "fireworks":
      response = await fetch(
        "https://api.fireworks.ai/inference/v1/models",
        {
          headers: bearerHeaders,
          cache: "no-store",
        }
      );
      break;

    case "stability":
      response = await fetch(
        "https://api.stability.ai/v1/user/account",
        {
          headers: bearerHeaders,
          cache: "no-store",
        }
      );
      break;

    case "replicate":
      response = await fetch(
        "https://api.replicate.com/v1/account",
        {
          headers: bearerHeaders,
          cache: "no-store",
        }
      );
      break;

    case "pixabay": {
      const url = new URL(
        "https://pixabay.com/api/"
      );

      url.searchParams.set(
        "key",
        apiKey
      );
      url.searchParams.set(
        "q",
        "nature"
      );
      url.searchParams.set(
        "per_page",
        "3"
      );
      url.searchParams.set(
        "safesearch",
        "true"
      );

      response = await fetch(
        url,
        {
          headers: {
            Accept:
              "application/json",
          },
          cache: "no-store",
        }
      );
      break;
    }
  }

  const {
    payload,
    limited,
    status,
  } = await checkedJson(
    provider,
    response
  );

  let accountLabel =
    `${PROVIDERS[provider].display} API`;

  if (
    provider === "openrouter" &&
    typeof payload?.data?.label ===
      "string"
  ) {
    accountLabel =
      payload.data.label;
  }

  if (
    provider === "replicate" &&
    typeof payload?.username ===
      "string"
  ) {
    accountLabel =
      payload.username;
  }

  return {
    accountLabel,
    metadata: {
      verified: true,
      limited,
      verificationStatus:
        status,
      availableModels:
        modelIds(payload),
      ...(provider ===
        "openrouter"
        ? {
            isFreeTier:
              payload?.data
                ?.is_free_tier ??
              null,
            usage:
              payload?.data
                ?.usage ??
              null,
            limit:
              payload?.data
                ?.limit ??
              null,
            limitRemaining:
              payload?.data
                ?.limit_remaining ??
              null,
          }
        : {}),
      ...(provider ===
        "pixabay"
        ? {
            availableResults:
              typeof payload
                ?.totalHits ===
              "number"
                ? payload.totalHits
                : null,
          }
        : {}),
    },
  };
}

export async function GET(
  _request: Request,
  context: RouteContext
) {
  try {
    const { provider: value } =
      await context.params;

    const provider =
      getProvider(value);

    if (!provider) {
      return NextResponse.json(
        {
          error:
            "Unsupported AI provider.",
        },
        { status: 404 }
      );
    }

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
      .eq("user_id", user.id)
      .eq("provider", provider)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return NextResponse.json({
      provider,
      connected:
        credential?.status ===
        "connected",
      credential:
        credential ?? null,
    });
  } catch (error) {
    console.error(
      "Provider load failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to load provider connection.",
      },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  context: RouteContext
) {
  try {
    const { provider: value } =
      await context.params;

    const provider =
      getProvider(value);

    if (!provider) {
      return NextResponse.json(
        {
          error:
            "Unsupported AI provider.",
        },
        { status: 404 }
      );
    }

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
      await request.json();

    const apiKey =
      typeof body?.apiKey ===
      "string"
        ? body.apiKey.trim()
        : "";

    if (
      !apiKey ||
      apiKey.length < 12
    ) {
      return NextResponse.json(
        {
          error:
            `${PROVIDERS[provider].display} API key does not look valid.`,
        },
        { status: 400 }
      );
    }

    let verification;

    try {
      verification =
        await verifyProviderKey(
          provider,
          apiKey
        );
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "Key verification failed.",
        },
        { status: 400 }
      );
    }

    const encrypted =
      encryptProviderSecret(
        apiKey
      );

    const now =
      new Date().toISOString();

    const {
      error: saveError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .upsert(
        {
          user_id: user.id,
          provider,
          credential_type:
            "api_key",
          encrypted_secret:
            encrypted
              .encryptedSecret,
          encryption_iv:
            encrypted
              .encryptionIv,
          encryption_tag:
            encrypted
              .encryptionTag,
          secret_preview:
            maskProviderSecret(
              apiKey
            ),
          account_label:
            verification
              .accountLabel,
          provider_metadata:
            verification.metadata,
          status: "connected",
          last_verified_at:
            now,
          updated_at: now,
        },
        {
          onConflict:
            "user_id,provider",
        }
      );

    if (saveError) {
      throw saveError;
    }

    return NextResponse.json({
      success: true,
      provider,
      connected: true,
      secretPreview:
        maskProviderSecret(
          apiKey
        ),
      metadata:
        verification.metadata,
      lastVerifiedAt: now,
    });
  } catch (error) {
    console.error(
      "Provider save failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to save provider connection.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: RouteContext
) {
  try {
    const { provider: value } =
      await context.params;

    const provider =
      getProvider(value);

    if (!provider) {
      return NextResponse.json(
        {
          error:
            "Unsupported AI provider.",
        },
        { status: 404 }
      );
    }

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

        const safetyError = await disconnectSafetyError(user.id, provider);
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
      .eq("user_id", user.id)
      .eq("provider", provider);

    if (deleteError) {
      throw deleteError;
    }

    return NextResponse.json({
      success: true,
      provider,
      connected: false,
    });
  } catch (error) {
    console.error(
      "Provider removal failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to remove provider connection.",
      },
      { status: 500 }
    );
  }
}
