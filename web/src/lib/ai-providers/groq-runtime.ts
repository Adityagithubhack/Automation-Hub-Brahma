import { createClient } from "@/lib/supabase/server";
import { decryptProviderSecret } from "@/lib/ai-providers/credentials";
import {
  tryOptionalTextProviders,
  type OptionalTextProviderSource,
} from "@/lib/ai-providers/text-fallback-runtime";
import {
  getRoutedProviderForFeature,
} from "@/lib/ai-providers/routing-server";
import {
  PROVIDER_NAMES,
} from "@/lib/ai-providers/routing-core";

export type GroqCredentialSource =
  | "personal"
  | "gemini"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "mistral"
  | "deepseek"
  | "together"
  | "xai"
  | "fireworks"
  | "universal-fallback";

export class GroqRuntimeError extends Error {
  code: string;
  status: number;

  constructor(
    code: string,
    message: string,
    status = 500
  ) {
    super(message);
    this.name = "GroqRuntimeError";
    this.code = code;
    this.status = status;
  }
}

type GroqCredentialRow = {
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  secret_preview: string | null;
  status: string;
  is_enabled: boolean;
};

function withGroqAuthorization(
  init: RequestInit | undefined,
  apiKey: string
): RequestInit {
  const headers = new Headers(init?.headers);

  headers.set("Authorization", `Bearer ${apiKey}`);

  return {
    ...init,
    headers,
    cache: "no-store",
  };
}


