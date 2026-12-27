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
const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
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

function runCapture(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = ""; let stderr = "";
    child.stdout.on("data", (c) => { stdout += c.toString(); });
    child.stderr.on("data", (c) => { stderr = (stderr + c.toString()).slice(-4000); });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve(stdout.trim()) : reject(new Error(`${command} exited ${code}: ${stderr}`)));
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

async function processJob(job) {
  const userId = job.user_id;
  const mediaJobId = job.media_job_id;
  const root = path.join(workspaceRoot, job.id);
  const mediaRoot = path.join(root, mediaJobId);
  const manifestPath = path.join(mediaRoot, "manifest.json");
  await rm(root, { recursive: true, force: true });
  await mkdir(mediaRoot, { recursive: true });
  await downloadObject(userId, mediaJobId, "manifest.json", manifestPath);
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
  console.log(`Claimed render job ${job.id}`);
  activeJob = job;
  activeProgress = 1;
  activeStage = "starting worker";
  activeAbortController = new AbortController();
  activeLeaseError = null;
  heartbeatInFlight = false;
  try {
    const result = await processJob(job);
    assertLease();
    const { data: completed, error: completionError } = await supabase.rpc(
      "complete_youtube_ai_render_job",
      { p_job_id: job.id, p_worker_id: workerId, p_result: result }
    );
    if (completionError || completed !== true) {
      throw new Error(`Could not atomically complete render job: ${completionError?.message || "worker lease was lost"}`);
    }
    console.log(`Render job ${job.id} complete`);
    return "succeeded";
  } catch (error) {
    const leaseWasLost = Boolean(activeLeaseError);
    const message = error instanceof Error ? error.message : "Unknown render error";
    console.error(`Render job ${job.id} failed:`, message);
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
