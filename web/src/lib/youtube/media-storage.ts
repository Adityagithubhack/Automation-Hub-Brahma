import path from "node:path";

export const BRAHMA_VIDEO_JOBS_ROOT =
  process.env.BRAHMA_VIDEO_JOBS_ROOT?.trim()
    ? path.resolve(
        process.env.BRAHMA_VIDEO_JOBS_ROOT.trim()
      )
    : path.resolve(
        process.cwd(),
        "..",
        ".brahma",
        "video-jobs"
      );

export function getVideoJobDirectory(
  jobId: string
) {
  return path.join(
    BRAHMA_VIDEO_JOBS_ROOT,
    jobId
  );
}
