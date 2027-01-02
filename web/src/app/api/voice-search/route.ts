import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  getGroqRuntimeForUser,
  GroqRuntimeError,
} from "@/lib/ai-providers/groq-runtime";

/*
 * Voice search transcription for browsers that cannot recognise
 * speech themselves (notably the installed app on iPhone).
 * The short recording is transcribed with Whisper through the
 * user's own connected Groq key. Nothing is stored.
 */

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please sign in again, then try voice search." },
        { status: 401 }
      );
    }

    const incoming = await request.formData().catch(() => null);
    const file = incoming?.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "I could not hear that. Tap the mic and try again." },
        { status: 400 }
      );
    }

    if (file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "That was too long. Keep it short and try again." },
        { status: 413 }
      );
    }

    const groq = await getGroqRuntimeForUser(user.id, {
      feature: "voice-search",
    });

    const form = new FormData();
    form.append("file", file, file.name || "voice-search.webm");
    form.append("model", "whisper-large-v3-turbo");
    form.append("response_format", "json");
    // Deterministic, clear vocabulary: Indian English / Hinglish
    // search words in Roman script, with names and song/movie
    // titles spelled properly, and nothing added.
    form.append("temperature", "0");
    form.append(
      "prompt",
      "A YouTube search query spoken in Indian English or Hinglish. " +
        "Transcribe only the words spoken, in Roman script, with " +
        "clear correct spelling of names, song titles and movie titles."
    );

    const { response } = await groq.request(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        body: form,
      }
    );

    if (!response.ok) {
      return NextResponse.json(
        {
          error:
            "Voice search could not work here. Please type your search.",
        },
        { status: 502 }
      );
    }

    const data = (await response.json().catch(() => null)) as {
      text?: string;
    } | null;
    const text = data?.text?.trim().replace(/\s+/g, " ") ?? "";

    if (!text) {
      return NextResponse.json(
        { error: "I could not hear that. Tap the mic and try again." },
        { status: 422 }
      );
    }

    return NextResponse.json({ text });
  } catch (error) {
    if (error instanceof GroqRuntimeError && error.status === 428) {
      return NextResponse.json(
        {
          error:
            "Voice search needs Groq connected in AI Providers here. Please type your search for now.",
        },
        { status: 428 }
      );
    }
    return NextResponse.json(
      { error: "Voice search could not work here. Please type your search." },
      { status: 502 }
    );
  }
}
