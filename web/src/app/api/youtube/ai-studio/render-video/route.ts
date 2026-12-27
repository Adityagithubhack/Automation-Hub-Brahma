import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { spawn } from "child_process";

import sharp from "sharp";

import {
  BRAHMA_VIDEO_JOBS_ROOT,
} from "@/lib/youtube/media-storage";

import { createClient } from "@/lib/supabase/server";
import { persistMediaJobFile, restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  resolveFfmpegPath,
} from "@/lib/audio/runtime";

export const runtime = "nodejs";
export const maxDuration = 300;

type VoiceManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;
  totalDurationSeconds: number;
  bgm?: {
    enabled: boolean;
    provider: string;
    model: string;
    fileName: string;
    relativePath: string;
    durationSeconds: number;
    prompt: string;
    negativePrompt?: string;
    cfg?: number;
    generatedAt?: string;
  };
  scenes: {
    sceneNumber: number;
    fileName: string;
    durationSeconds: number;
    narration: string;
    caption?: string;
    visualAsset?: {
      provider: "pexels";
      pexelsVideoId: number;
      fileName: string;
      relativePath: string;
      sourceUrl: string;
      creatorName: string;
      creatorUrl: string;
      width: number;
      height: number;
      durationSeconds: number;
      resolvedQuery: string;
    };
  }[];
};

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildCaptionLines(text: string) {
  const words = text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 14);

  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current
      ? `${current} ${word}`
      : word;

    if (candidate.length > 34 && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines.slice(0, 2);
}

async function createCaptionPng(
  outputPath: string,
  caption: string
) {
  const lines = buildCaptionLines(caption);

  if (!lines.length) {
    return;
  }

  const lineHeight = 74;
  const firstY = lines.length === 1 ? 132 : 96;

  const textSvg = lines
    .map(
      (line, index) =>
        `<text x="800" y="${firstY + index * lineHeight}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="58" font-weight="700" fill="white" stroke="black" stroke-width="5" paint-order="stroke">${escapeXml(line)}</text>`
    )
    .join("");

  const svg = `
    <svg width="1600" height="220"
      xmlns="http://www.w3.org/2000/svg">
      <rect
        x="40"
        y="20"
        width="1520"
        height="180"
        rx="28"
        fill="black"
        fill-opacity="0.58"
      />
      ${textSvg}
    </svg>
  `;

  await sharp(Buffer.from(svg))
    .png()
    .toFile(outputPath);
}

