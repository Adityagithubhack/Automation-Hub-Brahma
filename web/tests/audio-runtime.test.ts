import assert from "node:assert/strict";
import test from "node:test";

import {
  AudioProviderUnavailableError,
  audioErrorBody,
  chunkTtsText,
  estimateMp3DurationSeconds,
  estimateWavDurationSeconds,
  isLocalEdgeTtsEnabled,
  isLocalStableAudioEnabled,
  musicUnavailableError,
  resolveEdgeTtsPath,
  resolveFfmpegPath,
  resolveFfprobePath,
  ttsProviderOrder,
  ttsUnavailableError,
} from "../src/lib/audio/runtime.ts";

test("binary paths come from env or PATH, never a hardcoded location", () => {
  assert.equal(resolveFfmpegPath({}), "ffmpeg");
  assert.equal(resolveFfprobePath({}), "ffprobe");
  assert.equal(resolveEdgeTtsPath({}), "edge-tts");

  assert.equal(
    resolveFfmpegPath({ FFMPEG_PATH: "/srv/bin/ffmpeg" }),
    "/srv/bin/ffmpeg"
  );
  assert.equal(
    resolveFfmpegPath({ BRAHMA_FFMPEG_PATH: "/srv/bin/ffmpeg" }),
    "/srv/bin/ffmpeg"
  );
  // FFMPEG_PATH wins over the legacy BRAHMA_ alias.
  assert.equal(
    resolveFfmpegPath({
      FFMPEG_PATH: "/a/ffmpeg",
      BRAHMA_FFMPEG_PATH: "/b/ffmpeg",
    }),
    "/a/ffmpeg"
  );
  assert.equal(
    resolveFfprobePath({ FFPROBE_PATH: "  /srv/bin/ffprobe  " }),
    "/srv/bin/ffprobe"
  );
  assert.equal(
    resolveEdgeTtsPath({ BRAHMA_EDGE_TTS_PATH: "/venv/bin/edge-tts" }),
    "/venv/bin/edge-tts"
  );
});

test("local edge-tts needs explicit opt-in and never runs on Vercel", () => {
  assert.equal(isLocalEdgeTtsEnabled({}), false);
  // A configured path alone does not enable it.
  assert.equal(
    isLocalEdgeTtsEnabled({ BRAHMA_EDGE_TTS_PATH: "/venv/bin/edge-tts" }),
    false
  );
  assert.equal(
    isLocalEdgeTtsEnabled({ BRAHMA_ENABLE_LOCAL_EDGE_TTS: "1" }),
    true
  );
  assert.equal(
    isLocalEdgeTtsEnabled({
      BRAHMA_ENABLE_LOCAL_EDGE_TTS: "true",
      VERCEL: "1",
    }),
    false
  );
  assert.equal(
    isLocalEdgeTtsEnabled({
      BRAHMA_ENABLE_LOCAL_EDGE_TTS: "1",
      VERCEL_ENV: "production",
    }),
    false
  );
});

test("local Stable Audio needs opt-in plus Apple Silicon macOS", () => {
  const env = { BRAHMA_ENABLE_LOCAL_STABLE_AUDIO: "1" };
  assert.equal(
    isLocalStableAudioEnabled(env, "darwin", "arm64"),
    true
  );
  assert.equal(
    isLocalStableAudioEnabled(env, "darwin", "x64"),
    false
  );
  assert.equal(
    isLocalStableAudioEnabled(env, "linux", "arm64"),
    false
  );
  assert.equal(isLocalStableAudioEnabled({}, "darwin", "arm64"), false);
  assert.equal(
    isLocalStableAudioEnabled(
      { ...env, VERCEL: "1" },
      "darwin",
      "arm64"
    ),
    false
  );
});

