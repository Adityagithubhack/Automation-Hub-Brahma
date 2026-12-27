/**
 * Shared audio runtime helpers.
 *
 * Brahma deploys to Vercel, where there is no Python, no edge-tts
 * binary, no Apple Silicon / MLX, and no Homebrew FFmpeg. Hosted
 * provider APIs (ElevenLabs, OpenAI) are therefore the production
 * path. The local tools remain available only as explicit opt-in
 * fallbacks for a developer machine:
 *
 *   BRAHMA_ENABLE_LOCAL_EDGE_TTS=1       (never honoured on Vercel)
 *   BRAHMA_ENABLE_LOCAL_STABLE_AUDIO=1   (Apple Silicon macOS only,
 *                                         never honoured on Vercel)
 *
 * Binary locations come from the environment or PATH lookup, never
 * from a hardcoded machine-specific path:
 *
 *   FFMPEG_PATH / BRAHMA_FFMPEG_PATH     (default: "ffmpeg")
 *   FFPROBE_PATH / BRAHMA_FFPROBE_PATH   (default: "ffprobe")
 *   EDGE_TTS_PATH / BRAHMA_EDGE_TTS_PATH (default: "edge-tts")
 */

export type AudioEnv = Record<string, string | undefined>;

export type TtsProviderId = "elevenlabs" | "openai" | "edge-tts";

export class AudioProviderUnavailableError extends Error {
  code: string;
  status: number;
  hint: string | null;

  constructor(
    code: string,
    message: string,
    options?: { status?: number; hint?: string }
  ) {
    super(message);
    this.name = "AudioProviderUnavailableError";
    this.code = code;
    this.status = options?.status ?? 503;
    this.hint = options?.hint ?? null;
  }
}

/**
 * Structured error body for API routes. `error` stays a plain string
 * so the existing UI keeps working; `code`/`hint` let clients and
 * logs distinguish "no provider configured" from a generation fault.
 */
export function audioErrorBody(error: AudioProviderUnavailableError) {
  return {
    error: error.message,
    code: error.code,
    ...(error.hint ? { hint: error.hint } : {}),
  };
}

function isTruthy(value: string | undefined) {
  return /^(1|true|yes)$/i.test(value?.trim() ?? "");
}

export function isVercelEnv(env: AudioEnv = process.env) {
  return Boolean(env.VERCEL?.trim() || env.VERCEL_ENV?.trim());
}

function resolveBinaryPath(
  env: AudioEnv,
  names: string[],
  fallback: string
) {
  for (const name of names) {
    const value = env[name]?.trim();
    if (value) {
      return value;
    }
  }
  return fallback;
}

export function resolveFfmpegPath(env: AudioEnv = process.env) {
  return resolveBinaryPath(
    env,
    ["FFMPEG_PATH", "BRAHMA_FFMPEG_PATH"],
    "ffmpeg"
  );
}

export function resolveFfprobePath(env: AudioEnv = process.env) {
  return resolveBinaryPath(
    env,
    ["FFPROBE_PATH", "BRAHMA_FFPROBE_PATH"],
    "ffprobe"
  );
}

export function resolveEdgeTtsPath(env: AudioEnv = process.env) {
  return resolveBinaryPath(
    env,
    ["EDGE_TTS_PATH", "BRAHMA_EDGE_TTS_PATH"],
    "edge-tts"
  );
}

/**
 * edge-tts is a Python CLI; it does not exist on Vercel. It may run
 * only when a developer explicitly opts in on their own machine.
 * Setting a path alone is not enough, and Vercel always wins.
 */
export function isLocalEdgeTtsEnabled(env: AudioEnv = process.env) {
  return (
    isTruthy(env.BRAHMA_ENABLE_LOCAL_EDGE_TTS) && !isVercelEnv(env)
  );
}

/**
 * The bundled Stable Audio 3 fallback is an MLX build: Apple Silicon
 * macOS only. Same opt-in rule as edge-tts, plus platform/arch.
 */
