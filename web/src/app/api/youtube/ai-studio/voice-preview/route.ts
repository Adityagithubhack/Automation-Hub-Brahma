import { execFile } from "node:child_process";
import { readFile, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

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

    const home = process.env.HOME;

    if (!home) {
      return NextResponse.json(
        { error: "Local worker HOME directory is unavailable." },
        { status: 500 }
      );
    }

    const edgeTtsPath =
      process.env.BRAHMA_EDGE_TTS_PATH ||
      path.join(process.cwd(), ".venv", "bin", "edge-tts");

    outputPath = path.join(
      os.tmpdir(),
      `brahma-voice-${randomUUID()}.mp3`
    );

    const maxEdgeTtsAttempts = 3;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxEdgeTtsAttempts; attempt++) {
      try {
        await execFileAsync(edgeTtsPath, [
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

        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        const message =
          error instanceof Error ? error.message : String(error);

        const isNoAudioReceived =
          message.includes("NoAudioReceived") ||
          message.includes("No audio was received");

        if (!isNoAudioReceived || attempt === maxEdgeTtsAttempts) {
          throw error;
        }

        await unlink(outputPath).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }

    if (lastError) {
      throw lastError;
    }

    const audio = await readFile(outputPath);

    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Voice preview error:", error);

    return NextResponse.json(
      {
        error:
          "Voice preview failed. Make sure edge-tts is installed on the local worker.",
      },
      { status: 500 }
    );
  } finally {
    if (outputPath) {
      await unlink(outputPath).catch(() => {});
    }
  }
}
