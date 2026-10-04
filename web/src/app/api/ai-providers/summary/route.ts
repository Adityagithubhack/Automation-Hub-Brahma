import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const PROVIDERS = [
  "groq",
  "pollinations",
  "pexels",
  "elevenlabs",
  "gemini",
  "openai",
  "openrouter",
  "anthropic",
  "mistral",
  "deepseek",
  "together",
  "xai",
  "fireworks",
  "stability",
  "replicate",
  "pixabay",
] as const;

type ProviderName = (typeof PROVIDERS)[number];

type UsageEvent = {
  provider: ProviderName;
  input_tokens: number | null;
  output_tokens: number | null;
  generated_images: number | null;
  generated_seconds: number | null;
  cost_usd: number | string | null;
  created_at: string;
};

export async function GET(request: Request) {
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

    type UsageRange =
      | "24h"
      | "7d"
      | "month"
      | "30d";

    const requestedRange =
      new URL(request.url).searchParams
        .get("range") ?? "month";

    const allowedRanges: UsageRange[] = [
      "24h",
      "7d",
      "month",
      "30d",
    ];

    const usageRange: UsageRange =
      allowedRanges.includes(
        requestedRange as UsageRange
      )
        ? (requestedRange as UsageRange)
        : "month";

    const now = new Date();
    let since: Date;

    if (usageRange === "month") {
      /*
       * Calendar month in India Standard Time.
       * The displayed monthly count resets automatically
       * at midnight IST on the first day of each month.
       */
      const indiaOffsetMs =
        330 * 60 * 1000;

      const indiaNow =
        new Date(
          now.getTime() +
            indiaOffsetMs
        );

      since = new Date(
        Date.UTC(
          indiaNow.getUTCFullYear(),
          indiaNow.getUTCMonth(),
          1
        ) - indiaOffsetMs
      );
    } else {
      const rangeHours =
        usageRange === "24h"
          ? 24
          : usageRange === "7d"
            ? 7 * 24
            : 30 * 24;

      since = new Date(
        now.getTime() -
          rangeHours * 60 * 60 * 1000
      );
    }

    const usageQuery =
      supabase
        .from("ai_provider_usage_events")
        .select(`
          provider,
          input_tokens,
          output_tokens,
          generated_images,
          generated_seconds,
          cost_usd,
          created_at
        `)
        .eq("user_id", user.id)
        .gte(
          "created_at",
          since.toISOString()
        )
        .order("created_at", {
          ascending: false,
        })
        .limit(10000);

    const [
      credentialsResult,
      usageResult,
    ] = await Promise.all([
      supabase
        .from("ai_provider_credentials")
        .select(`
          provider,
          credential_type,
          secret_preview,
          status,
          account_label,
          last_verified_at,
          expires_at,
          is_enabled,
          fallback_priority,
          last_used_at,
          last_error_code,
          last_error_at,
          consecutive_failures
        `)
        .eq("user_id", user.id),

      usageQuery,
    ]);

    if (credentialsResult.error) {
      throw credentialsResult.error;
    }

    if (usageResult.error) {
      throw usageResult.error;
    }

    const credentials =
      credentialsResult.data ?? [];

    const usageEvents =
      (usageResult.data ?? []) as UsageEvent[];

    const providers = PROVIDERS.map((provider) => {
      const credential = credentials.find(
        (item) => item.provider === provider
      );

      const events = usageEvents.filter(
        (item) => item.provider === provider
      );

      const expired =
        credential?.status === "connected" &&
        credential.expires_at &&
        new Date(credential.expires_at) <=
          new Date();

      return {
        provider,
        connected:
          credential?.status === "connected" &&
          !expired,

        status: expired
          ? "expired"
          : credential?.status ?? "not_connected",

        accountLabel:
          credential?.account_label ?? null,

        secretPreview:
          credential?.secret_preview ?? null,

        lastVerifiedAt:
          credential?.last_verified_at ?? null,

        expiresAt:
          credential?.expires_at ?? null,

        isEnabled:
          credential?.is_enabled ?? true,

        fallbackPriority:
          credential?.fallback_priority ?? 100,

        lastUsedAt:
          credential?.last_used_at ?? null,

        lastErrorCode:
          credential?.last_error_code ?? null,

        lastErrorAt:
          credential?.last_error_at ?? null,

        consecutiveFailures:
          credential?.consecutive_failures ?? 0,

        usageLast30Days: {
          requests: events.length,

          inputTokens: events.reduce(
            (total, event) =>
              total + (event.input_tokens ?? 0),
            0
          ),

          outputTokens: events.reduce(
            (total, event) =>
              total + (event.output_tokens ?? 0),
            0
          ),

          generatedImages: events.reduce(
            (total, event) =>
              total +
              (event.generated_images ?? 0),
            0
          ),

          generatedSeconds: events.reduce(
            (total, event) =>
              total +
              Number(event.generated_seconds ?? 0),
            0
          ),

          estimatedCostUsd: Number(
            events
              .reduce(
                (total, event) =>
                  total +
                  Number(event.cost_usd ?? 0),
                0
              )
              .toFixed(8)
          ),

          lastRequestAt:
            events
              .map(
                (event) =>
                  event.created_at
              )
              .sort()
              .at(-1) ?? null,
        },
      };
    });

    return NextResponse.json({
      usageRange,
      rangeStart: since.toISOString(),
      providers,
    });
  } catch (error) {
    console.error(
      "Failed to load provider summary:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to load provider summary.",
      },
      { status: 500 }
    );
  }
}
