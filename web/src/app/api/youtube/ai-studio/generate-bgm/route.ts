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
import { persistMediaJobFile, restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  getOptionalElevenLabsRuntimeForUser,
} from "@/lib/ai-providers/elevenlabs-runtime";
import {
  AudioProviderUnavailableError,
  audioErrorBody,
  isLocalStableAudioEnabled,
  isMissingBinaryError,
  musicUnavailableError,
  resolveFfmpegPath,
} from "@/lib/audio/runtime";

export const runtime = "nodejs";
export const maxDuration = 300;

const execFileAsync = promisify(execFile);

type GenerateBgmRequest = {
  jobId: string;
  prompt?: string;
  regenerate?: boolean;
  regenerationId?: string;
};

type JobManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;
  totalDurationSeconds: number;
  [key: string]: unknown;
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

    const body = (await request.json()) as GenerateBgmRequest;

    if (
      !body.jobId ||
      !/^[0-9a-f-]{36}$/i.test(body.jobId)
    ) {
      return NextResponse.json(
        { error: "Valid jobId is required." },
        { status: 400 }
      );
    }

    const jobDirectory =
      getVideoJobDirectory(body.jobId);

    const manifestPath = path.join(
      jobDirectory,
      "manifest.json"
    );

    let manifest: JobManifest;
    try {
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as JobManifest;
    } catch {
      await restoreMediaJobFile(user.id, body.jobId, "manifest.json", manifestPath);
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as JobManifest;
    }

    if (
      manifest.jobId !== body.jobId ||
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
        .select(
          "id, status, source_video_title, recommended_angle, cluster_keywords"
        )
        .eq("id", manifest.projectId)
        .eq("user_id", user.id)
        .eq("status", "approved")
        .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: "Approved AI project not found." },
        { status: 404 }
      );
    }

    const regenerationId =
      body.regenerationId?.trim() ||
      crypto.randomUUID();

    let variationHash = 0;

    for (const character of regenerationId) {
      variationHash =
        (
          variationHash * 31 +
          character.charCodeAt(0)
        ) >>> 0;
    }

    const previousBgm =
      manifest.bgm &&
      typeof manifest.bgm === "object"
        ? manifest.bgm as {
            prompt?: string;
            generationId?: string;
          }
        : null;

    const bgmDirectory = path.join(
      jobDirectory,
      "bgm"
    );

    await mkdir(bgmDirectory, {
      recursive: true,
    });

    let bgmFileName = "background.wav";
    let bgmPath = path.join(bgmDirectory, bgmFileName);

    const topicParts = [
      project.source_video_title,
      project.recommended_angle,
      ...(Array.isArray(project.cluster_keywords)
        ? project.cluster_keywords.slice(0, 5)
        : []),
    ]
      .filter(
        (value): value is string =>
          typeof value === "string" &&
          value.trim().length > 0
      )
      .map((value) => value.trim());

    const topicContext =
      topicParts.join(", ").slice(0, 280) ||
      "modern technology documentary";

    const musicDirections = [
      {
        style:
          "modern cinematic documentary",
        instruments:
          "warm piano, restrained synth textures, soft pulse and subtle strings",
        energy:
          "steady build with an optimistic resolution",
      },
      {
        style:
          "minimal investigative documentary",
        instruments:
          "muted percussion, low ambient synth, delicate piano and organic texture",
        energy:
          "controlled tension followed by a clean release",
      },
      {
        style:
          "premium technology explainer",
        instruments:
          "clean electronic pulse, glassy keys, soft bass and light rhythmic accents",
        energy:
          "confident forward motion without overpowering narration",
      },
      {
        style:
          "human story documentary",
        instruments:
          "gentle acoustic textures, warm pads, understated piano and soft percussion",
        energy:
          "thoughtful emotional movement with a hopeful ending",
      },
      {
        style:
          "high-retention YouTube underscore",
        instruments:
          "subtle hybrid percussion, modern synth layers, short melodic motifs and warm bass",
        energy:
          "frequent but smooth evolution with no dramatic interruptions",
      },
    ];

    const selectedDirection =
      musicDirections[
        variationHash %
          musicDirections.length
      ];

    const dynamicPrompt =
      `Instrumental background music for a YouTube video about: ${topicContext}. ` +
      `Creative direction: ${selectedDirection.style}. ` +
      `Instrumentation: ${selectedDirection.instruments}. ` +
      `Energy arc: ${selectedDirection.energy}. ` +
      "Professional, atmospheric, evolving arrangement, clean narration-friendly mix, no vocals. " +
      (
        body.regenerate
          ? "Create a clearly different melody, rhythm, instrumentation balance and arrangement from the previous soundtrack."
          : ""
      );

    const prompt =
      body.prompt?.trim().slice(0, 500) ||
      dynamicPrompt.slice(0, 500);

    const negativePrompt =
      "vocals, singing, speech, dialogue, aggressive drums, harsh sounds, abrupt ending, silence";

    /*
     * Hosted ElevenLabs Music is the production path. The bundled
     * Stable Audio 3 build is MLX (Apple Silicon macOS only) and
     * does not exist on Vercel, so it runs only when explicitly
     * enabled on a developer machine; otherwise the caller gets a
     * structured unavailable error instead of a spawn failure.
     */
    const localStableAudioEnabled =
      isLocalStableAudioEnabled();

    let bgmProvider = "stable-audio-3-mlx";
    let bgmModel = "sm-music";
    let generatedWithElevenLabs = false;
    let elevenLabsFailure: string | null = null;

    try {
      const elevenLabs =
        await getOptionalElevenLabsRuntimeForUser(
          user.id
        );

      if (elevenLabs) {
        const music =
          await elevenLabs.generateMusic(
            prompt,
            30
          );

        const sourceMp3Path = path.join(
          bgmDirectory,
          "elevenlabs-source.mp3"
        );

        await writeFile(
          sourceMp3Path,
          music.audioBuffer
        );

        try {
          await execFileAsync(
            resolveFfmpegPath(),
            [
              "-y",
              "-i",
              sourceMp3Path,
              "-ac",
              "2",
              "-ar",
              "44100",
              "-c:a",
              "pcm_s16le",
              bgmPath,
            ],
            {
              timeout: 120_000,
              maxBuffer:
                10 * 1024 * 1024,
            }
          );
        } catch (error) {
          if (!isMissingBinaryError(error)) {
            throw error;
          }

          // No ffmpeg on this host (e.g. Vercel): keep the hosted
          // MP3 as-is. The manifest records the real file name and
          // the renderer resolves it from there.
          bgmFileName = "background.mp3";
          bgmPath = path.join(bgmDirectory, bgmFileName);
          await writeFile(bgmPath, music.audioBuffer);
        } finally {
          await unlink(
            sourceMp3Path
          ).catch(() => undefined);
        }

        bgmProvider = music.provider;
        bgmModel = music.model;
        generatedWithElevenLabs = true;
      }
    } catch (error) {
      elevenLabsFailure =
        error instanceof Error ? error.message : String(error);
      console.warn(
        "ElevenLabs music unavailable:",
        error
      );
    }

    if (!generatedWithElevenLabs && process.platform !== "darwin") {
      return NextResponse.json(
        {
          error:
            "Background music requires ElevenLabs connected and turned on (it is the only music provider in the cloud). Connect or turn on ElevenLabs in AI Providers and retry, or continue without music.",
          code: "CLOUD_MUSIC_PROVIDER_REQUIRED",
        },
        { status: 503 }
      );
    }

    if (!generatedWithElevenLabs) {
      if (!localStableAudioEnabled) {
        throw musicUnavailableError(
          elevenLabsFailure ??
            "no ElevenLabs connection is available for this account."
        );
      }

      const sa3Directory = path.join(
        process.cwd(),
        "tools",
        "stable-audio-3",
        "optimized",
        "mlx"
      );

      const sa3Path = path.join(
        sa3Directory,
        "sa3"
      );

      try {
        await execFileAsync(
          sa3Path,
          [
            "--prompt",
            prompt,
            "--negative-prompt",
            negativePrompt,
            "--cfg",
            "3.0",
            "--dit",
            "sm-music",
            "--decoder",
            "same-s",
            "--seconds",
            "30",
            "--out",
            bgmPath,
          ],
          {
            cwd: sa3Directory,
            timeout: 240_000,
            maxBuffer:
              10 * 1024 * 1024,
          }
        );
      } catch (error) {
        throw musicUnavailableError(
          isMissingBinaryError(error)
            ? "the local Stable Audio (MLX) tool was not found on this machine."
            : error instanceof Error
              ? error.message
              : "local Stable Audio generation failed."
        );
      }
    }

    const updatedManifest = {
      ...manifest,

      bgm: {
        enabled: true,
        provider: bgmProvider,
        model: bgmModel,
        fileName: bgmFileName,
        relativePath: `bgm/${bgmFileName}`,
        durationSeconds: 30,
        prompt,
        negativePrompt,
        cfg: generatedWithElevenLabs ? undefined : 3,
        generatedAt: new Date().toISOString(),
        generationId:
          regenerationId,
        regenerated:
          body.regenerate === true,
        previousGenerationId:
          previousBgm?.generationId ??
          null,
      },
    };

    await writeFile(
      manifestPath,
      JSON.stringify(updatedManifest, null, 2),
      "utf8"
    );

    await persistMediaJobFile(
      user.id,
      body.jobId,
      "bgm/background.wav",
      await readFile(bgmPath),
    );
    await persistMediaJobFile(
      user.id,
      body.jobId,
      "manifest.json",
      await readFile(manifestPath),
    );

    const bgmResult = {
      jobId: body.jobId,
      status: "bgm-ready",
      bgm: updatedManifest.bgm,
    };

    const { error: persistenceError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          music_settings: {
            mode: "ai",
            provider: bgmProvider,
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
        "AI music persistence error:",
        persistenceError
      );

      return NextResponse.json(
        {
          error:
            "AI music generated but project state could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(bgmResult);
  } catch (error) {
    console.error(
      "Brahma BGM generation error:",
      error
    );

    if (error instanceof AudioProviderUnavailableError) {
      return NextResponse.json(audioErrorBody(error), {
        status: error.status,
      });
    }

    const message =
      error instanceof Error
        ? error.message
        : "Unknown BGM generation error.";

    return NextResponse.json(
      {
        error: `BGM generation failed: ${message}`,
      },
      { status: 500 }
    );
  }
}
