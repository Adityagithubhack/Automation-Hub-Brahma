/**
 * Turns a raw error message into simple English plus what to do next.
 * The original message is kept when it is already clear, so real detail
 * is never hidden from the user.
 */
export function friendlyError(raw: string): string {
  const message = (raw || "").trim();
  if (!message) return "Something went wrong. Please try again.";
  const lower = message.toLowerCase();

  if (/failed to fetch|network|offline|connection|econnreset|socket/.test(lower)) {
    return "No connection to the server. Check your internet, then try again.";
  }
  if (/timeout|timed out|deadline/.test(lower)) {
    return "This took too long and stopped. Wait a minute, then try again.";
  }
  if (/youtube/.test(lower) && /quota|daily limit|rate limit/.test(lower)) {
    return "YouTube's daily limit is reached for now. Showing saved videos where possible. Please try again later.";
  }
  if (/rate limit|quota|too many requests|429|insufficient.*credit|billing/.test(lower)) {
    return "The AI service limit is reached for now. Wait a few minutes, or check AI Providers, then try again.";
  }
  if (/api key|unauthorized|invalid.*key|401|403|forbidden|permission/.test(lower)) {
    return "A connected service refused this. Open AI Providers, check the connection, then try again.";
  }
  if (/session|expired|sign in|login|not authenticated|jwt/.test(lower)) {
    return "Your sign-in has expired. Sign in again, then retry.";
  }
  if (/expired|not found|404|410|no longer available|media.*missing/.test(lower)) {
    return "This file is no longer available. Generated files are kept for 48 hours. Create it again to continue.";
  }
  if (/youtube/.test(lower) && /connect|reconnect|channel|account/.test(lower)) {
    return "Your YouTube connection needs attention. Reconnect your channel, then try again.";
  }
  if (/render|ffmpeg|worker/.test(lower)) {
    return `The video could not be made. ${message} Press Render again; if it fails twice, check AI Providers.`;
  }
  if (/already queued|already processing/.test(lower)) {
    return "This video is already being made. Wait for it to finish, or reload the page to see its progress.";
  }
  if (/invalid|must be|required|missing/.test(lower)) {
    return `${message} Fix the highlighted part, then try again.`;
  }
  // Already-clear messages get a next step appended, detail preserved.
  if (/try again|check |open |wait |reconnect|sign in/i.test(message)) return message;
  return `${message} Please try again. If it keeps failing, open Help & Support.`;
}

/** Friendly label for a real render stage reported by the worker. */
export function friendlyRenderStage(stage: string): string {
  const s = (stage || "").toLowerCase();
  if (s.includes("queue") || s.includes("waiting")) return "Waiting in line";
  if (s.includes("resum")) return "Checking your video";
  if (s.includes("starting") || s.includes("lease")) return "Starting";
  if (s.includes("download") || s.includes("fetch") || s.includes("media")) return "Getting your files ready";
  if (s.includes("audio") || s.includes("voice") || s.includes("music") || s.includes("mix")) return "Adding voice and music";
  if (s.includes("subtitle") || s.includes("caption")) return "Adding captions";
  if (s.includes("upload") || s.includes("publish")) return "Uploading";
  if (s.includes("complete") || s.includes("succeed") || s.includes("done")) return "Done";
  if (s.includes("fail") || s.includes("cancel")) return "Stopped";
  if (s.includes("render") || s.includes("encod") || s.includes("ffmpeg") || s.includes("scene")) return "Making your video";
  return stage ? stage.charAt(0).toUpperCase() + stage.slice(1) : "Working";
}
