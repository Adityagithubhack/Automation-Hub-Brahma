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
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onsoundstart: (() => void) | null;
};

type SpeechAlternativeLike = {
  transcript: string;
  confidence?: number;
};

type SpeechResultEventLike = {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    length: number;
    0: SpeechAlternativeLike;
    1?: SpeechAlternativeLike;
    2?: SpeechAlternativeLike;
  }>;
};

// The 3 seconds are ONLY for silence before any speech: if nobody
// speaks, listening stops. Once a person is speaking there is no
// fixed cut-off - the mic stays on and keeps writing their words
// for as long as they keep talking, like YouTube voice search.
// It ends only after they have actually stopped speaking for a
// short pause, then the search runs by itself. The long cap below
// is just a safety net, never the normal end.
const NO_VOICE_MS = 3000;
const QUIET_AFTER_VOICE_MS = 1300;
const MAX_LISTEN_MS = 30000;

// Tidy what was heard without changing its meaning: clean spacing
// and punctuation, and fix a few names recognisers split apart.
// The real vocabulary fix is waiting for the recogniser's final
// words instead of searching its first rough guess.
function cleanTranscript(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/^[\s"']+|[\s"'.]+$/g, "")
    .replace(/\byou tube\b/gi, "YouTube")
    .replace(/\bwhats app\b/gi, "WhatsApp")
    .replace(/\binsta gram\b/gi, "Instagram")
    .trim();
}

// Join a restarted recogniser session onto the words already
// heard, dropping any overlap it repeats.
function mergeTranscript(base: string, next: string): string {
  const a = cleanTranscript(base);
  const b = cleanTranscript(next);
  if (!a) return b;
  if (!b) return a;
  if (b.toLowerCase().startsWith(a.toLowerCase())) return b;
  const aWords = a.split(" ");
  const bWords = b.split(" ");
  const maxOverlap = Math.min(aWords.length, bWords.length);
  for (let overlap = maxOverlap; overlap > 0; overlap -= 1) {
    const tail = aWords.slice(-overlap).join(" ").toLowerCase();
    const head = bWords.slice(0, overlap).join(" ").toLowerCase();
    if (tail === head) {
      return cleanTranscript(
        [...aWords, ...bWords.slice(overlap)].join(" ")
      );
    }
  }
  return cleanTranscript(`${a} ${b}`);
}

type Props = {
  onResult: (text: string) => void;
  // Words as they are heard, so the search bar itself fills in
  // while the person is speaking, like YouTube voice search.
  onTranscript?: (text: string) => void;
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

// Only the installed iPhone app blocks browser speech recognition.
// The installed Android app (Chrome) can use it, and must: the
// recording route needs a connected Groq key, which a new Android
// user does not have, so sending Android there made voice search
// simply not work.
function isIosInstalledApp(): boolean {
  if (typeof window === "undefined" || !isInstalledApp()) return false;
  const ua = window.navigator.userAgent;
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1)
  );
}