export async function getGroqRuntimeForUser(
  userId: string,
  options?: {
    feature?: string;
  }
) {
  const supabase = await createClient();

  const feature =
    options?.feature?.trim() ||
    "groq-generation";

  const {
    data: credential,
    error,
  } = await supabase
    .from("ai_provider_credentials")
    .select(`
      encrypted_secret,
      encryption_iv,
      encryption_tag,
      secret_preview,
      status,
      is_enabled
    `)
    .eq("user_id", userId)
    .eq("provider", "groq")
    .maybeSingle();

  if (error) {
    throw new GroqRuntimeError(
      "GROQ_CREDENTIAL_LOOKUP_FAILED",
      "Failed to load your Groq connection.",
      500
    );
  }

  const row =
    credential as GroqCredentialRow | null;

  const groqUsable =
    Boolean(row) &&
    row!.status === "connected" &&
    row!.is_enabled !== false;

  /*
   * Per-task routing: a pinned provider is used exclusively.
   * Groq switched off (or not connected) with a connected text
   * alternative routes to that alternative instead of blocking.
   * The universal key never unlocks AI by itself and never
   * substitutes for a pinned/off provider.
   */
  const routedProvider =
    await getRoutedProviderForFeature(userId, feature);

  const optionalOnlyRuntime = (
    only?: OptionalTextProviderSource
  ) => ({
    secretPreview: row?.secret_preview ?? null,
    request: async (
      _input: string | URL,
      init?: RequestInit
    ): Promise<{
      response: Response;
      source: GroqCredentialSource;
    }> => {
      const result =
        await tryOptionalTextProviders(
          userId,
          feature,
          init,
          only ? { only } : undefined
        );
      if (result) {
        return result;
      }
      throw new GroqRuntimeError(
        "TEXT_PROVIDER_UNAVAILABLE",
        only
          ? `${PROVIDER_NAMES[only] ?? only} se response nahi mila. Ye task usi provider par pinned hai — AI Providers me check karo ki wo connected + on hai, ya routing Auto kar do.`
          : "Koi text provider available nahi hai. AI Providers me Groq ya koi dusra text provider (Gemini, OpenAI, etc.) connect + on karo.",
        only ? 502 : 428
      );
    },
  });

  if (routedProvider && routedProvider !== "groq") {
    return optionalOnlyRuntime(
      routedProvider as OptionalTextProviderSource
    );
  }

  if (!groqUsable) {
    if (routedProvider === "groq") {
      throw new GroqRuntimeError(
        "GROQ_PINNED_BUT_OFF",
        "Ye task Groq par pinned hai, lekin Groq off / connected nahi hai. AI Providers me Groq on karo ya routing badal do.",
        428
      );
    }
    return optionalOnlyRuntime();
  }

  // groqUsable guarantees a connected row here.
  const groqRow = row!;

  let personalApiKey: string;

  try {
    personalApiKey = decryptProviderSecret({
      encryptedSecret: groqRow.encrypted_secret,
      encryptionIv: groqRow.encryption_iv,
      encryptionTag: groqRow.encryption_tag,
    }).trim();
  } catch {
    throw new GroqRuntimeError(
      "GROQ_CREDENTIAL_DECRYPT_FAILED",
      "Your Groq credential could not be loaded. Reconnect Groq in AI Providers.",
      500
    );
  }

  if (!personalApiKey) {
    throw new GroqRuntimeError(
      "GROQ_CREDENTIAL_EMPTY",
      "Your Groq credential is unavailable. Reconnect Groq in AI Providers.",
      500
    );
  }

  /*
   * Universal key is fallback only.
   *
   * It is available only because a valid connected
   * personal credential already exists.
   */
  const universalApiKey =
    process.env.GROQ_API_KEY?.trim() || null;

  const fallbackApiKey =
    universalApiKey &&
    universalApiKey !== personalApiKey
      ? universalApiKey
      : null;

  async function markPersonalCredentialInvalid() {
    const now = new Date().toISOString();

    const { error: updateError } = await supabase
      .from("ai_provider_credentials")
      .update({
        status: "invalid",
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq("provider", "groq");

    if (updateError) {
      console.error(
        "Failed to mark Groq credential invalid:",
        updateError
      );
    }
  }

  function usageInteger(
    value: unknown
  ) {
    return typeof value === "number" &&
      Number.isFinite(value)
      ? Math.max(
          0,
          Math.trunc(value)
        )
      : null;
  }

  async function recordGroqUsage(
    response: Response,
    source: GroqCredentialSource,
    init?: RequestInit
  ) {
    if (!response.ok) {
      return;
    }

    try {
      const payload =
        (await response
          .clone()
          .json()) as {
          id?: unknown;
          model?: unknown;
          usage?: {
            prompt_tokens?: unknown;
            completion_tokens?: unknown;
            input_tokens?: unknown;
            output_tokens?: unknown;
            total_tokens?: unknown;
          };
        };

      let requestModel:
        string | null = null;

      if (
        typeof init?.body === "string"
      ) {
        try {
          const requestPayload =
            JSON.parse(
              init.body
            ) as {
              model?: unknown;
            };

          if (
            typeof requestPayload.model ===
            "string"
          ) {
            requestModel =
              requestPayload.model;
          }
        } catch {
          // Usage logging must not affect generation.
        }
      }

      const responseModel =
        typeof payload.model ===
        "string"
          ? payload.model
          : null;

      const inputTokens =
        usageInteger(
          payload.usage
            ?.prompt_tokens
        ) ??
        usageInteger(
          payload.usage
            ?.input_tokens
        );

      const outputTokens =
        usageInteger(
          payload.usage
            ?.completion_tokens
        ) ??
        usageInteger(
          payload.usage
            ?.output_tokens
        );

      const totalTokens =
        usageInteger(
          payload.usage
            ?.total_tokens
        );

      const {
        error: usageError,
      } = await supabase
        .from(
          "ai_provider_usage_events"
        )
        .insert({
          user_id: userId,
          provider: "groq",
          feature,
          model:
            responseModel ??
            requestModel,
          input_tokens:
            inputTokens,
          output_tokens:
            outputTokens,
          generated_images: 0,
          metadata: {
            credentialSource:
              source,
            totalTokens,
            providerRequestId:
              typeof payload.id ===
              "string"
                ? payload.id
                : null,
          },
        });

      if (usageError) {
        console.error(
          "Groq usage logging failed:",
          usageError
        );
      }
    } catch (error) {
      console.error(
        "Groq usage response parsing failed:",
        error
      );
    }
  }

  async function finishRequest(
    response: Response,
    source: GroqCredentialSource,
    init?: RequestInit
  ) {
    await recordGroqUsage(
      response,
      source,
      init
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
    source: GroqCredentialSource;
  }> {
    let personalResponse:
      Response | null = null;
    let transportError:
      unknown = null;

    /*
     * Personal Groq key always runs first.
     */
    try {
      personalResponse = await fetch(
        input,
        withGroqAuthorization(
          init,
          personalApiKey
        )
      );
    } catch (error) {
      transportError = error;
    }

    /*
     * Invalid personal Groq credentials
     * must never unlock a fallback.
     */
    if (
      personalResponse &&
      (
        personalResponse.status ===
          401 ||
        personalResponse.status ===
          403
      )
    ) {
      await markPersonalCredentialInvalid();

      return finishRequest(
        personalResponse,
        "personal",
        init
      );
    }

    if (
      personalResponse?.ok
    ) {
      return finishRequest(
        personalResponse,
        "personal",
        init
      );
    }

    /*
     * Optional personal providers are tried
     * only for Groq transport, quota, rate-limit
     * or temporary server failures.
     */
    const canTryOptionalProviders =
      Boolean(transportError) ||
      personalResponse?.status ===
        429 ||
      Boolean(
        personalResponse &&
        personalResponse.status >=
          500
      );

    if (
      canTryOptionalProviders &&
      !routedProvider
    ) {
      const optionalResult =
        await tryOptionalTextProviders(
          userId,
          feature,
          init
        );

      if (optionalResult) {
        return optionalResult;
      }
    }

    /*
     * Brahma master Groq key remains the
     * final emergency fallback, and only
     * for personal Groq HTTP 429.
     */
    if (
      personalResponse?.status ===
        429 &&
      fallbackApiKey &&
      !routedProvider
    ) {
      try {
        const fallbackResponse =
          await fetch(
            input,
            withGroqAuthorization(
              init,
              fallbackApiKey
            )
          );

        return finishRequest(
          fallbackResponse,
          "universal-fallback",
          init
        );
      } catch {
        return finishRequest(
          personalResponse,
          "personal",
          init
        );
      }
    }

    if (personalResponse) {
      return finishRequest(
        personalResponse,
        "personal",
        init
      );
    }

    throw new GroqRuntimeError(
      "GROQ_TRANSPORT_FAILURE",
      transportError instanceof Error
        ? transportError.message
        : "Groq request failed.",
      503
    );
  }

  return {
    request,
    secretPreview: groqRow.secret_preview,
  };
}
