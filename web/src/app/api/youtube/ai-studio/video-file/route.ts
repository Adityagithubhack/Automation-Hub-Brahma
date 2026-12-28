import { NextRequest, NextResponse } from "next/server";
import { open, readFile, stat } from "fs/promises";
import path from "path";

import {
  BRAHMA_VIDEO_JOBS_ROOT,
} from "@/lib/youtube/media-storage";

import { createClient } from "@/lib/supabase/server";
import { restoreMediaJobFile } from "@/lib/youtube/media-object-storage";

export const runtime = "nodejs";

type VoiceManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;
  render?: {
    fileName?: string;
    relativePath?: string;
  };
  bgm?: {
    enabled?: boolean;
    relativePath?: string;
  };
};

export async function GET(request: NextRequest) {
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

    const jobId =
      request.nextUrl.searchParams.get("jobId")?.trim();

    if (!jobId || !/^[0-9a-f-]{36}$/i.test(jobId)) {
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
      .select("id, render_result, voiceover_result")
      .eq("id", manifest.projectId)
      .eq("user_id", user.id)
      .eq("status", "approved")
      .maybeSingle();

    if (projectError || !project) {
      return NextResponse.json(
        { error: "Approved AI Studio project not found." },
        { status: 404 }
      );
    }

    if (
      manifest.status !== "render-ready" ||
      !manifest.render?.fileName
    ) {
      return NextResponse.json(
        { error: "Rendered video is not ready." },
        { status: 409 }
      );
    }

    const requestedStem =
      request.nextUrl.searchParams
        .get("stem")
        ?.trim();

    const renderJobId = project.render_result?.jobId;
    const voiceoverJobId = project.voiceover_result?.jobId;

    const jobAssociationMatches =
      requestedStem === "voice" || requestedStem === "music"
        ? manifest.projectId === project.id &&
          (voiceoverJobId === jobId || renderJobId === jobId)
        : renderJobId === jobId;

    if (!jobAssociationMatches) {
      return NextResponse.json(
        { error: "Video job is not associated with this project." },
        { status: 404 }
      );
    }

    let mediaPath: string;
    const contentType =
      requestedStem === "music" ? "audio/wav" : "video/mp4";
    const downloadName =
      requestedStem === "voice"
        ? "brahma-live-voice-preview.mp4"
        : requestedStem === "music"
          ? "brahma-live-music-preview.wav"
          : "brahma-final-video.mp4";

    if (requestedStem === "voice") {
      mediaPath = path.join(
        jobDirectory,
        "render",
        "concatenated-video.mp4"
      );

    } else if (
      requestedStem === "music"
    ) {
      if (!manifest.bgm?.enabled) {
        return NextResponse.json(
          {
            error:
              "Background music is not enabled.",
          },
          { status: 404 }
        );
      }

      mediaPath = path.join(
        jobDirectory,
        "bgm",
        "background.wav"
      );

    } else {
      const safeFileName =
        path.basename(
          manifest.render.fileName
        );

      if (
        safeFileName !==
        "final-video.mp4"
      ) {
        return NextResponse.json(
          {
            error:
              "Invalid rendered video file.",
          },
          { status: 400 }
        );
      }

      mediaPath = path.join(
        jobDirectory,
        "final-video.mp4"
      );

    }

    try {
      await stat(/* turbopackIgnore: true */ mediaPath);
    } catch {
      if (requestedStem === "voice") {
        await restoreMediaJobFile(
          user.id,
          jobId,
          "render/concatenated-video.mp4",
          mediaPath,
        );
      } else if (requestedStem === "music" && manifest.bgm?.relativePath === "bgm/background.wav") {
        await restoreMediaJobFile(user.id, jobId, manifest.bgm.relativePath, mediaPath);
      } else if (requestedStem !== "music" && manifest.render?.fileName === "final-video.mp4") {
        await restoreMediaJobFile(user.id, jobId, "final-video.mp4", mediaPath);
      } else {
        throw new Error("Requested preview media is not available in durable storage.");
      }
    }

    const fileStats =
      await stat(/* turbopackIgnore: true */ mediaPath);

    const fileSize =
      fileStats.size;

    const range = request.headers.get("range");

    const downloadRequested =
      request.nextUrl.searchParams.get("download") === "1";

    const commonHeaders = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Content-Disposition":
        (downloadRequested ? "attachment" : "inline") +
        '; filename="' +
        downloadName +
        '"',
      "Cache-Control": "private, no-store",
    };

    if (!range) {
      const video = await readFile(/* turbopackIgnore: true */ mediaPath);

      return new NextResponse(video, {
        status: 200,
        headers: {
          ...commonHeaders,
          "Content-Length": String(fileSize),
        },
      });
    }

    const match =
      /^bytes=(\d*)-(\d*)$/.exec(range.trim());

    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          ...commonHeaders,
          "Content-Range": `bytes */${fileSize}`,
        },
      });
    }

    let start: number;
    let end: number;

    if (match[1] === "" && match[2] !== "") {
      const suffixLength = Number(match[2]);

      if (
        !Number.isFinite(suffixLength) ||
        suffixLength <= 0
      ) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            ...commonHeaders,
            "Content-Range": `bytes */${fileSize}`,
          },
        });
      }

      start = Math.max(fileSize - suffixLength, 0);
      end = fileSize - 1;
    } else {
      start = Number(match[1]);
      end =
        match[2] !== ""
          ? Number(match[2])
          : fileSize - 1;
    }

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      start >= fileSize ||
      end < start
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          ...commonHeaders,
          "Content-Range": `bytes */${fileSize}`,
        },
      });
    }

    end = Math.min(end, fileSize - 1);

    const chunkSize = end - start + 1;

    const file = await open(/* turbopackIgnore: true */ mediaPath, "r");

    try {
      const buffer = Buffer.alloc(chunkSize);

      await file.read(
        buffer,
        0,
        chunkSize,
        start
      );

      return new NextResponse(buffer, {
        status: 206,
        headers: {
          ...commonHeaders,
          "Content-Length": String(chunkSize),
          "Content-Range":
            `bytes ${start}-${end}/${fileSize}`,
        },
      });
    } finally {
      await file.close();
    }
  } catch (error) {
    console.error(
      "Brahma video file error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Rendered video could not be loaded.",
      },
      { status: 500 }
    );
  }
}
