import {
  mkdir,
  readFile,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";
import sharp from "sharp";

import { createClient } from "@/lib/supabase/server";
import { exceedsDeclaredUploadLimit } from "@/lib/upload-limits";
import { persistMediaJobFile, removeMediaObjects, restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_UPLOAD_BYTES =
  10 * 1024 * 1024;

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

type ThumbnailManifest = {
  provider:
    | "creator-upload"
    | "ai-generated";
  fileName: string;
  relativePath: string;
  width: number;
  height: number;
  originalFileName?: string;
  createdAt: string;
};

type JobManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;
  thumbnail?: ThumbnailManifest;
};

async function loadOwnedJob(
  jobId: string,
  userId: string
) {
  const supabase =
    await createClient();

  const jobDirectory =
    getVideoJobDirectory(jobId);

  const manifestPath =
    path.join(
      jobDirectory,
      "manifest.json"
    );

  let manifest: JobManifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8")) as JobManifest;
  } catch {
    await restoreMediaJobFile(userId, jobId, "manifest.json", manifestPath);
    manifest = JSON.parse(await readFile(manifestPath, "utf8")) as JobManifest;
  }

  if (
    manifest.jobId !== jobId ||
    manifest.userId !== userId
  ) {
    throw new Error(
      "VIDEO_JOB_NOT_FOUND"
    );
  }

  const {
    data: project,
    error: projectError,
  } = await supabase
    .from("youtube_ai_projects")
    .select("id, status, render_result")
    .eq("id", manifest.projectId)
    .eq("user_id", userId)
    .eq("status", "approved")
    .maybeSingle();

  if (
    projectError ||
    !project
  ) {
    throw new Error(
      "PROJECT_NOT_FOUND"
    );
  }

  if (
    project.render_result?.jobId !==
    jobId
  ) {
    throw new Error(
      "RENDER_MISMATCH"
    );
  }

  return {
    supabase,
    project,
    jobDirectory,
    manifestPath,
    manifest,
  };
}

