/**
 * Provider on/off + per-task routing rules (pure, unit-testable).
 *
 * Every connected provider can be switched off. The three formerly
 * mandatory providers (Groq = text, Pollinations = image,
 * Pexels = footage) may also be switched off, but only while another
 * connected + enabled provider covers that capability. Per task the
 * user may pin one provider; a pinned provider is used exclusively
 * (no silent substitution, except the free voiceover fallback).
 * "Auto" (no pin) keeps the existing primary + fallback chains,
 * skipping switched-off providers.
 */

export type ProviderCapability =
  | "text"
  | "image"
  | "footage"
  | "voice"
  | "music";

export type ProviderId =
  | "groq"
  | "gemini"
  | "openai"
  | "anthropic"
  | "openrouter"
  | "mistral"
  | "deepseek"
  | "together"
  | "xai"
  | "fireworks"
  | "pollinations"
  | "stability"
  | "replicate"
  | "pexels"
  | "pixabay"
  | "elevenlabs";

export const PROVIDER_CATALOG: Array<{
  id: ProviderId;
  name: string;
  capabilities: ProviderCapability[];
  mandatory?: boolean;
  /** Required for one capability's step, but NOT part of app unlock. */
  requiredFor?: ProviderCapability;
}> = [
  { id: "groq", name: "Groq", capabilities: ["text"], mandatory: true },
  { id: "gemini", name: "Gemini", capabilities: ["text"] },
  { id: "openai", name: "OpenAI", capabilities: ["text", "voice"] },
  { id: "anthropic", name: "Anthropic", capabilities: ["text"] },
  { id: "openrouter", name: "OpenRouter", capabilities: ["text"] },
  { id: "mistral", name: "Mistral", capabilities: ["text"] },
  { id: "deepseek", name: "DeepSeek", capabilities: ["text"] },
  { id: "together", name: "Together AI", capabilities: ["text"] },
  { id: "xai", name: "xAI", capabilities: ["text"] },
  { id: "fireworks", name: "Fireworks AI", capabilities: ["text"] },
  { id: "pollinations", name: "Pollinations", capabilities: ["image"], mandatory: true },
  { id: "stability", name: "Stability AI", capabilities: ["image"] },
  { id: "replicate", name: "Replicate", capabilities: ["image"] },
  { id: "pexels", name: "Pexels", capabilities: ["footage"], mandatory: true },
  { id: "pixabay", name: "Pixabay", capabilities: ["footage"] },
  { id: "elevenlabs", name: "ElevenLabs", capabilities: ["voice", "music"], requiredFor: "music" },
];

export const PROVIDER_NAMES: Record<string, string> =
  Object.fromEntries(
    PROVIDER_CATALOG.map((provider) => [provider.id, provider.name])
  );

export type RoutingTaskId =
  | "script"
  | "scene-plan"
  | "metadata"
  | "insights"
  | "thumbnail"
  | "visuals"
  | "voice"
  | "music";

export const ROUTING_TASKS: Array<{
  id: RoutingTaskId;
  label: string;
  capability: ProviderCapability;
  hint: string;
}> = [
  { id: "script", label: "Script & strategy", capability: "text", hint: "Video script aur concept strategy" },
  { id: "scene-plan", label: "Scene plan", capability: "text", hint: "Scenes aur visual search queries" },
  { id: "metadata", label: "Title & metadata", capability: "text", hint: "Title, description, tags" },
  { id: "insights", label: "Video insights", capability: "text", hint: "Analytics insights" },
  { id: "thumbnail", label: "Thumbnail image", capability: "image", hint: "Thumbnail generation" },
  { id: "visuals", label: "Stock visuals", capability: "footage", hint: "Scene stock video footage" },
  { id: "voice", label: "Voiceover", capability: "voice", hint: "Paid voice; off ho to free voice chalegi" },
  { id: "music", label: "Background music", capability: "music", hint: "ElevenLabs (free) zaroori hai; bina music video bhi banega" },
];

/** Runtime feature strings -> routing task. */
export const FEATURE_TO_TASK: Record<string, RoutingTaskId> = {
  "youtube-script": "script",
  "youtube-ai-studio-strategy": "script",
  "youtube-thumbnail-planning": "script",
  "youtube-scene-visual-queries": "scene-plan",
  "youtube-metadata": "metadata",
  "youtube-video-insights": "insights",
  "youtube-ai-thumbnail": "thumbnail",
  "youtube-stock-visual-search": "visuals",
};

/** Capabilities that must always keep one connected + enabled provider. */
export const REQUIRED_CAPABILITIES: ProviderCapability[] = [
  "text",
  "image",
  "footage",
];

export const CAPABILITY_LABELS: Record<ProviderCapability, string> = {
  text: "text / script",
  image: "thumbnail image",
  footage: "stock footage",
  voice: "voice",
  music: "music",
};

export type ProviderState = {
  provider: string;
  connected: boolean;
  isEnabled: boolean;
};

export type TaskRouting = Partial<Record<RoutingTaskId, ProviderId>>;

export function isProviderId(value: unknown): value is ProviderId {
  return (
    typeof value === "string" &&
    PROVIDER_CATALOG.some((provider) => provider.id === value)
  );
}

