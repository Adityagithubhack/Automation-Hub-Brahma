import { createClient } from "@/lib/supabase/server";
import { decryptProviderSecret } from "@/lib/ai-providers/credentials";

export type GroqCredentialSource =
  | "personal"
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

function isTemporaryGroqFailure(status: number) {
  return status === 429 || status >= 500;
}

export async function getGroqRuntimeForUser(
  userId: string
) {
  const supabase = await createClient();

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
      status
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

  /*
   * Core Brahma rule:
   *
   * No connected personal Groq credential =
   * no Groq generation.
   *
   * The universal key must never unlock AI
   * for a user by itself.
   */
  if (!row || row.status !== "connected") {
    throw new GroqRuntimeError(
      "GROQ_NOT_CONNECTED",
      "Connect your Groq account in AI Providers before using Brahma AI.",
      428
    );
  }

  let personalApiKey: string;

  try {
    personalApiKey = decryptProviderSecret({
      encryptedSecret: row.encrypted_secret,
      encryptionIv: row.encryption_iv,
      encryptionTag: row.encryption_tag,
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

  async function request(
    input: string | URL,
    init?: RequestInit
  ): Promise<{
    response: Response;
    source: GroqCredentialSource;
  }> {
    let personalResponse: Response;

    /*
     * PERSONAL KEY — always first.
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
      /*
       * Network/provider transport failure:
       * emergency fallback is allowed.
       */
      if (!fallbackApiKey) {
        throw new GroqRuntimeError(
          "GROQ_TEMPORARY_FAILURE",
          error instanceof Error
            ? error.message
            : "Groq request temporarily failed.",
          503
        );
      }

      const fallbackResponse = await fetch(
        input,
        withGroqAuthorization(
          init,
          fallbackApiKey
        )
      );

      return {
        response: fallbackResponse,
        source: "universal-fallback",
      };
    }

    /*
     * Invalid / revoked personal credential.
     *
     * NEVER silently fall back.
     */
    if (
      personalResponse.status === 401 ||
      personalResponse.status === 403
    ) {
      await markPersonalCredentialInvalid();

      return {
        response: personalResponse,
        source: "personal",
      };
    }

    /*
     * Temporary provider pressure/outage:
     * universal emergency fallback is allowed.
     */
    if (
      isTemporaryGroqFailure(
        personalResponse.status
      ) &&
      fallbackApiKey
    ) {
      try {
        const fallbackResponse = await fetch(
          input,
          withGroqAuthorization(
            init,
            fallbackApiKey
          )
        );

        return {
          response: fallbackResponse,
          source: "universal-fallback",
        };
      } catch {
        /*
         * Preserve the original personal-provider
         * response if emergency fallback also fails.
         */
        return {
          response: personalResponse,
          source: "personal",
        };
      }
    }

    return {
      response: personalResponse,
      source: "personal",
    };
  }

  return {
    request,
    secretPreview: row.secret_preview,
  };
}
