import {
  decryptProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";

export type OptionalTextProviderSource =
  | "gemini"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "mistral"
  | "deepseek"
  | "together"
  | "xai"
  | "fireworks";

const PROVIDER_ORDER:
  OptionalTextProviderSource[] = [
  "gemini",
  "openai",
  "anthropic",
  "openrouter",
  "mistral",
  "deepseek",
  "together",
  "xai",
  "fireworks",
];

type Credential = {
  provider:
    OptionalTextProviderSource;
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  provider_metadata:
    | {
        availableModels?: unknown;
      }
    | null;
  status: string;
  is_enabled: boolean;
  fallback_priority: number;
  consecutive_failures: number;
};

type AiRequest = {
  messages: Array<{
    role?: string;
    content?: string;
  }>;
  response_format?: {
    json_schema?: {
      name?: string;
      strict?: boolean;
      schema?: unknown;
    };
  };
};

function parseRequest(
  init?: RequestInit
): AiRequest | null {
  if (
    typeof init?.body !== "string"
  ) {
    return null;
  }

  try {
    const parsed =
      JSON.parse(init.body);

    return Array.isArray(
      parsed?.messages
    )
      ? parsed as AiRequest
      : null;
  } catch {
    return null;
  }
}

function modelsFor(
  credential: Credential
) {
  const models =
    credential.provider_metadata
      ?.availableModels;

  return Array.isArray(models)
    ? models.filter(
        (model): model is string =>
          typeof model === "string"
      )
    : [];
}

function chooseModel(
  credential: Credential,
  preferred: string[],
  fallback: string
) {
  const models =
    modelsFor(credential);

  return (
    preferred.find((model) =>
      models.includes(model)
    ) ??
    models.find(
      (model) =>
        !/image|embed|audio|tts|realtime|moderation/i
          .test(model) &&
        /chat|instruct|sonnet|flash|gpt|grok|mistral|deepseek|llama|qwen/i
          .test(model)
    ) ??
    fallback
  );
}

function numberOrNull(
  value: unknown
) {
  return typeof value ===
      "number" &&
    Number.isFinite(value)
    ? Math.max(
        0,
        Math.trunc(value)
      )
    : null;
}

function normalizedResponse(
  content: string,
  model: string,
  id: string | null,
  inputTokens: number | null,
  outputTokens: number | null
) {
  return new Response(
    JSON.stringify({
      id,
      model,
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content,
          },
          finish_reason: "stop",
        },
      ],
      usage: {
        prompt_tokens:
          inputTokens,
        completion_tokens:
          outputTokens,
        total_tokens:
          inputTokens !== null &&
          outputTokens !== null
            ? inputTokens +
              outputTokens
            : null,
      },
    }),
    {
      status: 200,
      headers: {
        "Content-Type":
          "application/json",
      },
    }
  );
}

