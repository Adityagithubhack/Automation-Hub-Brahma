import { execFile } from "node:child_process";
import {
  copyFile,
  mkdir,
  readFile,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { NextResponse } from "next/server";

import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

import { createClient } from "@/lib/supabase/server";
import { exceedsDeclaredUploadLimit } from "@/lib/upload-limits";
import { persistMediaJobFile, restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  resolveFfmpegPath,
} from "@/lib/audio/runtime";

export const runtime = "nodejs";
export const maxDuration = 300;

const execFileAsync = promisify(execFile);

const MAX_FILE_BYTES = 250 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
]);

type ManifestScene = {
  sceneNumber: number;
  fileName: string;
  durationSeconds: number;
  narration: string;
  visualQuery?: string;
  visualPrompt?: string;
  caption?: string;
  transition?: string;
  visualAsset?: Record<string, unknown>;
  originalVisualAsset?: Record<string, unknown>;
  originalVisualBackupRelativePath?: string;
};

type JobManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;
  totalDurationSeconds: number;
  scenes: ManifestScene[];
  render?: unknown;
  bgm?: unknown;
};


async function removeInvalidRenderMedia(
  jobDirectory: string,
  manifest: JobManifest
) {
  const render =
    manifest.render &&
    typeof manifest.render === "object" &&
    !Array.isArray(manifest.render)
      ? manifest.render as Record<string, unknown>
      : null;

  const candidates = new Set<string>([
    "final-video.mp4",
  ]);

  for (
    const candidate of [
      render?.relativePath,
      render?.fileName,
    ]
  ) {
    if (
      typeof candidate === "string" &&
      candidate.trim()
    ) {
      candidates.add(candidate.trim());
    }
  }

  for (const candidate of candidates) {
    const resolvedPath =
      path.resolve(
        jobDirectory,
        candidate
      );

    if (
      !resolvedPath.startsWith(
        `${jobDirectory}${path.sep}`
      )
    ) {
      continue;
    }

    try {
      await unlink(resolvedPath);
    } catch {
      // Missing invalid render is already clean.
    }
  }

  await rm(
    path.join(
      jobDirectory,
      "thumbnail"
    ),
    {
      recursive: true,
      force: true,
    }
  );
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    if (exceedsDeclaredUploadLimit(request, MAX_FILE_BYTES)) {
      return NextResponse.json(
        { error: "Uploaded file is too large." },
        { status: 413 }
      );
    }

    const formData = await request.formData();

    const jobIdRaw = formData.get("jobId");
    const sceneNumberRaw = formData.get("sceneNumber");
    const uploadedFile = formData.get("file");

    const jobId =
      typeof jobIdRaw === "string"
        ? jobIdRaw.trim()
        : "";

    const sceneNumber = Number(sceneNumberRaw);

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(jobId)
    ) {
      return NextResponse.json(
        { error: "Valid jobId is required." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(sceneNumber) ||
      sceneNumber <= 0
    ) {
      return NextResponse.json(
        { error: "Valid sceneNumber is required." },
        { status: 400 }
      );
    }

    if (!(uploadedFile instanceof File)) {
      return NextResponse.json(
        { error: "Choose an image or video file." },
        { status: 400 }
      );
    }

    if (
      uploadedFile.size <= 0 ||
      uploadedFile.size > MAX_FILE_BYTES
    ) {
      return NextResponse.json(
        {
          error:
            "Visual file must be between 1 byte and 250 MB.",
        },
        { status: 400 }
      );
    }

    const isImage =
      ALLOWED_IMAGE_TYPES.has(uploadedFile.type);

    const isVideo =
      ALLOWED_VIDEO_TYPES.has(uploadedFile.type);

    if (!isImage && !isVideo) {
      return NextResponse.json(
        {
          error:
            "Unsupported visual format. Use JPG, PNG, WEBP, MP4, MOV, WEBM or M4V.",
        },
        { status: 400 }
      );
    }

    const jobDirectory = getVideoJobDirectory(jobId);

    const manifestPath = path.join(
      jobDirectory,
      "manifest.json"
    );

    let manifest: JobManifest;
    try {
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as JobManifest;
    } catch {
      await restoreMediaJobFile(user.id, jobId, "manifest.json", manifestPath);
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as JobManifest;
    }

    if (
      manifest.jobId !== jobId ||
      manifest.userId !== user.id
    ) {
      return NextResponse.json(
        { error: "Video job not found." },
        { status: 404 }
      );
    }

    const {
      data: project,
      error: projectError,
    } = await supabase
      .from("youtube_ai_projects")
      .select("id, status, voiceover_result")
      .eq("id", manifest.projectId)
      .eq("user_id", user.id)
      .eq("status", "approved")
      .single();

    if (projectError || !project) {
      return NextResponse.json(
        {
          error:
            "Approved AI Studio project not found.",
        },
        { status: 404 }
      );
    }

    const scene = manifest.scenes.find(
      (item) => item.sceneNumber === sceneNumber
    );

    if (!scene) {
      return NextResponse.json(
        { error: "Scene not found in this media job." },
        { status: 404 }
      );
    }

    const visualsDirectory = path.join(
      jobDirectory,
      "visuals"
    );

    await mkdir(visualsDirectory, {
      recursive: true,
    });

    const extension =
      path.extname(uploadedFile.name)
        .toLowerCase()
        .replace(/[^a-z0-9.]/g, "") ||
      (isImage ? ".jpg" : ".mp4");

    const inputPath = path.join(
      visualsDirectory,
      `creator-scene-${String(sceneNumber).padStart(
        3,
        "0"
      )}${extension}`
    );

    await writeFile(
      inputPath,
      Buffer.from(await uploadedFile.arrayBuffer())
    );

    const canonicalFileName = `scene-${String(
      sceneNumber
    ).padStart(3, "0")}.mp4`;

    const outputPath = path.join(
      visualsDirectory,
      canonicalFileName
    );

    if (
      scene.visualAsset &&
      typeof scene.visualAsset.relativePath === "string" &&
      scene.visualAsset.relativePath.startsWith("visuals/")
    ) {
      try {
        await readFile(outputPath);
      } catch {
        await restoreMediaJobFile(
          user.id,
          jobId,
          scene.visualAsset.relativePath,
          outputPath,
        );
      }
    }

    // Preserve the original Brahma/Pexels visual once.
    // Replace Again must never overwrite this backup.
    const currentProvider =
      typeof scene.visualAsset?.provider === "string"
        ? scene.visualAsset.provider
        : null;

    if (
      currentProvider !== "creator-upload" &&
      scene.visualAsset &&
      !scene.originalVisualBackupRelativePath
    ) {
      const backupFileName = `original-scene-${String(
        sceneNumber
      ).padStart(3, "0")}.mp4`;

      const backupPath = path.join(
        visualsDirectory,
        backupFileName
      );

      try {
        await copyFile(
          outputPath,
          backupPath
        );

        scene.originalVisualAsset = {
          ...scene.visualAsset,
        };

        scene.originalVisualBackupRelativePath =
          path.posix.join(
            "visuals",
            backupFileName
          );
      } catch (backupError) {
        console.warn(
          "Could not preserve original visual:",
          backupError
        );
      }
    }

    const ffmpegPath = resolveFfmpegPath();

    try {
      if (isImage) {
        await execFileAsync(
          ffmpegPath,
          [
            "-y",
            "-loop",
            "1",
            "-i",
            inputPath,
            "-t",
            Math.max(
              0.1,
              scene.durationSeconds
            ).toFixed(3),
            "-vf",
            "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,format=yuv420p",
            "-r",
            "30",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-movflags",
            "+faststart",
            outputPath,
          ],
          {
            timeout: 180_000,
            maxBuffer:
              10 * 1024 * 1024,
          }
        );
      } else {
        await execFileAsync(
          ffmpegPath,
          [
            "-y",
            "-stream_loop",
            "-1",
            "-i",
            inputPath,
            "-t",
            Math.max(
              0.1,
              scene.durationSeconds
            ).toFixed(3),
            "-vf",
            "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,format=yuv420p",
            "-an",
            "-r",
            "30",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-movflags",
            "+faststart",
            outputPath,
          ],
          {
            timeout: 240_000,
            maxBuffer:
              10 * 1024 * 1024,
          }
        );
      }
    } finally {
      try {
        await unlink(inputPath);
      } catch {
        // cleanup failure is non-fatal
      }
    }

    scene.visualAsset = {
      provider: "creator-upload",
      fileName: canonicalFileName,
      relativePath: path.posix.join(
        "visuals",
        canonicalFileName
      ),
      originalFileName:
        uploadedFile.name.slice(0, 180),
      mediaType: isImage ? "image" : "video",
      durationSeconds:
        scene.durationSeconds,
      uploadedAt: new Date().toISOString(),
    };

    await removeInvalidRenderMedia(
      jobDirectory,
      manifest
    );

    // Persist the overridden visual and manifest together so later serverless
    // requests can restore the exact scene asset and render invalidation state.
    await persistMediaJobFile(
      user.id,
      jobId,
      path.posix.join("visuals", canonicalFileName),
      await readFile(outputPath),
    );
    if (scene.originalVisualBackupRelativePath) {
      try {
        await persistMediaJobFile(
          user.id,
          jobId,
          scene.originalVisualBackupRelativePath,
          await readFile(path.join(jobDirectory, scene.originalVisualBackupRelativePath)),
        );
      } catch (backupPersistError) {
        console.warn("Could not persist original visual backup:", backupPersistError);
      }
    }

    const updatedManifest = {
      ...manifest,
      status: "visuals-ready",
      render: undefined,
      thumbnail: undefined,
      scenes: manifest.scenes,
    };

    await writeFile(
      manifestPath,
      JSON.stringify(
        updatedManifest,
        null,
        2
      ),
      "utf8"
    );

    const resolvedCount =
      manifest.scenes.filter(
        (item) =>
          Boolean(
            item.visualAsset &&
              typeof item.visualAsset === "object" &&
              "relativePath" in item.visualAsset
          )
      ).length;

    const result = {
      jobId,
      status: "visuals-ready",
      sceneCount: manifest.scenes.length,
      resolvedCount,
      failedCount:
        manifest.scenes.length - resolvedCount,
      failures: [],
      overriddenSceneNumber: sceneNumber,
      visualAsset: scene.visualAsset,
      canRestore: Boolean(
        scene.originalVisualAsset &&
          scene.originalVisualBackupRelativePath
      ),
    };

    const { error: persistenceError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          render_result: null,
          updated_at:
            new Date().toISOString(),
        })
        .eq("id", project.id)
        .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "Visual override persistence error:",
        persistenceError
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error(
      "Brahma visual override error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Visual override failed.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);

    const jobId =
      searchParams.get("jobId")?.trim() ?? "";

    const sceneNumber = Number(
      searchParams.get("sceneNumber")
    );

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(jobId)
    ) {
      return NextResponse.json(
        { error: "Valid jobId is required." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(sceneNumber) ||
      sceneNumber <= 0
    ) {
      return NextResponse.json(
        { error: "Valid sceneNumber is required." },
        { status: 400 }
      );
    }

    const jobDirectory = getVideoJobDirectory(jobId);

    const manifestPath = path.join(
      jobDirectory,
      "manifest.json"
    );

    let manifest: JobManifest;
    try {
      manifest = JSON.parse(
        await readFile(manifestPath, "utf8")
      ) as JobManifest;
    } catch {
      await restoreMediaJobFile(
        user.id,
        jobId,
        "manifest.json",
        manifestPath,
      );
      manifest = JSON.parse(
        await readFile(manifestPath, "utf8")
      ) as JobManifest;
    }

    if (
      manifest.jobId !== jobId ||
      manifest.userId !== user.id
    ) {
      return NextResponse.json(
        { error: "Video job not found." },
        { status: 404 }
      );
    }

    const {
      data: project,
      error: projectError,
    } = await supabase
      .from("youtube_ai_projects")
      .select("id")
      .eq("id", manifest.projectId)
      .eq("user_id", user.id)
      .eq("status", "approved")
      .single();

    if (projectError || !project) {
      return NextResponse.json(
        {
          error:
            "Approved AI Studio project not found.",
        },
        { status: 404 }
      );
    }

    const scene = manifest.scenes.find(
      (item) =>
        item.sceneNumber === sceneNumber
    );

    if (!scene) {
      return NextResponse.json(
        { error: "Scene not found." },
        { status: 404 }
      );
    }

    if (
      !scene.originalVisualAsset ||
      !scene.originalVisualBackupRelativePath
    ) {
      return NextResponse.json(
        {
          error:
            "The original visual is not available for this scene.",
        },
        { status: 409 }
      );
    }

    const visualsDirectory = path.join(
      jobDirectory,
      "visuals"
    );

    const canonicalFileName =
      `scene-${String(sceneNumber).padStart(
        3,
        "0"
      )}.mp4`;

    const outputPath = path.join(
      visualsDirectory,
      canonicalFileName
    );

    const backupPath = path.join(
      jobDirectory,
      scene.originalVisualBackupRelativePath
    );

    await copyFile(
      backupPath,
      outputPath
    );

    scene.visualAsset = {
      ...scene.originalVisualAsset,
    };

    delete scene.originalVisualAsset;
    delete scene.originalVisualBackupRelativePath;

    try {
      await unlink(backupPath);
    } catch {
      // Backup is no longer needed after restoration.
    }

    await removeInvalidRenderMedia(
      jobDirectory,
      manifest
    );

    /*
     * The creator replacement has now been overwritten by
     * the restored original. Its one-time backup is no
     * longer needed.
     */
    try {
      await unlink(backupPath);
    } catch {
      // Missing backup is non-fatal after restoration.
    }

    try {
      await unlink(backupPath);
    } catch {
      // cleanup is non-fatal
    }

    const updatedManifest = {
      ...manifest,
      status: "visuals-ready",
      render: undefined,
      thumbnail: undefined,
      scenes: manifest.scenes,
    };

    await writeFile(
      manifestPath,
      JSON.stringify(
        updatedManifest,
        null,
        2
      ),
      "utf8"
    );

    const resolvedCount =
      manifest.scenes.filter(
        (item) =>
          Boolean(
            item.visualAsset &&
              typeof item.visualAsset ===
                "object" &&
              "relativePath" in
                item.visualAsset
          )
      ).length;

    const { error: persistenceError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          render_result: null,
          updated_at:
            new Date().toISOString(),
        })
        .eq("id", project.id)
        .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "Visual restore persistence error:",
        persistenceError
      );
    }

    return NextResponse.json({
      jobId,
      status: "visuals-ready",
      sceneCount: manifest.scenes.length,
      resolvedCount,
      failedCount:
        manifest.scenes.length -
        resolvedCount,
      failures: [],
      restoredSceneNumber: sceneNumber,
      visualAsset: scene.visualAsset,
    });
  } catch (error) {
    console.error(
      "Brahma original visual restore error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Original visual restore failed.",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("jobId")?.trim() ?? "";

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(jobId)
    ) {
      return NextResponse.json(
        { error: "Valid jobId is required." },
        { status: 400 }
      );
    }

    const jobDirectory = getVideoJobDirectory(jobId);

    const manifestPath = path.join(
      jobDirectory,
      "manifest.json"
    );

    const manifest = JSON.parse(
      await readFile(manifestPath, "utf8")
    ) as JobManifest;

    if (
      manifest.jobId !== jobId ||
      manifest.userId !== user.id
    ) {
      return NextResponse.json(
        { error: "Video job not found." },
        { status: 404 }
      );
    }

    const { data: project, error: projectError } =
      await supabase
        .from("youtube_ai_projects")
        .select("id")
        .eq("id", manifest.projectId)
        .eq("user_id", user.id)
        .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: "AI Studio project not found." },
        { status: 404 }
      );
    }

    const overrides = manifest.scenes
      .filter(
        (scene) =>
          scene.visualAsset &&
          typeof scene.visualAsset === "object" &&
          scene.visualAsset.provider ===
            "creator-upload"
      )
      .map((scene) => ({
        sceneNumber: scene.sceneNumber,
        originalFileName:
          typeof scene.visualAsset
            ?.originalFileName === "string"
            ? scene.visualAsset.originalFileName
            : null,
        mediaType:
          typeof scene.visualAsset?.mediaType ===
          "string"
            ? scene.visualAsset.mediaType
            : null,
        canRestore: Boolean(
          scene.originalVisualAsset &&
            scene.originalVisualBackupRelativePath
        ),
      }));

    return NextResponse.json({
      jobId,
      overriddenScenes: overrides,
    });
  } catch (error) {
    console.error(
      "Brahma visual override state error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load visual override state.",
      },
      { status: 500 }
    );
  }
}
