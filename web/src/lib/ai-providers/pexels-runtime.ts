import {
  decryptProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";

export type PexelsCredentialSource =
  | "personal"
  | "universal-fallback";

export class PexelsRuntimeError extends Error {
  code: string;
  status: number;

  constructor(
    code: string,
    message: string,
    status = 500
  ) {
    super(message);
    this.name =
      "PexelsRuntimeError";
    this.code = code;
    this.status = status;
  }
}

type PexelsCredentialRow = {
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  secret_preview: string | null;
  status: string;
  is_enabled: boolean;
};

function withPexelsAuthorization(
  init: RequestInit | undefined,
  apiKey: string
): RequestInit {
  const headers =
    new Headers(init?.headers);

  headers.set(
    "Authorization",
    apiKey
  );

  return {
    ...init,
    headers,
    cache: "no-store",
  };
}

export async function getPexelsRuntimeForUser(
  userId: string,
  options?: {
    feature?: string;
  }
) {
  const supabase =
    await createClient();

  const feature =
    options?.feature?.trim() ||
    "pexels-request";

  const {
    data: credential,
    error,
  } = await supabase
    .from(
      "ai_provider_credentials"
    )
    .select(`
      encrypted_secret,
      encryption_iv,
      encryption_tag,
      secret_preview,
      status,
      is_enabled
    `)
    .eq(
      "user_id",
      userId
    )
    .eq(
      "provider",
      "pexels"
    )
    .maybeSingle();

  if (error) {
    throw new PexelsRuntimeError(
      "PEXELS_CREDENTIAL_LOOKUP_FAILED",
      "Failed to load your Pexels connection.",
      500
    );
  }

  const row =
    credential as
      PexelsCredentialRow | null;

  /*
   * Personal Pexels key is mandatory.
   * Universal key must never unlock
   * Pexels for an unconnected user.
   */
  if (
    !row ||
    row.status !== "connected"
  ) {
    throw new PexelsRuntimeError(
      "PEXELS_NOT_CONNECTED",
      "Connect your personal Pexels API key in AI Providers before resolving stock visuals.",
      428
    );
  }

  if (row.is_enabled === false) {
    throw new PexelsRuntimeError(
      "PEXELS_DISABLED",
      "Pexels is turned off in AI Providers.",
      428
    );
  }

  let personalApiKey: string;

  try {
    personalApiKey =
      decryptProviderSecret({
        encryptedSecret:
          row.encrypted_secret,
        encryptionIv:
          row.encryption_iv,
        encryptionTag:
          row.encryption_tag,
      }).trim();
  } catch {
    throw new PexelsRuntimeError(
      "PEXELS_CREDENTIAL_DECRYPT_FAILED",
      "Your Pexels credential could not be loaded. Reconnect Pexels in AI Providers.",
      500
    );
  }

  if (!personalApiKey) {
    throw new PexelsRuntimeError(
      "PEXELS_CREDENTIAL_EMPTY",
      "Your Pexels credential is unavailable. Reconnect Pexels in AI Providers.",
      500
    );
  }

  const universalApiKey =
    process.env.PEXELS_API_KEY
      ?.trim() || null;

  const fallbackApiKey =
    universalApiKey &&
    universalApiKey !==
      personalApiKey
      ? universalApiKey
      : null;

  async function markPersonalInvalid() {
    const {
      error: updateError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        status: "invalid",
        updated_at:
          new Date().toISOString(),
      })
      .eq(
        "user_id",
        userId
      )
      .eq(
        "provider",
        "pexels"
      );

    if (updateError) {
      console.error(
        "Failed to mark Pexels credential invalid:",
        updateError
      );
    }
  }

  async function recordUsage(
    response: Response,
    source:
      PexelsCredentialSource,
    input: string | URL
  ) {
    if (!response.ok) {
      return;
    }

    try {
      const url =
        new URL(
          input.toString()
        );

      const {
        error: usageError,
      } = await supabase
        .from(
          "ai_provider_usage_events"
        )
        .insert({
          user_id: userId,
          provider: "pexels",
          feature,
          model: null,
          generated_images: 0,
          metadata: {
            credentialSource:
              source,

            endpoint:
              url.pathname,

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
          },
        });

      if (usageError) {
        console.error(
          "Pexels usage logging failed:",
          usageError
        );
      }
    } catch (usageError) {
      console.error(
        "Pexels usage logging error:",
        usageError
      );
    }
  }

  async function finishRequest(
    response: Response,
    source:
      PexelsCredentialSource,
    input: string | URL
  ) {
    await recordUsage(
      response,
      source,
      input
    );

    return {
      response,
      source,
    };
  }

  async function request(
    input: string | URL,
    init?: RequestInit
  ): Promise<{
    response: Response;
    source:
      PexelsCredentialSource;
  }> {
    let personalResponse:
      Response;

    try {
      personalResponse =
        await fetch(
          input,
          withPexelsAuthorization(
            init,
            personalApiKey
          )
        );
    } catch (error) {
      throw new PexelsRuntimeError(
        "PEXELS_REQUEST_FAILED",
        error instanceof Error
          ? error.message
          : "Pexels request failed.",
        503
      );
    }

    /*
     * Invalid or revoked personal key:
     * mark invalid and never fallback.
     */
    if (
      personalResponse.status ===
        401 ||
      personalResponse.status ===
        403
    ) {
      await markPersonalInvalid();

      return finishRequest(
        personalResponse,
        "personal",
        input
      );
    }

    /*
     * Universal fallback is allowed
     * only when the connected personal
     * key receives HTTP 429.
     */
    if (
      personalResponse.status ===
        429 &&
      fallbackApiKey
    ) {
      try {
        const fallbackResponse =
          await fetch(
            input,
            withPexelsAuthorization(
              init,
              fallbackApiKey
            )
          );

        return finishRequest(
          fallbackResponse,
          "universal-fallback",
          input
        );
      } catch {
        return {
          response:
            personalResponse,
          source: "personal",
        };
      }
    }

    return finishRequest(
      personalResponse,
      "personal",
      input
    );
  }

  return {
    request,
    secretPreview:
      row.secret_preview,
  };
}