export async function tryOptionalTextProviders(
  userId: string,
  feature: string,
  init?: RequestInit,
  options?: {
    /** Pinned provider: try only this one, no substitution. */
    only?: OptionalTextProviderSource;
  }
): Promise<{
  response: Response;
  source:
    OptionalTextProviderSource;
} | null> {
  const request =
    parseRequest(init);

  if (!request) {
    return null;
  }

  const aiRequest = request;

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
      provider_metadata,
      status,
      is_enabled,
      fallback_priority,
      consecutive_failures
    `)
    .eq("user_id", userId)
    .in(
      "provider",
      PROVIDER_ORDER
    );

  if (error) {
    console.error(
      "Optional provider lookup failed:",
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
      .sort((left, right) => {
        const priorityDifference =
          (left.fallback_priority ??
            100) -
          (right.fallback_priority ??
            100);

        if (
          priorityDifference !== 0
        ) {
          return priorityDifference;
        }

        return (
          PROVIDER_ORDER.indexOf(
            left.provider
          ) -
          PROVIDER_ORDER.indexOf(
            right.provider
          )
        );
      });

  const failureCounts =
    new Map<
      OptionalTextProviderSource,
      number
    >(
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
    provider:
      OptionalTextProviderSource
  ) {
    failureCounts.set(
      provider,
      0
    );

    const now =
      new Date().toISOString();

    const {
      error: updateError,
    } = await supabase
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

    if (updateError) {
      console.error(
        `${provider} success health update failed:`,
        updateError
      );
    }
  }

  async function recordProviderFailure(
    provider:
      OptionalTextProviderSource,
    errorCode: string
  ) {
    const nextFailureCount =
      (failureCounts.get(
        provider
      ) ?? 0) + 1;

    failureCounts.set(
      provider,
      nextFailureCount
    );

    const now =
      new Date().toISOString();

    const {
      error: updateError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        last_error_code:
          errorCode,
        last_error_at: now,
        consecutive_failures:
          nextFailureCount,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq("provider", provider);

    if (updateError) {
      console.error(
        `${provider} failure health update failed:`,
        updateError
      );
    }
  }

  async function markInvalid(
    provider:
      OptionalTextProviderSource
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
    provider:
      OptionalTextProviderSource,
    model: string,
    inputTokens: number | null,
    outputTokens: number | null,
    requestId: string | null,
    costUsd: number | null = null
  ) {
    const {
      error: usageError,
    } = await supabase
      .from(
        "ai_provider_usage_events"
      )
      .insert({
        user_id: userId,
        provider,
        feature,
        model,
        input_tokens:
          inputTokens,
        output_tokens:
          outputTokens,
        generated_images: 0,
        cost_usd: costUsd,
        metadata: {
          credentialSource:
            "personal",
          providerRequestId:
            requestId,
        },
      });

    if (usageError) {
      console.error(
        `${provider} usage logging failed:`,
        usageError
      );
    }

    await recordProviderSuccess(
      provider
    );
  }

  async function providerFetch(
    provider:
      OptionalTextProviderSource,
    url: string,
    apiKey: string,
    body: unknown,
    extraHeaders:
      Record<string, string> = {}
  ) {
    let response: Response;

    try {
      response = await fetch(
        url,
        {
        method: "POST",
        headers: {
          Authorization:
            `Bearer ${apiKey}`,
          "Content-Type":
            "application/json",
          Accept:
            "application/json",
          ...extraHeaders,
        },
        body:
          JSON.stringify(body),
          cache: "no-store",
        }
      );
    } catch (error) {
      await recordProviderFailure(
        provider,
        "TRANSPORT_ERROR"
      );

      throw error;
    }

    const payload =
      await response
        .json()
        .catch(() => null);

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      await markInvalid(
        provider
      );
    }

    if (!response.ok) {
      await recordProviderFailure(
        provider,
        `HTTP_${response.status}`
      );

      console.warn(
        `${provider} fallback failed:`,
        response.status,
        payload
      );

      return null;
    }

    return {
      response,
      payload,
    };
  }

  async function runGemini(
    credential: Credential,
    apiKey: string
  ) {
    const model =
      chooseModel(
        credential,
        [
          "gemini-3.5-flash-lite",
          "gemini-3.8-flash",
          "gemini-2.5-flash",
        ],
        "gemini-3.5-flash-lite"
      );

    const system =
      aiRequest.messages
        .filter(
          (message) =>
            message.role ===
            "system"
        )
        .map(
          (message) =>
            message.content ?? ""
        )
        .filter(Boolean)
        .join("\n\n");

    const contents =
      aiRequest.messages
        .filter(
          (message) =>
            message.role !==
            "system"
        )
        .map((message) => ({
          role:
            message.role ===
            "assistant"
              ? "model"
              : "user",
          parts: [
            {
              text:
                message.content ?? "",
            },
          ],
        }));

    const schema =
      aiRequest.response_format
        ?.json_schema?.schema;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key":
            apiKey,
          "Content-Type":
            "application/json",
        },
        body: JSON.stringify({
          ...(system
            ? {
                systemInstruction: {
                  parts: [
                    {
                      text: system,
                    },
                  ],
                },
              }
            : {}),
          contents,
          ...(schema
            ? {
                generationConfig: {
                  responseMimeType:
                    "application/json",
                  responseJsonSchema:
                    schema,
                },
              }
            : {}),
        }),
        cache: "no-store",
      }
    );

    const payload =
      await response
        .json()
        .catch(() => null);

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      await markInvalid(
        "gemini"
      );
    }

    if (!response.ok) {
      return null;
    }

    const content =
      payload?.candidates?.[0]
        ?.content?.parts
        ?.map(
          (part: { text?: unknown }) =>
            typeof part?.text ===
            "string"
              ? part.text
              : ""
        )
        .join("")
        .trim();

    if (!content) {
      return null;
    }

    const inputTokens =
      numberOrNull(
        payload?.usageMetadata
          ?.promptTokenCount
      );

    const outputTokens =
      numberOrNull(
        payload?.usageMetadata
          ?.candidatesTokenCount
      );

    const requestId =
      response.headers.get(
        "x-request-id"
      );

    await recordUsage(
      "gemini",
      model,
      inputTokens,
      outputTokens,
      requestId
    );

    return normalizedResponse(
      content,
      model,
      requestId,
      inputTokens,
      outputTokens
    );
  }

  async function runOpenAi(
    credential: Credential,
    apiKey: string
  ) {
    const model =
      chooseModel(
        credential,
        [
          "gpt-6-luna",
          "gpt-5-mini",
          "gpt-4.1-mini",
        ],
        "gpt-6-luna"
      );

    const jsonSchema =
      aiRequest.response_format
        ?.json_schema;

    const result =
      await providerFetch(
        "openai",
        "https://api.openai.com/v1/responses",
        apiKey,
        {
          model,
          input:
            aiRequest.messages,
          ...(jsonSchema?.schema
            ? {
                text: {
                  format: {
                    type:
                      "json_schema",
                    name:
                      jsonSchema.name ??
                      "brahma_output",
                    strict:
                      jsonSchema.strict ??
                      true,
                    schema:
                      jsonSchema.schema,
                  },
                },
              }
            : {}),
        }
      );

    if (!result) {
      return null;
    }

    const content =
      result.payload?.output
        ?.flatMap(
          (item: { type?: unknown; text?: unknown; content?: unknown }) =>
            Array.isArray(
              item?.content
            )
              ? item.content
              : []
        )
        .find(
          (item: { type?: unknown; text?: unknown; content?: unknown }) =>
            item?.type ===
              "output_text" &&
            typeof item?.text ===
              "string"
        )?.text?.trim();

    if (!content) {
      return null;
    }

    const inputTokens =
      numberOrNull(
        result.payload?.usage
          ?.input_tokens
      );

    const outputTokens =
      numberOrNull(
        result.payload?.usage
          ?.output_tokens
      );

    const requestId =
      typeof result.payload?.id ===
      "string"
        ? result.payload.id
        : null;

    await recordUsage(
      "openai",
      model,
      inputTokens,
      outputTokens,
      requestId
    );

    return normalizedResponse(
      content,
      model,
      requestId,
      inputTokens,
      outputTokens
    );
  }

  async function runAnthropic(
    credential: Credential,
    apiKey: string
  ) {
    const model =
      chooseModel(
        credential,
        [
          "claude-sonnet-4-6",
          "claude-sonnet-4-5",
          "claude-haiku-4-5",
        ],
        "claude-sonnet-4-6"
      );

    const system =
      aiRequest.messages
        .filter(
          (message) =>
            message.role ===
            "system"
        )
        .map(
          (message) =>
            message.content ?? ""
        )
        .filter(Boolean)
        .join("\n\n");

    const messages =
      aiRequest.messages
        .filter(
          (message) =>
            message.role !==
            "system"
        )
        .map((message) => ({
          role:
            message.role ===
            "assistant"
              ? "assistant"
              : "user",
          content:
            message.content ?? "",
        }));

    const schema =
      aiRequest.response_format
        ?.json_schema?.schema;

    const response = await fetch(
      "https://api.anthropic.com/v1/messages",
      {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version":
            "2023-06-01",
          "Content-Type":
            "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: 8192,
          ...(system
            ? { system }
            : {}),
          messages,
          ...(schema
            ? {
                output_config: {
                  format: {
                    type:
                      "json_schema",
                    schema,
                  },
                },
              }
            : {}),
        }),
        cache: "no-store",
      }
    );

    const payload =
      await response
        .json()
        .catch(() => null);

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      await markInvalid(
        "anthropic"
      );
    }

    if (!response.ok) {
      return null;
    }

    const content =
      payload?.content
        ?.filter(
          (item: { type?: unknown; text?: unknown; content?: unknown }) =>
            item?.type ===
              "text" &&
            typeof item?.text ===
              "string"
        )
        .map(
          (item: { type?: unknown; text?: unknown; content?: unknown }) =>
            item.text
        )
        .join("")
        .trim();

    if (!content) {
      return null;
    }

    const inputTokens =
      numberOrNull(
        payload?.usage
          ?.input_tokens
      );

    const outputTokens =
      numberOrNull(
        payload?.usage
          ?.output_tokens
      );

    const requestId =
      typeof payload?.id ===
      "string"
        ? payload.id
        : null;

    await recordUsage(
      "anthropic",
      model,
      inputTokens,
      outputTokens,
      requestId
    );

    return normalizedResponse(
      content,
      model,
      requestId,
      inputTokens,
      outputTokens
    );
  }

  async function runCompatible(
    provider:
      Exclude<
        OptionalTextProviderSource,
        | "gemini"
        | "openai"
        | "anthropic"
      >,
    credential: Credential,
    apiKey: string
  ) {
    const configs = {
      openrouter: {
        url:
          "https://openrouter.ai/api/v1/chat/completions",
        preferred: [
          "openai/gpt-5.2",
          "google/gemini-3.5-flash-lite",
        ],
        fallback:
          "openai/gpt-5.2",
      },
      mistral: {
        url:
          "https://api.mistral.ai/v1/chat/completions",
        preferred: [
          "mistral-small-latest",
          "mistral-medium-latest",
        ],
        fallback:
          "mistral-small-latest",
      },
      deepseek: {
        url:
          "https://api.deepseek.com/chat/completions",
        preferred: [
          "deepseek-chat",
        ],
        fallback:
          "deepseek-chat",
      },
      together: {
        url:
          "https://api.together.xyz/v1/chat/completions",
        preferred: [
          "meta-llama/Llama-3.3-70B-Instruct-Turbo",
        ],
        fallback:
          "meta-llama/Llama-3.3-70B-Instruct-Turbo",
      },
      xai: {
        url:
          "https://api.x.ai/v1/chat/completions",
        preferred: [
          "grok-4.7",
        ],
        fallback:
          "grok-4.7",
      },
      fireworks: {
        url:
          "https://api.fireworks.ai/inference/v1/chat/completions",
        preferred: [
          "accounts/fireworks/models/llama-v3p3-70b-instruct",
        ],
        fallback:
          "accounts/fireworks/models/llama-v3p3-70b-instruct",
      },
    } as const;

    const config =
      configs[provider];

    const model =
      chooseModel(
        credential,
        [...config.preferred],
        config.fallback
      );

    const responseFormat =
      provider ===
      "deepseek"
        ? {
            type:
              "json_object",
          }
        : aiRequest
            .response_format;

    const result =
      await providerFetch(
        provider,
        config.url,
        apiKey,
        {
          model,
          messages:
            aiRequest.messages,
          ...(responseFormat
            ? {
                response_format:
                  responseFormat,
              }
            : {}),
          stream: false,
        },
        provider ===
          "openrouter"
          ? {
              "HTTP-Referer":
                process.env
                  .NEXT_PUBLIC_APP_URL ??
                "https://brahma.app",
              "X-OpenRouter-Title":
                "Automation Hub Brahma",
            }
          : {}
      );

    if (!result) {
      return null;
    }

    const content =
      result.payload
        ?.choices?.[0]
        ?.message?.content;

    if (
      typeof content !==
        "string" ||
      !content.trim()
    ) {
      return null;
    }

    const inputTokens =
      numberOrNull(
        result.payload?.usage
          ?.prompt_tokens
      );

    const outputTokens =
      numberOrNull(
        result.payload?.usage
          ?.completion_tokens
      );

    const requestId =
      typeof result.payload?.id ===
      "string"
        ? result.payload.id
        : null;

    await recordUsage(
      provider,
      typeof result.payload
        ?.model === "string"
        ? result.payload.model
        : model,
      inputTokens,
      outputTokens,
      requestId,
      provider === "openrouter"
        ? numberOrNull(
            result.payload?.usage
              ?.cost
          )
        : null
    );

    return normalizedResponse(
      content.trim(),
      typeof result.payload
        ?.model === "string"
        ? result.payload.model
        : model,
      requestId,
      inputTokens,
      outputTokens
    );
  }

  for (
    const credential of
      orderedCredentials
  ) {
    const provider =
      credential.provider;

    let apiKey: string;

    try {
      apiKey =
        decryptProviderSecret({
          encryptedSecret:
            credential
              .encrypted_secret,
          encryptionIv:
            credential
              .encryption_iv,
          encryptionTag:
            credential
              .encryption_tag,
        }).trim();
    } catch {
      continue;
    }

    if (!apiKey) {
      continue;
    }

    try {
      const response =
        provider === "gemini"
          ? await runGemini(
              credential,
              apiKey
            )
          : provider === "openai"
            ? await runOpenAi(
                credential,
                apiKey
              )
            : provider ===
                "anthropic"
              ? await runAnthropic(
                  credential,
                  apiKey
                )
              : await runCompatible(
                  provider,
                  credential,
                  apiKey
                );

      if (response) {
        return {
          response,
          source:
            provider,
        };
      }
    } catch (error) {
      console.warn(
        `${provider} fallback error:`,
        error
      );
    }
  }

  return null;
}
