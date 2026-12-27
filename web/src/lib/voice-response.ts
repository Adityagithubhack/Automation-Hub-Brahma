/**
 * Safari throws "The string did not match the expected pattern."
 * when response.json() is called on a non-JSON body (an HTML error
 * page from a crashed/timed-out function, a deploy-in-progress 404,
 * an empty body). That raw message tells the user nothing.
 *
 * Read the body as text first and parse defensively so voice
 * generate / preview / status polling always surface a friendly,
 * actionable message with the HTTP status instead.
 */
export async function parseVoiceJsonResponse(
  response: Response
): Promise<Record<string, unknown>> {
  const text = await response.text().catch(() => "");
  if (!text.trim()) {
    throw new Error(
      `Voice service returned an empty response (HTTP ${response.status}). Please try again in a moment.`
    );
  }
  try {
    const data = JSON.parse(text) as unknown;
    if (data && typeof data === "object") {
      return data as Record<string, unknown>;
    }
    throw new Error("not an object");
  } catch {
    throw new Error(
      `Voice service returned an unexpected response (HTTP ${response.status}). Please refresh the page and try again.`
    );
  }
}

/** Map raw browser/network errors to a friendly voice message. */
export function friendlyVoiceError(error: unknown): string {
  const message =
    error instanceof Error ? error.message : "";
  if (
    !message ||
    message.includes("did not match the expected pattern") ||
    message.includes("Load failed") ||
    message.includes("Failed to fetch") ||
    message.includes("NetworkError")
  ) {
    return "Voice request could not reach the server. Check your connection, refresh the page, and try again.";
  }
  return message;
}