function runCommand(
  command: string,
  args: string[]
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "ignore", "pipe"],
    });

    let stderr = "";

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", reject);

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(
        new Error(
          `FFmpeg exited with code ${code}: ${stderr.slice(-3000)}`
        )
      );
    });
  });
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      jobId?: string;
      forceRerender?: boolean;
      renderRequestId?: string;
      voiceVolumePercent?: number;
      musicVolumePercent?: number;
    };

    const jobId = body.jobId?.trim();

    const clampPercent = (
      value: unknown,
      fallback: number
    ) => {
      if (
        typeof value !== "number" ||
        !Number.isFinite(value)
      ) {
        return fallback;
      }

      return Math.max(
        0,
        Math.min(
          100,
          Math.round(value)
        )
      );
    };

    const voiceVolumePercent =
      clampPercent(
        body.voiceVolumePercent,
        100
      );

    const musicVolumePercent =
      clampPercent(
        body.musicVolumePercent,
        8
      );

    const voiceGain =
      voiceVolumePercent / 100;

    const musicGain =
      musicVolumePercent / 100;

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(jobId)
    ) {
      return NextResponse.json(
        { error: "Invalid video job ID." },
        { status: 400 }
      );
    }

    const jobsRoot =
      BRAHMA_VIDEO_JOBS_ROOT;

    const jobDirectory = path.resolve(
      jobsRoot,
      jobId
    );

    if (
      path.dirname(jobDirectory) !== jobsRoot
    ) {
      return NextResponse.json(
        { error: "Invalid video job path." },
        { status: 400 }
      );
    }

    const manifestPath = path.join(
      jobDirectory,
      "manifest.json"
    );

    let manifest: VoiceManifest;
    try {
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as VoiceManifest;
    } catch {
      // Serverless instances do not share local disks; restore the manifest
      // from the authenticated user's private object namespace.
      await restoreMediaJobFile(user.id, jobId, "manifest.json", manifestPath);
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as VoiceManifest;
    }

    if (
      manifest.jobId !== jobId ||
      manifest.userId !== user.id
    ) {
      return NextResponse.json(
        { error: "Video job not found." },
        { status: 404 }
      );
    }

    const {
      data: project,
      error: projectError,
    } = await supabase
      .from("youtube_ai_projects")
      .select("id, user_id, status")
      .eq("id", manifest.projectId)
      .eq("user_id", user.id)
      .eq("status", "approved")
      .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: "Approved AI Studio project not found." },
        { status: 404 }
      );
    }

    // Restore source assets from durable storage when this request lands
    // on a different serverless instance than the generation requests.
    for (const scene of manifest.scenes) {
      // Manifest data is persisted outside this request and must not be allowed
      // to escape the isolated job directory when restored to local disk.
      if (
        typeof scene.fileName !== "string" ||
        !/^scene-\d{3}\.mp3$/.test(scene.fileName)
      ) {
        throw new Error("Invalid audio filename in media manifest.");
      }

      const audioRelativePath = `audio/${scene.fileName}`;
      try {
        await readFile(path.join(jobDirectory, audioRelativePath));
      } catch {
        await restoreMediaJobFile(user.id, jobId, audioRelativePath, path.join(jobDirectory, audioRelativePath));
      }

      const visualRelativePath = scene.visualAsset?.relativePath;
      if (visualRelativePath) {
        // Only restore a visual declared in the manifest, after rejecting
        // traversal, absolute paths, and alternate-platform separators.
        const visualSegments = visualRelativePath.split("/");
        if (
          !visualRelativePath.startsWith("visuals/") ||
          visualRelativePath.includes("\\") ||
          path.isAbsolute(visualRelativePath) ||
          visualSegments.some(
            (segment) =>
              !segment ||
              segment === "." ||
              segment === ".." ||
              segment.trim() !== segment
          )
        ) {
          throw new Error("Invalid visual asset path in media manifest.");
        }
        const visualPath = path.join(jobDirectory, visualRelativePath);
        try {
          await readFile(visualPath);
        } catch {
          await restoreMediaJobFile(user.id, jobId, visualRelativePath, visualPath);
        }
      }
    }

    if (manifest.bgm?.enabled && manifest.bgm.relativePath) {
      if (manifest.bgm.relativePath !== "bgm/background.wav") {
        throw new Error("Invalid background music path in media manifest.");
      }
      try {
        await readFile(path.join(jobDirectory, "bgm", "background.wav"));
      } catch {
        await restoreMediaJobFile(user.id, jobId, manifest.bgm.relativePath, path.join(jobDirectory, "bgm", "background.wav"));
      }
    }

    if (!manifest.scenes.length) {
      return NextResponse.json(
        { error: "Voiceover job contains no scenes." },
        { status: 400 }
      );
    }

    const ffmpegPath = resolveFfmpegPath();

    const renderDirectory = path.join(
      jobDirectory,
      "render"
    );

    await mkdir(renderDirectory, {
      recursive: true,
    });

    const captionDirectory = path.join(
      renderDirectory,
      "captions"
    );

    await mkdir(captionDirectory, {
      recursive: true,
    });

    const renderedScenes: string[] = [];

    for (const scene of manifest.scenes) {
      const audioPath = path.join(
        jobDirectory,
        "audio",
        scene.fileName
      );

      const sceneFileName = `scene-${String(
        scene.sceneNumber
      ).padStart(3, "0")}.mp4`;

      const sceneOutputPath = path.join(
        renderDirectory,
        sceneFileName
      );

      if (!scene.visualAsset?.relativePath) {
        throw new Error(
          `Scene ${scene.sceneNumber} has no resolved visual asset.`
        );
      }

      const visualRelativePath = scene.visualAsset.relativePath;
      const visualSegments =
        typeof visualRelativePath === "string"
          ? visualRelativePath.split("/")
          : [];

      if (
        !visualRelativePath.startsWith("visuals/") ||
        visualRelativePath.includes("\\") ||
        path.isAbsolute(visualRelativePath) ||
        visualSegments.some(
          (segment) =>
            !segment ||
            segment === "." ||
            segment === ".." ||
            segment.trim() !== segment
        ) ||
        path.posix.basename(visualRelativePath) !== scene.visualAsset.fileName
      ) {
        throw new Error(
          `Scene ${scene.sceneNumber} has an invalid visual asset path.`
        );
      }

      const visualPath = path.join(
        jobDirectory,
        ...visualSegments
      );

      if (
        !Number.isFinite(scene.durationSeconds) ||
        scene.durationSeconds <= 0 ||
        scene.durationSeconds > 1800
      ) {
        throw new Error(
          `Scene ${scene.sceneNumber} has an invalid duration.`
        );
      }

      const sceneDuration = Math.max(
        0.1,
        scene.durationSeconds
      );

      const captionText =
        scene.caption?.trim() ||
        scene.narration
          .replace(/\s+/g, " ")
          .trim()
          .split(" ")
          .slice(0, 9)
          .join(" ");

      const captionPath = path.join(
        captionDirectory,
        `scene-${String(
          scene.sceneNumber
        ).padStart(3, "0")}.png`
      );

      await createCaptionPng(
        captionPath,
        captionText
      );

      await runCommand(ffmpegPath, [
        "-y",
        "-stream_loop",
        "-1",
        "-i",
        visualPath,
        "-i",
        audioPath,
        "-loop",
        "1",
        "-i",
        captionPath,
        "-filter_complex",
        `[0:v]scale=2048:1152:force_original_aspect_ratio=increase,crop=2048:1152,zoompan=z='min(zoom+0.00035,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,setsar=1,fade=t=in:st=0:d=0.20,fade=t=out:st=${Math.max(0, sceneDuration - 0.20).toFixed(3)}:d=0.20[base];[base][2:v]overlay=(W-w)/2:H-h-90[v];[1:a]volume=1.0000[voice]`,
        "-map",
        "[v]",
        "-map",
        "[voice]",
        "-t",
        sceneDuration.toFixed(3),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        sceneOutputPath,
      ]);

      renderedScenes.push(sceneFileName);
    }

    const concatPath = path.join(
      renderDirectory,
      "concat.txt"
    );

    const concatContents = renderedScenes
      .map(
        (fileName) =>
          `file '${fileName.replace(/'/g, "'\\''")}'`
      )
      .join("\n");

    await writeFile(
      concatPath,
      `${concatContents}\n`,
      "utf8"
    );

    const finalFileName = "final-video.mp4";

    const finalOutputPath = path.join(
      jobDirectory,
      finalFileName
    );

    const concatenatedVideoPath = path.join(
      renderDirectory,
      "concatenated-video.mp4"
    );

    await runCommand(ffmpegPath, [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      concatPath,
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      concatenatedVideoPath,
    ]);

    // The live voice-preview endpoint reads this intermediate artifact
    // independently of the final render request, so it must survive instances.
    await persistMediaJobFile(
      user.id,
      jobId,
      "render/concatenated-video.mp4",
      await readFile(concatenatedVideoPath),
    );

    const bgmRelativePath =
      manifest.bgm?.enabled
        ? manifest.bgm.relativePath
        : null;

    if (bgmRelativePath) {
      // Hosted music may be stored as MP3 when ffmpeg was not
      // available at generation time; trust the manifest name
      // (basename only, so it cannot escape the job directory).
      const bgmPath = path.join(
        jobDirectory,
        "bgm",
        path.basename(bgmRelativePath)
      );

      const totalDuration =
        Math.max(
          0.1,
          manifest.totalDurationSeconds
        );

      const fadeOutStart =
        Math.max(0, totalDuration - 2);

      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        concatenatedVideoPath,
        "-stream_loop",
        "-1",
        "-i",
        bgmPath,
        "-filter_complex",
        `[0:a]volume=${voiceGain.toFixed(
          4
        )}[voice];[1:a]volume=${musicGain.toFixed(
          4
        )},afade=t=in:st=0:d=1.5,afade=t=out:st=${fadeOutStart.toFixed(
          3
        )}:d=2[bgm];[voice][bgm]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`,
        "-map",
        "0:v:0",
        "-map",
        "[aout]",
        "-t",
        totalDuration.toFixed(3),
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        finalOutputPath,
      ]);
    } else {
      await runCommand(ffmpegPath, [
        "-y",
        "-i",
        concatenatedVideoPath,
        "-filter:a",
        `volume=${voiceGain.toFixed(4)}`,
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        finalOutputPath,
      ]);
    }

    const renderedAt =
      new Date().toISOString();

    const renderVersion =
      body.renderRequestId?.trim() ||
      crypto.randomUUID();

    const updatedManifest = {
      ...manifest,

      // A new final render must not inherit a thumbnail
      // created for the previous video version.
      thumbnail: undefined,

      status: "render-ready",
      render: {
        fileName: finalFileName,
        relativePath: finalFileName,
        sceneCount: renderedScenes.length,
        renderedAt,
        renderVersion,
        audioMix: {
          voicePercent:
            voiceVolumePercent,
          musicPercent:
            bgmRelativePath
              ? musicVolumePercent
              : 0,
        },
      },
    };

    await writeFile(
      manifestPath,
      JSON.stringify(updatedManifest, null, 2),
      "utf8"
    );

    // Store the completed MP4 and manifest so publishing can run on a
    // different instance. Storage quota and serverless body limits still apply.
    await persistMediaJobFile(
      user.id,
      jobId,
      finalFileName,
      await readFile(finalOutputPath),
    );
    await persistMediaJobFile(
      user.id,
      jobId,
      "manifest.json",
      await readFile(manifestPath),
    );

    const renderResult = {
      jobId,
      status: "render-ready",
      fileName: finalFileName,
      sceneCount: renderedScenes.length,
      totalDurationSeconds:
        manifest.totalDurationSeconds,
      renderedAt,
      renderVersion,
      rerendered:
        body.forceRerender === true,
      audioMix: {
        voicePercent:
          voiceVolumePercent,
        musicPercent:
          bgmRelativePath
            ? musicVolumePercent
            : 0,
      },
    };

    const { error: persistenceError } = await supabase
      .from("youtube_ai_projects")
      .update({
        render_result: renderResult,
        updated_at: new Date().toISOString(),
      })
      .eq("id", project.id)
      .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "YouTube render persistence error:",
        persistenceError
      );

      return NextResponse.json(
        {
          error:
            "Video rendered but could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(renderResult);
  } catch (error) {
    console.error(
      "Brahma video render error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Video rendering failed.",
      },
      { status: 500 }
    );
  }
}
