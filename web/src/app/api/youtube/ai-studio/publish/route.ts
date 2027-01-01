import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";
import {
  createAuthenticatedYouTubeClient,
  YouTubeClientError,
} from "@/lib/youtube/client";

export const runtime = "nodejs";
export const maxDuration = 300;

type PublishBody = {
  projectId?: string;
  jobId?: string;

  title?: string;
  description?: string;

  tags?: string[];

  categoryId?: string;

  privacyStatus?:
    | "private"
    | "unlisted"
    | "public";

  madeForKids?: boolean;

  confirmPublish?: boolean;
};

type JobManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;

  render?: {
    fileName?: string;
    relativePath?: string;
    renderedAt?: string;
  };
};

export async function POST(request: Request) {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        {
          error:
            "Authentication required.",
        },
        { status: 401 }
      );
    }

    const body =
      (await request.json()) as PublishBody;

    const projectId =
      body.projectId?.trim() ?? "";

    const jobId =
      body.jobId?.trim() ?? "";

    const title =
      body.title?.trim() ?? "";

    const description =
      body.description?.trim() ?? "";

    const categoryId =
      body.categoryId?.trim() || "22";

    const privacyStatus =
      body.privacyStatus ?? "private";

    const tags = Array.isArray(body.tags)
      ? body.tags
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 30)
      : [];

    if (body.confirmPublish !== true) {
      return NextResponse.json(
        {
          error:
            "Explicit publish confirmation is required.",
        },
        { status: 400 }
      );
    }

    if (
      !projectId ||
      !/^[0-9a-f-]{36}$/i.test(projectId)
    ) {
      return NextResponse.json(
        {
          error:
            "Valid projectId is required.",
        },
        { status: 400 }
      );
    }

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(jobId)
    ) {
      return NextResponse.json(
        {
          error:
            "Valid jobId is required.",
        },
        { status: 400 }
      );
    }

    if (!title) {
      return NextResponse.json(
        {
          error:
            "YouTube title is required.",
        },
        { status: 400 }
      );
    }

    if (title.length > 100) {
      return NextResponse.json(
        {
          error:
            "YouTube title must be 100 characters or fewer.",
        },
        { status: 400 }
      );
    }

    if (description.length > 5000) {
      return NextResponse.json(
        {
          error:
            "YouTube description must be 5000 characters or fewer.",
        },
        { status: 400 }
      );
    }

    if (
      ![
        "private",
        "unlisted",
        "public",
      ].includes(privacyStatus)
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid YouTube privacy status.",
        },
        { status: 400 }
      );
    }

    if (
      typeof body.madeForKids !==
      "boolean"
    ) {
      return NextResponse.json(
        {
          error:
            "Select whether the video is made for kids.",
        },
        { status: 400 }
      );
    }

    const {
      data: project,
      error: projectError,
    } = await supabase
      .from("youtube_ai_projects")
      .select(`
        id,
        user_id,
        status,
        source_type,
        youtube_channel_id,
        published_video_id,
        render_result
      `)
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (projectError) {
      throw projectError;
    }

    if (!project) {
      return NextResponse.json(
        {
          error:
            "AI Studio project not found.",
        },
        { status: 404 }
      );
    }

    if (project.status !== "approved") {
      return NextResponse.json(
        {
          error:
            "Only approved AI Studio projects can be published.",
        },
        { status: 409 }
      );
    }

    if (
      project.render_result?.jobId !==
      jobId
    ) {
      return NextResponse.json(
        {
          error:
            "The selected render does not belong to this project.",
        },
        { status: 409 }
      );
    }

    if (
      project.render_result?.publishedVideoId
    ) {
      return NextResponse.json(
        {
          error:
            "This rendered video has already been published to YouTube.",
          publishedVideoId:
            project.render_result.publishedVideoId,
        },
        { status: 409 }
      );
    }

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
      await restoreMediaJobFile(user.id, jobId, "manifest.json", manifestPath);
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as JobManifest;
    }

    if (
      manifest.jobId !== jobId ||
      manifest.userId !== user.id ||
      manifest.projectId !== projectId
    ) {
      return NextResponse.json(
        {
          error:
            "Video job ownership validation failed.",
        },
        { status: 404 }
      );
    }

    if (
      manifest.status !==
        "render-ready" ||
      manifest.render?.fileName !==
        "final-video.mp4"
    ) {
      return NextResponse.json(
        {
          error:
            "Final rendered video is not ready.",
        },
        { status: 409 }
      );
    }

    const finalVideoPath =
      path.join(
        jobDirectory,
        "final-video.mp4"
      );

    try {
      await stat(finalVideoPath);
    } catch {
      // Final render may have been created by another serverless instance.
      await restoreMediaJobFile(user.id, jobId, "final-video.mp4", finalVideoPath);
    }

    const fileStats =
      await stat(finalVideoPath);

    if (
      !fileStats.isFile() ||
      fileStats.size <= 0
    ) {
      return NextResponse.json(
        {
          error:
            "Final video file is missing.",
        },
        { status: 404 }
      );
    }

    const youtube =
      await createAuthenticatedYouTubeClient(
        supabase,
        user.id
      );

    if (!project.youtube_channel_id || project.youtube_channel_id !== youtube.channelId) {
      return NextResponse.json({ error: "Switch to this project's original YouTube channel before publishing. Projects without a channel must be recreated after connecting one." }, { status: 409 });
    }

    const sessionUrl = new URL(
      "https://www.googleapis.com/upload/youtube/v3/videos"
    );

    sessionUrl.searchParams.set(
      "uploadType",
      "resumable"
    );

    sessionUrl.searchParams.set(
      "part",
      "snippet,status"
    );

    const metadata = {
      snippet: {
        title,
        description,
        categoryId,
        ...(tags.length > 0
          ? { tags }
          : {}),
      },

      status: {
        privacyStatus,
        selfDeclaredMadeForKids:
          body.madeForKids,
      },
    };

    const sessionResponse =
      await youtube.request(
        sessionUrl,
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json; charset=UTF-8",

            "X-Upload-Content-Type":
              "video/mp4",

            "X-Upload-Content-Length":
              String(fileStats.size),
          },

          body:
            JSON.stringify(metadata),
        }
      );

    if (!sessionResponse.ok) {
      const text =
        await sessionResponse.text();

      throw new Error(
        `YouTube upload session failed: ${text.slice(
          0,
          1500
        )}`
      );
    }

    const uploadLocation =
      sessionResponse.headers.get(
        "location"
      );

    if (!uploadLocation) {
      throw new Error(
        "YouTube did not return an upload session URL."
      );
    }

    const nodeStream =
      createReadStream(
        finalVideoPath
      );

    const webStream =
      Readable.toWeb(
        nodeStream
      ) as ReadableStream;

    const uploadResponse =
      await fetch(
        uploadLocation,
        {
          method: "PUT",

          headers: {
            "Content-Type":
              "video/mp4",

            "Content-Length":
              String(fileStats.size),
          },

          body: webStream,

          duplex: "half",
        } as RequestInit & {
          duplex: "half";
        }
      );

    const uploadText =
      await uploadResponse.text();

    if (!uploadResponse.ok) {
      throw new Error(
        `YouTube video upload failed: ${uploadText.slice(
          0,
          1500
        )}`
      );
    }

    const uploadedVideo =
      JSON.parse(uploadText);

    const publishedVideoId =
      typeof uploadedVideo?.id ===
      "string"
        ? uploadedVideo.id
        : "";

    if (
      !/^[A-Za-z0-9_-]{11}$/.test(
        publishedVideoId
      )
    ) {
      throw new Error(
        "YouTube upload completed without a valid video ID."
      );
    }

    // brahma-youtube-thumbnail-upload
    let thumbnailUploaded = false;
    let thumbnailUploadWarning:
      string | null = null;

    const thumbnailPath =
      path.join(
        jobDirectory,
        "thumbnail",
        "thumbnail.jpg"
      );

    try {
      await stat(thumbnailPath);
    } catch {
      // A thumbnail is optional; restore it only when one was persisted.
      if (manifest && "thumbnail" in manifest && manifest.thumbnail) {
        await restoreMediaJobFile(user.id, jobId, "thumbnail/thumbnail.jpg", thumbnailPath);
      }
    }

    try {
      const thumbnailStats =
        await stat(thumbnailPath);

      if (
        thumbnailStats.isFile() &&
        thumbnailStats.size > 0
      ) {
        const thumbnailBuffer =
          await readFile(
            thumbnailPath
          );

        const thumbnailUrl =
          new URL(
            "https://www.googleapis.com/upload/youtube/v3/thumbnails/set"
          );

        thumbnailUrl.searchParams.set(
          "videoId",
          publishedVideoId
        );

        thumbnailUrl.searchParams.set(
          "uploadType",
          "media"
        );

        const thumbnailResponse =
          await youtube.request(
            thumbnailUrl,
            {
              method: "POST",
              headers: {
                "Content-Type":
                  "image/jpeg",
                "Content-Length":
                  String(
                    thumbnailBuffer.length
                  ),
              },
              body:
                new Uint8Array(
                  thumbnailBuffer
                ),
            }
          );

        if (thumbnailResponse.ok) {
          thumbnailUploaded = true;
        } else {
          const thumbnailErrorText =
            await thumbnailResponse.text();

          thumbnailUploadWarning =
            `Video was published, but YouTube rejected the thumbnail: ${thumbnailErrorText.slice(
              0,
              700
            )}`;

          console.warn(
            "YouTube thumbnail upload failed:",
            thumbnailResponse.status,
            thumbnailErrorText
          );
        }
      } else {
        thumbnailUploadWarning =
          "Video was published, but the thumbnail file was empty.";
      }
    } catch (thumbnailError) {
      const errorCode =
        thumbnailError &&
        typeof thumbnailError ===
          "object" &&
        "code" in thumbnailError
          ? String(
              thumbnailError.code
            )
          : "";

      if (errorCode !== "ENOENT") {
        thumbnailUploadWarning =
          thumbnailError instanceof Error
            ? `Video was published, but its thumbnail could not be uploaded: ${thumbnailError.message}`
            : "Video was published, but its thumbnail could not be uploaded.";

        console.warn(
          "YouTube thumbnail upload error:",
          thumbnailError
        );
      } else {
        thumbnailUploadWarning =
          "Video was published without a thumbnail because no thumbnail file was found.";
      }
    }

    const publishedAt =
      uploadedVideo?.snippet
        ?.publishedAt ??
      new Date().toISOString();

    const {
      error: saveError,
    } = await supabase
      .from("youtube_ai_projects")
      .update({
        render_result: {
          ...project.render_result,
          publishedVideoId,
          publishedAt,
          youtubeUrl:
            `https://youtu.be/${publishedVideoId}`,
          publishMetadata: {
            title,
            description,
            tags,
            categoryId,
            privacyStatus,
            madeForKids:
              body.madeForKids,
            thumbnailUploaded,
            ...(thumbnailUploadWarning
              ? {
                  thumbnailWarning:
                    thumbnailUploadWarning,
                }
              : {}),
          },
        },

        published_video_id:
          publishedVideoId,

        published_at:
          publishedAt,

        learning_status:
          "published",

        actual_views: null,
        actual_performance_ratio:
          null,

        learning_summary: null,

        measurement_age_hours:
          null,

        measured_at: null,

        views_24h: null,
        views_72h: null,
        views_7d: null,

        ratio_24h: null,
        ratio_72h: null,
        ratio_7d: null,

        measured_24h_at: null,
        measured_72h_at: null,
        measured_7d_at: null,

        recovery_views: null,
        recovery_age_hours: null,
        recovery_ratio: null,
        recovery_target: null,
        recovered_at: null,

        updated_at:
          new Date().toISOString(),
      })
      .eq("id", project.id)
      .eq("user_id", user.id);

    if (saveError) {
      console.error(
        "YouTube upload succeeded but project persistence failed:",
        saveError
      );

      return NextResponse.json(
        {
          error:
            "Video uploaded to YouTube but Brahma could not save the published video ID.",

          publishedVideoId,

          youtubeUrl:
            `https://youtu.be/${publishedVideoId}`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,

      publishedVideoId,

      youtubeUrl:
        `https://youtu.be/${publishedVideoId}`,

      title:
        uploadedVideo?.snippet
          ?.title ?? title,

      privacyStatus:
        uploadedVideo?.status
          ?.privacyStatus ??
        privacyStatus,

      publishedAt,

      thumbnailUploaded,

      thumbnailWarning:
        thumbnailUploadWarning,
    });
  } catch (error) {
    console.error(
      "Brahma YouTube publish error:",
      error
    );

    if (
      error instanceof
      YouTubeClientError
    ) {
      return NextResponse.json(
        {
          error: error.message,
          reconnectRequired:
            error.reconnectRequired,
            neverConnected: error.neverConnected,
        },
        {
          status:
            error.status || 500,
        }
      );
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "YouTube publishing failed.",
      },
      { status: 500 }
    );
  }
}
