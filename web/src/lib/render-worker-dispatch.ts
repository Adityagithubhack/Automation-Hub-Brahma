/**
 * Wake the free GitHub Actions render/voice worker immediately when a
 * job is queued. GitHub 5-minute schedule is heavily delayed/dropped in
 * practice (observed: zero schedule runs in ~2 hours), so cron alone
 * cannot be the trigger. When BRAHMA_GITHUB_ACTIONS_TOKEN is set (a
 * fine-grained PAT with Actions: write on this repo only), enqueue
 * routes fire workflow_dispatch right away; the schedule stays as a
 * backstop. No token = no-op, queue still drains on schedule/manual run.
 */
export async function dispatchRenderWorker(): Promise<void> {
  const token = process.env.BRAHMA_GITHUB_ACTIONS_TOKEN?.trim();
  if (!token) return;
  const repo =
    process.env.BRAHMA_GITHUB_REPO?.trim() ||
    "Adityagithubhack/Automation-Hub-Brahma";
  try {
    const response = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/brahma-render-worker.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref: "main" }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!response.ok) {
      console.error(
        "Render worker dispatch failed:",
        response.status,
        await response.text().catch(() => "")
      );
    }
  } catch (error) {
    console.error("Render worker dispatch error:", error);
  }
}