test("TTS provider order is hosted-only in production", () => {
  assert.deepEqual(
    ttsProviderOrder({
      hasElevenLabs: true,
      hasOpenAi: true,
      localEdgeTtsEnabled: false,
    }),
    ["elevenlabs", "openai"]
  );
  assert.deepEqual(
    ttsProviderOrder({
      hasElevenLabs: false,
      hasOpenAi: true,
      localEdgeTtsEnabled: false,
    }),
    ["openai"]
  );
  assert.deepEqual(
    ttsProviderOrder({
      hasElevenLabs: false,
      hasOpenAi: false,
      localEdgeTtsEnabled: false,
    }),
    []
  );
  // Local opt-in keeps the historical edge-first order with the
  // hosted providers as fallback.
  assert.deepEqual(
    ttsProviderOrder({
      hasElevenLabs: true,
      hasOpenAi: false,
      localEdgeTtsEnabled: true,
    }),
    ["edge-tts", "elevenlabs"]
  );
});

test("unavailable providers produce structured 503 errors", () => {
  const tts = ttsUnavailableError();
  assert.ok(tts instanceof AudioProviderUnavailableError);
  assert.equal(tts.status, 503);
  assert.equal(tts.code, "TTS_PROVIDER_UNAVAILABLE");
  const body = audioErrorBody(tts);
  assert.equal(body.code, "TTS_PROVIDER_UNAVAILABLE");
  assert.match(body.error, /ElevenLabs or OpenAI/);
  assert.match(body.hint ?? "", /BRAHMA_ENABLE_LOCAL_EDGE_TTS/);

  const music = musicUnavailableError();
  assert.equal(music.status, 503);
  assert.equal(music.code, "MUSIC_PROVIDER_UNAVAILABLE");
  assert.match(music.message, /upload your own music/);
});

function mp3Frame(): Buffer {
  // MPEG-1 Layer III, 128 kbps, 44.1 kHz, no padding:
  // frame length = floor(144 * 128000 / 44100) = 417 bytes.
  const frame = Buffer.alloc(417);
  frame[0] = 0xff;
  frame[1] = 0xfb;
  frame[2] = 0x90;
  frame[3] = 0x00;
  return frame;
}

test("MP3 duration is measured from frames without ffprobe", () => {
  const audio = Buffer.concat(
    Array.from({ length: 100 }, () => mp3Frame())
  );
  // 100 frames * 1152 samples / 44100 Hz = 2.612s
  assert.equal(estimateMp3DurationSeconds(audio), 2.612);

  // ID3v2 tags are skipped.
  const tag = Buffer.alloc(10 + 20);
  tag.write("ID3", 0, "ascii");
  tag[9] = 20; // syncsafe size
  assert.equal(
    estimateMp3DurationSeconds(Buffer.concat([tag, audio])),
    2.612
  );

  assert.equal(
    estimateMp3DurationSeconds(Buffer.from("not audio at all")),
    null
  );
});

test("WAV duration is measured from chunks without ffprobe", () => {
  const byteRate = 44100 * 2 * 2;
  const dataBytes = byteRate; // exactly one second
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write("RIFF", 0, "ascii");
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write("WAVE", 8, "ascii");
  wav.write("fmt ", 12, "ascii");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(2, 22); // channels
  wav.writeUInt32LE(44100, 24);
  wav.writeUInt32LE(byteRate, 28);
  wav.write("data", 36, "ascii");
  wav.writeUInt32LE(dataBytes, 40);

  assert.equal(estimateWavDurationSeconds(wav), 1);
  assert.equal(
    estimateWavDurationSeconds(Buffer.from("not audio at all")),
    null
  );
});

test("chunkTtsText splits long narration under the provider cap", () => {
  assert.deepEqual(chunkTtsText("  hello world  "), ["hello world"]);
  assert.deepEqual(chunkTtsText("   "), []);

  const long = Array.from(
    { length: 80 },
    (_, i) => `Sentence number ${i} explains the topic in some detail.`
  ).join(" ");
  const chunks = chunkTtsText(long, 500);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 500, `chunk too long: ${chunk.length}`);
  }
  assert.equal(chunks.join(" "), long);
});
