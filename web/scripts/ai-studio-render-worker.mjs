import { createClient } from "@supabase/supabase-js";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import sharp from "sharp";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = process.env.BRAHMA_MEDIA_BUCKET?.trim() || "brahma-private-media";
const ffmpeg = process.env.BRAHMA_FFMPEG_PATH?.trim() || "ffmpeg";
const workerId = process.env.BRAHMA_RENDER_WORKER_ID?.trim() || `render-${os.hostname()}-${process.pid}`;
const pollMs = Math.max(1000, Number(process.env.BRAHMA_RENDER_POLL_MS) || 5000);
// One-shot mode for GitHub Actions cron: claim up to BRAHMA_WORKER_MAX_JOBS
// jobs (default 1), render them, then exit. Exit 0 when the queue is empty.
const oneShot = process.env.BRAHMA_WORKER_ONESHOT === "true" || process.argv.includes("--oneshot");
const maxJobs = Math.max(1, Math.min(20, Number(process.env.BRAHMA_WORKER_MAX_JOBS) || 1));
const edgeTts = process.env.BRAHMA_EDGE_TTS_PATH?.trim() || "";
const ffprobe = process.env.BRAHMA_FFPROBE_PATH?.trim() || "ffprobe";
const workspaceRoot = path.resolve(process.env.BRAHMA_RENDER_WORKSPACE || path.join(os.tmpdir(), "brahma-render-worker"));

if (!supabaseUrl || !serviceKey) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the worker environment.");
}
// New-format sb_secret_ keys are not JWTs: sending one as
// Authorization: Bearer makes Storage reject uploads/downloads with
// "Invalid Compact JWS". Keep it in the apikey header only; the
// gateway maps it to service_role. Legacy JWT keys keep Bearer.
const isNewFormatKey =
  serviceKey.startsWith("sb_secret_") ||
  serviceKey.startsWith("sb_publishable_");
const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  ...(isNewFormatKey
    ? {
        global: {
          fetch: async (input, init) => {
            const headers = new Headers(init?.headers);
            const authorization = headers.get("Authorization");
            if (
              authorization &&
              authorization.replace(/^Bearer\s+/i, "") === serviceKey
            ) {
              headers.delete("Authorization");
            }
            if (!headers.has("apikey")) headers.set("apikey", serviceKey);
            return fetch(input, { ...init, headers });
          },
        },
      }
    : {}),
});

function safeRelativePath(value) {
  if (typeof value !== "string" || !value || value.includes("\\") || path.posix.isAbsolute(value)) {
    throw new Error("Invalid media path in manifest.");
  }
  const parts = value.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || part.trim() !== part)) {
    throw new Error("Invalid media path in manifest.");
  }
  return value;
}

async function downloadObject(userId, mediaJobId, relativePath, destination) {
  const safe = safeRelativePath(relativePath);
  const key = `${userId}/${mediaJobId}/${safe}`;
  const { data, error } = await supabase.storage.from(bucket).download(key);
  if (error) throw new Error(`Unable to restore ${safe}: ${error.message}`);
  const resolved = path.resolve(destination);
  // All destinations passed by this worker are created below its isolated workspace.
  if (!resolved.startsWith(path.resolve(workspaceRoot) + path.sep)) {
    throw new Error("Worker destination escaped workspace.");
  }
  await mkdir(path.dirname(resolved), { recursive: true });
  await writeFile(resolved, Buffer.from(await data.arrayBuffer()));
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "ignore", "pipe"],
      signal: activeAbortController?.signal,
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk.toString()).slice(-6000); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (activeLeaseError) return reject(activeLeaseError);
      if (code === 0) return resolve();
      reject(new Error(`FFmpeg exited ${code}: ${stderr}`));
    });
  });
}

