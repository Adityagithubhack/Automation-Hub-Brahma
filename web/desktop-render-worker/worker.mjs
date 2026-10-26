import { createClient } from "@supabase/supabase-js";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";

const apiBase = process.env.BRAHMA_API_BASE_URL?.replace(/\/$/, "");
const deviceCredential = process.env.BRAHMA_DEVICE_CREDENTIAL;
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const bucket = process.env.BRAHMA_MEDIA_BUCKET?.trim() || "brahma-private-media";
const ffmpeg = process.env.BRAHMA_FFMPEG_PATH?.trim() || "ffmpeg";
const ffprobe = process.env.BRAHMA_FFPROBE_PATH?.trim() || "ffprobe";
const pollMs = Math.max(3000, Number(process.env.BRAHMA_RENDER_POLL_MS) || 8000);
const root = path.resolve(process.env.BRAHMA_RENDER_WORKSPACE || path.join(tmpdir(), "brahma-desktop-render"));
const workerId = os.hostname();

if (!apiBase || !deviceCredential || !supabaseUrl || !publishableKey) {
  throw new Error("Set BRAHMA_API_BASE_URL, BRAHMA_DEVICE_CREDENTIAL, NEXT_PUBLIC_SUPABASE_URL, and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
}
if (!/^https:\/\//i.test(apiBase)) throw new Error("BRAHMA_API_BASE_URL must use HTTPS.");
const supabase = createClient(supabaseUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function api(action, payload = {}) {
  const response = await fetch(`${apiBase}/api/youtube/ai-studio/render-workers/jobs`, {
    method: "POST",
    headers: { authorization: `Bearer ${deviceCredential}`, "content-type": "application/json" },
    body: JSON.stringify({ action, ...payload }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Brahma API failed (${response.status})`);
  return body;
}

let activeJobId = null;
let activeProgress = 1;
let activeStage = "starting worker";
let heartbeatInFlight = false;

async function reportProgress(jobId, progress, stage) {
  activeProgress = Math.max(activeProgress, progress);
  activeStage = stage;
  await api("heartbeat", { jobId, progress: activeProgress, stage: activeStage });
}

const heartbeatTimer = setInterval(() => {
  if (!activeJobId || heartbeatInFlight) return;
  heartbeatInFlight = true;
  void reportProgress(activeJobId, activeProgress, activeStage)
    .catch(error => console.error("Periodic render heartbeat failed:", error instanceof Error ? error.message : error))
    .finally(() => { heartbeatInFlight = false; });
}, 30_000);
heartbeatTimer.unref?.();

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-5000); });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error(`${path.basename(command)} exited ${code}: ${stderr}`)));
  });
}

let activeThreadLimit = Math.max(1, os.availableParallelism());

function runFfmpeg(args) {
  const outputArgs = [...args];
  outputArgs.splice(Math.max(0, outputArgs.length - 1), 0, "-threads", String(activeThreadLimit));
  return run(ffmpeg, outputArgs);
}

function capture(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout = (stdout + chunk.toString()).slice(-20000); });
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-5000); });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(stdout) : reject(new Error(`${path.basename(command)} exited ${code}: ${stderr}`)));
  });
}

async function validateMp4(filePath, expectedDuration) {
  const raw = await capture(ffprobe, [
    "-v", "error", "-show_entries", "format=format_name,duration",
    "-show_entries", "stream=codec_type,codec_name", "-of", "json", filePath,
  ]);
  const metadata = JSON.parse(raw);
  const formatNames = String(metadata.format?.format_name || "").split(",");
  const duration = Number(metadata.format?.duration);
  const streams = Array.isArray(metadata.streams) ? metadata.streams : [];
  if (!formatNames.some(name => name === "mp4" || name === "mov") ||
      !Number.isFinite(duration) || duration <= 0 ||
      Math.abs(duration - expectedDuration) > Math.max(3, expectedDuration * 0.08) ||
      !streams.some(stream => stream.codec_type === "video") ||
      !streams.some(stream => stream.codec_type === "audio")) {
    throw new Error("FFprobe validation failed: output must be a playable MP4 with audio/video and expected duration.");
  }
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

async function download(url, destination) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Asset download failed (${response.status}).`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) throw new Error("Downloaded an empty media asset.");
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, buffer);
}

async function render(job) {
  const workspace = path.join(root, job.id);
  activeJobId = job.id;
  activeProgress = Math.max(1, Number(job.progress) || 1);
  activeStage = "starting desktop render";
  const requestedLimit = Number(job.resourceLimitPercent);
  const resourceLimitPercent = Number.isFinite(requestedLimit) ? Math.max(10, Math.min(100, Math.round(requestedLimit))) : 50;
  activeThreadLimit = Math.max(1, Math.ceil(os.availableParallelism() * resourceLimitPercent / 100));
  try {
    await rm(workspace, { recursive: true, force: true });
    await mkdir(workspace, { recursive: true });
    const grant = await api("grant-media", { jobId: job.id });
    const manifest = grant.manifest;
    const scenes = manifest.scenes;
    if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 180) throw new Error("Unsupported scene count.");
    if (!Number.isFinite(manifest.totalDurationSeconds) || manifest.totalDurationSeconds <= 0 || manifest.totalDurationSeconds > 1800) throw new Error("Render duration is outside the allowed range.");

    const assets = new Map(grant.assets.map(asset => [asset.path, asset.url]));
    for (const asset of grant.assets) {
      const destination = path.join(workspace, ...asset.path.split("/"));
      const resolved = path.resolve(destination);
      if (!resolved.startsWith(workspace + path.sep)) throw new Error("Asset path escaped the worker workspace.");
      await download(asset.url, destination);
    }

    const renderDir = path.join(workspace, "render");
    const captionDir = path.join(renderDir, "captions");
    await mkdir(captionDir, { recursive: true });
    const rendered = [];
    const workerIdForJob = `desktop:${job.id}`;
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const sceneNumber = String(scene.sceneNumber).padStart(3, "0");
      const sceneName = `scene-${sceneNumber}.mp4`;
      const visualPath = path.join(workspace, ...scene.visualAsset.relativePath.split("/"));
      const audioPath = path.join(workspace, "audio", scene.fileName);
      const captionPath = path.join(captionDir, `scene-${sceneNumber}.png`);
      const outputPath = path.join(renderDir, sceneName);
      await makeCaption(captionPath, scene.caption?.trim() || String(scene.narration || "").split(/\s+/).slice(0, 9).join(" "));
      const duration = Number(scene.durationSeconds);
      await runFfmpeg([
        "-y", "-stream_loop", "-1", "-i", visualPath, "-i", audioPath, "-loop", "1", "-i", captionPath,
        "-filter_complex",
        `[0:v]scale=2048:1152:force_original_aspect_ratio=increase,crop=2048:1152,zoompan=z='min(zoom+0.00035,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,setsar=1,fade=t=in:st=0:d=0.20,fade=t=out:st=${Math.max(0, duration - 0.20).toFixed(3)}:d=0.20[base];[base][2:v]overlay=(W-w)/2:H-h-90[v];[1:a]volume=1.0[voice]`,
        "-map", "[v]", "-map", "[voice]", "-t", duration.toFixed(3),
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", outputPath,
      ]);
      rendered.push(sceneName);
      await reportProgress(job.id, 10 + Math.floor(((i + 1) / scenes.length) * 75), `rendering scene ${i + 1}/${scenes.length}`);
    }

    const concatFile = path.join(renderDir, "concat.txt");
    await writeFile(concatFile, rendered.map(name => `file '${name}'`).join("\n") + "\n");
    const concatenated = path.join(renderDir, "concatenated-video.mp4");
    const finalPath = path.join(workspace, "final-video.mp4");
    await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", "-movflags", "+faststart", concatenated]);
    await reportProgress(job.id, 90, "mixing final audio");

    const voiceGain = Math.max(0, Math.min(100, Math.round(job.payload?.voiceVolumePercent ?? 100))) / 100;
    const musicGain = Math.max(0, Math.min(100, Math.round(job.payload?.musicVolumePercent ?? 8))) / 100;
    if (manifest.bgm?.enabled) {
      const bgmPath = path.join(workspace, "bgm", "background.wav");
      const total = Math.max(0.1, Number(manifest.totalDurationSeconds));
      await runFfmpeg(["-y", "-i", concatenated, "-stream_loop", "-1", "-i", bgmPath,
        "-filter_complex", `[0:a]volume=${voiceGain.toFixed(4)}[voice];[1:a]volume=${musicGain.toFixed(4)},afade=t=in:st=0:d=1.5,afade=t=out:st=${Math.max(0,total-2).toFixed(3)}:d=2[bgm];[voice][bgm]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`,
        "-map", "0:v:0", "-map", "[aout]", "-t", total.toFixed(3), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", finalPath]);
    } else {
      await runFfmpeg(["-y", "-i", concatenated, "-filter:a", `volume=${voiceGain.toFixed(4)}`, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", finalPath]);
    }

    const info = await (await import("node:fs/promises")).stat(finalPath);
    if (!info.isFile() || info.size <= 0 || info.size > 512 * 1024 * 1024) throw new Error("Final MP4 is empty or exceeds the 512 MiB desktop upload limit.");
    await validateMp4(finalPath, Number(manifest.totalDurationSeconds));
    await reportProgress(job.id, 95, "uploading final video");
    const outputBuffer = await readFile(finalPath);
    const { error: uploadError } = await supabase.storage.from(bucket).uploadToSignedUrl(grant.output.path, grant.output.token, outputBuffer, {
      contentType: "video/mp4",
      upsert: true,
    });
    if (uploadError) throw new Error(`Final video upload failed: ${uploadError.message}`);

    const result = {
      fileName: "final-video.mp4",
      sceneCount: scenes.length,
      totalDurationSeconds: manifest.totalDurationSeconds,
      renderedAt: new Date().toISOString(),
      renderVersion: 1,
      audioMix: { voicePercent: Math.round(voiceGain * 100), musicPercent: manifest.bgm?.enabled ? Math.round(musicGain * 100) : 0 },
    };
    await api("complete", { jobId: job.id, result });
    console.log(`Completed render job ${job.id}`);
  } finally {
    if (activeJobId === job.id) activeJobId = null;
    await rm(workspace, { recursive: true, force: true });
  }
}

async function main() {
  await mkdir(root, { recursive: true });
  console.log(`Brahma desktop render worker on ${workerId}; polling every ${pollMs}ms`);
  while (true) {
    try {
      const { job } = await api("claim");
      if (job) {
        console.log(`Claimed render job ${job.id}`);
        try {
          await render(job);
        } catch (error) {
          const message = (error instanceof Error ? error.message : String(error)).slice(0, 1800);
          console.error(`Render job ${job.id} failed:`, message);
          try {
            const failure = await api("fail", { jobId: job.id, error: message });
            console.error(`Render job ${job.id}: ${failure.retryScheduled ? "retry queued" : "marked failed"}.`);
          } catch (reportError) {
            console.error(`Could not report failure for render job ${job.id}:`, reportError instanceof Error ? reportError.message : reportError);
          }
        }
        continue;
      }
    } catch (error) {
      console.error("Worker polling failed:", error instanceof Error ? error.message : error);
    }
    await new Promise(resolve => setTimeout(resolve, pollMs));
  }
}

await main();
