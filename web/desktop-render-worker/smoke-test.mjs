import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";

const ffmpeg = process.env.BRAHMA_FFMPEG_PATH?.trim() || "ffmpeg";
const ffprobe = process.env.BRAHMA_FFPROBE_PATH?.trim() || "ffprobe";

function run(command, args, capture = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", capture ? "pipe" : "ignore", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", chunk => { stdout = (stdout + chunk.toString()).slice(-20000); });
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-5000); });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(capture ? stdout : "") : reject(new Error(`${path.basename(command)} exited ${code}: ${stderr}`)));
  });
}

const root = await mkdtemp(path.join(tmpdir(), "brahma-render-smoke-"));
try {
  const renderDir = path.join(root, "render");
  await mkdir(renderDir, { recursive: true });
  const visual = path.join(root, "visual.png");
  const audio = path.join(root, "voice.wav");
  const caption = path.join(root, "caption.png");
  const scene = path.join(renderDir, "scene-001.mp4");
  const concat = path.join(renderDir, "concat.txt");
  const concatenated = path.join(renderDir, "concatenated.mp4");
  const finalPath = path.join(root, "final-video.mp4");

  const visualSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#26364a"/><circle cx="800" cy="450" r="220" fill="#8fc7ff"/></svg>';
  const captionSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="220"><rect x="40" y="20" width="1520" height="180" rx="28" fill="black" fill-opacity="0.58"/><text x="800" y="132" text-anchor="middle" font-family="Arial" font-size="58" font-weight="700" fill="white" stroke="black" stroke-width="5" paint-order="stroke">Brahma render smoke test</text></svg>';
  await sharp(Buffer.from(visualSvg)).png().toFile(visual);
  await sharp(Buffer.from(captionSvg)).png().toFile(caption);
  await run(ffmpeg, ["-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "pcm_s16le", audio]);

  const duration = 2;
  await run(ffmpeg, [
    "-y", "-loop", "1", "-i", visual, "-i", audio, "-loop", "1", "-i", caption,
    "-filter_complex",
    `[0:v]scale=2048:1152:force_original_aspect_ratio=increase,crop=2048:1152,zoompan=z='min(zoom+0.00035,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,setsar=1,fade=t=in:st=0:d=0.20,fade=t=out:st=${Math.max(0, duration - 0.20).toFixed(3)}:d=0.20[base];[base][2:v]overlay=(W-w)/2:H-h-90[v];[1:a]volume=1.0[voice]`,
    "-map", "[v]", "-map", "[voice]", "-t", duration.toFixed(3),
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", scene,
  ]);
  await writeFile(concat, "file 'scene-001.mp4'\n");
  await run(ffmpeg, ["-y", "-f", "concat", "-safe", "0", "-i", concat, "-c", "copy", "-movflags", "+faststart", concatenated]);
  await run(ffmpeg, ["-y", "-i", concatenated, "-filter:a", "volume=1.0000", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", finalPath]);

  const metadata = JSON.parse(await run(ffprobe, [
    "-v", "error", "-show_entries", "format=format_name,duration",
    "-show_entries", "stream=codec_type,codec_name", "-of", "json", finalPath,
  ], true));
  const formats = String(metadata.format?.format_name || "").split(",");
  const seconds = Number(metadata.format?.duration);
  const streams = Array.isArray(metadata.streams) ? metadata.streams : [];
  if (!formats.some(name => name === "mp4" || name === "mov") ||
      !Number.isFinite(seconds) || Math.abs(seconds - duration) > 0.5 ||
      !streams.some(stream => stream.codec_type === "video") ||
      !streams.some(stream => stream.codec_type === "audio")) {
    throw new Error("FFprobe did not validate the generated MP4 as expected.");
  }
  const { size } = await import("node:fs/promises").then(fs => fs.stat(finalPath));
  if (size <= 0) throw new Error("Smoke-test MP4 is empty.");
  console.log(`Render smoke test passed: ${seconds.toFixed(2)}s MP4, ${size} bytes, audio+video.`);
} finally {
  await rm(root, { recursive: true, force: true });
}
