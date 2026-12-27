/**
 * Free voiceover queue helpers.
 *
 * When no hosted TTS provider (ElevenLabs/OpenAI) is connected and
 * local edge-tts is not enabled (production on Vercel), the
 * generate-voiceover route queues the job on the existing durable
 * render queue (youtube_ai_render_jobs) instead of failing. The
 * GitHub Actions worker claims it, runs edge-tts for free, uploads
 * the scene audio + an updated manifest, and writes the final
 * voiceover_result back to the project.
 *
 * This module is pure (no I/O) so it can be unit-tested with the
 * node test runner. The worker script duplicates the small
 * diagnostics formula because it cannot import TypeScript.
 */

export const FREE_VOICEOVER_PROVIDER = "edge-tts-free";

/** Average narration pace used only for queued estimates. */
export const ESTIMATED_NARRATION_WPM = 150;

export type QueuedVoiceoverSceneInput = {
  sceneNumber: number;
  narration: string;
  visualQuery?: string;
  visualPrompt?: string;
  caption?: string;
  transition?: string;
};

export type PreviousManifestScene = {
  sceneNumber: number;
  visualAsset?: Record<string, unknown>;
  originalVisualAsset?: Record<string, unknown>;
  originalVisualBackupRelativePath?: string;
};

export function countNarrationWords(narration: string) {
  return narration.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Estimate spoken duration from word count at ~150 wpm, adjusted by
 * the edge-tts rate percent (rate -5 => 5% slower). Minimum 1s so
 * queued manifests always satisfy the worker's duration checks.
 * The worker replaces these with ffprobe-measured durations.
 */
export function estimateNarrationDurationSeconds(
  narration: string,
  rate: number
) {
  const clampedRate = Math.max(
    -50,
    Math.min(50, Number.isFinite(rate) ? rate : 0)
  );
  const wordsPerMinute =
    ESTIMATED_NARRATION_WPM * (1 + clampedRate / 100);
  const words = countNarrationWords(narration);
  const seconds = (words / wordsPerMinute) * 60;
  return Math.max(1, Number(seconds.toFixed(3)));
}

export function buildDurationDiagnostics(options: {
  scenes: Array<{ narration: string; durationSeconds: number }>;
  targetVideoMinutes: number;
}) {
  const targetDurationSeconds = Math.round(
    options.targetVideoMinutes * 60
  );
  const totalDurationSeconds = Number(
    options.scenes
      .reduce((sum, scene) => sum + scene.durationSeconds, 0)
      .toFixed(3)
  );
  const totalNarrationWords = options.scenes.reduce(
    (sum, scene) => sum + countNarrationWords(scene.narration),
    0
  );
  const durationDifferenceSeconds = Number(
    (totalDurationSeconds - targetDurationSeconds).toFixed(3)
  );
  const durationDifferencePercent =
    targetDurationSeconds > 0
      ? Number(
          (
            (durationDifferenceSeconds / targetDurationSeconds) *
            100
          ).toFixed(2)
        )
      : 0;
  const effectiveWpm =
    totalDurationSeconds > 0
      ? Number(
          (
            totalNarrationWords /
            (totalDurationSeconds / 60)
          ).toFixed(1)
        )
      : 0;

  return {
    totalDurationSeconds,
    durationDiagnostics: {
      targetVideoMinutes: options.targetVideoMinutes,
      targetDurationSeconds,
      actualDurationSeconds: totalDurationSeconds,
      durationDifferenceSeconds,
      durationDifferencePercent,
      durationTargetMet:
        Math.abs(durationDifferencePercent) <= 5,
      totalNarrationWords,
      effectiveWpm,
    },
  };
}

/** Queue payload the worker branches on (payload.kind). */
export function buildVoiceoverQueuePayload(options: {
  voice: string;
  rate: number;
  pitch: number;
  targetVideoMinutes: number;
}) {
  return {
    kind: "voiceover" as const,
    voice: options.voice,
    rate: options.rate,
    pitch: options.pitch,
    targetVideoMinutes: options.targetVideoMinutes,
  };
}

/**
 * Manifest persisted before queueing. Same shape as the normal
 * voiceover manifest, except status is "voiceover-queued" and scene
 * durations are estimates the worker later replaces with measured
 * values. Visual assets from an existing job are preserved, matching
 * the synchronous regeneration path.
 */
export function buildQueuedVoiceoverManifest(options: {
  jobId: string;
  userId: string;
  projectId: string;
  scenes: QueuedVoiceoverSceneInput[];
  voice: string;
  rate: number;
  pitch: number;
  targetVideoMinutes: number;
  previousScenes?: PreviousManifestScene[];
  createdAt?: string;
  queuedAt?: string;
}) {
  const previousByNumber = new Map(
    (options.previousScenes ?? []).map((scene) => [
      scene.sceneNumber,
      scene,
    ])
  );

  const manifestScenes = options.scenes.map((scene) => {
    const previous = previousByNumber.get(scene.sceneNumber);
    return {
      sceneNumber: scene.sceneNumber,
      fileName: `scene-${String(scene.sceneNumber).padStart(3, "0")}.mp3`,
      durationSeconds: estimateNarrationDurationSeconds(
        scene.narration,
        options.rate
      ),
      narration: scene.narration.trim(),
      visualQuery: scene.visualQuery?.trim() || "",
      visualPrompt: scene.visualPrompt?.trim() || "",
      caption: scene.caption?.trim() || "",
      transition: scene.transition?.trim() || "cut",
      voiceProvider: "edge-tts",
      providerVoiceName: options.voice,
      providerVoiceId: null,
      providerModel: "edge-tts",
      ...(previous?.visualAsset
        ? { visualAsset: previous.visualAsset }
        : {}),
      ...(previous?.originalVisualAsset
        ? { originalVisualAsset: previous.originalVisualAsset }
        : {}),
      ...(previous?.originalVisualBackupRelativePath
        ? {
            originalVisualBackupRelativePath:
              previous.originalVisualBackupRelativePath,
          }
        : {}),
    };
  });

  const { totalDurationSeconds, durationDiagnostics } =
    buildDurationDiagnostics({
      scenes: manifestScenes,
      targetVideoMinutes: options.targetVideoMinutes,
    });

  const queuedAt = options.queuedAt ?? new Date().toISOString();

  return {
    jobId: options.jobId,
    userId: options.userId,
    projectId: options.projectId,
    status: "voiceover-queued",
    voice: {
      name: options.voice,
      rate: options.rate,
      pitch: options.pitch,
      providers: [FREE_VOICEOVER_PROVIDER],
    },
    audioDirectory: "audio",
    totalDurationSeconds,
    durationDiagnostics,
    scenes: manifestScenes,
    createdAt: options.createdAt ?? queuedAt,
    queuedAt,
    ...(options.createdAt
      ? { regeneratedAt: queuedAt }
      : {}),
  };
}
