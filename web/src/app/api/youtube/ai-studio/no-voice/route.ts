import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import {
  mkdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { NextResponse } from "next/server";

import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

import { createClient } from "@/lib/supabase/server";
import { persistMediaJobFile } from "@/lib/youtube/media-object-storage";

export const runtime = "nodejs";
export const maxDuration = 300;

const execFileAsync = promisify(execFile);

type SceneInput = {
  sceneNumber: number;
  narration: string;
  durationSeconds: number;
  visualQuery?: string;
  visualPrompt?: string;
  caption?: string;
  transition?: string;
};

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

    const body = (await request.json()) as {
      projectId?: string;
      targetVideoMinutes?: number;
      scenes?: SceneInput[];
    };

    const projectId = body.projectId?.trim() || "";

    if (
      !projectId ||
      !/^[0-9a-f-]{36}$/i.test(projectId)
    ) {
      return NextResponse.json(
        { error: "Valid projectId is required." },
        { status: 400 }
      );
    }

    if (
      !Array.isArray(body.scenes) ||
      body.scenes.length === 0 ||
      body.scenes.length > 180
    ) {
      return NextResponse.json(
        { error: "A valid scene list containing 1 to 180 scenes is required." },
        { status: 400 }
      );
    }

    for (const scene of body.scenes) {
      if (
        !Number.isInteger(scene.sceneNumber) ||
        !Number.isFinite(scene.durationSeconds) ||
        scene.durationSeconds <= 0
      ) {
        return NextResponse.json(
          { error: "Invalid scene timing." },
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

    const requestedTargetMinutes = Number(
      body.targetVideoMinutes ?? 10
    );

    const targetVideoMinutes = Math.max(
      0.5,
      Math.min(
        30,
        Number.isFinite(requestedTargetMinutes)
          ? requestedTargetMinutes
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

    const ffmpegPath =
      process.env.BRAHMA_FFMPEG_PATH?.trim() ||
      (process.platform === "darwin"
        ? "/opt/homebrew/bin/ffmpeg"
        : "ffmpeg");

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

    for (const scene of body.scenes) {
      const durationSeconds = Number(
        Math.max(
          0.1,
          scene.durationSeconds
        ).toFixed(3)
      );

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
          "-f",
          "lavfi",
          "-i",
          "anullsrc=r=48000:cl=stereo",
          "-t",
          durationSeconds.toFixed(3),
          "-c:a",
          "libmp3lame",
          "-b:a",
          "192k",
          outputPath,
        ],
        {
          timeout: 120_000,
          maxBuffer:
            10 * 1024 * 1024,
        }
      );

      generatedScenes.push({
        sceneNumber: scene.sceneNumber,
        fileName,
        durationSeconds,
        narration:
          scene.narration?.trim() || "",
        visualQuery:
          scene.visualQuery?.trim() || "",
        visualPrompt:
          scene.visualPrompt?.trim() || "",
        caption:
          scene.caption?.trim() || "",
        transition:
          scene.transition?.trim() || "cut",
      });
    }

    const totalDurationSeconds = Number(
      generatedScenes
        .reduce(
          (sum, scene) =>
            sum + scene.durationSeconds,
          0
        )
        .toFixed(3)
    );

    const durationDifferenceSeconds =
      Number(
        (
          totalDurationSeconds -
          targetDurationSeconds
        ).toFixed(3)
      );

    const durationDifferencePercent =
      Number(
        (
          (durationDifferenceSeconds /
            targetDurationSeconds) *
          100
        ).toFixed(2)
      );

    const durationDiagnostics = {
      targetVideoMinutes,
      targetDurationSeconds,
      actualDurationSeconds:
        totalDurationSeconds,
      durationDifferenceSeconds,
      durationDifferencePercent,
      durationTargetMet:
        Math.abs(
          durationDifferencePercent
        ) <= 5,
      totalNarrationWords: 0,
      effectiveWpm: 0,
    };

    const manifest = {
      jobId,
      userId: user.id,
      projectId: project.id,
      status: "voiceover-ready",
      voice: {
        name: "none",
        rate: 0,
        pitch: 0,
        provider: "silent",
      },
      audioDirectory: "audio",
      totalDurationSeconds,
      durationDiagnostics,
      scenes: generatedScenes,
      createdAt:
        new Date().toISOString(),
    };

    await writeFile(
      path.join(
        jobDirectory,
        "manifest.json"
      ),
      JSON.stringify(
        manifest,
        null,
        2
      ),
      "utf8"
    );

    for (const scene of generatedScenes) {
      await persistMediaJobFile(
        user.id,
        jobId,
        `audio/${scene.fileName}`,
        await readFile(path.join(audioDirectory, scene.fileName)),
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
      voice: {
        name: "none",
        rate: 0,
        pitch: 0,
      },
      totalDurationSeconds,
      durationDiagnostics,
      sceneCount:
        generatedScenes.length,
      scenes:
        generatedScenes.map(
          (scene) => ({
            sceneNumber:
              scene.sceneNumber,
            fileName:
              scene.fileName,
            durationSeconds:
              scene.durationSeconds,
          })
        ),
    };

    const {
      error: persistenceError,
    } = await supabase
      .from("youtube_ai_projects")
      .update({
        voice_settings: {
          voice: "none",
          rate: 0,
          pitch: 0,
        },
        voiceover_result:
          voiceoverResult,

        // A new narration mode invalidates all downstream media.
        music_settings: null,
        bgm_result: null,
        render_result: null,

        updated_at:
          new Date().toISOString(),
      })
      .eq("id", project.id)
      .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "No voice persistence error:",
        persistenceError
      );

      return NextResponse.json(
        {
          error:
            "No Voice media prepared but project state could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      voiceoverResult
    );
  } catch (error) {
    console.error(
      "Brahma no voice error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No Voice preparation failed.",
      },
      { status: 500 }
    );
  }
}
