import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDurationDiagnostics,
  buildQueuedVoiceoverManifest,
  buildVoiceoverQueuePayload,
  estimateNarrationDurationSeconds,
} from "../src/lib/audio/voiceover-queue.ts";

test("duration estimate uses ~150 wpm adjusted by rate, min 1s", () => {
  const words150 = Array.from({ length: 150 }, () => "word").join(" ");
  assert.equal(estimateNarrationDurationSeconds(words150, 0), 60);
  // -50% rate halves the pace, so the same text takes twice as long.
  assert.equal(estimateNarrationDurationSeconds(words150, -50), 120);
  // +50% rate: 225 wpm => 40s.
  assert.equal(estimateNarrationDurationSeconds(words150, 50), 40);
  assert.equal(estimateNarrationDurationSeconds("Hello.", 0), 1);
  assert.equal(estimateNarrationDurationSeconds("", 0), 1);
});

test("queue payload carries the voiceover kind the worker branches on", () => {
  assert.deepEqual(
    buildVoiceoverQueuePayload({
      voice: "en-IN-NeerjaNeural",
      rate: -5,
      pitch: -3,
      targetVideoMinutes: 10,
    }),
    {
      kind: "voiceover",
      voice: "en-IN-NeerjaNeural",
      rate: -5,
      pitch: -3,
      targetVideoMinutes: 10,
    }
  );
});

test("queued manifest mirrors the normal manifest with estimates", () => {
  const manifest = buildQueuedVoiceoverManifest({
    jobId: "job-1",
    userId: "user-1",
    projectId: "project-1",
    scenes: [
      {
        sceneNumber: 1,
        narration: Array.from({ length: 75 }, () => "word").join(" "),
        visualQuery: "city skyline",
        caption: "Intro",
      },
      { sceneNumber: 2, narration: "Short line." },
    ],
    voice: "en-US-AndrewNeural",
    rate: 0,
    pitch: -3,
    targetVideoMinutes: 1,
    previousScenes: [
      {
        sceneNumber: 1,
        visualAsset: { relativePath: "visuals/scene-001.jpg" },
      },
    ],
    queuedAt: "2026-12-27T10:00:00.000Z",
  });

  assert.equal(manifest.status, "voiceover-queued");
  assert.deepEqual(manifest.voice.providers, ["edge-tts-free"]);
  assert.equal(manifest.scenes[0].fileName, "scene-001.mp3");
  assert.equal(manifest.scenes[0].durationSeconds, 30);
  assert.equal(manifest.scenes[1].fileName, "scene-002.mp3");
  assert.equal(manifest.scenes[1].durationSeconds, 1);
  assert.equal(manifest.totalDurationSeconds, 31);
  assert.deepEqual(manifest.scenes[0].visualAsset, {
    relativePath: "visuals/scene-001.jpg",
  });
  assert.equal(manifest.durationDiagnostics.targetDurationSeconds, 60);
  assert.equal(manifest.durationDiagnostics.totalNarrationWords, 77);
  assert.equal(manifest.createdAt, "2026-12-27T10:00:00.000Z");
});

test("diagnostics match the synchronous voiceover shape", () => {
  const { totalDurationSeconds, durationDiagnostics } =
    buildDurationDiagnostics({
      scenes: [
        {
          narration: Array.from({ length: 150 }, () => "word").join(" "),
          durationSeconds: 60,
        },
      ],
      targetVideoMinutes: 1,
    });

  assert.equal(totalDurationSeconds, 60);
  assert.deepEqual(durationDiagnostics, {
    targetVideoMinutes: 1,
    targetDurationSeconds: 60,
    actualDurationSeconds: 60,
    durationDifferenceSeconds: 0,
    durationDifferencePercent: 0,
    durationTargetMet: true,
    totalNarrationWords: 150,
    effectiveWpm: 150,
  });
});