function captionLines(value) {
  const words = String(value || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean).slice(0, 14);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > 34 && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

async function makeCaption(destination, value) {
  const lines = captionLines(value);
  const firstY = lines.length === 1 ? 132 : 96;
  const text = lines.map((line, i) =>
    `<text x="800" y="${firstY + i * 74}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="58" font-weight="700" fill="white" stroke="black" stroke-width="5" paint-order="stroke">${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;")}</text>`
  ).join("");
  const svg = `<svg width="1600" height="220" xmlns="http://www.w3.org/2000/svg"><rect x="40" y="20" width="1520" height="180" rx="28" fill="black" fill-opacity="0.58"/>${text}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(destination);
}

async function heartbeat(job, progress, stage) {
  activeProgress = Math.max(activeProgress, progress);
  activeStage = stage;
  const { data, error } = await supabase.rpc("heartbeat_youtube_ai_render_job", {
    p_job_id: job.id,
    p_worker_id: workerId,
    p_progress: progress,
    p_stage: stage,
  });
  if (error) throw new Error(`Worker heartbeat failed: ${error.message}`);
  if (data !== true) throw new Error("Render worker lease was lost.");
}

let activeJob = null;
let activeProgress = 1;
let activeStage = "starting worker";
let activeAbortController = null;
let activeLeaseError = null;
let heartbeatInFlight = false;

function assertLease() {
  if (activeLeaseError) throw activeLeaseError;
  if (activeAbortController?.signal.aborted) {
    throw new Error("Render worker was stopped.");
  }
}

const heartbeatTimer = setInterval(() => {
  if (!activeJob || heartbeatInFlight || activeLeaseError) return;
  heartbeatInFlight = true;
  void heartbeat(activeJob, activeProgress, activeStage)
    .catch((error) => {
      activeLeaseError = error instanceof Error ? error : new Error("Render worker lease was lost.");
      console.error("Periodic render heartbeat failed; stopping active render:", activeLeaseError);
      activeAbortController?.abort(activeLeaseError);
    })
    .finally(() => { heartbeatInFlight = false; });
}, 45_000);
heartbeatTimer.unref?.();

function runCapture(command, args, timeoutMs = 0) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = ""; let stderr = "";
    const timer = timeoutMs > 0
      ? setTimeout(() => child.kill("SIGKILL"), timeoutMs)
      : null;
    child.stdout.on("data", (c) => { stdout += c.toString(); });
    child.stderr.on("data", (c) => { stderr = (stderr + c.toString()).slice(-4000); });
    child.on("error", (error) => { if (timer) clearTimeout(timer); reject(error); });
    child.on("close", (code, signal) => {
      if (timer) clearTimeout(timer);
      if (code === 0) return resolve(stdout.trim());
      reject(new Error(signal === "SIGKILL"
        ? `${command} timed out after ${Math.round(timeoutMs / 1000)}s`
        : `${command} exited ${code}: ${stderr}`));
    });
  });
}

// Free voice fallback (worker only, never Vercel): if a scene's narration
// audio is missing from storage but the manifest has narration text and
// edge-tts is installed on this host, generate it here and fix durations.
async function generateSceneAudioWithEdgeTts(scene, destination) {
  const text = String(scene.narration || "").trim();
  if (!edgeTts || !text) return false;
  await mkdir(path.dirname(destination), { recursive: true });
  const voice = process.env.BRAHMA_EDGE_TTS_VOICE?.trim() || "en-US-AriaNeural";
  await runCapture(edgeTts, ["--voice", voice, "--text", text.slice(0, 5000), "--write-media", destination]);
  const probed = Number(await runCapture(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", destination]));
  if (Number.isFinite(probed) && probed > 0) scene.durationSeconds = probed;
  return true;
}

// Same allowlist as the generate-voiceover route; the payload voice is
// re-validated here because queue rows are the worker's trust boundary.
const ALLOWED_VOICES = new Set([
  "en-US-AndrewNeural", "en-US-ChristopherNeural", "en-US-BrianNeural",
  "en-US-GuyNeural", "en-US-EmmaNeural", "en-US-AriaNeural",
  "en-GB-RyanNeural", "en-GB-SoniaNeural", "en-IN-PrabhatNeural",
  "en-IN-NeerjaNeural", "en-IN-NeerjaExpressiveNeural",
  "hi-IN-MadhurNeural", "hi-IN-SwaraNeural", "en-US-AnaNeural",
]);

function clampVoiceSetting(value, fallback) {
  const number = Number(value);
  return Math.max(-50, Math.min(50, Math.round(Number.isFinite(number) ? number : fallback)));
}

function normalizeTtsText(value) {
  return String(value)
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2011\u2010]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function simplifyTtsText(value) {
  return normalizeTtsText(value).replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
}

// Free voiceover job (payload.kind === "voiceover"): queued by the
// generate-voiceover route when no paid TTS provider is connected.
// Generates every scene with edge-tts here, uploads audio + updated
// manifest, and writes voiceover_result back to the project. The
// caller completes the queue row directly (the render completion RPC
// would write render_result instead).
async function processVoiceoverJob(job) {
  if (!edgeTts) {
    throw new Error("Free voiceover needs edge-tts on the worker (set BRAHMA_EDGE_TTS_PATH).");
  }
  const userId = job.user_id;
  const mediaJobId = job.media_job_id;
  const root = path.join(workspaceRoot, job.id);
  const mediaRoot = path.join(root, mediaJobId);
  const manifestPath = path.join(mediaRoot, "manifest.json");
  await rm(root, { recursive: true, force: true });
  await mkdir(mediaRoot, { recursive: true });
  try {
    await downloadObject(userId, mediaJobId, "manifest.json", manifestPath);
  } catch (error) {
    const embedded = job.payload?.manifest;
    if (!embedded || typeof embedded !== "object") throw error;
    console.warn(`Manifest download failed (${error.message}); using queue payload manifest.`);
    await writeFile(manifestPath, JSON.stringify(embedded, null, 2));
  }
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (manifest.jobId !== mediaJobId || manifest.userId !== userId || manifest.projectId !== job.project_id) {
    throw new Error("Manifest owner/project does not match queued voiceover.");
  }
  if (!Array.isArray(manifest.scenes) || manifest.scenes.length === 0 || manifest.scenes.length > 180) {
    throw new Error("Manifest must contain between 1 and 180 scenes.");
  }
  if (!Number.isFinite(manifest.totalDurationSeconds) || manifest.totalDurationSeconds <= 0) {
    throw new Error("Manifest total duration must be positive.");
  }

  const payload = job.payload ?? {};
  const voice = ALLOWED_VOICES.has(payload.voice) ? payload.voice : "en-US-AndrewNeural";
  const rate = clampVoiceSetting(payload.rate, -5);
  const pitch = clampVoiceSetting(payload.pitch, -3);
  const requestedMinutes = Number(payload.targetVideoMinutes ?? manifest.durationDiagnostics?.targetVideoMinutes ?? 10);
  const targetVideoMinutes = Math.max(0.5, Math.min(30, Number.isFinite(requestedMinutes) ? requestedMinutes : 10));

  const sceneNumbers = new Set();
  for (const scene of manifest.scenes) {
    if (!Number.isInteger(scene.sceneNumber) || scene.sceneNumber < 1 || scene.sceneNumber > 180 || sceneNumbers.has(scene.sceneNumber)) {
      throw new Error("Manifest contains an invalid or duplicate scene number.");
    }
    sceneNumbers.add(scene.sceneNumber);
    if (!/^scene-\d{3}\.mp3$/.test(scene.fileName)) {
      throw new Error(`Scene ${scene.sceneNumber} has invalid audio metadata.`);
    }
    if (!String(scene.narration || "").trim() || String(scene.narration).length > 5000) {
      throw new Error(`Scene ${scene.sceneNumber} has invalid narration.`);
    }
  }

  const audioDir = path.join(mediaRoot, "audio");
  await mkdir(audioDir, { recursive: true });
  for (let i = 0; i < manifest.scenes.length; i++) {
    const scene = manifest.scenes[i];
    assertLease();
    await heartbeat(job, 5 + Math.floor((i / manifest.scenes.length) * 80),
      `generating free voice scene ${i + 1}/${manifest.scenes.length}`);
    const destination = path.join(audioDir, scene.fileName);
    const normalized = normalizeTtsText(scene.narration);
    const simplified = simplifyTtsText(scene.narration);
    let lastError = null;
    let generated = false;
    for (let attempt = 1; attempt <= 3 && !generated; attempt++) {
      assertLease();
      try {
        await runCapture(edgeTts, [
          "--voice", voice,
          `--rate=${rate >= 0 ? "+" : ""}${rate}%`,
          `--pitch=${pitch >= 0 ? "+" : ""}${pitch}Hz`,
          "--text", attempt <= 2 ? normalized : simplified || normalized,
          "--write-media", destination,
        ], 180_000);
        generated = true;
      } catch (error) {
        lastError = error;
        console.warn(`edge-tts failed for scene ${scene.sceneNumber} (attempt ${attempt}/3):`,
          error instanceof Error ? error.message : error);
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 5000));
      }
    }
    if (!generated) {
      throw new Error(`Free voice generation failed for scene ${scene.sceneNumber}: ${lastError instanceof Error ? lastError.message : "unknown error"}`);
    }
    try {
      const probed = Number(await runCapture(ffprobe,
        ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", destination], 30_000));
      if (Number.isFinite(probed) && probed > 0) {
        scene.durationSeconds = Number(probed.toFixed(3));
      }
    } catch (error) {
      // Keep the queued estimate rather than failing the whole job.
      console.warn(`ffprobe failed for scene ${scene.sceneNumber}; keeping estimated duration:`,
        error instanceof Error ? error.message : error);
    }
    scene.voiceProvider = "edge-tts";
    scene.providerVoiceName = voice;
    scene.providerVoiceId = null;
    scene.providerModel = "edge-tts";
    // edge-tts talks to a shared online service; a short gap between
    // scenes keeps long jobs from overwhelming it.
    if (i + 1 < manifest.scenes.length) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  const totalDurationSeconds = Number(
    manifest.scenes.reduce((sum, scene) => sum + Number(scene.durationSeconds || 0), 0).toFixed(3));
  const totalNarrationWords = manifest.scenes.reduce(
    (sum, scene) => sum + String(scene.narration).trim().split(/\s+/).filter(Boolean).length, 0);
  const targetDurationSeconds = Math.round(targetVideoMinutes * 60);
  const durationDifferenceSeconds = Number((totalDurationSeconds - targetDurationSeconds).toFixed(3));
  const durationDifferencePercent = Number(((durationDifferenceSeconds / targetDurationSeconds) * 100).toFixed(2));
  const durationDiagnostics = {
    targetVideoMinutes,
    targetDurationSeconds,
    actualDurationSeconds: totalDurationSeconds,
    durationDifferenceSeconds,
    durationDifferencePercent,
    durationTargetMet: Math.abs(durationDifferencePercent) <= 5,
    totalNarrationWords,
    effectiveWpm: totalDurationSeconds > 0
      ? Number((totalNarrationWords / (totalDurationSeconds / 60)).toFixed(1)) : 0,
  };

  manifest.status = "voiceover-ready";
  manifest.voice = { name: voice, rate, pitch, providers: ["edge-tts-free"] };
  manifest.totalDurationSeconds = totalDurationSeconds;
  manifest.durationDiagnostics = durationDiagnostics;
  manifest.voiceoverGeneratedAt = new Date().toISOString();
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));

  await heartbeat(job, 90, "uploading free voice audio");
  for (const scene of manifest.scenes) {
    assertLease();
    const body = await readFile(path.join(audioDir, scene.fileName));
    const { error } = await supabase.storage.from(bucket).upload(
      `${userId}/${mediaJobId}/audio/${scene.fileName}`, body,
      { contentType: "audio/mpeg", upsert: true, cacheControl: "3600" });
    if (error) throw new Error(`Could not persist audio/${scene.fileName}: ${error.message}`);
  }
  assertLease();
  const { error: manifestError } = await supabase.storage.from(bucket).upload(
    `${userId}/${mediaJobId}/manifest.json`, await readFile(manifestPath),
    { contentType: "application/json", upsert: true, cacheControl: "3600" });
  if (manifestError) throw new Error(`Could not persist manifest.json: ${manifestError.message}`);

  const voiceoverResult = {
    jobId: mediaJobId,
    status: "voiceover-ready",
    queueId: job.id,
    voice: manifest.voice,
    totalDurationSeconds,
    durationDiagnostics,
    sceneCount: manifest.scenes.length,
    scenes: manifest.scenes.map((scene) => ({
      sceneNumber: scene.sceneNumber,
      fileName: scene.fileName,
      durationSeconds: scene.durationSeconds,
    })),
  };

  assertLease();
  await heartbeat(job, 96, "saving project voiceover result");
  const { data: updated, error: projectError } = await supabase
    .from("youtube_ai_projects")
    .update({
      voice_settings: { voice, rate, pitch, providers: ["edge-tts-free"] },
      voiceover_job_id: mediaJobId,
      voiceover_result: voiceoverResult,
      updated_at: new Date().toISOString(),
    })
    .eq("id", job.project_id)
    .eq("user_id", userId)
    .select("id");
  if (projectError) throw new Error(`Could not save voiceover result: ${projectError.message}`);
  if (!updated || updated.length !== 1) {
    throw new Error("Could not save voiceover result for the owning project.");
  }

  await rm(root, { recursive: true, force: true });
  return voiceoverResult;
}

async function processJob(job) {
  const userId = job.user_id;
  const mediaJobId = job.media_job_id;
  const root = path.join(workspaceRoot, job.id);
  const mediaRoot = path.join(root, mediaJobId);
  const manifestPath = path.join(mediaRoot, "manifest.json");
  await rm(root, { recursive: true, force: true });
  await mkdir(mediaRoot, { recursive: true });
  try {
    await downloadObject(userId, mediaJobId, "manifest.json", manifestPath);
  } catch (error) {
    const embedded = job.payload?.manifest;
    if (!embedded || typeof embedded !== "object") throw error;
    console.warn(`Manifest download failed (${error.message}); using queue payload manifest.`);
    await writeFile(manifestPath, JSON.stringify(embedded, null, 2));
  }
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (manifest.jobId !== mediaJobId || manifest.userId !== userId || manifest.projectId !== job.project_id) {
    throw new Error("Manifest owner/project does not match queued render.");
  }
  if (!Array.isArray(manifest.scenes) || manifest.scenes.length === 0 || manifest.scenes.length > 180) {
    throw new Error("Manifest must contain between 1 and 180 scenes.");
  }
  if (!Number.isFinite(manifest.totalDurationSeconds) || manifest.totalDurationSeconds <= 0 || manifest.totalDurationSeconds > 1800) {
    throw new Error("Manifest total duration must be between 1 second and 30 minutes.");
  }
  const sceneNumbers = new Set();
  let summedSceneDuration = 0;
  for (const scene of manifest.scenes) {
    if (!Number.isInteger(scene.sceneNumber) || scene.sceneNumber < 1 || scene.sceneNumber > 180 || sceneNumbers.has(scene.sceneNumber)) {
      throw new Error("Manifest contains an invalid or duplicate scene number.");
    }
    sceneNumbers.add(scene.sceneNumber);
    if (!Number.isFinite(scene.durationSeconds) || scene.durationSeconds <= 0 || scene.durationSeconds > 1800) {
      throw new Error(`Scene ${scene.sceneNumber} has invalid duration.`);
    }
    summedSceneDuration += scene.durationSeconds;
  }
  if (summedSceneDuration > 1800.5) throw new Error("Combined scene duration exceeds the 30-minute render limit.");

  for (let i = 0; i < manifest.scenes.length; i++) {
    const scene = manifest.scenes[i];
    if (!/^scene-\d{3}\.mp3$/.test(scene.fileName) || !Number.isFinite(scene.durationSeconds) || scene.durationSeconds <= 0 || scene.durationSeconds > 1800) {
      throw new Error(`Scene ${scene.sceneNumber} has invalid audio metadata.`);
    }
    const audioDestination = path.join(mediaRoot, "audio", scene.fileName);
    try {
      await downloadObject(userId, mediaJobId, `audio/${scene.fileName}`, audioDestination);
    } catch (downloadError) {
      const generated = await generateSceneAudioWithEdgeTts(scene, audioDestination).catch(() => false);
      if (!generated) throw downloadError;
      console.log(`Scene ${scene.sceneNumber} audio missing; generated free edge-tts narration in worker`);
      manifest.totalDurationSeconds = manifest.scenes.reduce((sum, item) => sum + Number(item.durationSeconds || 0), 0);
    }
    if (!scene.visualAsset?.relativePath || !scene.visualAsset.relativePath.startsWith("visuals/") || path.posix.basename(safeRelativePath(scene.visualAsset.relativePath)) !== scene.visualAsset.fileName) {
      throw new Error(`Scene ${scene.sceneNumber} has invalid visual metadata.`);
    }
    await downloadObject(userId, mediaJobId, scene.visualAsset.relativePath, path.join(mediaRoot, ...scene.visualAsset.relativePath.split("/")));
    await heartbeat(job, Math.min(10, Math.floor((i / manifest.scenes.length) * 10)), "restoring media assets");
  }
  if (manifest.bgm?.enabled) {
    if (manifest.bgm.relativePath !== "bgm/background.wav") throw new Error("Invalid background music path.");
    await downloadObject(userId, mediaJobId, manifest.bgm.relativePath, path.join(mediaRoot, "bgm", "background.wav"));
  }

  const renderDir = path.join(mediaRoot, "render");
  const captionDir = path.join(renderDir, "captions");
  await mkdir(captionDir, { recursive: true });
  const rendered = [];
  for (let i = 0; i < manifest.scenes.length; i++) {
    const scene = manifest.scenes[i];
    const sceneName = `scene-${String(scene.sceneNumber).padStart(3, "0")}.mp4`;
    const sceneOutput = path.join(renderDir, sceneName);
    const captionPath = path.join(captionDir, `scene-${String(scene.sceneNumber).padStart(3, "0")}.png`);
    const caption = scene.caption?.trim() || String(scene.narration || "").split(/\s+/).slice(0, 9).join(" ");
    await makeCaption(captionPath, caption);
    const visualPath = path.join(mediaRoot, ...scene.visualAsset.relativePath.split("/"));
    const audioPath = path.join(mediaRoot, "audio", scene.fileName);
    const duration = Number(scene.durationSeconds);
    await run(ffmpeg, [
      "-y", "-stream_loop", "-1", "-i", visualPath, "-i", audioPath, "-loop", "1", "-i", captionPath,
      "-filter_complex",
      `[0:v]scale=2048:1152:force_original_aspect_ratio=increase,crop=2048:1152,zoompan=z='min(zoom+0.00035,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,setsar=1,fade=t=in:st=0:d=0.20,fade=t=out:st=${Math.max(0, duration - 0.20).toFixed(3)}:d=0.20[base];[base][2:v]overlay=(W-w)/2:H-h-90[v];[1:a]volume=1.0[voice]`,
      "-map", "[v]", "-map", "[voice]", "-t", duration.toFixed(3),
      "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", sceneOutput,
    ]);
    rendered.push(sceneName);
    await heartbeat(job, 10 + Math.floor(((i + 1) / manifest.scenes.length) * 75), `rendering scene ${i + 1}/${manifest.scenes.length}`);
  }

  const concatFile = path.join(renderDir, "concat.txt");
  await writeFile(concatFile, rendered.map((name) => `file '${name}'`).join("\n") + "\n");
  const concatenated = path.join(renderDir, "concatenated-video.mp4");
  const finalPath = path.join(mediaRoot, "final-video.mp4");
  await run(ffmpeg, ["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", "-movflags", "+faststart", concatenated]);
  await heartbeat(job, 90, "mixing final audio");
  const voiceGain = Math.max(0, Math.min(100, Math.round(job.payload?.voiceVolumePercent ?? 100))) / 100;
  const musicGain = Math.max(0, Math.min(100, Math.round(job.payload?.musicVolumePercent ?? 8))) / 100;
  if (manifest.bgm?.enabled) {
    const total = Math.max(0.1, Number(manifest.totalDurationSeconds) || 0.1);
    await run(ffmpeg, ["-y", "-i", concatenated, "-stream_loop", "-1", "-i", path.join(mediaRoot, "bgm", "background.wav"),
      "-filter_complex", `[0:a]volume=${voiceGain.toFixed(4)}[voice];[1:a]volume=${musicGain.toFixed(4)},afade=t=in:st=0:d=1.5,afade=t=out:st=${Math.max(0, total - 2).toFixed(3)}:d=2[bgm];[voice][bgm]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`,
      "-map", "0:v:0", "-map", "[aout]", "-t", total.toFixed(3), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", finalPath]);
  } else {
    await run(ffmpeg, ["-y", "-i", concatenated, "-filter:a", `volume=${voiceGain.toFixed(4)}`, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", finalPath]);
  }

  assertLease();
  const renderedAt = new Date().toISOString();
  const renderVersion = job.idempotency_key || crypto.randomUUID();
  const result = {
    jobId: mediaJobId, status: "render-ready", fileName: "final-video.mp4",
    sceneCount: rendered.length, totalDurationSeconds: manifest.totalDurationSeconds,
    renderedAt, renderVersion, rerendered: job.payload?.forceRerender === true,
    audioMix: { voicePercent: Math.round(voiceGain * 100), musicPercent: manifest.bgm?.enabled ? Math.round(musicGain * 100) : 0 },
  };
  // A rerender invalidates a thumbnail made for the previous video version,
  // matching the synchronous renderer's behavior.
  manifest.thumbnail = undefined;
  manifest.status = "render-ready";
  manifest.render = { fileName: "final-video.mp4", relativePath: "final-video.mp4", sceneCount: rendered.length, renderedAt, renderVersion, audioMix: result.audioMix };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  await heartbeat(job, 95, "uploading final artifacts");

  for (const [relative, local] of [
    ["render/concatenated-video.mp4", concatenated],
    ["final-video.mp4", finalPath],
    ["manifest.json", manifestPath],
  ]) {
    assertLease();
    const body = await readFile(local);
    const contentType = relative.endsWith(".json") ? "application/json" : "video/mp4";
    const { error } = await supabase.storage.from(bucket).upload(`${userId}/${mediaJobId}/${relative}`, body, { contentType, upsert: true, cacheControl: "3600" });
    if (error) throw new Error(`Could not persist ${relative}: ${error.message}`);
  }

  assertLease();
  await heartbeat(job, 98, "saving project render result");
  await rm(root, { recursive: true, force: true });
  return result;
}

// Returns "empty" | "succeeded" | "failed". Throws only on queue claim errors.
async function runOnce() {
  const { data, error } = await supabase.rpc("claim_youtube_ai_render_job", { p_worker_id: workerId });
  if (error) throw new Error(`Queue claim failed: ${error.message}`);
  const job = Array.isArray(data) ? data[0] : data;
  if (!job) return "empty";
  const isVoiceover = job.payload?.kind === "voiceover";
  console.log(`Claimed ${isVoiceover ? "voiceover" : "render"} job ${job.id}`);
  activeJob = job;
  activeProgress = 1;
  activeStage = "starting worker";
  activeAbortController = new AbortController();
  activeLeaseError = null;
  heartbeatInFlight = false;
  try {
    const result = isVoiceover ? await processVoiceoverJob(job) : await processJob(job);
    assertLease();
    if (isVoiceover) {
      // The render completion RPC writes render_result; voiceover
      // already saved voiceover_result, so complete the row directly
      // while this worker still owns the lease.
      const { data: completedRows, error: completionError } = await supabase
        .from("youtube_ai_render_jobs")
        .update({
          status: "succeeded",
          progress: 100,
          stage: "complete",
          result,
          error_message: null,
          finished_at: new Date().toISOString(),
          heartbeat_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id)
        .eq("worker_id", workerId)
        .eq("status", "processing")
        .select("id");
      if (completionError || !completedRows || completedRows.length !== 1) {
        throw new Error(`Could not complete voiceover job: ${completionError?.message || "worker lease was lost"}`);
      }
    } else {
      const { data: completed, error: completionError } = await supabase.rpc(
        "complete_youtube_ai_render_job",
        { p_job_id: job.id, p_worker_id: workerId, p_result: result }
      );
      if (completionError || completed !== true) {
        throw new Error(`Could not atomically complete render job: ${completionError?.message || "worker lease was lost"}`);
      }
    }
    console.log(`${isVoiceover ? "Voiceover" : "Render"} job ${job.id} complete`);
    return "succeeded";
  } catch (error) {
    const leaseWasLost = Boolean(activeLeaseError);
    const message = error instanceof Error ? error.message : "Unknown worker error";
    console.error(`${isVoiceover ? "Voiceover" : "Render"} job ${job.id} failed:`, message);
    if (!leaseWasLost) {
      const retry = job.attempt_count < job.max_attempts;
      await supabase.from("youtube_ai_render_jobs").update({
        status: retry ? "queued" : "failed",
        stage: retry ? "retry queued" : "failed",
        error_message: message.slice(0, 2000),
        finished_at: retry ? null : new Date().toISOString(),
        worker_id: null, locked_at: null, heartbeat_at: null, updated_at: new Date().toISOString(),
      }).eq("id", job.id).eq("worker_id", workerId).eq("status", "processing");
    }
    return "failed";
  } finally {
    activeJob = null;
    activeAbortController = null;
    activeLeaseError = null;
  }
}

async function loop() {
  console.log(`Brahma AI Studio render worker ${workerId} polling every ${pollMs}ms`);
  while (true) {
    try {
      const outcome = await runOnce();
      if (outcome === "empty") await new Promise((resolve) => setTimeout(resolve, pollMs));
    } catch (error) {
      console.error("Render worker polling error:", error);
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  }
}

await mkdir(workspaceRoot, { recursive: true });
if (oneShot) {
  let processed = 0;
  let failures = 0;
  while (processed < maxJobs) {
    let outcome;
    try { outcome = await runOnce(); } catch (error) {
      console.error("One-shot worker error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
    if (outcome === "empty") break;
    processed += 1;
    if (outcome === "failed") failures += 1;
  }
  console.log(processed === 0 ? "No queued render jobs; exiting." : `One-shot worker processed ${processed} job(s), ${failures} failed.`);
  process.exit(failures > 0 ? 1 : 0);
}
await loop();
