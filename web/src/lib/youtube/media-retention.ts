export const BRAHMA_MEDIA_RETENTION_HOURS = 48;

export const BRAHMA_MEDIA_RETENTION_MS =
  BRAHMA_MEDIA_RETENTION_HOURS * 60 * 60 * 1000;

export function getMediaExpiryAt(
  lastActivityAt: string | Date
) {
  const timestamp =
    lastActivityAt instanceof Date
      ? lastActivityAt.getTime()
      : new Date(lastActivityAt).getTime();

  if (!Number.isFinite(timestamp)) {
    return null;
  }

  return new Date(
    timestamp + BRAHMA_MEDIA_RETENTION_MS
  ).toISOString();
}

export function getMediaRemainingMs(
  expiresAt: string | null | undefined,
  now = Date.now()
) {
  if (!expiresAt) {
    return null;
  }

  const expiry = new Date(expiresAt).getTime();

  if (!Number.isFinite(expiry)) {
    return null;
  }

  return Math.max(0, expiry - now);
}