export async function POST(
  request: Request
) {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return NextResponse.json(
        {
          error:
            "Authentication required.",
        },
        { status: 401 }
      );
    }

    if (exceedsDeclaredUploadLimit(request, MAX_UPLOAD_BYTES)) {
      return NextResponse.json(
        { error: "Uploaded file is too large." },
        { status: 413 }
      );
    }

    const formData =
      await request.formData();

    const jobIdRaw =
      formData.get("jobId");

    const uploadedFile =
      formData.get("file");

    const jobId =
      typeof jobIdRaw === "string"
        ? jobIdRaw.trim()
        : "";

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(
        jobId
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Valid jobId is required.",
        },
        { status: 400 }
      );
    }

    if (
      !(
        uploadedFile instanceof
        File
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Choose a thumbnail image.",
        },
        { status: 400 }
      );
    }

    if (
      uploadedFile.size <= 0 ||
      uploadedFile.size >
        MAX_UPLOAD_BYTES
    ) {
      return NextResponse.json(
        {
          error:
            "Thumbnail must be between 1 byte and 10 MB.",
        },
        { status: 400 }
      );
    }

    if (
      !ALLOWED_TYPES.has(
        uploadedFile.type
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Use JPG, PNG or WEBP for the thumbnail.",
        },
        { status: 400 }
      );
    }

    const {
      project,
      jobDirectory,
      manifestPath,
      manifest,
    } =
      await loadOwnedJob(
        jobId,
        user.id
      );

    const projectRenderReady =
      project.render_result?.status ===
      "render-ready";

    if (
      manifest.status !== "render-ready" &&
      !projectRenderReady
    ) {
      return NextResponse.json(
        {
          error:
            "Render the final video before preparing a thumbnail.",
        },
        { status: 409 }
      );
    }

    const inputBuffer =
      Buffer.from(
        await uploadedFile.arrayBuffer()
      );

    const image =
      sharp(inputBuffer, {
        failOn: "error",
      });

    const metadata =
      await image.metadata();

    if (
      !metadata.width ||
      !metadata.height
    ) {
      return NextResponse.json(
        {
          error:
            "Could not read thumbnail dimensions.",
        },
        { status: 400 }
      );
    }

    const thumbnailDirectory =
      path.join(
        jobDirectory,
        "thumbnail"
      );

    await mkdir(
      thumbnailDirectory,
      {
        recursive: true,
      }
    );

    const fileName =
      "thumbnail.jpg";

    const outputPath =
      path.join(
        thumbnailDirectory,
        fileName
      );

    let outputBuffer =
      await sharp(inputBuffer)
        .rotate()
        .resize(1280, 720, {
          fit: "cover",
          position: "centre",
        })
        .jpeg({
          quality: 88,
          mozjpeg: true,
        })
        .toBuffer();

    if (
      outputBuffer.length >
      2 * 1024 * 1024
    ) {
      outputBuffer =
        await sharp(inputBuffer)
          .rotate()
          .resize(1280, 720, {
            fit: "cover",
            position: "centre",
          })
          .jpeg({
            quality: 76,
            mozjpeg: true,
          })
          .toBuffer();
    }

    if (
      outputBuffer.length >
      2 * 1024 * 1024
    ) {
      outputBuffer =
        await sharp(inputBuffer)
          .rotate()
          .resize(1280, 720, {
            fit: "cover",
            position: "centre",
          })
          .jpeg({
            quality: 64,
            mozjpeg: true,
          })
          .toBuffer();
    }

    if (
      outputBuffer.length >
      2 * 1024 * 1024
    ) {
      return NextResponse.json(
        {
          error:
            "Thumbnail could not be compressed below YouTube's upload size limit.",
        },
        { status: 400 }
      );
    }

    await writeFile(
      outputPath,
      outputBuffer
    );

    const thumbnail:
      ThumbnailManifest = {
      provider:
        "creator-upload",

      fileName,

      relativePath:
        path.posix.join(
          "thumbnail",
          fileName
        ),

      width: 1280,
      height: 720,

      originalFileName:
        uploadedFile.name,

      createdAt:
        new Date().toISOString(),
    };

    const updatedManifest = {
      ...manifest,
      thumbnail,
    };

    await writeFile(
      manifestPath,
      JSON.stringify(
        updatedManifest,
        null,
        2
      ),
      "utf8"
    );

    await persistMediaJobFile(
      user.id,
      jobId,
      "thumbnail/thumbnail.jpg",
      outputBuffer,
    );
    await persistMediaJobFile(
      user.id,
      jobId,
      "manifest.json",
      await readFile(manifestPath),
    );

    const existingRenderResult =
      project.render_result &&
      typeof project.render_result === "object"
        ? project.render_result
        : {};

    const { error: thumbnailStateError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          render_result: {
            ...existingRenderResult,
            thumbnail: {
              status: "ready",
              provider: "creator-upload",
              updatedAt: thumbnail.createdAt,
            },
          },
          updated_at: thumbnail.createdAt,
        })
        .eq("id", project.id)
        .eq("user_id", user.id);

    if (thumbnailStateError) {
      console.error(
        "Thumbnail project-state persistence failed:",
        thumbnailStateError
      );
    }

    return NextResponse.json({
      success: true,
      thumbnail: {
        ...thumbnail,
        bytes:
          outputBuffer.length,
      },
    });
  } catch (error) {
    if (
      error instanceof Error
    ) {
      if (
        error.message ===
        "VIDEO_JOB_NOT_FOUND"
      ) {
        return NextResponse.json(
          {
            error:
              "Video job not found.",
          },
          { status: 404 }
        );
      }

      if (
        error.message ===
        "PROJECT_NOT_FOUND"
      ) {
        return NextResponse.json(
          {
            error:
              "Approved AI Studio project not found.",
          },
          { status: 404 }
        );
      }

      if (
        error.message ===
        "RENDER_MISMATCH"
      ) {
        return NextResponse.json(
          {
            error:
              "Thumbnail job does not match the current render.",
          },
          { status: 409 }
        );
      }
    }

    console.error(
      "Brahma thumbnail upload error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Thumbnail upload failed.",
      },
      { status: 500 }
    );
  }
}

