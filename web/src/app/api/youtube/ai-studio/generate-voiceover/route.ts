import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { NextResponse } from "next/server";

import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

import { createClient } from "@/lib/supabase/server";
import {
  getOptionalElevenLabsRuntimeForUser,
} from "@/lib/ai-providers/elevenlabs-runtime";

const execFileAsync = promisify(execFile);

const ALLOWED_VOICES = new Set([
  "en-US-AndrewNeural",
  "en-US-ChristopherNeural",
  "en-US-BrianNeural",
  "en-US-GuyNeural",
  "en-US-EmmaNeural",
  "en-US-AriaNeural",
  "en-GB-RyanNeural",
  "en-GB-SoniaNeural",
  "en-IN-PrabhatNeural",
  "en-IN-NeerjaNeural",
  "en-IN-NeerjaExpressiveNeural",
  "hi-IN-MadhurNeural",
  "hi-IN-SwaraNeural",
  "en-US-AnaNeural",
]);

type Scene = {
  sceneNumber: number;
  narration: string;
  visualQuery?: string;
  visualPrompt?: string;
  caption?: string;
  transition?: string;
};

type GenerateVoiceoverRequest = {
  projectId: string;
  targetVideoMinutes?: number;
  scenes: Scene[];
  voice?: string;
  rate?: number;
  pitch?: number;
};

