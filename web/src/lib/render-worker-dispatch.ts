/**
 * Wake the free GitHub Actions render/voice worker immediately when a
 * job is queued. GitHub 5-minute schedule is heavily delayed/dropped in
 * practice (observed: zero schedule runs in ~2 hours), so cron alone
 * cannot be the trigger. When BRAHMA_GITHUB_ACTIONS_TOKEN is set (a
 * fine-grained PAT with Actions: write on this repo only), enqueue
 * routes fire workflow_dispatch right away; the schedule stays as a
 * backstop.
 *
 * The result is returned (never swallowed) so callers can surface a
 * failed wake-up to the user and the status endpoint can re-dispatch
 * while a job sits queued. Observed 2026-12-27: a queued voice job
 * produced no workflow run at all and the failure was invisible.
 */
export type DispatchResult =
  | { ok: true; status: number }
  | { ok: false; status: number | null; error: string };

export function buildDispatchRequest(
  token: string,
  repo: string
): { url: string; init: RequestInit } {
  return {
    url: `https://api.github.com/repos/${repo}/actions/workflows/brahma-render-worker.yml/dispatches`,
    init: {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "main" }),
    },
  };
}

export async function dispatchRenderWorker(): Promise<DispatchResult> {
  const token = process.env.BRAHMA_GITHUB_ACTIONS_TOKEN?.trim();
  if (!token) {
    console.error(
      "Render worker dispatch skipped: BRAHMA_GITHUB_ACTIONS_TOKEN is not set on this deployment."
    );
    return {
      ok: false,
      status: null,
      error: "worker wake-up token is not configured",
    };
  }
  const repo =
    process.env.BRAHMA_GITHUB_REPO?.trim() ||
    "Adityagithubhack/Automation-Hub-Brahma";
  const { url, init } = buildDispatchRequest(token, repo);

  let lastError = "unknown dispatch error";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        return { ok: true, status: response.status };
      }
      const body = await response.text().catch(() => "");
      lastError = `GitHub dispatch returned ${response.status}: ${body.slice(0, 300)}`;
      console.error("Render worker dispatch failed:", lastError);
      // 4xx will not fix itself on retry (bad token/permission/ref).
      if (response.status < 500) {
        return { ok: false, status: response.status, error: lastError };
      }
    } catch (error) {
      lastError =
        error instanceof Error ? error.message : "dispatch request failed";
      console.error("Render worker dispatch error:", error);
    }
  }
  return { ok: false, status: null, error: lastError };
}

/**
 * While a job sits queued, the status poll re-wakes the worker in
 * short windows (first at ~45s, then roughly every 5 minutes) so a
 * single failed dispatch cannot strand the job forever, without
 * spamming a new workflow run on every 15s poll.
 */
export function shouldRedispatchQueuedJob(
  createdAt: string,
  now: number = Date.now()
): boolean {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return false;
  const ageSeconds = (now - created) / 1000;
  if (ageSeconds < 45) return false;
  return (ageSeconds - 45) % 300 < 20;
}
