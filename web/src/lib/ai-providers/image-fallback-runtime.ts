import {
  decryptProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";

type ImageProvider =
  | "stability"
  | "replicate";

type Credential = {
  provider: ImageProvider;
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  status: string;
  is_enabled: boolean;
  fallback_priority: number;
  consecutive_failures: number;
};

type GeneratedImage = {
  buffer: Buffer;
  provider: ImageProvider;
  model: string;
  credentialSource:
    "personal";
};

const MAX_IMAGE_BYTES =
  25 * 1024 * 1024;

async function sleep(
  milliseconds: number
) {
  await new Promise<void>(
    (resolve) =>
      setTimeout(
        resolve,
        milliseconds
      )
  );
}

export async function tryOptionalImageProviders(
  userId: string,
  prompt: string,
  feature:
    string,
  options?: {
    /** Pinned provider: try only this one, no substitution. */
    only?: "stability" | "replicate";
  }
): Promise<GeneratedImage | null> {
  const supabase =
    await createClient();

  const {
    data,
    error,
  } = await supabase
    .from(
      "ai_provider_credentials"
    )
    .select(`
      provider,
      encrypted_secret,
      encryption_iv,
      encryption_tag,
      status,
      is_enabled,
      fallback_priority,
      consecutive_failures
    `)
    .eq("user_id", userId)
    .in(
      "provider",
      ["stability", "replicate"]
    );

  if (error) {
    console.error(
      "Image fallback credential lookup failed:",
      error
    );
    return null;
  }

  const credentials =
    (data ?? []) as Credential[];

  const orderedCredentials =
    credentials
      .filter(
        (credential) =>
          credential.status ===
            "connected" &&
          credential.is_enabled !==
            false &&
          (!options?.only ||
            credential.provider ===
              options.only)
      )
      .sort(
        (left, right) =>
          (left.fallback_priority ??
            100) -
          (right.fallback_priority ??
            100)
      );

  const failureCounts =
    new Map(
      credentials.map(
        (credential) => [
          credential.provider,
          credential
            .consecutive_failures ??
            0,
        ]
      )
    );

  async function recordProviderSuccess(
    provider: ImageProvider
  ) {
    failureCounts.set(provider, 0);

    const now =
      new Date().toISOString();

    await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        last_used_at: now,
        last_error_code: null,
        last_error_at: null,
        consecutive_failures: 0,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq("provider", provider);
  }

  async function recordProviderFailure(
    provider: ImageProvider,
    errorCode: string
  ) {
    const failures =
      (failureCounts.get(provider) ??
        0) + 1;

    failureCounts.set(
      provider,
      failures
    );

    const now =
      new Date().toISOString();

    await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        last_error_code:
          errorCode,
        last_error_at: now,
        consecutive_failures:
          failures,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq("provider", provider);
  }

  async function markInvalid(
    provider: ImageProvider
  ) {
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
      .eq("user_id", userId)
      .eq("provider", provider);

    if (updateError) {
      console.error(
        `Failed to mark ${provider} invalid:`,
        updateError
      );
    }
  }

  async function recordUsage(
    result: GeneratedImage
  ) {
    const {
      error: usageError,
    } = await supabase
      .from(
        "ai_provider_usage_events"
      )
      .insert({
        user_id: userId,
        provider:
          result.provider,
        feature,
        model:
          result.model,
        generated_images: 1,
        metadata: {
          credentialSource:
            "personal",
          bytes:
            result.buffer.length,
          width: 1280,
          height: 720,
        },
      });

    if (usageError) {
      console.error(
        `${result.provider} image usage logging failed:`,
        usageError
      );
    }

    await recordProviderSuccess(
      result.provider
    );
  }

  async function loadKey(
    provider: ImageProvider
  ) {
    const credential =
      orderedCredentials.find(
        (item) =>
          item.provider ===
          provider
      );

    if (!credential) {
      return null;
    }

    try {
      return decryptProviderSecret({
        encryptedSecret:
          credential
            .encrypted_secret,
        encryptionIv:
          credential
            .encryption_iv,
        encryptionTag:
          credential
            .encryption_tag,
      }).trim() || null;
    } catch {
      return null;
    }
  }

  async function tryStability() {
    const apiKey =
      await loadKey(
        "stability"
      );

    if (!apiKey) {
      return null;
    }

    const formData =
      new FormData();

    formData.set(
      "prompt",
      prompt.slice(0, 10000)
    );
    formData.set(
      "aspect_ratio",
      "16:9"
    );
    formData.set(
      "output_format",
      "jpeg"
    );

    const response = await fetch(
      "https://api.stability.ai/v2beta/stable-image/generate/core",
      {
        method: "POST",
        headers: {
          Authorization:
            `Bearer ${apiKey}`,
          Accept: "image/*",
        },
        body: formData,
        cache: "no-store",
        signal:
          AbortSignal.timeout(
            55_000
          ),
      }
    );

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      await markInvalid(
        "stability"
      );
      return null;
    }

    if (!response.ok) {
      console.warn(
        "Stability image fallback failed:",
        response.status
      );
      return null;
    }

    const buffer =
      Buffer.from(
        await response.arrayBuffer()
      );

    if (
      buffer.length === 0 ||
      buffer.length >
        MAX_IMAGE_BYTES
    ) {
      return null;
    }

    const result: GeneratedImage = {
      buffer,
      provider:
        "stability",
      model:
        "stable-image-core",
      credentialSource:
        "personal",
    };

    await recordUsage(result);

    return result;
  }

  async function tryReplicate() {
    const apiKey =
      await loadKey(
        "replicate"
      );

    if (!apiKey) {
      return null;
    }

    const createResponse =
      await fetch(
        "https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions",
        {
          method: "POST",
          headers: {
            Authorization:
              `Bearer ${apiKey}`,
            "Content-Type":
              "application/json",
            Prefer:
              "wait=30",
          },
          body: JSON.stringify({
            input: {
              prompt:
                prompt.slice(
                  0,
                  5000
                ),
              aspect_ratio:
                "16:9",
              output_format:
                "jpg",
              num_outputs: 1,
            },
          }),
          cache: "no-store",
          signal:
            AbortSignal.timeout(
              55_000
            ),
        }
      );

    if (
      createResponse.status ===
        401 ||
      createResponse.status ===
        403
    ) {
      await markInvalid(
        "replicate"
      );
      return null;
    }

    let prediction =
      await createResponse
        .json()
        .catch(() => null);

    if (
      !createResponse.ok ||
      !prediction
    ) {
      console.warn(
        "Replicate image fallback failed:",
        createResponse.status,
        prediction
      );
      return null;
    }

    for (
      let attempt = 0;
      attempt < 15 &&
      (
        prediction.status ===
          "starting" ||
        prediction.status ===
          "processing"
      );
      attempt += 1
    ) {
      const pollUrl =
        prediction?.urls?.get;

      if (
        typeof pollUrl !==
          "string"
      ) {
        break;
      }

      await sleep(1500);

      const pollResponse =
        await fetch(
          pollUrl,
          {
            headers: {
              Authorization:
                `Bearer ${apiKey}`,
            },
            cache: "no-store",
          }
        );

      prediction =
        await pollResponse
          .json()
          .catch(() => null);

      if (
        !pollResponse.ok ||
        !prediction
      ) {
        return null;
      }
    }

    if (
      prediction?.status !==
        "succeeded"
    ) {
      return null;
    }

    const outputUrl =
      Array.isArray(
        prediction.output
      )
        ? prediction.output[0]
        : prediction.output;

    if (
      typeof outputUrl !==
      "string"
    ) {
      return null;
    }

    const imageResponse =
      await fetch(
        outputUrl,
        {
          cache: "no-store",
          signal:
            AbortSignal.timeout(
              40_000
            ),
        }
      );

    if (!imageResponse.ok) {
      return null;
    }

    const buffer =
      Buffer.from(
        await imageResponse
          .arrayBuffer()
      );

    if (
      buffer.length === 0 ||
      buffer.length >
        MAX_IMAGE_BYTES
    ) {
      return null;
    }

    const result: GeneratedImage = {
      buffer,
      provider:
        "replicate",
      model:
        "black-forest-labs/flux-schnell",
      credentialSource:
        "personal",
    };

    await recordUsage(result);

    return result;
  }

  for (
    const credential of
      orderedCredentials
  ) {
    const provider =
      credential.provider;

    try {
      const result =
        provider === "stability"
          ? await tryStability()
          : await tryReplicate();

      if (result) {
        return result;
      }

      await recordProviderFailure(
        provider,
        "NO_IMAGE_RESULT"
      );
    } catch (error) {
      await recordProviderFailure(
        provider,
        "RUNTIME_ERROR"
      );

      console.warn(
        `${provider} image fallback error:`,
        error
      );
    }
  }

  return null;
}
