import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { getTaskRouting } from "@/lib/ai-providers/routing-server";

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
  youtube_channel_id: string | null;
  youtube_channel_title: string | null;
};

type UsageRange = "24h" | "7d" | "month" | "30d";

function rangeStart(range: UsageRange) {
  const now = new Date();

  if (range === "month") {
    // Calendar month in India Standard Time, matching the controls UI.
    const indiaOffsetMs = 330 * 60 * 1000;
    const indiaNow = new Date(now.getTime() + indiaOffsetMs);

    return new Date(
      Date.UTC(
        indiaNow.getUTCFullYear(),
        indiaNow.getUTCMonth(),
        1
      ) - indiaOffsetMs
    );
  }

  const hours =
    range === "24h" ? 24 : range === "7d" ? 7 * 24 : 30 * 24;

  return new Date(now.getTime() - hours * 60 * 60 * 1000);
}

function summarizeUsage(events: UsageEvent[]) {
  return {
    requests: events.length,
    inputTokens: events.reduce(
      (total, event) => total + (event.input_tokens ?? 0),
      0
    ),
    outputTokens: events.reduce(
      (total, event) => total + (event.output_tokens ?? 0),
      0
    ),
    generatedImages: events.reduce(
      (total, event) => total + (event.generated_images ?? 0),
      0
    ),
    generatedSeconds: events.reduce(
      (total, event) => total + Number(event.generated_seconds ?? 0),
      0
    ),
    estimatedCostUsd: Number(
      events
        .reduce(
          (total, event) => total + Number(event.cost_usd ?? 0),
          0
        )
        .toFixed(8)
    ),
    lastRequestAt:
      events
        .map((event) => event.created_at)
        .sort()
        .at(-1) ?? null,
  };
}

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

    const requestedRange = new URL(request.url).searchParams.get("range");
    const range: UsageRange =
      requestedRange === "24h" ||
      requestedRange === "7d" ||
      requestedRange === "month" ||
      requestedRange === "30d"
        ? requestedRange
        : "month";
    const since = rangeStart(range);

    const [
      credentialsResult,
      usageResult,
      usageLast30DaysResult,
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

      supabase
        .from("ai_provider_usage_events")
        .select(`
          provider,
          input_tokens,
          output_tokens,
          generated_images,
          generated_seconds,
          cost_usd,
          created_at,
          youtube_channel_id,
          youtube_channel_title
        `)
        .eq("user_id", user.id)
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false })
        .limit(10000),

      supabase
        .from("ai_provider_usage_events")
        .select(`
          provider,
          input_tokens,
          output_tokens,
          generated_images,
          generated_seconds,
          cost_usd,
          created_at,
          youtube_channel_id,
          youtube_channel_title
        `)
        .eq("user_id", user.id)
        .gte("created_at", rangeStart("30d").toISOString())
        .order("created_at", { ascending: false })
        .limit(10000),
    ]);

    if (credentialsResult.error) {
      throw credentialsResult.error;
    }

    if (usageResult.error) {
      throw usageResult.error;
    }

    if (usageLast30DaysResult.error) {
      throw usageLast30DaysResult.error;
    }

    const usageLast30DaysEvents =
      (usageLast30DaysResult.data ?? []) as UsageEvent[];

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

      const last30DaysEvents = usageLast30DaysEvents.filter(
        (item) => item.provider === provider
      );

      const channelGroups = new Map<string, UsageEvent[]>();

      for (const event of events) {
        const channelId = event.youtube_channel_id ?? "legacy";
        const current = channelGroups.get(channelId) ?? [];
        current.push(event);
        channelGroups.set(channelId, current);
      }

      const usageByChannel = [...channelGroups.entries()]
        .map(([channelId, channelEvents]) => ({
          channelId: channelId === "legacy" ? null : channelId,
          channelTitle:
            channelEvents.find((event) => event.youtube_channel_title)
              ?.youtube_channel_title ??
            (channelId === "legacy" ? "Earlier unassigned usage" : "YouTube channel"),
          ...summarizeUsage(channelEvents),
        }))
        .sort((a, b) => b.requests - a.requests);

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

        usageLast30Days: summarizeUsage(last30DaysEvents),
        usageForSelectedRange: summarizeUsage(events),
        usageByChannel,
      };
    });

    const { routing, routingAvailable } =
      await getTaskRouting(user.id);

    return NextResponse.json({
      usageRange: range,
      rangeStart: since.toISOString(),
      providers,
      routing,
      routingAvailable,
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
