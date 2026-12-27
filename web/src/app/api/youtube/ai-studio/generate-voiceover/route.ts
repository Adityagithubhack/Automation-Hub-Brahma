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
import { dispatchRenderWorker } from "@/lib/render-worker-dispatch";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  persistMediaJobFile,
  restoreMediaJobFile,
} from "@/lib/youtube/media-object-storage";
import {
  getRoutedProviderForTask,
} from "@/lib/ai-providers/routing-server";
import {
  buildQueuedVoiceoverManifest,
  buildVoiceoverQueuePayload,
  FREE_VOICEOVER_PROVIDER,
} from "@/lib/audio/voiceover-queue";
import {
  getOptionalElevenLabsRuntimeForUser,
} from "@/lib/ai-providers/elevenlabs-runtime";
import {
  getOptionalOpenAiTtsRuntimeForUser,
} from "@/lib/ai-providers/openai-tts-runtime";
import {
  AudioProviderUnavailableError,
  audioErrorBody,
  audioToolUnavailableError,
  estimateAudioDurationSeconds,
  isLocalEdgeTtsEnabled,
  isMissingBinaryError,
  resolveEdgeTtsPath,
  resolveFfprobePath,
  ttsProviderOrder,
  ttsUnavailableError,
  type TtsProviderId,
} from "@/lib/audio/runtime";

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
  try {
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

    if (Number.isFinite(duration)) {
      return Number(duration.toFixed(3));
    }
  } catch (error) {
    // ffprobe does not exist on Vercel; fall through to measuring
    // the MP3/WAV frames in-process instead of failing the job.
    if (!isMissingBinaryError(error)) {
      console.warn(
        "ffprobe duration probe failed; estimating from audio frames:",
        error instanceof Error ? error.message : error
      );
    }
  }

  const estimated = estimateAudioDurationSeconds(
    await readFile(filePath)
  );

  if (estimated === null) {
    throw audioToolUnavailableError("ffprobe");
  }

  return estimated;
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
        "ElevenLabs connection unavailable:",
        error
      );
    }

    let openAiTts:
      Awaited<
        ReturnType<
          typeof getOptionalOpenAiTtsRuntimeForUser
        >
      > = null;

    try {
      openAiTts =
        await getOptionalOpenAiTtsRuntimeForUser(
          user.id
        );
    } catch (error) {
      console.warn(
        "OpenAI TTS connection unavailable:",
        error
      );
    }

    /*
     * Per-task routing: a pinned voice provider is exclusive.
     * If it is off/unavailable, the free voice queue below is the
     * only fallback (no silent paid substitution).
     */
    const routedVoiceProvider =
      await getRoutedProviderForTask(user.id, "voice");
    if (routedVoiceProvider === "elevenlabs") {
      openAiTts = null;
    } else if (routedVoiceProvider === "openai") {
      elevenLabs = null;
    }

    let edgeTtsAvailable = true;
    let elevenLabsAvailable =
      Boolean(elevenLabs);
    let openAiAvailable =
      Boolean(openAiTts);

    /*
     * Hosted providers are the production path. edge-tts is a
     * Python CLI that does not exist on Vercel, so it only joins
     * the order when explicitly enabled on a developer machine.
     */
    const providerOrder = ttsProviderOrder({
      hasElevenLabs: elevenLabsAvailable,
      hasOpenAi: openAiAvailable,
      localEdgeTtsEnabled: isLocalEdgeTtsEnabled(),
    });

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
        const existingManifestPath = path.join(
          getVideoJobDirectory(requestedExistingJobId),
          "manifest.json"
        );
        try {
          existingManifest = JSON.parse(
            await readFile(existingManifestPath, "utf8")
          ) as ExistingVoiceManifest;
        } catch {
          // Serverless instances do not share local disk; the
          // manifest also lives in private object storage.
          await mkdir(
            getVideoJobDirectory(requestedExistingJobId),
            { recursive: true }
          );
          await restoreMediaJobFile(
            user.id,
            requestedExistingJobId,
            "manifest.json",
            existingManifestPath
          );
          existingManifest = JSON.parse(
            await readFile(existingManifestPath, "utf8")
          ) as ExistingVoiceManifest;
        }
      } catch {
        return NextResponse.json(
          {
            error:
              "The visual replacement media job is no longer available.",
          },
          { status: 404 }
        );
      }

      if (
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

    /*
     * Free voice queue: used when no paid provider is connected AND
     * as the fallback when every connected paid provider fails, so a
     * broken/empty paid account can never block voice entirely.
     */
    const queueFreeVoiceover = async () => {
      /*
       * No paid provider connected. When the durable queue is on,
       * hand the job to the free GitHub Actions worker, which runs
       * edge-tts there (it cannot run on Vercel) and writes the
       * finished voiceover back to this project.
       */
      if (process.env.BRAHMA_RENDER_QUEUE_ENABLED !== "true") {
        const unavailable = ttsUnavailableError();
        return NextResponse.json(
          audioErrorBody(unavailable),
          { status: unavailable.status }
        );
      }

      const manifest = buildQueuedVoiceoverManifest({
        jobId,
        userId: user.id,
        projectId: project.id,
        scenes: body.scenes,
        voice,
        rate,
        pitch,
        targetVideoMinutes,
        previousScenes: existingManifest?.scenes,
        createdAt: existingManifest?.createdAt,
      });

      const manifestJson = JSON.stringify(manifest, null, 2);

      const jobDirectory = getVideoJobDirectory(jobId);
      await mkdir(jobDirectory, { recursive: true });
      await writeFile(
        path.join(jobDirectory, "manifest.json"),
        manifestJson,
        "utf8"
      );
      let manifestPersisted = true;
      try {
        await persistMediaJobFile(
          user.id,
          jobId,
          "manifest.json",
          Buffer.from(manifestJson, "utf8")
        );
      } catch (error) {
        // Storage auth/config faults (e.g. sb_secret_ key sent as
        // Bearer -> "Invalid Compact JWS") must not strand voice:
        // the manifest also travels in the queue payload and the
        // worker falls back to it.
        manifestPersisted = false;
        console.error(
          "Queued voiceover manifest persist failed; embedding manifest in queue payload:",
          error instanceof Error ? error.message : error
        );
      }

      const admin = createAdminClient();
      const { data: queued, error: queueError } = await admin
        .from("youtube_ai_render_jobs")
        .insert({
          user_id: user.id,
          project_id: project.id,
          media_job_id: jobId,
          idempotency_key: randomUUID(),
          payload: {
            ...buildVoiceoverQueuePayload({
              voice,
              rate,
              pitch,
              targetVideoMinutes,
            }),
            ...(manifestPersisted ? {} : { manifest }),
          },
          status: "queued",
          progress: 0,
          stage: "voiceover queued (free)",
        })
        .select("id, status, progress, stage, created_at")
        .single();

      if (queueError || !queued) {
        console.error(
          "Free voiceover queue insert error:",
          queueError
        );
        return NextResponse.json(
          {
            error:
              "Free voice could not be queued. Please try again.",
          },
          { status: 500 }
        );
      }

      const wake = await dispatchRenderWorker();
      if (!wake.ok) {
        console.error("Free voiceover queued but worker wake failed:", wake.error);
      }

      const message = wake.ok
        ? "Free voice is being generated in the background. This can take a few minutes — keep this page open, or come back and reload to check."
        : "Free voice is queued, but waking the background worker failed. It will retry automatically while this page checks the status; keep this page open.";

      const voiceoverResult = {
        jobId,
        status: "voiceover-queued",
        queued: true,
        queueId: queued.id,
        workerWake: wake.ok ? "dispatched" : "failed",
        message,
        voice: manifest.voice,
        totalDurationSeconds: manifest.totalDurationSeconds,
        durationDiagnostics: manifest.durationDiagnostics,
        sceneCount: manifest.scenes.length,
        scenes: manifest.scenes.map((scene) => ({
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
            providers: [FREE_VOICEOVER_PROVIDER],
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
        // The queued worker writes the final result to the project
        // itself, so a failure here does not lose the job.
        console.error(
          "Queued voiceover project update error:",
          persistenceError
        );
      }

      return NextResponse.json(voiceoverResult, { status: 202 });
    };

    if (providerOrder.length === 0) {
      return queueFreeVoiceover();
    }

    const usedVoiceProviders =
      new Set<string>();

    const edgeTtsPath = resolveEdgeTtsPath();
    const ffprobePath = resolveFfprobePath();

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
      voiceProvider: TtsProviderId;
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

      let voiceProvider: TtsProviderId =
        providerOrder[0];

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


      /*
       * Try providers in order until one succeeds. A hosted
       * provider that fails (quota, invalid key, outage) is
       * dropped for the rest of the job so later scenes go
       * straight to the next provider.
       */
      for (const provider of providerOrder) {
        if (ttsSucceeded) {
          break;
        }

        if (provider === "edge-tts" && edgeTtsAvailable) {
          // Only reachable when local edge-tts was explicitly
          // enabled (never on Vercel). With a hosted fallback
          // waiting, do not burn minutes retrying first.
          const hasHostedFallback =
            elevenLabsAvailable || openAiAvailable;
          const maxEdgeTtsAttempts = hasHostedFallback ? 2 : 6;
          const edgeRetryDelaysMs = [
            5000,
            10000,
            20000,
            40000,
            60000,
          ];

          for (
            let attempt = 1;
            attempt <= maxEdgeTtsAttempts && !ttsSucceeded;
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
                `--rate=${rate >= 0 ? "+" : ""}${rate}%`,
                `--pitch=${pitch >= 0 ? "+" : ""}${pitch}Hz`,
                "--text",
                narrationForAttempt,
                "--write-media",
                outputPath,
              ]);

              ttsSucceeded = true;
              voiceProvider = "edge-tts";
              providerVoiceName = voice;
              providerVoiceId = null;
              providerModel = "edge-tts";
            } catch (error) {
              lastTtsError = error;

              if (isMissingBinaryError(error)) {
                // Binary not installed: do not retry it per scene.
                edgeTtsAvailable = false;
                break;
              }

              console.warn(
                `Edge TTS failed for scene ${scene.sceneNumber} (attempt ${attempt}/${maxEdgeTtsAttempts}).`,
                error instanceof Error
                  ? error.message
                  : error
              );

              if (attempt < maxEdgeTtsAttempts) {
                const waitMs =
                  edgeRetryDelaysMs[
                    Math.min(
                      attempt - 1,
                      edgeRetryDelaysMs.length - 1
                    )
                  ];

                await new Promise<void>((resolve) =>
                  setTimeout(resolve, waitMs)
                );
              }
            }
          }

          continue;
        }

        const hosted =
          provider === "elevenlabs"
            ? elevenLabsAvailable
              ? elevenLabs
              : null
            : openAiAvailable
              ? openAiTts
              : null;

        if (!hosted) {
          continue;
        }

        try {
          const result =
            provider === "elevenlabs"
              ? await elevenLabs!.generateSpeech(
                  normalizedNarration,
                  voice
                )
              : await openAiTts!.generateSpeech(
                  normalizedNarration,
                  voice,
                  { rate }
                );

          await writeFile(outputPath, result.audioBuffer);

          ttsSucceeded = true;
          voiceProvider = provider;
          providerVoiceName = result.voiceName;
          providerVoiceId = result.voiceId;
          providerModel = result.model;
        } catch (error) {
          lastTtsError = error;

          if (provider === "elevenlabs") {
            elevenLabsAvailable = false;
          } else {
            openAiAvailable = false;
          }

          console.warn(
            `${provider} TTS failed for scene ${scene.sceneNumber}; trying next provider:`,
            error instanceof Error ? error.message : error
          );
        }
      }

      if (!ttsSucceeded) {
        const providerMessage =
          lastTtsError instanceof Error
            ? lastTtsError.message
            : "";

        console.error(
          `All TTS providers failed for scene ${scene.sceneNumber}:`,
          lastTtsError
        );

        if (
          providerMessage.includes("NoAudioReceived") ||
          providerMessage.includes("No audio was received")
        ) {
          throw new AudioProviderUnavailableError(
            "TTS_NO_AUDIO",
            `Voice provider temporarily returned no audio for scene ${scene.sceneNumber}. Please wait briefly and retry the voiceover job.`,
            { status: 502 }
          );
        }

        if (process.env.BRAHMA_RENDER_QUEUE_ENABLED === "true") {
          console.warn(
            "All paid TTS providers failed; falling back to the free voice queue."
          );
          return queueFreeVoiceover();
        }

        throw new AudioProviderUnavailableError(
          "TTS_GENERATION_FAILED",
          `Voice generation failed for scene ${scene.sceneNumber} with every available provider (${providerOrder.join(", ")}).`,
          {
            status: 502,
            hint: "Check the connected ElevenLabs/OpenAI account credits and key status in AI Providers, then retry.",
          }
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
       * Local edge-tts talks to a shared online service.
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

    // Persist manifest + narration so later serverless requests
    // do not depend on this instance's local disk.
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

    if (error instanceof AudioProviderUnavailableError) {
      return NextResponse.json(audioErrorBody(error), {
        status: error.status,
      });
    }

    // Never show raw technical errors (paths, ENOENT) to the user;
    // full detail stays in server logs above.
    return NextResponse.json(
      {
        error:
          "Voiceover could not be generated right now. Try again in a little while — if it keeps happening, check the voice setting in AI Providers.",
        code: "VOICEOVER_FAILED",
      },
      { status: 500 }
    );
  }
}
