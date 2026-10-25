import { strToU8, Zip, ZipPassThrough } from "fflate";
import type { DeviceMediaRecord } from "./media-store";

export const MAX_SOURCE_ASSET_BYTES = 100 * 1024 * 1024;
export const MAX_SOURCE_TOTAL_BYTES = 150 * 1024 * 1024;

export type SourcePackageAsset = {
  path: string;
  blob?: Blob | null;
  status?: "available" | "unavailable" | "expired" | "error";
  reason?: string;
};

type ManifestEntry = {
  path: string;
  status: "included" | "skipped" | "unavailable" | "expired" | "error";
  sizeBytes?: number;
  reason?: string;
};

function safePath(value: string): string {
  const path = value
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .map((part) => part.replace(/[^a-zA-Z0-9._ -]/g, "_").trim())
    .filter(Boolean)
    .join("/");

  return path || "asset.bin";
}

function redactString(value: string): string {
  let result = value.replace(
    /\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi,
    "$1[REDACTED]",
  );

  result = result.replace(
    /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|authorization)\b(\s*[:=]\s*)(["']?)[^\s"'&,}]+/gi,
    "$1$2$3[REDACTED]",
  );

  return result.replace(/https?:\/\/[^\s"'<>]+/gi, (candidate) => {
    try {
      const url = new URL(candidate);
      if (url.username) url.username = "[REDACTED]";
      if (url.password) url.password = "[REDACTED]";

      for (const key of [...url.searchParams.keys()]) {
        if (
          /(token|secret|password|api.?key|credential|authorization|signature|session|auth|jwt)/i.test(
            key,
          )
        ) {
          url.searchParams.set(key, "[REDACTED]");
        }
      }

      return url.toString();
    } catch {
      return candidate;
    }
  });
}

function sanitize(value: unknown): unknown {
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map(sanitize);
  if (!value || typeof value !== "object") return value;

  const result: Record<string, unknown> = {};

  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (
      /(api.?key|access.?token|refresh.?token|secret|password|authorization|cookie|credential)/i.test(
        key,
      )
    ) {
      continue;
    }

    result[key] = sanitize(item);
  }

  return result;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function makeScript(project: Record<string, unknown>): string | null {
  const script = asRecord(project.generated_script);
  if (!Object.keys(script).length) return null;

  const lines: string[] = [];
  const add = (value: string) => lines.push(redactString(value));

  if (typeof script.title === "string") {
    add(`# ${script.title}`);
    lines.push("");
  }

  if (typeof script.hook === "string") {
    lines.push("## Hook", "");
    add(script.hook);
    lines.push("");
  }

  if (typeof script.intro === "string") {
    lines.push("## Introduction", "");
    add(script.intro);
    lines.push("");
  }

  if (Array.isArray(script.sections)) {
    for (const value of script.sections) {
      const section = asRecord(value);

      if (typeof section.heading === "string") {
        add(`## ${section.heading}`);
        lines.push("");
      }

      if (typeof section.narration === "string") {
        add(section.narration);
        lines.push("");
      }

      if (typeof section.visualNotes === "string" && section.visualNotes.trim()) {
        add(`Visual notes: ${section.visualNotes}`);
        lines.push("");
      }
    }
  }

  if (typeof script.outro === "string") {
    lines.push("## Outro", "");
    add(script.outro);
    lines.push("");
  }

  if (typeof script.callToAction === "string") {
    lines.push("## Call to action", "");
    add(script.callToAction);
    lines.push("");
  }

  const content = lines.join("\n").trim();
  return content ? `${content}\n` : null;
}

export async function buildProjectSourceZip(input: {
  project: unknown;
  deviceMedia?: DeviceMediaRecord[];
  remoteAssets?: SourcePackageAsset[];
}): Promise<Blob> {
  const project = asRecord(input.project);
  const manifest: ManifestEntry[] = [];
  const usedPaths = new Set<string>();
  const metadata: Array<{ path: string; blob: Blob }> = [];
  let totalAssetBytes = 0;

  function uniquePath(value: string): string {
    const path = safePath(value);
    if (!usedPaths.has(path)) {
      usedPaths.add(path);
      return path;
    }

    const slash = path.lastIndexOf("/");
    const directory = slash >= 0 ? path.slice(0, slash + 1) : "";
    const filename = slash >= 0 ? path.slice(slash + 1) : path;
    const dot = filename.lastIndexOf(".");
    const stem = dot > 0 ? filename.slice(0, dot) : filename;
    const extension = dot > 0 ? filename.slice(dot) : "";

    let suffix = 2;
    let candidate: string;

    do {
      candidate = `${directory}${stem}-${suffix}${extension}`;
      suffix += 1;
    } while (usedPaths.has(candidate));

    usedPaths.add(candidate);
    return candidate;
  }

  function addText(path: string, content: string) {
    const safe = uniquePath(path);
    metadata.push({
      path: safe,
      blob: new Blob([strToU8(content)]),
    });
  }

  addText("project.json", `${JSON.stringify(sanitize(project), null, 2)}\n`);

  const script = makeScript(project);
  if (script) addText("script.md", script);

  if (project.scene_plan != null) {
    addText(
      "scene-plan.json",
      `${JSON.stringify(sanitize(project.scene_plan), null, 2)}\n`,
    );
  }

  const settings: Record<string, unknown> = {};
  if (project.voice_settings != null) settings.voice = sanitize(project.voice_settings);
  if (project.music_settings != null) settings.music = sanitize(project.music_settings);

  if (Object.keys(settings).length) {
    addText("settings/settings.json", `${JSON.stringify(settings, null, 2)}\n`);
  }

  const results: Record<string, unknown> = {};
  if (project.voiceover_result != null) {
    results.voiceover = sanitize(project.voiceover_result);
  }
  if (project.bgm_result != null) {
    results.backgroundMusic = sanitize(project.bgm_result);
  }
  if (project.render_result != null) {
    results.render = sanitize(project.render_result);
  }

  if (Object.keys(results).length) {
    addText("media-results.json", `${JSON.stringify(results, null, 2)}\n`);
  }

  let resolveArchive!: (blob: Blob) => void;
  let rejectArchive!: (error: Error) => void;
  let settled = false;
  const outputChunks: Uint8Array[] = [];

  const archiveReady = new Promise<Blob>((resolve, reject) => {
    resolveArchive = resolve;
    rejectArchive = reject;
  });

  // Attach a rejection handler immediately so stream failures cannot
  // leave the archive promise temporarily unhandled.
  void archiveReady.catch(() => undefined);

  const zip = new Zip((error, chunk, final) => {
    if (error) {
      if (!settled) {
        settled = true;
        rejectArchive(error);
      }
      return;
    }

    if (chunk?.byteLength) outputChunks.push(chunk);

    if (final && !settled) {
      settled = true;
      resolveArchive(
        new Blob(outputChunks as BlobPart[], { type: "application/zip" }),
      );
    }
  });

  async function addBlob(path: string, blob: Blob): Promise<void> {
    const entry = new ZipPassThrough(path);
    zip.add(entry);

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    try {
      reader = blob.stream().getReader();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value?.byteLength) entry.push(value, false);
      }

      entry.push(new Uint8Array(0), true);
    } catch (error) {
      if (reader) {
        try {
          await reader.cancel();
        } catch {
          // Preserve the original read error.
        }
      }

      try {
        zip.terminate();
      } catch {
        // Preserve the original stream error.
      }

      throw error;
    } finally {
      try {
        reader?.releaseLock();
      } catch {
        // Preserve the original stream error.
      }
    }
  }

  async function addAsset(
    path: string,
    blob: Blob | null | undefined,
    status: SourcePackageAsset["status"] = "available",
    reason?: string,
  ) {
    const safe = uniquePath(path);

    if (!blob || status === "unavailable" || status === "expired" || status === "error") {
      manifest.push({
        path: safe,
        status: status === "available" ? "unavailable" : status ?? "unavailable",
        reason: reason ?? "Asset was not available.",
      });
      return;
    }

    if (blob.size > MAX_SOURCE_ASSET_BYTES) {
      manifest.push({
        path: safe,
        status: "skipped",
        sizeBytes: blob.size,
        reason: "Asset exceeds the 100 MiB per-file export limit.",
      });
      return;
    }

    if (totalAssetBytes + blob.size > MAX_SOURCE_TOTAL_BYTES) {
      manifest.push({
        path: safe,
        status: "skipped",
        sizeBytes: blob.size,
        reason: "Asset would exceed the 150 MiB total asset limit.",
      });
      return;
    }

    await addBlob(safe, blob);
    totalAssetBytes += blob.size;
    manifest.push({ path: safe, status: "included", sizeBytes: blob.size });
  }

  try {
    for (const file of metadata) {
      await addBlob(file.path, file.blob);
    }

    for (const record of input.deviceMedia ?? []) {
      await addAsset(`device-media/${record.fileName || record.id}`, record.blob);
    }

    for (const asset of input.remoteAssets ?? []) {
      await addAsset(asset.path, asset.blob, asset.status, asset.reason);
    }

    const summary = {
      included: manifest.filter((item) => item.status === "included").length,
      skipped: manifest.filter((item) => item.status === "skipped").length,
      unavailable: manifest.filter(
        (item) => item.status === "unavailable" || item.status === "expired",
      ).length,
      errors: manifest.filter((item) => item.status === "error").length,
    };

    await addBlob(
      uniquePath("export-manifest.json"),
      new Blob(
        [
          `${JSON.stringify(
            {
              formatVersion: 1,
              exportedAt: new Date().toISOString(),
              projectId: typeof project.id === "string" ? project.id : null,
              limits: {
                maxSingleAssetBytes: MAX_SOURCE_ASSET_BYTES,
                maxTotalAssetBytes: MAX_SOURCE_TOTAL_BYTES,
              },
              assets: manifest,
              summary,
            },
            null,
            2,
          )}\n`,
        ],
        { type: "application/json" },
      ),
    );

    zip.end();
    return await archiveReady;
  } catch (error) {
    if (!settled) {
      settled = true;
      rejectArchive(error instanceof Error ? error : new Error("ZIP creation failed."));
    }
    throw error;
  }
}