export async function GET(
  request: Request
) {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return NextResponse.json(
        {
          error:
            "Authentication required.",
        },
        { status: 401 }
      );
    }

    const url =
      new URL(request.url);

    const jobId =
      url.searchParams
        .get("jobId")
        ?.trim() ?? "";

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(
        jobId
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Valid jobId is required.",
        },
        { status: 400 }
      );
    }

    const {
      jobDirectory,
      manifest,
    } =
      await loadOwnedJob(
        jobId,
        user.id
      );

    if (
      !manifest.thumbnail
    ) {
      return NextResponse.json(
        {
          error:
            "Thumbnail not found.",
        },
        { status: 404 }
      );
    }

    const thumbnailPath =
      path.join(
        jobDirectory,
        "thumbnail",
        "thumbnail.jpg"
      );

    try {
      await stat(thumbnailPath);
    } catch {
      await restoreMediaJobFile(
        user.id,
        jobId,
        "thumbnail/thumbnail.jpg",
        thumbnailPath,
      );
    }

    if (url.searchParams.get("metadata") === "1") {
      await stat(thumbnailPath);
      return NextResponse.json({ available: true, thumbnail: manifest.thumbnail }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const buffer =
      await readFile(
        thumbnailPath
      );

    return new Response(buffer, {
      status: 200,
      headers: {
        "Content-Type":
          "image/jpeg",

        ...(url.searchParams.get("download") === "1"
          ? { "Content-Disposition": 'attachment; filename="youtube-thumbnail.jpg"' }
          : {}),

        "Content-Length":
          String(buffer.length),

        "Cache-Control":
          "private, no-store, max-age=0",

        "X-Content-Type-Options":
          "nosniff",
      },
    });
  } catch (error) {
    console.error(
      "Brahma thumbnail preview error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Thumbnail could not be loaded.",
      },
      { status: 404 }
    );
  }
}

export async function DELETE(
  request: Request
) {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return NextResponse.json(
        {
          error:
            "Authentication required.",
        },
        { status: 401 }
      );
    }

    const body =
      await request.json();

    const jobId =
      String(
        body?.jobId ?? ""
      ).trim();

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(
        jobId
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Valid jobId is required.",
        },
        { status: 400 }
      );
    }

    const {
      project,
      jobDirectory,
      manifestPath,
      manifest,
    } =
      await loadOwnedJob(
        jobId,
        user.id
      );

    const thumbnailPath =
      path.join(
        jobDirectory,
        "thumbnail",
        "thumbnail.jpg"
      );

    try {
      await unlink(
        thumbnailPath
      );
    } catch {
      // already missing is fine
    }

    const restManifest = { ...manifest };
    delete restManifest.thumbnail;

    await writeFile(
      manifestPath,
      JSON.stringify(
        restManifest,
        null,
        2
      ),
      "utf8"
    );

    await removeMediaObjects(user.id, jobId, ["thumbnail/thumbnail.jpg"]);
    await persistMediaJobFile(
      user.id,
      jobId,
      "manifest.json",
      await readFile(manifestPath),
    );

    const renderResult =
      project.render_result &&
      typeof project.render_result === "object" &&
      !Array.isArray(project.render_result)
        ? project.render_result
        : {};

    const { error: projectUpdateError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          render_result: {
            ...renderResult,
            thumbnail: {
              status: "removed",
              removedAt: new Date().toISOString(),
            },
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", project.id)
        .eq("user_id", user.id);

    if (projectUpdateError) {
      throw projectUpdateError;
    }

    return NextResponse.json({
      success: true,
    });
  } catch (error) {
    console.error(
      "Brahma thumbnail delete error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Thumbnail could not be removed.",
      },
      { status: 500 }
    );
  }
}