export function isLocalStableAudioEnabled(
  env: AudioEnv = process.env,
  platform: string = process.platform,
  arch: string = process.arch
) {
  return (
    isTruthy(env.BRAHMA_ENABLE_LOCAL_STABLE_AUDIO) &&
    !isVercelEnv(env) &&
    platform === "darwin" &&
    arch === "arm64"
  );
}

/**
 * Provider order for speech. Hosted APIs are the deployable path.
 * When local edge-tts is explicitly enabled it keeps its historical
 * first place (free, and the voice names in the UI are Edge voices),
 * with the hosted providers as fallback. Without it — production —
 * only hosted providers are tried, ElevenLabs before OpenAI.
 */
export function ttsProviderOrder(options: {
  hasElevenLabs: boolean;
  hasOpenAi: boolean;
  localEdgeTtsEnabled: boolean;
}): TtsProviderId[] {
  const hosted: TtsProviderId[] = [
    ...(options.hasElevenLabs ? ["elevenlabs" as const] : []),
    ...(options.hasOpenAi ? ["openai" as const] : []),
  ];

  return options.localEdgeTtsEnabled
    ? ["edge-tts", ...hosted]
    : hosted;
}

export function ttsUnavailableError() {
  return new AudioProviderUnavailableError(
    "TTS_PROVIDER_UNAVAILABLE",
    "No text-to-speech provider is available. Connect ElevenLabs or OpenAI in AI Providers to generate voiceovers.",
    {
      hint: "edge-tts is a local-only fallback: set BRAHMA_ENABLE_LOCAL_EDGE_TTS=1 on a developer machine with edge-tts installed. It is never available on Vercel.",
    }
  );
}

export function musicUnavailableError(detail?: string) {
  return new AudioProviderUnavailableError(
    "MUSIC_PROVIDER_UNAVAILABLE",
    detail
      ? `Background music generation is unavailable: ${detail}`
      : "Background music ke liye ElevenLabs (free) AI Providers me connect karo, ya apna music upload karo. Bina music ke video bhi banega — No Music choose karke aage badho.",
    {
      hint: "The local Stable Audio (MLX) fallback only runs on Apple Silicon macOS with BRAHMA_ENABLE_LOCAL_STABLE_AUDIO=1. It is never available on Vercel.",
    }
  );
}

export function audioToolUnavailableError(tool: "ffmpeg" | "ffprobe") {
  return new AudioProviderUnavailableError(
    "AUDIO_TOOL_UNAVAILABLE",
    `${tool} is not available on this server, so this audio step cannot run here.`,
    {
      hint: `Install ${tool} on the worker or set ${tool.toUpperCase()}_PATH to its location.`,
    }
  );
}

export function isMissingBinaryError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

/* ------------------------------------------------------------------ */
/* Duration probing without ffprobe                                    */
/*                                                                     */
/* ffprobe is not present on Vercel either. Voiceover/BGM audio is    */
/* MP3 (hosted TTS/music) or WAV (uploads/local), both of which carry */
/* enough header/frame information to measure duration in-process.    */
/* ------------------------------------------------------------------ */

const MP3_BITRATES_V1_L3 = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
];
const MP3_BITRATES_V2_L3 = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160,
];
const MP3_SAMPLE_RATES: Record<number, number[]> = {
  0b00: [11025, 12000, 8000], // MPEG 2.5
  0b10: [22050, 24000, 16000], // MPEG 2
  0b11: [44100, 48000, 32000], // MPEG 1
};

/**
 * Estimate MP3 duration by walking MPEG audio frames. Returns null
 * when no valid frames are found. Accurate for the constant/near-CBR
 * streams TTS providers return; frame-count based, so VBR is fine too.
 */
