import { createClient } from "@/lib/supabase/server";
import {
  FEATURE_TO_TASK,
  isProviderId,
  isRoutingTaskId,
  type ProviderState,
  type RoutingTaskId,
  type TaskRouting,
} from "@/lib/ai-providers/routing-core";

/**
 * Server-side routing persistence. Pins live in
 * ai_provider_task_routing (see migration
 * 20261227160000_add_ai_provider_task_routing.sql). Until that
 * migration is applied, reads degrade to Auto routing and writes
 * report routingAvailable=false instead of crashing generation.
 */

export async function getProviderStates(
  userId: string
): Promise<ProviderState[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_provider_credentials")
    .select("provider, status, is_enabled, expires_at")
    .eq("user_id", userId);
  if (error) {
    console.error("Provider state lookup failed:", error);
    return [];
  }
  return (data ?? []).map((row) => ({
    provider: row.provider as string,
    connected:
      row.status === "connected" &&
      !(
        row.expires_at &&
        new Date(row.expires_at as string).getTime() <= Date.now()
      ),
    isEnabled: row.is_enabled !== false,
  }));
}

export async function getTaskRouting(userId: string): Promise<{
  routing: TaskRouting;
  routingAvailable: boolean;
}> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_provider_task_routing")
    .select("task, provider")
    .eq("user_id", userId);
  if (error) {
    // Table not migrated yet (or transient): Auto routing.
    return { routing: {}, routingAvailable: false };
  }
  const routing: TaskRouting = {};
  for (const row of data ?? []) {
    if (isRoutingTaskId(row.task) && isProviderId(row.provider)) {
      routing[row.task] = row.provider;
    }
  }
  return { routing, routingAvailable: true };
}

/** Pinned provider for a runtime feature, or null for Auto. */
export async function getRoutedProviderForFeature(
  userId: string,
  feature: string
) {
  const task: RoutingTaskId | undefined = FEATURE_TO_TASK[feature];
  if (!task) return null;
  const { routing } = await getTaskRouting(userId);
  return routing[task] ?? null;
}

export async function getRoutedProviderForTask(
  userId: string,
  task: RoutingTaskId
) {
  const { routing } = await getTaskRouting(userId);
  return routing[task] ?? null;
}

/** Hinglish safety message when disconnecting would strand a capability. */
export async function disconnectSafetyError(
  userId: string,
  providerId: string
): Promise<string | null> {
  if (!isProviderId(providerId)) return null;
  const { validateProviderDisconnect } = await import(
    "@/lib/ai-providers/routing-core"
  );
  const states = await getProviderStates(userId);
  // Only guard when this provider is actually connected.
  const self = states.find((state) => state.provider === providerId);
  if (!self?.connected) return null;
  return validateProviderDisconnect(states, providerId);
}
