import {
  NextResponse,
} from "next/server";

import {
  createClient,
} from "@/lib/supabase/server";
import {
  isProviderId,
  validateProviderToggle,
} from "@/lib/ai-providers/routing-core";
import {
  getProviderStates,
  getTaskRouting,
} from "@/lib/ai-providers/routing-server";

export const runtime = "nodejs";

const OPTIONAL_PROVIDERS = [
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

type OptionalProvider =
  (typeof OPTIONAL_PROVIDERS)[number];

function isOptionalProvider(
  value: unknown
): value is OptionalProvider {
  return (
    typeof value === "string" &&
    OPTIONAL_PROVIDERS.includes(
      value as OptionalProvider
    )
  );
}

export async function PATCH(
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
      await request.json();

    if (
      Array.isArray(
        body?.orderedProviders
      )
    ) {
      const orderedProviders =
        body.orderedProviders.filter(
          isOptionalProvider
        );

      if (
        orderedProviders.length !==
          body.orderedProviders.length ||
        new Set(
          orderedProviders
        ).size !==
          orderedProviders.length
      ) {
        return NextResponse.json(
          {
            error:
              "Invalid provider priority order.",
          },
          { status: 400 }
        );
      }

      for (
        let index = 0;
        index <
          orderedProviders.length;
        index += 1
      ) {
        const provider =
          orderedProviders[index];

        const {
          error: updateError,
        } = await supabase
          .from(
            "ai_provider_credentials"
          )
          .update({
            fallback_priority:
              (
                index + 1
              ) * 10,
            updated_at:
              new Date()
                .toISOString(),
          })
          .eq(
            "user_id",
            user.id
          )
          .eq(
            "provider",
            provider
          );

        if (updateError) {
          throw updateError;
        }
      }

      return NextResponse.json({
        success: true,
        orderedProviders,
      });
    }

    const provider =
      body?.provider;

    if (
      !isProviderId(
        provider
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Unknown provider.",
        },
        { status: 400 }
      );
    }

    if (body?.isEnabled === false) {
      const states =
        await getProviderStates(user.id);
      const { routing } =
        await getTaskRouting(user.id);
      const safetyError =
        validateProviderToggle(
          states,
          provider,
          false,
          routing
        );
      if (safetyError) {
        return NextResponse.json(
          {
            error: safetyError,
            code: "provider_required_no_alternative",
          },
          { status: 409 }
        );
      }
    }

    const updateData:
      Record<string, unknown> = {
        updated_at:
          new Date().toISOString(),
      };

    if (
      typeof body?.isEnabled ===
      "boolean"
    ) {
      updateData.is_enabled =
        body.isEnabled;
    }

    if (
      body?.fallbackPriority !==
        undefined
    ) {
      const priority =
        Number(
          body.fallbackPriority
        );

      if (
        !Number.isInteger(
          priority
        ) ||
        priority < 0 ||
        priority > 1000
      ) {
        return NextResponse.json(
          {
            error:
              "Priority must be an integer from 0 to 1000.",
          },
          { status: 400 }
        );
      }

      updateData.fallback_priority =
        priority;
    }

    if (
      !(
        "is_enabled" in
          updateData
      ) &&
      !(
        "fallback_priority" in
          updateData
      )
    ) {
      return NextResponse.json(
        {
          error:
            "No provider setting was supplied.",
        },
        { status: 400 }
      );
    }

    const {
      data: credential,
      error: updateError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .update(updateData)
      .eq("user_id", user.id)
      .eq(
        "provider",
        provider
      )
      .select(`
        provider,
        is_enabled,
        fallback_priority,
        status,
        last_used_at,
        last_error_code,
        last_error_at,
        consecutive_failures
      `)
      .maybeSingle();

    if (updateError) {
      throw updateError;
    }

    if (!credential) {
      return NextResponse.json(
        {
          error:
            "Connect this provider before changing its settings.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      credential,
    });
  } catch (error) {
    console.error(
      "Provider settings update failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to update provider settings.",
      },
      { status: 500 }
    );
  }
}
