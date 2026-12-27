import os from "node:os";
import path from "node:path";

/**
 * Temp media job directory. On Vercel the deployment filesystem
 * (/var/task) is read-only; only /tmp is writable. Durable files live
 * in Supabase Storage — this root is per-request scratch space only.
 */
export function resolveVideoJobsRoot(
  env: Partial<NodeJS.ProcessEnv> = process.env,
  cwd: string = process.cwd()
): string {
  const override = env.BRAHMA_VIDEO_JOBS_ROOT?.trim();
  if (override) return path.resolve(override);
  if (env.VERCEL || cwd.startsWith("/var/task")) {
    return path.join(os.tmpdir(), "brahma", "video-jobs");
  }
  return path.resolve(cwd, "..", ".brahma", "video-jobs");
}

export const BRAHMA_VIDEO_JOBS_ROOT = resolveVideoJobsRoot();

export function getVideoJobDirectory(jobId: string) {
  return path.join(BRAHMA_VIDEO_JOBS_ROOT, jobId);
}
