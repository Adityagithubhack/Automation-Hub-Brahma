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
import { persistMediaJobFile, restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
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

export const runtime = "nodejs";
export const maxDuration = 300;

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
  existingJobId?: string;
  targetVideoMinutes?: number;
  scenes: Scene[];
  voice?: string;
  rate?: number;
  pitch?: number;
};

type ExistingVoiceManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  createdAt?: string;
  scenes?: Array<{
    sceneNumber: number;
    visualAsset?: Record<string, unknown>;
    originalVisualAsset?: Record<string, unknown>;
    originalVisualBackupRelativePath?: string;
  }>;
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
      process.env.BRAHMA_FFPROBE_PATH?.trim() ||
      (process.platform === "darwin"
        ? "/opt/homebrew/bin/ffprobe"
        : "ffprobe");

    const requestedExistingJobId =
      body.existingJobId?.trim() ?? "";

    if (
      requestedExistingJobId &&
      !/^[0-9a-f-]{36}$/i.test(
        requestedExistingJobId
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid existing voiceover job ID.",
        },
        { status: 400 }
      );
    }

    let existingManifest:
      ExistingVoiceManifest | null = null;

    if (requestedExistingJobId) {
      try {
        existingManifest =
          JSON.parse(
            await readFile(
              path.join(
                getVideoJobDirectory(
                  requestedExistingJobId
                ),
                "manifest.json"
              ),
              "utf8"
            )
          ) as ExistingVoiceManifest;
      } catch {
        // The job may be on another serverless instance; recover its manifest
        // from private storage before deciding that the job no longer exists.
        try {
          const manifestPath = path.join(
            getVideoJobDirectory(requestedExistingJobId),
            "manifest.json"
          );
          await restoreMediaJobFile(
            user.id,
            requestedExistingJobId,
            "manifest.json",
            manifestPath
          );
          existingManifest = JSON.parse(
            await readFile(manifestPath, "utf8")
          ) as ExistingVoiceManifest;
        } catch {
          return NextResponse.json(
            {
              error:
                "The visual replacement media job is no longer available.",
            },
            { status: 404 }
          );
        }
      }

      if (
        !existingManifest ||
        existingManifest.jobId !==
          requestedExistingJobId ||
        existingManifest.userId !==
          user.id ||
        existingManifest.projectId !==
          project.id
      ) {
        return NextResponse.json(
          {
            error:
              "This media job does not belong to the current project.",
          },
          { status: 403 }
        );
      }
    }

    const jobId =
      requestedExistingJobId ||
      randomUUID();

    const jobDirectory =
      getVideoJobDirectory(jobId);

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

      const maxEdgeTtsAttempts = 6;

      const edgeRetryDelaysMs = [
        5000,
        10000,
        20000,
        40000,
        60000,
      ];

      for (
        let attempt = 1;
        attempt <= maxEdgeTtsAttempts &&
        !ttsSucceeded;
        attempt++
      ) {
        try {
          const narrationForAttempt =
            attempt <= 2
              ? normalizedNarration
              : simplifiedNarration ||
                normalizedNarration;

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
            `Edge TTS failed for scene ${scene.sceneNumber} (attempt ${attempt}/${maxEdgeTtsAttempts}).`,
            error instanceof Error
              ? error.message
              : error
          );

          if (
            attempt <
            maxEdgeTtsAttempts
          ) {
            const waitMs =
              edgeRetryDelaysMs[
                Math.min(
                  attempt - 1,
                  edgeRetryDelaysMs.length - 1
                )
              ];

            console.warn(
              `Cooling down before retrying scene ${scene.sceneNumber} in ${Math.ceil(
                waitMs / 1000
              )}s...`
            );

            await new Promise<void>(
              (resolve) =>
                setTimeout(
                  resolve,
                  waitMs
                )
            );
          }
        }
      }

      if (
        !ttsSucceeded &&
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
          voiceProvider = "elevenlabs";
          providerVoiceName = elevenResult.voiceName;
          providerVoiceId = elevenResult.voiceId;
          providerModel = elevenResult.model;

          console.info(
            `Edge TTS retries exhausted for scene ${scene.sceneNumber}; ElevenLabs fallback succeeded.`
          );
        } catch (error) {
          elevenLabsAvailable = false;

          console.warn(
            `ElevenLabs fallback failed for scene ${scene.sceneNumber};`,
            error instanceof Error ? error.message : error
          );

          // Last-resort Edge TTS attempt after ElevenLabs fails,
          // including HTTP 402 billing/credit errors.
          try {
            await execFileAsync(edgeTtsPath, [
              "--voice",
              voice,
              "--rate",
              `${rate >= 0 ? "+" : ""}${rate}%`,
              "--pitch",
              `${pitch >= 0 ? "+" : ""}${pitch}Hz`,
              "--text",
              simplifiedNarration || normalizedNarration,
              "--write-media",
              outputPath,
            ]);

            ttsSucceeded = true;
            voiceProvider = "edge-tts";
            providerVoiceName = voice;
            providerVoiceId = null;
            providerModel = "edge-tts";

            console.info(
              `Last-resort Edge TTS succeeded for scene ${scene.sceneNumber}.`
            );
          } catch (edgeFallbackError) {
            lastTtsError = edgeFallbackError;
            console.warn(
              `Last-resort Edge TTS failed for scene ${scene.sceneNumber}:`,
              edgeFallbackError instanceof Error
                ? edgeFallbackError.message
                : edgeFallbackError
            );
          }
        }
      }

      if (!ttsSucceeded) {
        const providerMessage =
          lastTtsError instanceof Error
            ? lastTtsError.message
            : "";

        console.error(
          `Edge TTS exhausted all retries for scene ${scene.sceneNumber}:`,
          lastTtsError
        );

        if (
          providerMessage.includes(
            "NoAudioReceived"
          ) ||
          providerMessage.includes(
            "No audio was received"
          )
        ) {
          throw new Error(
            `Voice provider temporarily returned no audio for scene ${scene.sceneNumber} after ${maxEdgeTtsAttempts} attempts. Please wait briefly and retry the voiceover job.`
          );
        }

        throw new Error(
          `Voice generation failed for scene ${scene.sceneNumber} after ${maxEdgeTtsAttempts} attempts.`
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

      /*
       * Edge TTS is a shared online service.
       * A short gap prevents long jobs from
       * overwhelming it with consecutive calls.
       */
      if (
        voiceProvider ===
        "edge-tts"
      ) {
        await new Promise<void>(
          (resolve) =>
            setTimeout(
              resolve,
              2000
            )
        );
      }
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

    const previousScenesByNumber =
      new Map(
        (
          existingManifest
            ?.scenes ?? []
        ).map((scene) => [
          scene.sceneNumber,
          scene,
        ])
      );

    const manifestScenes =
      generatedScenes.map(
        (generatedScene) => {
          const previousScene =
            previousScenesByNumber.get(
              generatedScene.sceneNumber
            );

          return {
            ...generatedScene,

            ...(previousScene
              ?.visualAsset
              ? {
                  visualAsset:
                    previousScene
                      .visualAsset,
                }
              : {}),

            ...(previousScene
              ?.originalVisualAsset
              ? {
                  originalVisualAsset:
                    previousScene
                      .originalVisualAsset,
                }
              : {}),

            ...(previousScene
              ?.originalVisualBackupRelativePath
              ? {
                  originalVisualBackupRelativePath:
                    previousScene
                      .originalVisualBackupRelativePath,
                }
              : {}),
          };
        }
      );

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
      scenes: manifestScenes,
      createdAt:
        existingManifest?.createdAt ??
        new Date().toISOString(),
      regeneratedAt:
        existingManifest
          ? new Date().toISOString()
          : undefined,
    };

    await writeFile(
      path.join(jobDirectory, "manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf8"
    );

    // Persist the manifest and generated narration before reporting success.
    // This makes subsequent serverless requests independent of local disk.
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

        // Voice is upstream of visuals, music,
        // rendering and publishing.
        music_settings: null,
        bgm_result: null,
        render_result: null,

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
