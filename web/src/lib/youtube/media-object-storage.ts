import path from "node:path";

import { createAdminClient } from "@/lib/supabase/admin";
import { getVideoJobDirectory } from "@/lib/youtube/media-storage";

const DEFAULT_BUCKET = "brahma-private-media";
const MAX_OBJECT_BYTES = 5 * 1024 * 1024 * 1024;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_CONTENT_TYPES = new Set([
  "application/json",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/webm",
]);

function getBucketName() {
  return process.env.BRAHMA_MEDIA_BUCKET?.trim() || DEFAULT_BUCKET;
}

function normalizeRelativePath(relativePath: string) {
  if (
    typeof relativePath !== "string" ||
    relativePath.length === 0 ||
    relativePath.length > 1024 ||
    relativePath.includes("\0")
  ) {
    throw new Error("Invalid media object path.");
  }

  // Normalize Windows separators, then reject absolute paths and traversal.
  const normalized = relativePath.replace(/\\/g, "/");
  const segments = normalized.split("/");
  if (
    normalized.startsWith("/") ||
    /^[a-zA-Z]:/.test(normalized) ||
    segments.some(
      (segment) =>
        !segment ||
        segment === "." ||
        segment === ".." ||
        segment.trim() !== segment
    )
  ) {
    throw new Error("Invalid media object path.");
  }

  return normalized;
}

/**
 * All media objects are namespaced by authenticated user and job.
 * Never accept a raw bucket key from a client request.
 */
export function getMediaObjectKey(
  userId: string,
  jobId: string,
  relativePath: string,
) {
  if (!UUID_PATTERN.test(userId) || !UUID_PATTERN.test(jobId)) {
    throw new Error("Invalid media owner or job ID.");
  }

  return `${userId}/${jobId}/${normalizeRelativePath(relativePath)}`;
}

export async function uploadMediaObject(
  userId: string,
  jobId: string,
  relativePath: string,
  body: Buffer | Uint8Array,
  contentType: string,
) {
  if (
    !ALLOWED_CONTENT_TYPES.has(contentType) ||
    body.byteLength <= 0 ||
    body.byteLength > MAX_OBJECT_BYTES
  ) {
    throw new Error(
      "Unsupported media content type or file size; objects must be between 1 byte and 5 GiB.",
    );
  }

  const key = getMediaObjectKey(userId, jobId, relativePath);
  const bucket = getBucketName();
  const { data, error } = await createAdminClient()
    .storage
    .from(bucket)
    .upload(key, body, {
      contentType,
      upsert: true,
      cacheControl: "3600",
    });

  if (error) {
    throw new Error(
      `Media upload failed (${(body.byteLength / (1024 * 1024)).toFixed(1)} MB file): ${error.message}`
    );
  }

  return { key: data.path, bucket };
}

export async function downloadMediaObject(
  userId: string,
  jobId: string,
  relativePath: string,
) {
  const key = getMediaObjectKey(userId, jobId, relativePath);
  const { data, error } = await createAdminClient()
    .storage
    .from(getBucketName())
    .download(key);

  if (error) {
    throw new Error(`Media download failed: ${error.message}`);
  }

  return Buffer.from(await data.arrayBuffer());
}

export async function removeMediaObjects(
  userId: string,
  jobId: string,
  relativePaths: string[],
) {
  if (relativePaths.length === 0) return;

  const keys = relativePaths.map((relativePath) =>
    getMediaObjectKey(userId, jobId, relativePath)
  );
  const { error } = await createAdminClient()
    .storage
    .from(getBucketName())
    .remove(keys);

  if (error) {
    throw new Error(`Media removal failed: ${error.message}`);
  }
}

