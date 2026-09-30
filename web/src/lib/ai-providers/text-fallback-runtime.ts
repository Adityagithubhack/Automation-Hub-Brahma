import {
  decryptProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";

export type OptionalTextProviderSource =
  | "gemini"
  | "openai";

type ProviderCredential = {
  provider: OptionalTextProviderSource;
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  provider_metadata:
    | {
        availableModels?: unknown;
      }
    | null;
  status: string;
};

type OpenAiCompatibleRequest = {
  model?: string;
  messages?: Array<{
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
): OpenAiCompatibleRequest | null {
  if (
    typeof init?.body !== "string"
  ) {
    return null;
  }

  try {
    return JSON.parse(
      init.body
    ) as OpenAiCompatibleRequest;
  } catch {
    return null;
  }
}

function availableModels(
  credential: ProviderCredential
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

function compatibleResponse(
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
  init?: RequestInit
): Promise<{
  response: Response;
  source: OptionalTextProviderSource;
} | null> {
  const request =
    parseRequest(init);

  if (
    !request ||
    !Array.isArray(request.messages)
  ) {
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
      status
    `)
    .eq("user_id", userId)
    .in(
      "provider",
      ["gemini", "openai"]
    );

  if (error) {
    console.error(
      "Optional text provider lookup failed:",
      error
    );
    return null;
  }

  const credentials =
    (data ?? []) as
      ProviderCredential[];

  async function markInvalid(
    provider:
      OptionalTextProviderSource
  ) {
    const { error: updateError } =
      await supabase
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
    providerRequestId:
      string | null
  ) {
    const { error: usageError } =
      await supabase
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
          metadata: {
            credentialSource:
              "personal",
            providerRequestId,
          },
        });

    if (usageError) {
      console.error(
        `${provider} usage logging failed:`,
        usageError
      );
    }
  }

  async function tryGemini(
    credential:
      ProviderCredential,
    apiKey: string
  ) {
    const models =
      availableModels(
        credential
      );

    const model =
      [
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
        "gemini-2.5-flash",
      ].find((candidate) =>
        models.includes(candidate)
      ) ??
      models.find(
        (candidate) =>
          candidate.includes("flash") &&
          !candidate.includes("image") &&
          !candidate.includes("live")
      ) ??
      "gemini-3.5-flash-lite";

    const systemText =
      aiRequest.messages
        ?.filter(
          (message) =>
            message.role === "system"
        )
        .map(
          (message) =>
            message.content ?? ""
        )
        .filter(Boolean)
        .join("\n\n") ?? "";

    const contents =
      aiRequest.messages
        ?.filter(
          (message) =>
            message.role !== "system"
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
        })) ?? [];

    const schema =
      aiRequest.response_format
        ?.json_schema?.schema;

    const generationConfig =
      schema
        ? {
            responseMimeType:
              "application/json",
            responseJsonSchema:
              schema,
          }
        : undefined;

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
          Accept:
            "application/json",
        },
        body: JSON.stringify({
          ...(systemText
            ? {
                systemInstruction: {
                  parts: [
                    {
                      text:
                        systemText,
                    },
                  ],
                },
              }
            : {}),
          contents,
          ...(generationConfig
            ? {
                generationConfig,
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
      return null;
    }

    if (!response.ok) {
      console.warn(
        "Gemini fallback failed:",
        response.status,
        payload
      );
      return null;
    }

    const content =
      payload?.candidates?.[0]
        ?.content?.parts
        ?.map(
          (part: {
            text?: unknown;
          }) =>
            typeof part.text ===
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
      typeof payload
        ?.usageMetadata
        ?.promptTokenCount ===
      "number"
        ? payload
            .usageMetadata
            .promptTokenCount
        : null;

    const outputTokens =
      typeof payload
        ?.usageMetadata
        ?.candidatesTokenCount ===
      "number"
        ? payload
            .usageMetadata
            .candidatesTokenCount
        : null;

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

    return compatibleResponse(
      content,
      model,
      requestId,
      inputTokens,
      outputTokens
    );
  }

  async function tryOpenAi(
    credential:
      ProviderCredential,
    apiKey: string
  ) {
    const models =
      availableModels(
        credential
      );

    const model =
      [
        "gpt-6-luna",
        "gpt-5-mini",
        "gpt-4.1-mini",
      ].find((candidate) =>
        models.includes(candidate)
      ) ??
      models.find(
        (candidate) =>
          /^gpt-/.test(
            candidate
          ) &&
          !candidate.includes(
            "audio"
          ) &&
          !candidate.includes(
            "image"
          ) &&
          !candidate.includes(
            "realtime"
          )
      ) ??
      "gpt-6-luna";

    const jsonSchema =
      aiRequest.response_format
        ?.json_schema;

    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          Authorization:
            `Bearer ${apiKey}`,
          "Content-Type":
            "application/json",
          Accept:
            "application/json",
        },
        body: JSON.stringify({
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
        "openai"
      );
      return null;
    }

    if (!response.ok) {
      console.warn(
        "OpenAI fallback failed:",
        response.status,
        payload
      );
      return null;
    }

    const content =
      payload?.output
        ?.flatMap(
          (item: {
            content?: unknown;
          }) =>
            Array.isArray(
              item.content
            )
              ? item.content
              : []
        )
        .find(
          (item: {
            type?: unknown;
            text?: unknown;
          }) =>
            item.type ===
              "output_text" &&
            typeof item.text ===
              "string"
        )?.text?.trim();

    if (!content) {
      return null;
    }

    const inputTokens =
      typeof payload?.usage
        ?.input_tokens ===
      "number"
        ? payload.usage
            .input_tokens
        : null;

    const outputTokens =
      typeof payload?.usage
        ?.output_tokens ===
      "number"
        ? payload.usage
            .output_tokens
        : null;

    const requestId =
      typeof payload?.id ===
      "string"
        ? payload.id
        : response.headers.get(
            "x-request-id"
          );

    await recordUsage(
      "openai",
      model,
      inputTokens,
      outputTokens,
      requestId
    );

    return compatibleResponse(
      content,
      model,
      requestId,
      inputTokens,
      outputTokens
    );
  }

  for (
    const provider of
      ["gemini", "openai"] as const
  ) {
    const credential =
      credentials.find(
        (item) =>
          item.provider ===
            provider &&
          item.status ===
            "connected"
      );

    if (!credential) {
      continue;
    }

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
    } catch (error) {
      console.error(
        `${provider} credential decrypt failed:`,
        error
      );
      continue;
    }

    if (!apiKey) {
      continue;
    }

    try {
      const response =
        provider === "gemini"
          ? await tryGemini(
              credential,
              apiKey
            )
          : await tryOpenAi(
              credential,
              apiKey
            );

      if (response) {
        return {
          response,
          source: provider,
        };
      }
    } catch (error) {
      console.warn(
        `${provider} fallback request failed:`,
        error
      );
    }
  }

  return null;
}
