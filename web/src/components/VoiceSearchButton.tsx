"use client";

import { useEffect, useRef, useState } from "react";

/*
 * Voice search, YouTube style: tap the mic, speak, and the words
 * become the search.
 *
 * Two real routes, tried in order:
 * 1. The browser's own speech recognition (Chrome, Edge, Safari).
 *    Free, no key needed.
 * 2. If the browser cannot do it — notably the installed app on
 *    iPhone, where Apple disables speech recognition — the voice
 *    is recorded and sent to Brahma's own transcription route,
 *    which uses the user's connected Groq key (Whisper).
 *
 * If neither route works, the user gets one plain line and can
 * simply type instead. The mic never pretends to listen.
 */

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

type SpeechResultEventLike = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
};

type Props = {
  onResult: (text: string) => void;
  onMessage?: (message: string) => void;
  label?: string;
  size?: number;
};

function recognitionConstructor():
  | (new () => SpeechRecognitionLike)
  | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === "function"
    ? (ctor as new () => SpeechRecognitionLike)
    : null;
}

function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches === true
  );
}

export default function VoiceSearchButton({
  onResult,
  onMessage,
  label = "Search by voice",
  size = 44,
}: Props) {
  const [state, setState] = useState<"idle" | "listening" | "working">(
    "idle"
  );
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const stopTimerRef = useRef<number | null>(null);
  const gotResultRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        /* already stopped */
      }
      try {
        recorderRef.current?.stop();
      } catch {
        /* already stopped */
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
    };
  }, []);

  function say(message: string) {
    onMessage?.(message);
  }

  function finishWith(text: string) {
    const clean = text.trim().replace(/\s+/g, " ");
    if (!clean) {
      say("I could not hear that. Tap the mic and try again.");
      setState("idle");
      return;
    }
    gotResultRef.current = true;
    setState("idle");
    say("");
    onResult(clean);
  }

  async function transcribeRecording(blob: Blob) {
    setState("working");
    say("Listening done. Finding your words…");
    try {
      const form = new FormData();
      const extension = blob.type.includes("mp4")
        ? "mp4"
        : blob.type.includes("ogg")
          ? "ogg"
          : "webm";
      form.append("file", blob, `voice-search.${extension}`);
      const response = await fetch("/api/voice-search", {
        method: "POST",
        body: form,
      });
      const data = (await response.json().catch(() => null)) as {
        text?: string;
        error?: string;
      } | null;
      if (!mountedRef.current) return;
      if (response.ok && data?.text) {
        finishWith(data.text);
        return;
      }
      setState("idle");
      say(
        data?.error ||
          "Voice search could not work here. Please type your search."
      );
    } catch {
      if (!mountedRef.current) return;
      setState("idle");
      say("Voice search could not work here. Please type your search.");
    }
  }

  async function startRecording() {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setState("idle");
      say("Voice search is not available here. Please type your search.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = [
        "audio/mp4",
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg",
      ].find((type) => {
        try {
          return MediaRecorder.isTypeSupported(type);
        } catch {
          return false;
        }
      });
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (stopTimerRef.current) {
          window.clearTimeout(stopTimerRef.current);
          stopTimerRef.current = null;
        }
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || mimeType || "audio/webm",
        });
        chunksRef.current = [];
        if (!mountedRef.current) return;
        if (blob.size < 1200) {
          setState("idle");
          say("I could not hear that. Tap the mic and try again.");
          return;
        }
        void transcribeRecording(blob);
      };
      recorder.start();
      setState("listening");
      say("Listening… speak now, then tap the mic again.");
      stopTimerRef.current = window.setTimeout(() => {
        try {
          recorder.stop();
        } catch {
          /* already stopped */
        }
      }, 15000);
    } catch {
      setState("idle");
      say(
        "Microphone is off. Allow the microphone, or type your search."
      );
    }
  }

  function startRecognition() {
    const Ctor = recognitionConstructor();
    if (!Ctor) {
      void startRecording();
      return;
    }
    let recognition: SpeechRecognitionLike;
    try {
      recognition = new Ctor();
    } catch {
      void startRecording();
      return;
    }
    recognitionRef.current = recognition;
    gotResultRef.current = false;
    recognition.lang =
      typeof navigator !== "undefined" && navigator.language
        ? navigator.language
        : "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finishWith(transcript);
          return;
        }
        interim += transcript;
      }
      if (interim.trim()) say(`Listening… “${interim.trim()}”`);
    };

    recognition.onerror = (event) => {
      const error = event.error ?? "";
      recognitionRef.current = null;
      if (gotResultRef.current || !mountedRef.current) return;
      if (error === "no-speech") {
        setState("idle");
        say("I could not hear that. Tap the mic and try again.");
        return;
      }
      if (error === "aborted") {
        setState("idle");
        return;
      }
      if (
        (error === "not-allowed" || error === "service-not-allowed") &&
        !isInstalledApp()
      ) {
        setState("idle");
        say(
          "Microphone is off. Allow the microphone, or type your search."
        );
        return;
      }
      // Installed app on iPhone, network trouble, or anything else:
      // record the voice and transcribe it on Brahma's route.
      void startRecording();
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      if (!gotResultRef.current && mountedRef.current) {
        setState((current) => (current === "listening" ? "idle" : current));
      }
    };

    try {
      recognition.start();
      setState("listening");
      say("Listening… speak now.");
    } catch {
      recognitionRef.current = null;
      void startRecording();
    }
  }

  function handleTap() {
    if (state === "working") return;
    if (state === "listening") {
      if (recorderRef.current && recorderRef.current.state === "recording") {
        try {
          recorderRef.current.stop();
        } catch {
          setState("idle");
        }
        return;
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        /* already stopped */
      }
      setState("idle");
      say("");
      return;
    }
    say("");
    startRecognition();
  }

  const listening = state === "listening";
  const working = state === "working";

  return (
    <button
      type="button"
      onClick={handleTap}
      aria-label={
        listening
          ? "Stop listening"
          : working
            ? "Finding your words"
            : label
      }
      aria-pressed={listening}
      title={
        listening
          ? "Listening… tap to stop"
          : working
            ? "Finding your words…"
            : label
      }
      style={{
        flex: "0 0 auto",
        padding: 0,
        boxSizing: "border-box",
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "999px",
        border: "1px solid rgba(148,163,184,0.35)",
        background: listening
          ? "#dc2626"
          : "var(--surface, rgba(148,163,184,0.14))",
        color: listening ? "#ffffff" : "var(--text, inherit)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: working ? "wait" : "pointer",
        boxShadow: listening
          ? "0 0 0 6px rgba(220,38,38,0.22)"
          : "none",
        transition: "background 160ms ease, box-shadow 160ms ease",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      <svg
        width={Math.round(size * 0.5)}
        height={Math.round(size * 0.5)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        style={
          working
            ? { animation: "brahmaMicPulse 900ms ease-in-out infinite" }
            : listening
              ? { animation: "brahmaMicPulse 1100ms ease-in-out infinite" }
              : undefined
        }
      >
        <rect x="9" y="2.5" width="6" height="11" rx="3" fill="currentColor" stroke="none" />
        <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
        <path d="M12 18v3.5" />
      </svg>
      <style>{`@keyframes brahmaMicPulse { 0%,100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.14); opacity: 0.72; } }`}</style>
    </button>
  );
}