export async function createMediaDownloadUrl(
  userId: string,
  jobId: string,
  relativePath: string,
  expiresInSeconds = 300,
) {
  if (
    !Number.isInteger(expiresInSeconds) ||
    expiresInSeconds < 1 ||
    expiresInSeconds > 3600
  ) {
    throw new Error("Media URL expiry must be between 1 and 3600 seconds.");
  }

  const key = getMediaObjectKey(userId, jobId, relativePath);
  const { data, error } = await createAdminClient()
    .storage
    .from(getBucketName())
    .createSignedUrl(key, expiresInSeconds, { download: false });

  if (error) {
    throw new Error(`Media URL creation failed: ${error.message}`);
  }

  return data.signedUrl;
}


/**
 * Persist a completed local media job to private object storage.
 * The caller must first authorize the user/project/job relationship.
 * Paths are always relative to the job directory and are validated by
 * getMediaObjectKey before any object is written.
 */
export async function uploadMediaJobFiles(
  userId: string,
  jobId: string,
  files: Array<{ relativePath: string; body: Buffer | Uint8Array; contentType: string }>,
) {
  const uploaded: string[] = [];

  for (const file of files) {
    const result = await uploadMediaObject(
      userId,
      jobId,
      file.relativePath,
      file.body,
      file.contentType,
    );
    uploaded.push(result.key);
  }

  return { bucket: getBucketName(), keys: uploaded };
}

/**
 * Restore a known list of job files. Callers must obtain the relative paths
 * from a validated server-side manifest, never directly from request input.
 */
export async function downloadMediaJobFiles(
  userId: string,
  jobId: string,
  relativePaths: string[],
) {
  const uniquePaths = [...new Set(relativePaths)];
  const files: Array<{ relativePath: string; body: Buffer }> = [];

  for (const relativePath of uniquePaths) {
    files.push({
      relativePath: normalizeRelativePath(relativePath),
      body: await downloadMediaObject(userId, jobId, relativePath),
    });
  }

  return files;
}


/** Infer a strict allow-listed MIME type from a server-controlled relative path. */
export function mediaContentTypeForPath(relativePath: string) {
  const normalized = normalizeRelativePath(relativePath).toLowerCase();
  if (normalized.endsWith(".json")) return "application/json";
  if (normalized.endsWith(".mp3")) return "audio/mpeg";
  if (normalized.endsWith(".wav")) return "audio/wav";
  if (normalized.endsWith(".jpg") || normalized.endsWith(".jpeg")) return "image/jpeg";
  if (normalized.endsWith(".png")) return "image/png";
  if (normalized.endsWith(".webp")) return "image/webp";
  if (normalized.endsWith(".mp4")) return "video/mp4";
  if (normalized.endsWith(".webm")) return "video/webm";
  throw new Error("Unsupported media file extension.");
}

/** Restore a server-selected object into the isolated job workspace. */
export async function restoreMediaJobFile(
  userId: string,
  jobId: string,
  relativePath: string,
  destinationPath: string,
) {
  const jobDirectory = path.resolve(getVideoJobDirectory(jobId));
  const resolvedDestination = path.resolve(destinationPath);
  const relativeDestination = path.relative(
    jobDirectory,
    resolvedDestination,
  );

  if (
    !relativeDestination ||
    relativeDestination === "." ||
    relativeDestination === ".." ||
    relativeDestination.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeDestination)
  ) {
    throw new Error("Media restore destination must be inside the job directory.");
  }

  const { mkdir, writeFile } = await import("node:fs/promises");
  const body = await downloadMediaObject(userId, jobId, relativePath);
  await mkdir(path.dirname(resolvedDestination), { recursive: true });
  await writeFile(resolvedDestination, body, { flag: "w" });
  return body.byteLength;
}

/** Persist a server-generated file to the user's private media namespace. */
export async function persistMediaJobFile(
  userId: string,
  jobId: string,
  relativePath: string,
  body: Buffer | Uint8Array,
) {
  return uploadMediaObject(
    userId,
    jobId,
    relativePath,
    body,
    mediaContentTypeForPath(relativePath),
  );
}