export default function VoiceSearchButton({
  onResult,
  onTranscript,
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
  const silenceTimerRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const gotResultRef = useRef(false);
  const latestTranscriptRef = useRef("");
  const interimTimerRef = useRef<number | null>(null);
  const noVoiceTimerRef = useRef<number | null>(null);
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
      if (silenceTimerRef.current) window.clearInterval(silenceTimerRef.current);
      if (interimTimerRef.current) window.clearTimeout(interimTimerRef.current);
      if (noVoiceTimerRef.current) window.clearTimeout(noVoiceTimerRef.current);
      void audioContextRef.current?.close().catch(() => undefined);
    };
  }, []);

  function say(message: string) {
    onMessage?.(message);
  }

  function finishWith(text: string) {
    if (noVoiceTimerRef.current) {
      window.clearTimeout(noVoiceTimerRef.current);
      noVoiceTimerRef.current = null;
    }
    if (interimTimerRef.current) {
      window.clearTimeout(interimTimerRef.current);
      interimTimerRef.current = null;
    }
    if (gotResultRef.current) return;
    const clean = cleanTranscript(text);
    if (!clean) {
      say("I could not hear that. Tap the mic and try again.");
      setState("idle");
      return;
    }
    gotResultRef.current = true;
    setState("idle");
    say("");
    onTranscript?.(clean);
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
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];
      gotResultRef.current = false;
      latestTranscriptRef.current = "";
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
      // 48 kbps keeps speech clear enough for correct words while
      // the upload stays tiny, so transcription still starts fast.
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 48000,
      });
      recorderRef.current = recorder;
      let discardRecording = false;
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
        if (silenceTimerRef.current) {
          window.clearInterval(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
        void audioContextRef.current?.close().catch(() => undefined);
        audioContextRef.current = null;
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || mimeType || "audio/webm",
        });
        chunksRef.current = [];
        if (!mountedRef.current) return;
        if (discardRecording) {
          setState("idle");
          say("I could not hear that. Tap the mic and try again.");
          return;
        }
        if (blob.size < 1200) {
          setState("idle");
          say("I could not hear that. Tap the mic and try again.");
          return;
        }
        void transcribeRecording(blob);
      };
      recorder.start();
      setState("listening");
      say("Listening… speak now.");
      // Human-voice detection: 3 seconds of silence before any
      // speech stops listening, but while the person keeps talking
      // there is no cut-off. Voice means a clear level with most
      // energy in the human speech band (about 100-3400 Hz),
      // sustained for a few frames - a fan, traffic or a knock does
      // not count. Once speech has started, a softer threshold
      // keeps it alive through quieter words, and only a real
      // pause after speaking stops the recording and searches.
      let voiceDetectionOn = false;
      try {
        const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor) {
          const context = new AudioCtor();
          audioContextRef.current = context;
          // On iPhone the context can start suspended, which would
          // make the analyser read pure silence forever.
          void context.resume().catch(() => undefined);
          const analyser = context.createAnalyser();
          analyser.fftSize = 1024;
          analyser.smoothingTimeConstant = 0.35;
          context.createMediaStreamSource(stream).connect(analyser);
          const samples = new Uint8Array(analyser.fftSize);
          const spectrum = new Uint8Array(analyser.frequencyBinCount);
          const binHz = context.sampleRate / analyser.fftSize;
          const voiceLowBin = Math.max(1, Math.floor(100 / binHz));
          const voiceHighBin = Math.min(
            analyser.frequencyBinCount - 1,
            Math.ceil(3400 / binHz)
          );
          const startedAt = Date.now();
          let heardVoice = false;
          let voiceFrames = 0;
          let quietSince = 0;
          voiceDetectionOn = true;
          silenceTimerRef.current = window.setInterval(() => {
            if (recorder.state !== "recording") return;
            analyser.getByteTimeDomainData(samples);
            let peak = 0;
            let sumSquares = 0;
            for (const value of samples) {
              const centred = value - 128;
              peak = Math.max(peak, Math.abs(centred));
              sumSquares += centred * centred;
            }
            const rms = Math.sqrt(sumSquares / samples.length);
            analyser.getByteFrequencyData(spectrum);
            let voiceEnergy = 0;
            let totalEnergy = 0;
            for (let i = 1; i < spectrum.length; i += 1) {
              totalEnergy += spectrum[i];
              if (i >= voiceLowBin && i <= voiceHighBin) {
                voiceEnergy += spectrum[i];
              }
            }
            const voiceRatio =
              totalEnergy > 0 ? voiceEnergy / totalEnergy : 0;
            const soundsHuman = heardVoice
              ? peak > 10 && rms > 2.5 && voiceRatio > 0.35
              : peak > 16 && rms > 4.5 && voiceRatio > 0.5;
            if (soundsHuman) {
              voiceFrames += 1;
              if (heardVoice) quietSince = 0;
              if (voiceFrames >= 3) {
                heardVoice = true;
                quietSince = 0;
              }
            } else {
              voiceFrames = Math.max(0, voiceFrames - 1);
              if (heardVoice) {
                if (!quietSince) quietSince = Date.now();
                else if (Date.now() - quietSince > QUIET_AFTER_VOICE_MS) {
                  try { recorder.stop(); } catch { /* already stopped */ }
                  return;
                }
              } else if (Date.now() - startedAt > NO_VOICE_MS) {
                // Three seconds with no human voice: stop, do not
                // waste time transcribing silence or noise.
                discardRecording = true;
                try { recorder.stop(); } catch { /* already stopped */ }
                return;
              }
            }
          }, 50);
        }
      } catch { /* tap-to-stop and the cap below still work */ }
      stopTimerRef.current = window.setTimeout(() => {
        try {
          recorder.stop();
        } catch {
          /* already stopped */
        }
      }, voiceDetectionOn ? MAX_LISTEN_MS : NO_VOICE_MS + 5000);
    } catch {
      setState("idle");
      say(
        "Microphone is off. Allow the microphone, or type your search."
      );
    }
  }

  function startRecognition() {
    setState("listening");
    say("Listening… speak now.");
    // The installed iPhone app cannot use browser speech recognition;
    // trying it first only adds a dead wait before recording starts.
    // Android keeps browser recognition, installed or not.
    if (isIosInstalledApp()) {
      void startRecording();
      return;
    }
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
    latestTranscriptRef.current = "";
    // Indian English hears Indian names and Hinglish song/movie
    // titles far more accurately than a US-English default.
    const deviceLanguage =
      typeof navigator !== "undefined" ? navigator.language : "";
    recognition.lang = /^(en|hi)\b/i.test(deviceLanguage)
      ? "en-IN"
      : deviceLanguage || "en-IN";
    recognition.interimResults = true;
    // Continuous is the YouTube behaviour: keep listening and
    // writing while the person keeps speaking, across pauses
    // between phrases. Non-continuous ended after the first
    // phrase, which felt like a fixed few-seconds cut-off.
    recognition.continuous = true;
    recognition.maxAlternatives = 3;

    let heardSpeech = false;
    let baseText = "";
    let latestText = "";
    let lastWordsAt = 0;
    let restarts = 0;
    const startedAt = Date.now();

    const clearNoVoiceTimer = () => {
      if (noVoiceTimerRef.current) {
        window.clearTimeout(noVoiceTimerRef.current);
        noVoiceTimerRef.current = null;
      }
    };
    const clearEndpointTimer = () => {
      if (interimTimerRef.current) {
        window.clearTimeout(interimTimerRef.current);
        interimTimerRef.current = null;
      }
    };
    // Search only after the person has stopped speaking: every
    // new word pushes this back, so talking keeps the mic on.
    const scheduleEndpoint = (delay = QUIET_AFTER_VOICE_MS) => {
      clearEndpointTimer();
      if (!latestText) return;
      interimTimerRef.current = window.setTimeout(() => {
        interimTimerRef.current = null;
        if (gotResultRef.current || !mountedRef.current) return;
        try {
          recognition.stop();
        } catch {
          /* already stopped */
        }
        finishWith(latestText);
      }, delay);
    };
    // 3 seconds applies only before any speech. Sound alone does
    // not keep listening alive forever; speech or words do.
    const armNoVoiceTimer = (ms: number) => {
      if (heardSpeech || latestText) return;
      clearNoVoiceTimer();
      noVoiceTimerRef.current = window.setTimeout(() => {
        noVoiceTimerRef.current = null;
        if (gotResultRef.current || !mountedRef.current) return;
        if (heardSpeech || latestText) return;
        try {
          recognition.abort();
        } catch {
          /* already stopped */
        }
        recognitionRef.current = null;
        setState("idle");
        say("I could not hear that. Tap the mic and try again.");
      }, ms);
    };
    // Generous first window for the permission prompt / start-up;
    // once audio is flowing, the real 3-second silence rule applies.
    armNoVoiceTimer(NO_VOICE_MS + 4000);
    recognition.onstart = () => armNoVoiceTimer(NO_VOICE_MS + 1500);
    recognition.onaudiostart = () => armNoVoiceTimer(NO_VOICE_MS);
    recognition.onsoundstart = () => armNoVoiceTimer(NO_VOICE_MS);
    recognition.onspeechstart = () => {
      heardSpeech = true;
      clearNoVoiceTimer();
      // Speaking again pushes the pending search well back; new
      // words then keep pushing it, so it cannot fire mid-speech.
      if (latestText) scheduleEndpoint(2500);
      else clearEndpointTimer();
      say("Listening… speak now.");
    };
    recognition.onspeechend = () => {
      // A pause: give a moment for the final words to arrive and
      // for the person to continue, then search by itself.
      if (latestText) scheduleEndpoint(1100);
    };

    recognition.onresult = (event) => {
      // Rebuild the whole sentence every time, final and interim
      // together, so words keep being written live in the search
      // bar and earlier phrases are never dropped.
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        let best = result[0];
        for (const alternative of [result[1], result[2]]) {
          if (
            alternative &&
            (alternative.confidence ?? 0) > (best?.confidence ?? 0)
          ) {
            best = alternative;
          }
        }
        const transcript = best?.transcript?.trim();
        if (transcript) parts.push(transcript);
      }
      const heard = mergeTranscript(baseText, parts.join(" "));
      if (!heard) return;
      heardSpeech = true;
      clearNoVoiceTimer();
      latestText = heard;
      latestTranscriptRef.current = heard;
      lastWordsAt = Date.now();
      onTranscript?.(heard);
      say("Listening… speak now.");
      // Never search on the first rough interim guess: wait until
      // the words stop changing because the person stopped
      // talking. While they talk, this keeps being pushed back.
      scheduleEndpoint();
    };

    recognition.onerror = (event) => {
      const error = event.error ?? "";
      if (gotResultRef.current || !mountedRef.current) return;
      // Words already heard are never thrown away.
      if (latestText && error !== "not-allowed") {
        clearNoVoiceTimer();
        finishWith(latestText);
        return;
      }
      clearNoVoiceTimer();
      clearEndpointTimer();
      recognitionRef.current = null;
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
        !isIosInstalledApp()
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
      clearNoVoiceTimer();
      if (gotResultRef.current || !mountedRef.current) {
        recognitionRef.current = null;
        return;
      }
      // Some Android browsers end the session after one phrase
      // even in continuous mode. If words were just arriving, the
      // person may still be speaking, so restart and keep writing
      // instead of cutting them off. The endpoint timer still
      // searches once they actually stop.
      const wordsJustArrived =
        latestText && Date.now() - lastWordsAt < QUIET_AFTER_VOICE_MS;
      if (
        wordsJustArrived &&
        restarts < 8 &&
        Date.now() - startedAt < MAX_LISTEN_MS
      ) {
        restarts += 1;
        baseText = latestText;
        try {
          recognition.start();
          scheduleEndpoint();
          return;
        } catch {
          /* fall through and search with what was heard */
        }
      }
      recognitionRef.current = null;
      if (latestText) {
        finishWith(latestText);
        return;
      }
      setState((current) => (current === "listening" ? "idle" : current));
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
      if (latestTranscriptRef.current) {
        finishWith(latestTranscriptRef.current);
      } else {
        setState("idle");
        say("");
      }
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
        position: "relative",
        overflow: "visible",
        boxShadow: listening
          ? "0 0 0 6px rgba(220,38,38,0.22)"
          : "none",
        transition: "background 160ms ease, box-shadow 160ms ease",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      {listening && (
        <>
          <span aria-hidden="true" className="brahmaMicRing" />
          <span aria-hidden="true" className="brahmaMicRing brahmaMicRingDelay" />
        </>
      )}
      {working && <span aria-hidden="true" className="brahmaMicSpinner" />}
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
      <style>{`
        @keyframes brahmaMicPulse { 0%,100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.18); opacity: 0.75; } }
        @keyframes brahmaMicRingExpand { 0% { transform: scale(1); opacity: 0.55; } 100% { transform: scale(1.85); opacity: 0; } }
        @keyframes brahmaMicSpin { to { transform: rotate(360deg); } }
        .brahmaMicRing { position: absolute; inset: 0; border-radius: 999px; border: 2px solid rgba(220,38,38,0.65); pointer-events: none; animation: brahmaMicRingExpand 1.5s ease-out infinite; }
        .brahmaMicRingDelay { animation-delay: 0.75s; }
        .brahmaMicSpinner { position: absolute; inset: -3px; border-radius: 999px; border: 2.5px solid rgba(148,163,184,0.3); border-top-color: #7c3aed; pointer-events: none; animation: brahmaMicSpin 0.8s linear infinite; }
        @media (prefers-reduced-motion: reduce) {
          .brahmaMicRing, .brahmaMicSpinner { animation: none; }
        }
      `}</style>
    </button>
  );
}
