import { open, readFile, stat } from "node:fs/promises";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

export const runtime = "nodejs";

type ManifestScene = {
  sceneNumber: number;
  visualAsset?: {
    relativePath?: string;
    [key: string]: unknown;
  };
};

type JobManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  scenes: ManifestScene[];
};

export async function GET(request: NextRequest) {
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

    const jobId =
      request.nextUrl.searchParams.get("jobId")?.trim() ??
      "";

    const sceneNumber = Number(
      request.nextUrl.searchParams.get("sceneNumber")
    );

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(jobId)
    ) {
      return NextResponse.json(
        { error: "Valid jobId is required." },
        { status: 400 }
      );
    }

    if (
      !Number.isInteger(sceneNumber) ||
      sceneNumber <= 0
    ) {
      return NextResponse.json(
        { error: "Valid sceneNumber is required." },
        { status: 400 }
      );
    }

    const jobDirectory =
      getVideoJobDirectory(jobId);

    const manifestPath = path.join(
      jobDirectory,
      "manifest.json"
    );

    const manifest = JSON.parse(
      await readFile(manifestPath, "utf8")
    ) as JobManifest;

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

    if (projectError) {
      throw projectError;
    }

    if (!project) {
      return NextResponse.json(
        { error: "AI Studio project not found." },
        { status: 404 }
      );
    }

    const jobAssociationMatches =
      project.voiceover_result?.jobId === jobId ||
      project.render_result?.jobId === jobId;

    if (!jobAssociationMatches) {
      return NextResponse.json(
        { error: "Video job is not associated with this project." },
        { status: 404 }
      );
    }

    const scene = manifest.scenes.find(
      (item) =>
        item.sceneNumber === sceneNumber
    );

    if (!scene?.visualAsset?.relativePath) {
      return NextResponse.json(
        { error: "Scene visual is not ready." },
        { status: 404 }
      );
    }

    const canonicalFileName =
      `scene-${String(sceneNumber).padStart(
        3,
        "0"
      )}.mp4`;

    const visualPath = path.join(
      jobDirectory,
      "visuals",
      canonicalFileName
    );

    const fileStats = await stat(visualPath);
    const fileSize = fileStats.size;

    const commonHeaders = {
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
      "Content-Disposition":
        `inline; filename="${canonicalFileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    };

    const range =
      request.headers.get("range");

    if (!range) {
      const video = await readFile(visualPath);

      return new NextResponse(video, {
        status: 200,
        headers: {
          ...commonHeaders,
          "Content-Length":
            String(fileSize),
        },
      });
    }

    const match =
      /^bytes=(\d*)-(\d*)$/.exec(
        range.trim()
      );

    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: {
          ...commonHeaders,
          "Content-Range":
            `bytes */${fileSize}`,
        },
      });
    }

    let start: number;
    let end: number;

    if (
      match[1] === "" &&
      match[2] !== ""
    ) {
      const suffixLength =
        Number(match[2]);

      if (
        !Number.isFinite(suffixLength) ||
        suffixLength <= 0
      ) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            ...commonHeaders,
            "Content-Range":
              `bytes */${fileSize}`,
          },
        });
      }

      start = Math.max(
        fileSize - suffixLength,
        0
      );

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
          "Content-Range":
            `bytes */${fileSize}`,
        },
      });
    }

    end = Math.min(
      end,
      fileSize - 1
    );

    const chunkSize =
      end - start + 1;

    const file =
      await open(visualPath, "r");

    try {
      const buffer =
        Buffer.alloc(chunkSize);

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
          "Content-Length":
            String(chunkSize),
          "Content-Range":
            `bytes ${start}-${end}/${fileSize}`,
        },
      });
    } finally {
      await file.close();
    }
  } catch (error) {
    console.error(
      "Brahma scene visual preview error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Scene visual could not be loaded.",
      },
      { status: 500 }
    );
  }
}
