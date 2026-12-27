import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  isProviderId,
  isRoutingTaskId,
  validateRoutingAssignment,
} from "@/lib/ai-providers/routing-core";
import {
  getProviderStates,
  getTaskRouting,
} from "@/lib/ai-providers/routing-server";

export const runtime = "nodejs";

/**
 * Per-task provider pins. PATCH { task, provider } pins a provider
 * exclusively to a task; provider: null clears the pin (Auto).
 * Pinning also switches that provider on.
 */
export async function PATCH(request: Request) {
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

    const body = await request.json().catch(() => null);
    const task = body?.task;
    const provider = body?.provider ?? null;

    if (!isRoutingTaskId(task)) {
      return NextResponse.json(
        { error: "Unknown task." },
        { status: 400 }
      );
    }
    if (provider !== null && !isProviderId(provider)) {
      return NextResponse.json(
        { error: "Unknown provider." },
        { status: 400 }
      );
    }

    const states = await getProviderStates(user.id);
    const validationError = validateRoutingAssignment(
      states,
      task,
      provider
    );
    if (validationError) {
      return NextResponse.json(
        {
          error: validationError,
          code: "routing_not_allowed",
        },
        { status: 409 }
      );
    }

    const { routingAvailable } = await getTaskRouting(user.id);
    if (!routingAvailable) {
      return NextResponse.json(
        {
          error:
            "Task routing abhi setup pending hai (database migration apply nahi hui). Provider on/off switches kaam kar rahe hain; routing ke liye migration apply karni hogi.",
          code: "routing_table_missing",
        },
        { status: 503 }
      );
    }

    if (provider === null) {
      const { error } = await supabase
        .from("ai_provider_task_routing")
        .delete()
        .eq("user_id", user.id)
        .eq("task", task);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from("ai_provider_task_routing")
        .upsert(
          {
            user_id: user.id,
            task,
            provider,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,task" }
        );
      if (error) throw error;

      // A pinned provider must be on to do its task.
      await supabase
        .from("ai_provider_credentials")
        .update({
          is_enabled: true,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id)
        .eq("provider", provider);
    }

    const { routing } = await getTaskRouting(user.id);
    return NextResponse.json({
      success: true,
      routing,
      routingAvailable: true,
    });
  } catch (error) {
    console.error("Provider routing update failed:", error);
    return NextResponse.json(
      { error: "Routing save nahi ho payi. Dobara try karo." },
      { status: 500 }
    );
  }
}