function normalizeTtsText(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2011\u2010]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function simplifyTtsText(value: string) {
  return normalizeTtsText(value)
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function getAudioDuration(
  ffprobePath: string,
  filePath: string
) {
  const { stdout } = await execFileAsync(ffprobePath, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    filePath,
  ]);

  const duration = Number.parseFloat(stdout.trim());

  if (!Number.isFinite(duration)) {
    throw new Error(`Could not determine duration for ${filePath}`);
  }

  return Number(duration.toFixed(3));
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

    const body = (await request.json()) as GenerateVoiceoverRequest;

    const requestedVideoMinutes = Number(
      body.targetVideoMinutes ?? 10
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

    const targetDurationSeconds = Math.round(
      targetVideoMinutes * 60
    );

    if (!body.projectId) {
      return NextResponse.json(
        { error: "projectId is required." },
        { status: 400 }
      );
    }

    if (
      !Array.isArray(body.scenes) ||
      body.scenes.length === 0 ||
      body.scenes.length > 50
    ) {
      return NextResponse.json(
        { error: "A valid scene list is required." },
        { status: 400 }
      );
    }

    for (const scene of body.scenes) {
      if (
        !Number.isInteger(scene.sceneNumber) ||
        !scene.narration?.trim() ||
        scene.narration.length > 5000
      ) {
        return NextResponse.json(
          { error: "Invalid scene narration." },
          { status: 400 }
        );
      }
    }

    const { data: project, error: projectError } = await supabase
      .from("youtube_ai_projects")
      .select("id, status")
      .eq("id", body.projectId)
      .eq("user_id", user.id)
      .eq("status", "approved")
      .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: "Approved AI project not found." },
        { status: 404 }
      );
    }

    const voice = body.voice || "en-US-AndrewNeural";

    if (!ALLOWED_VOICES.has(voice)) {
      return NextResponse.json(
        { error: "Unsupported voice." },
        { status: 400 }
      );
    }

    const rate = Math.max(
      -50,
      Math.min(50, Math.round(body.rate ?? -5))
    );

    const pitch = Math.max(
      -50,
      Math.min(50, Math.round(body.pitch ?? -3))
    );

    let elevenLabs:
      Awaited<
        ReturnType<
          typeof getOptionalElevenLabsRuntimeForUser
        >
      > = null;

    try {
      elevenLabs =
        await getOptionalElevenLabsRuntimeForUser(
          user.id
        );
    } catch (error) {
      console.warn(
        "ElevenLabs connection unavailable; using Edge TTS:",
        error
      );
    }

    let elevenLabsAvailable =
      Boolean(elevenLabs);

    const usedVoiceProviders =
      new Set<string>();

    const edgeTtsPath =
      process.env
        .BRAHMA_EDGE_TTS_PATH
        ?.trim() ||
      (
        process.env.HOME
          ? path.join(
              process.env.HOME,
              ".local",
              "bin",
              "edge-tts"
            )
          : "edge-tts"
      );

    const ffprobePath =
      process.env
        .BRAHMA_FFPROBE_PATH
        ?.trim() ||
      (
        process.platform === "darwin"
          ? "/opt/homebrew/bin/ffprobe"
          : "ffprobe"
      );

    const jobId = randomUUID();

    const jobDirectory = getVideoJobDirectory(jobId);

    const audioDirectory = path.join(jobDirectory, "audio");

    await mkdir(audioDirectory, {
      recursive: true,
    });

    const generatedScenes: {
      sceneNumber: number;
      fileName: string;
      durationSeconds: number;
      narration: string;
      visualQuery: string;
      visualPrompt: string;
      caption: string;
      transition: string;
      voiceProvider:
        | "elevenlabs"
        | "edge-tts";
      providerVoiceName: string;
      providerVoiceId:
        string | null;
      providerModel:
        string | null;
    }[] = [];

    for (const scene of body.scenes) {
      const fileName = `scene-${String(
        scene.sceneNumber
      ).padStart(3, "0")}.mp3`;

      const outputPath = path.join(
        audioDirectory,
        fileName
      );

      let ttsSucceeded = false;
      let lastTtsError:
        unknown = null;

      let voiceProvider:
        | "elevenlabs"
        | "edge-tts" =
        "edge-tts";

      let providerVoiceName =
        voice;

      let providerVoiceId:
        string | null = null;

      let providerModel:
        string | null = null;

      const normalizedNarration =
        normalizeTtsText(scene.narration);

      const simplifiedNarration =
        simplifyTtsText(scene.narration);

      const narrationCandidates = [
        normalizedNarration,
        normalizedNarration,
        simplifiedNarration ||
          normalizedNarration,
      ];

      if (
        elevenLabs &&
        elevenLabsAvailable
      ) {
        try {
          const elevenResult =
            await elevenLabs.generateSpeech(
              normalizedNarration,
              voice
            );

          await writeFile(
            outputPath,
            elevenResult.audioBuffer
          );

          ttsSucceeded = true;
          voiceProvider =
            "elevenlabs";
          providerVoiceName =
            elevenResult.voiceName;
          providerVoiceId =
            elevenResult.voiceId;
          providerModel =
            elevenResult.model;
        } catch (error) {
          elevenLabsAvailable =
            false;

          console.warn(
            `ElevenLabs failed for scene ${scene.sceneNumber}; switching this job to Edge TTS:`,
            error
          );
        }
      }

      for (
        let attempt = 1;
        attempt <= 3 &&
        !ttsSucceeded;
        attempt++
      ) {
        try {
          const narrationForAttempt =
            narrationCandidates[attempt - 1];

          await execFileAsync(edgeTtsPath, [
            "--voice",
            voice,
            "--rate",
            `${rate >= 0 ? "+" : ""}${rate}%`,
            "--pitch",
            `${pitch >= 0 ? "+" : ""}${pitch}Hz`,
            "--text",
            narrationForAttempt,
            "--write-media",
            outputPath,
          ]);

          ttsSucceeded = true;
          voiceProvider =
            "edge-tts";
          providerVoiceName =
            voice;
          providerVoiceId =
            null;
          providerModel =
            "edge-tts";
          break;
        } catch (error) {
          lastTtsError = error;

          console.warn(
            `Edge TTS failed for scene ${scene.sceneNumber} (attempt ${attempt}/3).`
          );

          if (attempt < 3) {
            const waitMs = 2000 * attempt;

            console.warn(
              `Retrying scene ${scene.sceneNumber} in ${waitMs / 1000}s...`
            );

            await new Promise<void>((resolve) =>
              setTimeout(resolve, waitMs)
            );
          }
        }
      }

      if (!ttsSucceeded) {
        throw lastTtsError instanceof Error
          ? lastTtsError
          : new Error(
              `Edge TTS failed for scene ${scene.sceneNumber} after 3 attempts.`
            );
      }

      usedVoiceProviders.add(
        voiceProvider
      );

      const durationSeconds =
        await getAudioDuration(
          ffprobePath,
          outputPath
        );

      generatedScenes.push({
        sceneNumber: scene.sceneNumber,
        fileName,
        durationSeconds,
        narration: scene.narration.trim(),
        visualQuery: scene.visualQuery?.trim() || "",
        visualPrompt: scene.visualPrompt?.trim() || "",
        caption: scene.caption?.trim() || "",
        transition:
          scene.transition?.trim() ||
          "cut",
        voiceProvider,
        providerVoiceName,
        providerVoiceId,
        providerModel,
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

    const totalNarrationWords = generatedScenes.reduce(
      (sum, scene) =>
        sum +
        scene.narration
          .trim()
          .split(/\s+/)
          .filter(Boolean).length,
      0
    );

    const durationDifferenceSeconds = Number(
      (
        totalDurationSeconds -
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

    const effectiveWpm =
      totalDurationSeconds > 0
        ? Number(
            (
              totalNarrationWords /
              (totalDurationSeconds / 60)
            ).toFixed(1)
          )
        : 0;

    const durationTargetMet =
      Math.abs(durationDifferencePercent) <= 5;

    const durationDiagnostics = {
      targetVideoMinutes,
      targetDurationSeconds,
      actualDurationSeconds: totalDurationSeconds,
      durationDifferenceSeconds,
      durationDifferencePercent,
      durationTargetMet,
      totalNarrationWords,
      effectiveWpm,
    };

    const manifest = {
      jobId,
      userId: user.id,
      projectId: project.id,
      status: "voiceover-ready",
      voice: {
        name: voice,
        rate,
        pitch,
        providers:
          Array.from(
            usedVoiceProviders
          ),
      },
      audioDirectory: "audio",
      totalDurationSeconds,
      durationDiagnostics,
      scenes: generatedScenes,
      createdAt: new Date().toISOString(),
    };

    await writeFile(
      path.join(jobDirectory, "manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf8"
    );

    const voiceoverResult = {
      jobId,
      status: "voiceover-ready",
      voice: manifest.voice,
      totalDurationSeconds,
      durationDiagnostics,
      sceneCount: generatedScenes.length,
      scenes: generatedScenes.map((scene) => ({
        sceneNumber: scene.sceneNumber,
        fileName: scene.fileName,
        durationSeconds: scene.durationSeconds,
      })),
    };

    const { error: persistenceError } = await supabase
      .from("youtube_ai_projects")
      .update({
        voice_settings: {
          voice,
          rate,
          pitch,
          providers:
            Array.from(
              usedVoiceProviders
            ),
        },
        voiceover_job_id: jobId,
        voiceover_result: voiceoverResult,
        updated_at: new Date().toISOString(),
      })
      .eq("id", project.id)
      .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "YouTube voiceover persistence error:",
        persistenceError
      );

      return NextResponse.json(
        {
          error:
            "Voiceover generated but could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(voiceoverResult);
  } catch (error) {
    console.error(
      "Generate voiceover error:",
      error
    );

    const message =
      error instanceof Error
        ? error.message
        : "Unknown voiceover worker error.";

    return NextResponse.json(
      {
        error: `Voiceover worker failed: ${message}`,
      },
      { status: 500 }
    );
  }
}
