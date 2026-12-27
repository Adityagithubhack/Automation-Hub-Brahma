/**
 * Supabase free projects cap a single storage object at 50 MB
 * (project-global limit, regardless of the bucket's 5 GB setting).
 * Keep stock clips safely under that: 1280px-wide variants are
 * plenty for a 1080p render upscale and rarely exceed ~20 MB.
 */
export const MAX_VISUAL_BYTES = 40 * 1024 * 1024;
export const TARGET_VISUAL_WIDTH = 1280;

export type VisualFileCandidate = {
  width: number | null;
  height: number | null;
};

/**
 * Order landscape candidates best-first: largest at or below the
 * target width, then smallest above it (so an oversized download
 * can fall back to progressively smaller variants).
 */
export function rankVisualFiles<T extends VisualFileCandidate>(
  files: T[],
): T[] {
  const landscape = files.filter(
    (file) =>
      file.width &&
      file.height &&
      file.width >= file.height,
  );
  const atOrBelow = landscape
    .filter((file) => (file.width ?? 0) <= TARGET_VISUAL_WIDTH)
    .sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  const above = landscape
    .filter((file) => (file.width ?? 0) > TARGET_VISUAL_WIDTH)
    .sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return [...atOrBelow, ...above];
}

export function formatMegabytes(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function visualTooLargeMessage(bytes: number) {
  return `Visual clip is ${formatMegabytes(bytes)}, over the ${formatMegabytes(MAX_VISUAL_BYTES)} upload limit. A smaller clip will be used on retry.`;
}
