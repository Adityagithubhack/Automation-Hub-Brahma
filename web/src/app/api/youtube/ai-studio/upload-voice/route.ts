import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import {
  mkdir,
  readFile,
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
import { persistMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  resolveFfmpegPath,
  resolveFfprobePath,
} from "@/lib/audio/runtime";

export const runtime = "nodejs";
export const maxDuration = 300;

const execFileAsync = promisify(execFile);

const MAX_AUDIO_BYTES = 512 * 1024 * 1024;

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
  "audio/webm",
]);

type SceneInput = {
  sceneNumber: number;
  narration: string;
  visualQuery?: string;
  visualPrompt?: string;
  caption?: string;
  transition?: string;
};

async function getAudioDuration(
  ffprobePath: string,
  filePath: string
) {
  const { stdout } = await execFileAsync(
    ffprobePath,
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    {
      timeout: 30_000,
    }
  );

  const duration = Number.parseFloat(
    String(stdout).trim()
  );

  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(
      "Could not determine uploaded narration duration."
    );
  }

  return Number(duration.toFixed(3));
}

function countWords(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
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

    if (exceedsDeclaredUploadLimit(request, MAX_AUDIO_BYTES)) {
      return NextResponse.json(
        { error: "Uploaded file is too large." },
        { status: 413 }
      );
    }

    const formData = await request.formData();

    const projectIdRaw = formData.get("projectId");
    const targetVideoMinutesRaw =
      formData.get("targetVideoMinutes");
    const scenesRaw = formData.get("scenes");
    const audioRaw = formData.get("file");

    const projectId =
      typeof projectIdRaw === "string"
        ? projectIdRaw.trim()
        : "";

    if (
      !projectId ||
      !/^[0-9a-f-]{36}$/i.test(projectId)
    ) {
      return NextResponse.json(
        { error: "Valid projectId is required." },
        { status: 400 }
      );
    }

    if (!(audioRaw instanceof File)) {
      return NextResponse.json(
        { error: "Choose a narration audio file." },
        { status: 400 }
      );
    }

    if (audioRaw.size <= 0) {
      return NextResponse.json(
        { error: "Uploaded narration is empty." },
        { status: 400 }
      );
    }

    if (audioRaw.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        {
          error:
            "Narration file is too large. Maximum size is 512 MB.",
        },
        { status: 400 }
      );
    }

    const normalizedAudioType =
      audioRaw.type
        .toLowerCase()
        .split(";")[0]
        .trim();

    if (
      normalizedAudioType &&
      !ALLOWED_AUDIO_TYPES.has(normalizedAudioType)
    ) {
      return NextResponse.json(
        {
          error:
            "Unsupported narration format. Use MP3, WAV, M4A, AAC, FLAC, OGG or WebM.",
        },
        { status: 400 }
      );
    }

    if (typeof scenesRaw !== "string") {
      return NextResponse.json(
        { error: "Scene plan is required." },
        { status: 400 }
      );
    }

    let scenes: SceneInput[];

    try {
      scenes = JSON.parse(scenesRaw) as SceneInput[];
    } catch {
      return NextResponse.json(
        { error: "Invalid scene plan." },
        { status: 400 }
      );
    }

    if (
      !Array.isArray(scenes) ||
      scenes.length === 0 ||
      scenes.length > 180
    ) {
      return NextResponse.json(
        { error: "A valid scene list containing 1 to 180 scenes is required." },
        { status: 400 }
      );
    }

    for (const scene of scenes) {
      if (
        !Number.isInteger(scene.sceneNumber) ||
        !scene.narration?.trim()
      ) {
        return NextResponse.json(
          { error: "Invalid scene narration." },
          { status: 400 }
        );
      }
    }

    const {
      data: project,
      error: projectError,
    } = await supabase
      .from("youtube_ai_projects")
      .select("id, status")
      .eq("id", projectId)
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

    const requestedVideoMinutes = Number(
      targetVideoMinutesRaw ?? 10
    );

    const targetVideoMinutes = Math.max(
      0.5,
      Math.min(
        30,
        Number.isFinite(requestedVideoMinutes)
          ? requestedVideoMinutes
          : 10
      )
    );

    const targetDurationSeconds =
      targetVideoMinutes * 60;

    const jobId = randomUUID();

    const jobDirectory = getVideoJobDirectory(jobId);

    const audioDirectory = path.join(
      jobDirectory,
      "audio"
    );

    await mkdir(audioDirectory, {
      recursive: true,
    });

    const safeExtension =
      path.extname(audioRaw.name)
        .toLowerCase()
        .replace(/[^a-z0-9.]/g, "") || ".audio";

    const uploadedPath = path.join(
      jobDirectory,
      `creator-voice${safeExtension}`
    );

    await writeFile(
      uploadedPath,
      Buffer.from(await audioRaw.arrayBuffer())
    );

    const ffmpegPath = resolveFfmpegPath();
    const ffprobePath = resolveFfprobePath();

    const normalizedPath = path.join(
      jobDirectory,
      "creator-voice-normalized.wav"
    );

    await execFileAsync(
      ffmpegPath,
      [
        "-y",
        "-i",
        uploadedPath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        normalizedPath,
      ],
      {
        timeout: 180_000,
        maxBuffer: 10 * 1024 * 1024,
      }
    );

    try {
      await unlink(uploadedPath);
    } catch {
      // Cleanup failure is non-fatal.
    }

    const totalDurationSeconds =
      await getAudioDuration(
        ffprobePath,
        normalizedPath
      );

    const wordCounts = scenes.map((scene) =>
      Math.max(1, countWords(scene.narration))
    );

    const totalWords = wordCounts.reduce(
      (sum, count) => sum + count,
      0
    );

    const generatedScenes: {
      sceneNumber: number;
      fileName: string;
      durationSeconds: number;
      narration: string;
      visualQuery: string;
      visualPrompt: string;
      caption: string;
      transition: string;
    }[] = [];

    let cursorSeconds = 0;

    for (
      let index = 0;
      index < scenes.length;
      index++
    ) {
      const scene = scenes[index];

      const isLast =
        index === scenes.length - 1;

      const proportionalDuration =
        totalDurationSeconds *
        (wordCounts[index] / totalWords);

      const sceneDuration = isLast
        ? Math.max(
            0.1,
            totalDurationSeconds - cursorSeconds
          )
        : Math.max(0.1, proportionalDuration);

      const fileName = `scene-${String(
        scene.sceneNumber
      ).padStart(3, "0")}.mp3`;

      const outputPath = path.join(
        audioDirectory,
        fileName
      );

      await execFileAsync(
        ffmpegPath,
        [
          "-y",
          "-ss",
          cursorSeconds.toFixed(3),
          "-i",
          normalizedPath,
          "-t",
          sceneDuration.toFixed(3),
          "-vn",
          "-c:a",
          "libmp3lame",
          "-b:a",
          "192k",
          outputPath,
        ],
        {
          timeout: 120_000,
          maxBuffer: 10 * 1024 * 1024,
        }
      );

      const actualSceneDuration =
        await getAudioDuration(
          ffprobePath,
          outputPath
        );

      generatedScenes.push({
        sceneNumber: scene.sceneNumber,
        fileName,
        durationSeconds: actualSceneDuration,
        narration: scene.narration.trim(),
        visualQuery:
          scene.visualQuery?.trim() || "",
        visualPrompt:
          scene.visualPrompt?.trim() || "",
        caption: scene.caption?.trim() || "",
        transition:
          scene.transition?.trim() || "cut",
      });

      cursorSeconds += sceneDuration;
    }

    try {
      await unlink(normalizedPath);
    } catch {
      // Cleanup failure is non-fatal.
    }

    const actualDurationSeconds = Number(
      generatedScenes
        .reduce(
          (sum, scene) =>
            sum + scene.durationSeconds,
          0
        )
        .toFixed(3)
    );

    const durationDifferenceSeconds = Number(
      (
        actualDurationSeconds -
        targetDurationSeconds
      ).toFixed(3)
    );

    const durationDifferencePercent = Number(
      (
        (durationDifferenceSeconds /
          targetDurationSeconds) *
        100
      ).toFixed(2)
    );

    const totalNarrationWords =
      generatedScenes.reduce(
        (sum, scene) =>
          sum + countWords(scene.narration),
        0
      );

    const effectiveWpm =
      actualDurationSeconds > 0
        ? Number(
            (
              totalNarrationWords /
              (actualDurationSeconds / 60)
            ).toFixed(1)
          )
        : 0;

    const durationDiagnostics = {
      targetVideoMinutes,
      targetDurationSeconds,
      actualDurationSeconds,
      durationDifferenceSeconds,
      durationDifferencePercent,
      durationTargetMet:
        Math.abs(durationDifferencePercent) <= 5,
      totalNarrationWords,
      effectiveWpm,
    };

    const manifest = {
      jobId,
      userId: user.id,
      projectId: project.id,
      status: "voiceover-ready",
      voice: {
        name: "creator-upload",
        rate: 0,
        pitch: 0,
        provider: "creator-upload",
        originalFileName:
          audioRaw.name.slice(0, 180),
      },
      audioDirectory: "audio",
      totalDurationSeconds:
        actualDurationSeconds,
      durationDiagnostics,
      scenes: generatedScenes,
      createdAt: new Date().toISOString(),
    };

    await writeFile(
      path.join(jobDirectory, "manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf8"
    );

    for (const scene of generatedScenes) {
      await persistMediaJobFile(
        user.id,
        jobId,
        `audio/${scene.fileName}`,
        await readFile(path.join(jobDirectory, "audio", scene.fileName)),
      );
    }
    await persistMediaJobFile(
      user.id,
      jobId,
      "manifest.json",
      await readFile(path.join(jobDirectory, "manifest.json")),
    );

    const voiceoverResult = {
      jobId,
      status: "voiceover-ready",
      voice: manifest.voice,
      totalDurationSeconds:
        actualDurationSeconds,
      durationDiagnostics,
      sceneCount: generatedScenes.length,
      scenes: generatedScenes.map((scene) => ({
        sceneNumber: scene.sceneNumber,
        fileName: scene.fileName,
        durationSeconds:
          scene.durationSeconds,
      })),
    };

    const {
      error: persistenceError,
    } = await supabase
      .from("youtube_ai_projects")
      .update({
        voice_settings: {
          voice: "creator-upload",
          rate: 0,
          pitch: 0,
        },
        voiceover_result:
          voiceoverResult,

        // A new narration invalidates all downstream media.
        music_settings: null,
        bgm_result: null,
        render_result: null,

        updated_at:
          new Date().toISOString(),
      })
      .eq("id", project.id)
      .eq("user_id", user.id);

    if (persistenceError) {
      return NextResponse.json(
        {
          error:
            "Voice uploaded but project state could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      voiceoverResult
    );
  } catch (error) {
    console.error(
      "Brahma creator voice upload error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Creator voice upload failed.",
      },
      { status: 500 }
    );
  }
}
