import { execFile } from "node:child_process";
import {
  mkdir,
  readFile,
  writeFile,
  unlink,
} from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { NextResponse } from "next/server";

import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

import { createClient } from "@/lib/supabase/server";
import { exceedsDeclaredUploadLimit } from "@/lib/upload-limits";
import { persistMediaJobFile, removeMediaObjects, restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  AudioProviderUnavailableError,
  audioErrorBody,
  audioToolUnavailableError,
  estimateAudioDurationSeconds,
  isMissingBinaryError,
  resolveFfmpegPath,
  resolveFfprobePath,
} from "@/lib/audio/runtime";

export const runtime = "nodejs";
export const maxDuration = 300;

const execFileAsync = promisify(execFile);

type JobManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;
  totalDurationSeconds: number;
  [key: string]: unknown;
};

const MAX_AUDIO_BYTES = 150 * 1024 * 1024;

const ALLOWED_AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/flac",
  "audio/ogg",
]);

function validJobId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f-]{36}$/i.test(value)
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

    const contentType =
      request.headers.get("content-type") ?? "";

    let jobId = "";
    let mode = "";
    let uploadedFile: File | null = null;

    if (
      contentType.includes("multipart/form-data")
    ) {
    if (exceedsDeclaredUploadLimit(request, MAX_AUDIO_BYTES)) {
      return NextResponse.json(
        { error: "Uploaded file is too large." },
        { status: 413 }
      );
    }

      const formData = await request.formData();

      const rawJobId = formData.get("jobId");
      const rawMode = formData.get("mode");
      const rawFile = formData.get("file");

      jobId =
        typeof rawJobId === "string"
          ? rawJobId.trim()
          : "";

      mode =
        typeof rawMode === "string"
          ? rawMode.trim()
          : "";

      uploadedFile =
        rawFile instanceof File ? rawFile : null;
    } else {
      const body = await request.json();

      jobId =
        typeof body?.jobId === "string"
          ? body.jobId.trim()
          : "";

      mode =
        typeof body?.mode === "string"
          ? body.mode.trim()
          : "";
    }

    if (!validJobId(jobId)) {
      return NextResponse.json(
        { error: "Valid jobId is required." },
        { status: 400 }
      );
    }

    if (!["upload", "none"].includes(mode)) {
      return NextResponse.json(
        {
          error:
            'Music mode must be "upload" or "none".',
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

    const { data: project, error: projectError } =
      await supabase
        .from("youtube_ai_projects")
        .select("id, status")
        .eq("id", manifest.projectId)
        .eq("user_id", user.id)
        .eq("status", "approved")
        .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: "Approved AI Studio project not found." },
        { status: 404 }
      );
    }

    const bgmDirectory = path.join(
      jobDirectory,
      "bgm"
    );

    await mkdir(bgmDirectory, {
      recursive: true,
    });

    const bgmPath = path.join(
      bgmDirectory,
      "background.wav"
    );

    if (mode === "none") {
      for (const name of ["background.wav", "background.mp3"]) {
        try {
          await unlink(path.join(bgmDirectory, name));
        } catch {
          // No existing music file is fine.
        }
      }

      await removeMediaObjects(user.id, jobId, ["bgm/background.wav"]);

      const updatedManifest = {
        ...manifest,
        bgm: {
          enabled: false,
          provider: "none",
          model: "none",
          fileName: "",
          relativePath: "",
          durationSeconds: 0,
          prompt: "",
          selectedAt: new Date().toISOString(),
        },
      };

      await writeFile(
        manifestPath,
        JSON.stringify(updatedManifest, null, 2),
        "utf8"
      );

      await persistMediaJobFile(
        user.id,
        jobId,
        "manifest.json",
        await readFile(manifestPath),
      );

      const bgmResult = {
        jobId,
        status: "bgm-ready",
        bgm: updatedManifest.bgm,
      };

      const { error: persistenceError } =
        await supabase
          .from("youtube_ai_projects")
          .update({
            music_settings: {
              mode: "none",
              provider: "none",
              originalFileName: null,
            },
            bgm_result: bgmResult,
            render_result: null,
            updated_at:
              new Date().toISOString(),
          })
          .eq("id", manifest.projectId)
          .eq("user_id", user.id);

      if (persistenceError) {
        console.error(
          "No music persistence error:",
          persistenceError
        );

        return NextResponse.json(
          {
            error:
              "Music was disabled but project state could not be saved.",
          },
          { status: 500 }
        );
      }

      return NextResponse.json(bgmResult);
    }

    if (!uploadedFile) {
      return NextResponse.json(
        { error: "Choose an audio file first." },
        { status: 400 }
      );
    }

    if (uploadedFile.size <= 0) {
      return NextResponse.json(
        { error: "Uploaded audio file is empty." },
        { status: 400 }
      );
    }

    if (uploadedFile.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        {
          error:
            "Music file is too large. Maximum size is 150 MB.",
        },
        { status: 400 }
      );
    }

    if (
      uploadedFile.type &&
      !ALLOWED_AUDIO_TYPES.has(uploadedFile.type)
    ) {
      return NextResponse.json(
        {
          error:
            "Unsupported audio format. Use MP3, WAV, M4A, AAC, FLAC or OGG.",
        },
        { status: 400 }
      );
    }

    const safeExtension =
      path.extname(uploadedFile.name)
        .toLowerCase()
        .replace(/[^a-z0-9.]/g, "") || ".audio";

    const inputPath = path.join(
      bgmDirectory,
      `creator-upload${safeExtension}`
    );

    const bytes = Buffer.from(
      await uploadedFile.arrayBuffer()
    );

    await writeFile(inputPath, bytes);

    const ffmpegPath = resolveFfmpegPath();
    const ffprobePath = resolveFfprobePath();

    let bgmFileName = "background.wav";
    let storedBgmPath = bgmPath;
    let durationSeconds = 0;

    try {
      await execFileAsync(
        ffmpegPath,
        [
          "-y",
          "-i",
          inputPath,
          "-vn",
          "-ac",
          "2",
          "-ar",
          "48000",
          "-c:a",
          "pcm_s16le",
          bgmPath,
        ],
        {
          timeout: 180_000,
          maxBuffer: 10 * 1024 * 1024,
        }
      );
    } catch (error) {
      if (!isMissingBinaryError(error)) {
        throw error;
      }

      /*
       * No ffmpeg on this host (e.g. Vercel). MP3/WAV uploads can
       * be stored as-is — the manifest records the real file name
       * for the renderer — but other formats cannot be converted
       * here, so say so instead of failing with a spawn error.
       */
      const directExtension =
        safeExtension === ".mp3"
          ? ".mp3"
          : safeExtension === ".wav"
            ? ".wav"
            : null;

      if (!directExtension) {
        throw audioToolUnavailableError("ffmpeg");
      }

      bgmFileName = `background${directExtension}`;
      storedBgmPath = path.join(bgmDirectory, bgmFileName);
      await writeFile(storedBgmPath, bytes);
      durationSeconds =
        estimateAudioDurationSeconds(bytes) ?? 0;
    } finally {
      try {
        await unlink(inputPath);
      } catch {
        // Cleanup failure should not fail the upload.
      }
    }

    if (durationSeconds === 0) {
      try {
        const { stdout } = await execFileAsync(
          ffprobePath,
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            storedBgmPath,
          ],
          {
            timeout: 30_000,
          }
        );

        const parsed = Number(
          String(stdout).trim()
        );

        if (Number.isFinite(parsed)) {
          durationSeconds =
            Math.round(parsed * 10) / 10;
        }
      } catch {
        // ffprobe missing or probe failed: measure in-process.
        const stored = await readFile(storedBgmPath).catch(
          () => null
        );
        durationSeconds = stored
          ? (estimateAudioDurationSeconds(stored) ?? 0)
          : 0;
      }
    }

    const updatedManifest = {
      ...manifest,
      bgm: {
        enabled: true,
        provider: "creator-upload",
        model: "creator-audio",
        fileName: bgmFileName,
        relativePath: `bgm/${bgmFileName}`,
        durationSeconds,
        prompt: "",
        originalFileName:
          uploadedFile.name.slice(0, 180),
        uploadedAt: new Date().toISOString(),
      },
    };

    await writeFile(
      manifestPath,
      JSON.stringify(updatedManifest, null, 2),
      "utf8"
    );

    await persistMediaJobFile(
      user.id,
      jobId,
      "bgm/background.wav",
      await readFile(bgmPath),
    );
    await persistMediaJobFile(
      user.id,
      jobId,
      "manifest.json",
      await readFile(manifestPath),
    );

    const bgmResult = {
      jobId,
      status: "bgm-ready",
      bgm: updatedManifest.bgm,
    };

    const { error: persistenceError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          music_settings: {
            mode: "upload",
            provider: "creator-upload",
            originalFileName:
              uploadedFile.name.slice(0, 180),
          },
          bgm_result: bgmResult,
          render_result: null,
          updated_at:
            new Date().toISOString(),
        })
        .eq("id", manifest.projectId)
        .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "Creator music persistence error:",
        persistenceError
      );

      return NextResponse.json(
        {
          error:
            "Music uploaded but project state could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(bgmResult);
  } catch (error) {
    console.error(
      "Brahma custom music error:",
      error
    );

    if (error instanceof AudioProviderUnavailableError) {
      return NextResponse.json(audioErrorBody(error), {
        status: error.status,
      });
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Music selection failed.",
      },
      { status: 500 }
    );
  }
}
