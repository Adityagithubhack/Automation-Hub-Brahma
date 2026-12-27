import { execFile } from "node:child_process";
import { readFile, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  getOptionalElevenLabsRuntimeForUser,
} from "@/lib/ai-providers/elevenlabs-runtime";
import {
  getOptionalOpenAiTtsRuntimeForUser,
} from "@/lib/ai-providers/openai-tts-runtime";
import {
  getRoutedProviderForTask,
} from "@/lib/ai-providers/routing-server";
import {
  AudioProviderUnavailableError,
  audioErrorBody,
  isLocalEdgeTtsEnabled,
  resolveEdgeTtsPath,
  ttsProviderOrder,
  ttsUnavailableError,
} from "@/lib/audio/runtime";

export const runtime = "nodejs";
export const maxDuration = 60;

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

type VoicePreviewRequest = {
  voice: string;
  rate?: number;
  pitch?: number;
  text?: string;
};

export async function POST(request: Request) {
  let outputPath: string | null = null;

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

    const body = (await request.json()) as VoicePreviewRequest;

    if (!ALLOWED_VOICES.has(body.voice)) {
      return NextResponse.json(
        { error: "Unsupported voice." },
        { status: 400 }
      );
    }

    const rate = Math.max(
      -50,
      Math.min(50, Math.round(body.rate ?? 0))
    );

    const pitch = Math.max(
      -50,
      Math.min(50, Math.round(body.pitch ?? 0))
    );

    const text =
      body.text?.trim().slice(0, 300) ||
      "Welcome to Brahma. Your automated video production voice is ready.";

    /*
     * Hosted providers are the production path (Vercel has no
     * Python/edge-tts). Local edge-tts only joins when explicitly
     * enabled on a developer machine, where it previews the exact
     * Edge voice; hosted providers preview their mapped voice.
     */
    let [elevenLabs, openAiTts] = await Promise.all([
      getOptionalElevenLabsRuntimeForUser(user.id).catch(
        (error) => {
          console.warn(
            "ElevenLabs connection unavailable:",
            error
          );
          return null;
        }
      ),
      getOptionalOpenAiTtsRuntimeForUser(user.id).catch(
        (error) => {
          console.warn(
            "OpenAI TTS connection unavailable:",
            error
          );
          return null;
        }
      ),
    ]);

    // Pinned voice provider is exclusive for preview too.
    const routedVoiceProvider =
      await getRoutedProviderForTask(user.id, "voice");
    if (routedVoiceProvider === "elevenlabs") {
      openAiTts = null;
    } else if (routedVoiceProvider === "openai") {
      elevenLabs = null;
    }

    const providerOrder = ttsProviderOrder({
      hasElevenLabs: Boolean(elevenLabs),
      hasOpenAi: Boolean(openAiTts),
      localEdgeTtsEnabled: isLocalEdgeTtsEnabled(),
    });

    if (providerOrder.length === 0) {
      const unavailable = ttsUnavailableError();
      return NextResponse.json(
        audioErrorBody(unavailable),
        { status: unavailable.status }
      );
    }

    let lastError: unknown = null;

    for (const provider of providerOrder) {
      try {
        let audio: Buffer;

        if (provider === "edge-tts") {
          outputPath = path.join(
            os.tmpdir(),
            `brahma-voice-${randomUUID()}.mp3`
          );

          const maxAttempts = 3;

          for (
            let attempt = 1;
            attempt <= maxAttempts;
            attempt++
          ) {
            try {
              await execFileAsync(resolveEdgeTtsPath(), [
                "--voice",
                body.voice,
                "--rate",
                `${rate >= 0 ? "+" : ""}${rate}%`,
                "--pitch",
                `${pitch >= 0 ? "+" : ""}${pitch}Hz`,
                "--text",
                text,
                "--write-media",
                outputPath,
              ]);
              break;
            } catch (error) {
              const message =
                error instanceof Error
                  ? error.message
                  : String(error);
              const isNoAudioReceived =
                message.includes("NoAudioReceived") ||
                message.includes("No audio was received");

              if (
                !isNoAudioReceived ||
                attempt === maxAttempts
              ) {
                throw error;
              }

              await unlink(outputPath).catch(() => {});
              await new Promise((resolve) =>
                setTimeout(resolve, 600)
              );
            }
          }

          audio = await readFile(outputPath);
        } else if (provider === "elevenlabs") {
          audio = (
            await elevenLabs!.generateSpeech(text, body.voice)
          ).audioBuffer;
        } else {
          audio = (
            await openAiTts!.generateSpeech(text, body.voice, {
              rate,
            })
          ).audioBuffer;
        }

        return new Response(new Uint8Array(audio), {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Cache-Control": "no-store",
            "X-Brahma-Voice-Provider": provider,
          },
        });
      } catch (error) {
        lastError = error;
        console.warn(
          `Voice preview via ${provider} failed; trying next provider:`,
          error instanceof Error ? error.message : error
        );
      }
    }

    console.error("Voice preview error:", lastError);

    const failed = new AudioProviderUnavailableError(
      "TTS_GENERATION_FAILED",
      "Voice preview failed with every available provider. Check the connected ElevenLabs/OpenAI account in AI Providers, then retry.",
      { status: 502 }
    );

    return NextResponse.json(audioErrorBody(failed), {
      status: failed.status,
    });
  } catch (error) {
    console.error("Voice preview error:", error);

    if (error instanceof AudioProviderUnavailableError) {
      return NextResponse.json(audioErrorBody(error), {
        status: error.status,
      });
    }

    return NextResponse.json(
      { error: "Voice preview failed." },
      { status: 500 }
    );
  } finally {
    if (outputPath) {
      await unlink(outputPath).catch(() => {});
    }
  }
}