export function isRoutingTaskId(
  value: unknown
): value is RoutingTaskId {
  return (
    typeof value === "string" &&
    ROUTING_TASKS.some((task) => task.id === value)
  );
}

export function providersForCapability(
  capability: ProviderCapability
) {
  return PROVIDER_CATALOG.filter((provider) =>
    provider.capabilities.includes(capability)
  );
}

export function providersForTask(task: RoutingTaskId) {
  const definition = ROUTING_TASKS.find((item) => item.id === task);
  return definition
    ? providersForCapability(definition.capability)
    : [];
}

function usable(state: ProviderState | undefined) {
  return Boolean(state?.connected && state.isEnabled !== false);
}

/** Which required capabilities currently have a usable provider. */
export function capabilityCoverage(states: ProviderState[]) {
  const byId = new Map(states.map((state) => [state.provider, state]));
  const coverage = {} as Record<ProviderCapability, boolean>;
  for (const capability of [
    "text",
    "image",
    "footage",
    "voice",
    "music",
  ] as ProviderCapability[]) {
    coverage[capability] = providersForCapability(capability).some(
      (provider) => usable(byId.get(provider.id))
    );
  }
  return coverage;
}

/** Workspace unlock rule: every required capability covered. */
export function requiredCapabilitiesCovered(
  states: ProviderState[]
) {
  const coverage = capabilityCoverage(states);
  return REQUIRED_CAPABILITIES.every(
    (capability) => coverage[capability]
  );
}

function alternativesFor(
  states: ProviderState[],
  providerId: ProviderId,
  capability: ProviderCapability
) {
  const byId = new Map(states.map((state) => [state.provider, state]));
  return providersForCapability(capability).filter(
    (provider) =>
      provider.id !== providerId && usable(byId.get(provider.id))
  );
}

/**
 * Validate switching a provider on/off. Returns a Hinglish-friendly
 * error message, or null when the change is safe.
 */
export function validateProviderToggle(
  states: ProviderState[],
  providerId: ProviderId,
  enable: boolean,
  routing: TaskRouting = {}
): string | null {
  if (enable) return null;
  const provider = PROVIDER_CATALOG.find(
    (item) => item.id === providerId
  );
  if (!provider) return "Unknown provider.";

  // Required-for-music (ElevenLabs): off blocked only while it is the
  // sole usable music provider AND music routing pins it. App unlock
  // never depends on music, so otherwise it can always turn off.
  if (
    provider.requiredFor === "music" &&
    routing.music === providerId &&
    alternativesFor(states, providerId, "music").length === 0
  ) {
    return `${provider.name} abhi off nahi kar sakte — Background music isi par pin hai aur koi dusra music provider connected nahi hai. Pehle music routing Auto karo ya dusra music provider connect karo. Bina music ke video phir bhi banega.`;
  }

  for (const capability of provider.capabilities) {
    if (!REQUIRED_CAPABILITIES.includes(capability)) continue;
    const alternatives = alternativesFor(
      states,
      providerId,
      capability
    );
    if (alternatives.length === 0) {
      const options = providersForCapability(capability)
        .filter((item) => item.id !== providerId)
        .map((item) => item.name)
        .join(", ");
      return `${provider.name} abhi off nahi kar sakte — ${CAPABILITY_LABELS[capability]} ke liye koi dusra connected provider nahi hai. Pehle ${options} me se koi ek connect + on karo, phir ${provider.name} off kar sakte ho.`;
    }
  }
  return null;
}

/** Validate disconnecting (same safety rule as switching off). */
export function validateProviderDisconnect(
  states: ProviderState[],
  providerId: ProviderId
): string | null {
  const error = validateProviderToggle(states, providerId, false);
  if (!error) return null;
  const provider = PROVIDER_CATALOG.find(
    (item) => item.id === providerId
  );
  return `${provider?.name ?? providerId} disconnect nahi kar sakte abhi. ${error}`;
}

/**
 * Validate pinning a provider to a task (or clearing the pin with
 * null = Auto). Pinning also switches the provider on server-side.
 */
export function validateRoutingAssignment(
  states: ProviderState[],
  task: RoutingTaskId,
  providerId: ProviderId | null
): string | null {
  if (providerId === null) {
    // Clearing a pin back to Auto is safe only if the capability
    // still has a usable provider (it does when a pin was usable,
    // but the pinned provider may have been disconnected since).
    const definition = ROUTING_TASKS.find((item) => item.id === task);
    if (
      definition &&
      REQUIRED_CAPABILITIES.includes(definition.capability) &&
      !capabilityCoverage(states)[definition.capability]
    ) {
      return `Auto par wapas nahi ja sakte — ${CAPABILITY_LABELS[definition.capability]} ke liye pehle koi provider connect + on karo.`;
    }
    return null;
  }

  const definition = ROUTING_TASKS.find((item) => item.id === task);
  const provider = PROVIDER_CATALOG.find(
    (item) => item.id === providerId
  );
  if (!definition || !provider) return "Unknown task or provider.";
  if (!provider.capabilities.includes(definition.capability)) {
    return `${provider.name} ${definition.label} ka kaam nahi kar sakta.`;
  }
  const state = states.find((item) => item.provider === providerId);
  if (!state?.connected) {
    return `${provider.name} pehle connect karo, phir ${definition.label} ke liye select kar sakte ho.`;
  }
  return null;
}
