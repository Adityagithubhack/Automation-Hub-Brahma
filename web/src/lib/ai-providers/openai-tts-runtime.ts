import {
  decryptProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";
import { chunkTtsText } from "@/lib/audio/runtime";

/**
 * Hosted text-to-speech via the user's connected OpenAI credential.
 *
 * This is the second deployable TTS provider (after ElevenLabs) so
 * voiceover generation works on Vercel, where the local edge-tts
 * Python CLI does not exist. Like the other provider runtimes it is
 * bring-your-own-key: no connected credential means no OpenAI TTS.
 */

export class OpenAiTtsRuntimeError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 500) {
    super(message);
    this.name = "OpenAiTtsRuntimeError";
    this.code = code;
    this.status = status;
  }
}

type OpenAiCredentialRow = {
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  status: string;
  is_enabled: boolean;
  consecutive_failures: number;
};

const FEMALE_EDGE_VOICES =
  /Emma|Aria|Sonia|Neerja|Swara|Ana/i;

// The UI voice names are Edge TTS voices; map each to the closest
// OpenAI voice by gender/accent so the picker keeps meaning the
// same thing whichever hosted provider serves the request.
function openAiVoiceFor(edgeVoice: string) {
  if (/hi-IN|en-IN/i.test(edgeVoice)) {
    return FEMALE_EDGE_VOICES.test(edgeVoice) ? "coral" : "ash";
  }
  if (/en-GB/i.test(edgeVoice)) {
    return FEMALE_EDGE_VOICES.test(edgeVoice) ? "shimmer" : "fable";
  }
  return FEMALE_EDGE_VOICES.test(edgeVoice) ? "nova" : "onyx";
}

function instructionsFor(edgeVoice: string, rate: number) {
  const accent = /hi-IN/i.test(edgeVoice)
    ? "Speak Hindi naturally with a clear Indian accent."
    : /en-IN/i.test(edgeVoice)
      ? "Speak English with a clear Indian accent."
      : /en-GB/i.test(edgeVoice)
        ? "Speak English with a British accent."
        : "Speak English with an American accent.";

  const pace =
    rate <= -15
      ? "Speak at a slow, measured documentary pace."
      : rate >= 15
        ? "Speak at a brisk, energetic pace."
        : "Speak at a natural documentary narration pace.";

  return `${accent} ${pace} Warm, confident YouTube narration.`;
}

export async function getOptionalOpenAiTtsRuntimeForUser(
  userId: string
) {
  const supabase = await createClient();

  const { data: credential, error } = await supabase
    .from("ai_provider_credentials")
    .select(`
      encrypted_secret,
      encryption_iv,
      encryption_tag,
      status,
      is_enabled,
      consecutive_failures
    `)
    .eq("user_id", userId)
    .eq("provider", "openai")
    .maybeSingle();

  if (error) {
    throw new OpenAiTtsRuntimeError(
      "OPENAI_TTS_LOOKUP_FAILED",
      "Failed to load OpenAI connection.",
      500
    );
  }

  const row = credential as OpenAiCredentialRow | null;

  if (!row || row.status !== "connected" || row.is_enabled === false) {
    return null;
  }

  const connectedRow = row;

  let apiKey: string;

  try {
    apiKey = decryptProviderSecret({
      encryptedSecret: row.encrypted_secret,
      encryptionIv: row.encryption_iv,
      encryptionTag: row.encryption_tag,
    }).trim();
  } catch {
    throw new OpenAiTtsRuntimeError(
      "OPENAI_TTS_DECRYPT_FAILED",
      "OpenAI credential could not be loaded.",
      500
    );
  }

  if (!apiKey) {
    return null;
  }

  async function markInvalid() {
    const { error: updateError } = await supabase
      .from("ai_provider_credentials")
      .update({
        status: "invalid",
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("provider", "openai");

    if (updateError) {
      console.error(
        "Failed to mark OpenAI key invalid:",
        updateError
      );
    }
  }

  async function recordFailure(errorCode: string) {
    const now = new Date().toISOString();

    await supabase
      .from("ai_provider_credentials")
      .update({
        last_error_code: errorCode,
        last_error_at: now,
        consecutive_failures:
          (connectedRow.consecutive_failures ?? 0) + 1,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq("provider", "openai");
  }

  async function recordSuccess() {
    const now = new Date().toISOString();

    await supabase
      .from("ai_provider_credentials")
      .update({
        last_used_at: now,
        last_error_code: null,
        last_error_at: null,
        consecutive_failures: 0,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq("provider", "openai");
  }

  async function generateSpeech(
    text: string,
    edgeVoice: string,
    options?: { rate?: number }
  ) {
    const voice = openAiVoiceFor(edgeVoice);
    const model =
      process.env.OPENAI_TTS_MODEL?.trim() || "gpt-4o-mini-tts";
    const chunks = chunkTtsText(text);

    if (chunks.length === 0) {
      throw new OpenAiTtsRuntimeError(
        "OPENAI_TTS_EMPTY_TEXT",
        "No narration text to speak.",
        400
      );
    }

    const parts: Buffer[] = [];

    for (const chunk of chunks) {
      const response = await fetch(
        "https://api.openai.com/v1/audio/speech",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "audio/mpeg",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            voice,
            input: chunk,
            response_format: "mp3",
            // `instructions` is only honoured by gpt-4o-mini-tts;
            // tts-1 family models reject unknown steering, so only
            // send it for models that support it.
            ...(model.startsWith("gpt-4o")
              ? {
                  instructions: instructionsFor(
                    edgeVoice,
                    options?.rate ?? 0
                  ),
                }
              : {}),
          }),
          cache: "no-store",
        }
      );

      if (response.status === 401 || response.status === 403) {
        await markInvalid();

        throw new OpenAiTtsRuntimeError(
          "OPENAI_TTS_INVALID",
          "OpenAI rejected the connected API key.",
          response.status
        );
      }

      if (response.status === 402 || response.status === 429) {
        await recordFailure(`HTTP_${response.status}`);
        throw new OpenAiTtsRuntimeError(
          "OPENAI_TTS_QUOTA",
          "OpenAI credits or request limit reached.",
          response.status
        );
      }

      if (!response.ok) {
        await recordFailure(`HTTP_${response.status}`);

        const message = (
          await response.text().catch(() => "")
        )
          .trim()
          .slice(0, 500);

        throw new OpenAiTtsRuntimeError(
          "OPENAI_TTS_GENERATION_FAILED",
          message ||
            `OpenAI speech generation failed (${response.status}).`,
          response.status
        );
      }

      const audioBuffer = Buffer.from(
        await response.arrayBuffer()
      );

      if (audioBuffer.length === 0) {
        throw new OpenAiTtsRuntimeError(
          "OPENAI_TTS_EMPTY_AUDIO",
          "OpenAI returned empty audio.",
          502
        );
      }

      parts.push(audioBuffer);
    }

    const { error: usageError } = await supabase
      .from("ai_provider_usage_events")
      .insert({
        user_id: userId,
        provider: "openai",
        feature: "youtube-voiceover",
        model,
        generated_images: 0,
        metadata: {
          credentialSource: "personal",
          characters: text.length,
          voiceName: voice,
          edgeVoice,
        },
      });

    if (usageError) {
      console.error(
        "OpenAI TTS usage logging failed:",
        usageError
      );
    }

    await recordSuccess();

    return {
      audioBuffer: Buffer.concat(parts),
      provider: "openai" as const,
      model,
      voiceId: voice,
      voiceName: voice,
    };
  }

  return { generateSpeech };
}