export function estimateMp3DurationSeconds(
  buffer: Buffer
): number | null {
  let offset = 0;

  // Skip an ID3v2 tag if present.
  if (
    buffer.length > 10 &&
    buffer[0] === 0x49 && // I
    buffer[1] === 0x44 && // D
    buffer[2] === 0x33 // 3
  ) {
    const tagSize =
      ((buffer[6] & 0x7f) << 21) |
      ((buffer[7] & 0x7f) << 14) |
      ((buffer[8] & 0x7f) << 7) |
      (buffer[9] & 0x7f);
    offset = 10 + tagSize;
  }

  let totalSamples = 0;
  let sampleRate = 0;
  let frames = 0;

  while (offset + 4 <= buffer.length) {
    const header = buffer.readUInt32BE(offset);

    const isSync = (header >>> 21) === 0x7ff;
    const versionBits = (header >>> 19) & 0b11;
    const layerBits = (header >>> 17) & 0b11;
    const bitrateIndex = (header >>> 12) & 0b1111;
    const sampleRateIndex = (header >>> 10) & 0b11;
    const padding = (header >>> 9) & 0b1;

    if (
      !isSync ||
      versionBits === 0b01 || // reserved
      layerBits !== 0b01 || // only Layer III
      bitrateIndex === 0 ||
      bitrateIndex === 0b1111 ||
      sampleRateIndex === 0b11
    ) {
      offset += 1;
      continue;
    }

    const isMpeg1 = versionBits === 0b11;
    const bitrateKbps = isMpeg1
      ? MP3_BITRATES_V1_L3[bitrateIndex]
      : MP3_BITRATES_V2_L3[bitrateIndex];
    const rate = MP3_SAMPLE_RATES[versionBits][sampleRateIndex];
    const samplesPerFrame = isMpeg1 ? 1152 : 576;
    const frameLength = Math.floor(
      ((isMpeg1 ? 144 : 72) * bitrateKbps * 1000) / rate
    ) + padding;

    if (frameLength < 4) {
      offset += 1;
      continue;
    }

    // Require the next frame to sync too (when there is room for one)
    // so random 0xFFEx bytes inside a frame are not counted.
    const nextOffset = offset + frameLength;
    if (
      frames === 0 &&
      nextOffset + 2 <= buffer.length &&
      !(
        buffer[nextOffset] === 0xff &&
        (buffer[nextOffset + 1] & 0xe0) === 0xe0
      )
    ) {
      offset += 1;
      continue;
    }

    sampleRate = rate;
    totalSamples += samplesPerFrame;
    frames += 1;
    offset = nextOffset;
  }

  if (frames === 0 || sampleRate === 0) {
    return null;
  }

  return Number((totalSamples / sampleRate).toFixed(3));
}

/**
 * Estimate WAV duration from the fmt/data chunks. Returns null for
 * non-WAV input or missing chunks.
 */
export function estimateWavDurationSeconds(
  buffer: Buffer
): number | null {
  if (
    buffer.length < 44 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }

  let byteRate = 0;
  let dataBytes: number | null = null;
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);

    if (chunkId === "fmt " && offset + 8 + 16 <= buffer.length) {
      byteRate = buffer.readUInt32LE(offset + 8 + 8);
    } else if (chunkId === "data") {
      // Some writers leave 0xFFFFFFFF here; fall back to file size.
      dataBytes =
        chunkSize === 0xffffffff
          ? buffer.length - (offset + 8)
          : Math.min(chunkSize, buffer.length - (offset + 8));
      break;
    }

    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (!byteRate || dataBytes === null) {
    return null;
  }

  return Number((dataBytes / byteRate).toFixed(3));
}

export function estimateAudioDurationSeconds(
  buffer: Buffer
): number | null {
  return (
    estimateMp3DurationSeconds(buffer) ??
    estimateWavDurationSeconds(buffer)
  );
}

// The speech endpoint caps input length; split long scenes on
// sentence boundaries and concatenate the MP3 parts.
export function chunkTtsText(text: string, maxLength = 3000) {
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) {
    return trimmed ? [trimmed] : [];
  }

  const sentences =
    trimmed.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [trimmed];
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (
      current &&
      current.length + sentence.length > maxLength
    ) {
      chunks.push(current.trim());
      current = "";
    }
    // A single sentence longer than the cap is hard-split.
    let rest = sentence;
    while (rest.length > maxLength) {
      chunks.push(rest.slice(0, maxLength).trim());
      rest = rest.slice(maxLength);
    }
    current += rest;
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks.filter(Boolean);
}

