import {
  decryptProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";

export class ElevenLabsRuntimeError
  extends Error {
  code: string;
  status: number;

  constructor(
    code: string,
    message: string,
    status = 500
  ) {
    super(message);
    this.name =
      "ElevenLabsRuntimeError";
    this.code = code;
    this.status = status;
  }
}

type ElevenLabsCredentialRow = {
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  status: string;
  is_enabled: boolean;
  consecutive_failures: number;
};

type ElevenLabsVoice = {
  voice_id: string;
  name: string;
  category?: string;
  labels?: {
    gender?: string;
    accent?: string;
    language?: string;
    [key: string]:
      string | undefined;
  };
};

type ElevenLabsVoicesResponse = {
  voices?: ElevenLabsVoice[];
};

const FEMALE_EDGE_VOICES =
  /Emma|Aria|Sonia|Neerja|Swara|Ana/i;

export async function getOptionalElevenLabsRuntimeForUser(
  userId: string
) {
  const supabase =
    await createClient();

  const {
    data: credential,
    error,
  } = await supabase
    .from(
      "ai_provider_credentials"
    )
    .select(`
      encrypted_secret,
      encryption_iv,
      encryption_tag,
      status,
      is_enabled,
      consecutive_failures
    `)
    .eq(
      "user_id",
      userId
    )
    .eq(
      "provider",
      "elevenlabs"
    )
    .maybeSingle();

  if (error) {
    throw new ElevenLabsRuntimeError(
      "ELEVENLABS_LOOKUP_FAILED",
      "Failed to load ElevenLabs connection.",
      500
    );
  }

  const row =
    credential as
      ElevenLabsCredentialRow | null;

  /*
   * ElevenLabs is optional. A missing connection means Brahma
   * falls back to the next provider (OpenAI TTS, or local
   * edge-tts when explicitly enabled on a developer machine).
   */
  if (
    !row ||
    row.status !== "connected" ||
    row.is_enabled === false
  ) {
    return null;
  }

  const connectedRow = row;

  let apiKey: string;

  try {
    apiKey =
      decryptProviderSecret({
        encryptedSecret:
          row.encrypted_secret,
        encryptionIv:
          row.encryption_iv,
        encryptionTag:
          row.encryption_tag,
      }).trim();
  } catch {
    throw new ElevenLabsRuntimeError(
      "ELEVENLABS_DECRYPT_FAILED",
      "ElevenLabs credential could not be loaded.",
      500
    );
  }

  if (!apiKey) {
    return null;
  }

  async function markInvalid() {
    const {
      error: updateError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        status: "invalid",
        updated_at:
          new Date().toISOString(),
      })
      .eq(
        "user_id",
        userId
      )
      .eq(
        "provider",
        "elevenlabs"
      );

    if (updateError) {
      console.error(
        "Failed to mark ElevenLabs key invalid:",
        updateError
      );
    }
  }

  async function recordFailure(
    errorCode: string
  ) {
    const now =
      new Date().toISOString();

    await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        last_error_code:
          errorCode,
        last_error_at: now,
        consecutive_failures:
          (connectedRow.consecutive_failures ?? 0) + 1,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq(
        "provider",
        "elevenlabs"
      );
  }

  async function recordSuccess() {
    const now =
      new Date().toISOString();

    await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        last_used_at: now,
        last_error_code: null,
        last_error_at: null,
        consecutive_failures: 0,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq(
        "provider",
        "elevenlabs"
      );
  }

  let cachedVoices:
    ElevenLabsVoice[] | null =
    null;

  async function loadVoices() {
    if (cachedVoices) {
      return cachedVoices;
    }

    const response = await fetch(
      "https://api.elevenlabs.io/v1/voices",
      {
        method: "GET",
        headers: {
          "xi-api-key": apiKey,
          Accept: "application/json",
        },
        cache: "no-store",
      }
    );

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      await markInvalid();

      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_INVALID",
        "ElevenLabs rejected the connected API key.",
        401
      );
    }

    if (!response.ok) {
      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_VOICES_FAILED",
        `ElevenLabs voice list failed (${response.status}).`,
        response.status
      );
    }

    const data =
      (await response.json()) as
        ElevenLabsVoicesResponse;

    cachedVoices =
      Array.isArray(data.voices)
        ? data.voices.filter(
            (voice) =>
              Boolean(
                voice.voice_id &&
                  voice.name
              )
          )
        : [];

    if (
      cachedVoices.length === 0
    ) {
      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_NO_VOICES",
        "No ElevenLabs voices are available for this account.",
        409
      );
    }

    return cachedVoices;
  }

  async function chooseVoice(
    edgeVoice: string
  ) {
    const voices =
      await loadVoices();

    const preferredGender =
      FEMALE_EDGE_VOICES.test(
        edgeVoice
      )
        ? "female"
        : "male";

    const matchingVoice =
      voices.find(
        (voice) =>
          voice.labels?.gender
            ?.toLowerCase() ===
            preferredGender &&
          (
            !voice.labels
              ?.language ||
            voice.labels.language
              .toLowerCase()
              .startsWith("en")
          )
      ) ??
      voices.find(
        (voice) =>
          voice.labels?.gender
            ?.toLowerCase() ===
          preferredGender
      ) ??
      voices[0];

    return matchingVoice;
  }

  async function generateSpeech(
    text: string,
    edgeVoice: string
  ) {
    const selectedVoice =
      await chooseVoice(edgeVoice);

    const model =
      "eleven_multilingual_v2";

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
        selectedVoice.voice_id
      )}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          Accept: "audio/mpeg",
          "Content-Type":
            "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: model,
          voice_settings: {
            stability: 0.5,
            similarity_boost:
              0.75,
            style: 0,
            use_speaker_boost:
              true,
          },
        }),
        cache: "no-store",
      }
    );

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      await markInvalid();

      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_INVALID",
        "ElevenLabs rejected the connected API key.",
        response.status
      );
    }

    if (
      response.status === 402 ||
      response.status === 429
    ) {
      await recordFailure(
        `HTTP_${response.status}`
      );
      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_QUOTA",
        "ElevenLabs credits or request limit reached.",
        response.status
      );
    }

    if (!response.ok) {
      await recordFailure(
        `HTTP_${response.status}`
      );

      const message =
        (
          await response
            .text()
            .catch(() => "")
        )
          .trim()
          .slice(0, 500);

      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_GENERATION_FAILED",
        message ||
          `ElevenLabs generation failed (${response.status}).`,
        response.status
      );
    }

    const audioBuffer =
      Buffer.from(
        await response.arrayBuffer()
      );

    if (
      audioBuffer.length === 0
    ) {
      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_EMPTY_AUDIO",
        "ElevenLabs returned empty audio.",
        502
      );
    }

    const {
      error: usageError,
    } = await supabase
      .from(
        "ai_provider_usage_events"
      )
      .insert({
        user_id: userId,
        provider: "elevenlabs",
        feature:
          "youtube-voiceover",
        model,
        generated_images: 0,
        metadata: {
          credentialSource:
            "personal",
          characters:
            text.length,
          voiceId:
            selectedVoice.voice_id,
          voiceName:
            selectedVoice.name,
        },
      });

    if (usageError) {
      console.error(
        "ElevenLabs usage logging failed:",
        usageError
      );
    }

    await recordSuccess();

    return {
      audioBuffer,
      provider:
        "elevenlabs" as const,
      model,
      voiceId:
        selectedVoice.voice_id,
      voiceName:
        selectedVoice.name,
    };
  }

  async function generateMusic(
    prompt: string,
    requestedDurationSeconds = 30
  ) {
    const durationSeconds = Math.max(
      3,
      Math.min(
        600,
        Number.isFinite(requestedDurationSeconds)
          ? requestedDurationSeconds
          : 30
      )
    );

    const model = "music_v2_5";

    const response = await fetch(
      "https://api.elevenlabs.io/v1/music?output_format=mp3_48000_192",
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          Accept: "audio/mpeg",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: prompt.trim().slice(0, 4100),
          music_length_ms:
            Math.round(durationSeconds * 1000),
          model_id: model,
          force_instrumental: true,
        }),
        cache: "no-store",
      }
    );

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      await markInvalid();

      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_INVALID",
        "ElevenLabs rejected the connected API key.",
        response.status
      );
    }

    if (
      response.status === 402 ||
      response.status === 429
    ) {
      await recordFailure(
        `HTTP_${response.status}`
      );
      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_MUSIC_QUOTA",
        "ElevenLabs Music requires available paid credits.",
        response.status
      );
    }

    if (!response.ok) {
      await recordFailure(
        `HTTP_${response.status}`
      );

      const message = (
        await response.text().catch(() => "")
      )
        .trim()
        .slice(0, 500);

      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_MUSIC_FAILED",
        message ||
          `ElevenLabs music generation failed (${response.status}).`,
        response.status
      );
    }

    const audioBuffer = Buffer.from(
      await response.arrayBuffer()
    );

    if (audioBuffer.length === 0) {
      throw new ElevenLabsRuntimeError(
        "ELEVENLABS_EMPTY_MUSIC",
        "ElevenLabs returned empty music audio.",
        502
      );
    }

    const { error: usageError } = await supabase
      .from("ai_provider_usage_events")
      .insert({
        user_id: userId,
        provider: "elevenlabs",
        feature: "youtube-background-music",
        model,
        generated_images: 0,
        generated_seconds: durationSeconds,
        metadata: {
          credentialSource: "personal",
          promptCharacters: prompt.length,
          instrumental: true,
        },
      });

    if (usageError) {
      console.error(
        "ElevenLabs music usage logging failed:",
        usageError
      );
    }

    await recordSuccess();

    return {
      audioBuffer,
      provider: "elevenlabs" as const,
      model,
      durationSeconds,
    };
  }

  return {
    generateSpeech,
    generateMusic,
  };
}
