import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAuthenticatedYouTubeClient } from "@/lib/youtube/client";

function extractYouTubeVideoId(value: string) {
  const raw = value.trim();

  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) {
    return raw;
  }

  try {
    const url = new URL(raw);

    if (
      url.hostname === "youtu.be" ||
      url.hostname.endsWith(".youtu.be")
    ) {
      const id = url.pathname
        .split("/")
        .filter(Boolean)[0];

      return id &&
        /^[a-zA-Z0-9_-]{11}$/.test(id)
        ? id
        : null;
    }

    const queryId = url.searchParams.get("v");

    if (
      queryId &&
      /^[a-zA-Z0-9_-]{11}$/.test(queryId)
    ) {
      return queryId;
    }

    const parts = url.pathname
      .split("/")
      .filter(Boolean);

    const candidate =
      parts.find((part) =>
        /^[a-zA-Z0-9_-]{11}$/.test(part)
      ) ?? null;

    return candidate;
  } catch {
    return null;
  }
}

async function loadOwnedYouTubeVideo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  videoId: string
) {
  const youtube =
    await createAuthenticatedYouTubeClient(
      supabase,
      userId
    );

  const channelUrl = new URL(
    "https://www.googleapis.com/youtube/v3/channels"
  );

  channelUrl.searchParams.set("part", "id");
  channelUrl.searchParams.set("mine", "true");

  const channelResponse =
    await youtube.request(channelUrl);

  if (!channelResponse.ok) {
    const text = await channelResponse.text();

    throw new Error(
      `Failed to load connected YouTube channel: ${text}`
    );
  }

  const channelData =
    await channelResponse.json();

  const connectedChannelId =
    channelData?.items?.[0]?.id ?? null;

  if (!connectedChannelId) {
    throw new Error(
      "Connected YouTube channel could not be resolved."
    );
  }

  const videoUrl = new URL(
    "https://www.googleapis.com/youtube/v3/videos"
  );

  videoUrl.searchParams.set(
    "part",
    "snippet,statistics"
  );

  videoUrl.searchParams.set("id", videoId);

  const videoResponse =
    await youtube.request(videoUrl);

  if (!videoResponse.ok) {
    const text = await videoResponse.text();

    throw new Error(
      `Failed to load published YouTube video: ${text}`
    );
  }

  const videoData =
    await videoResponse.json();

  const video =
    videoData?.items?.[0];

  if (!video) {
    throw new Error(
      "Published YouTube video was not found."
    );
  }

  if (
    video.snippet?.channelId !==
    connectedChannelId
  ) {
    throw new Error(
      "This video does not belong to the connected YouTube channel."
    );
  }

  return {
    videoId: String(video.id),
    title:
      typeof video.snippet?.title === "string"
        ? video.snippet.title
        : null,
    channelId:
      typeof video.snippet?.channelId === "string"
        ? video.snippet.channelId
        : null,
    publishedAt:
      typeof video.snippet?.publishedAt === "string"
        ? video.snippet.publishedAt
        : null,
    views: Number(
      video.statistics?.viewCount ?? 0
    ),
  };
}

async function loadLearningProject(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  projectId: string
) {
  const { data: project, error } =
    await supabase
      .from("youtube_ai_projects")
      .select("id, source_type")
      .eq("id", projectId)
      .eq("user_id", userId)
      .maybeSingle();

  if (error) {
    throw error;
  }

  if (!project) {
    throw new Error("Project not found.");
  }


  return project;
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const projectId =
      new URL(request.url).searchParams
        .get("projectId")
        ?.trim() ?? "";

    const {
      data: activeYoutubeAccount,
      error: activeAccountError,
    } = await supabase
      .from("connected_accounts")
      .select("platform_user_id")
      .eq("user_id", user.id)
      .eq("platform", "youtube")
      .eq("is_active", true)
      .maybeSingle();

    if (activeAccountError) {
      throw activeAccountError;
    }

    const activeYoutubeChannelId =
      typeof activeYoutubeAccount?.platform_user_id ===
        "string"
        ? activeYoutubeAccount.platform_user_id.trim()
        : "";

    if (projectId) {
      await loadLearningProject(
        supabase,
        user.id,
        projectId
      );

      const { data, error } =
        await supabase
          .from("youtube_learning_videos")
          .select("*")
          .eq("project_id", projectId)
          .eq("user_id", user.id)
          .order("linked_at", {
            ascending: false,
          });

      if (error) {
        throw error;
      }

      return NextResponse.json({
        videos: data ?? [],
      });
    }

    const { data, error } =
      activeYoutubeChannelId
        ? await supabase
            .from("youtube_learning_videos")
            .select("*")
            .eq("user_id", user.id)
            .eq(
              "youtube_channel_id",
              activeYoutubeChannelId
            )
            .order("linked_at", {
              ascending: false,
            })
        : {
            data: [],
            error: null,
          };

    if (error) {
      throw error;
    }

    return NextResponse.json({
      videos: data ?? [],
    });
  } catch (error) {
    console.error(
      "Learning videos load failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load Learning Memory videos.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const requestedProjectId =
      String(body?.projectId ?? "").trim();

    const publishedVideo =
      String(
        body?.publishedVideo ?? ""
      ).trim();

    if (!publishedVideo) {
      return NextResponse.json(
        {
          error:
            "Paste a YouTube video link or 11-character video ID.",
        },
        { status: 400 }
      );
    }

    const videoId =
      extractYouTubeVideoId(
        publishedVideo
      );

    if (!videoId) {
      return NextResponse.json(
        {
          error:
            "Enter a valid YouTube URL or 11-character video ID.",
        },
        { status: 400 }
      );
    }

    const ownedVideo =
      await loadOwnedYouTubeVideo(
        supabase,
        user.id,
        videoId
      );

    /*
     * A project selected from Brahma is used directly.
     * A manually pasted owned YouTube video receives a
     * lightweight linked project so the existing learning,
     * checkpoint and recommendation engine remains intact.
     */
    let resolvedProjectId =
      requestedProjectId;

    if (resolvedProjectId) {
      await loadLearningProject(
        supabase,
        user.id,
        resolvedProjectId
      );
    } else {
      const {
        data: existingProject,
        error: existingProjectError,
      } = await supabase
        .from("youtube_ai_projects")
        .select("id")
        .eq("user_id", user.id)
        .eq(
          "published_video_id",
          ownedVideo.videoId
        )
        .limit(1)
        .maybeSingle();

      if (existingProjectError) {
        throw existingProjectError;
      }

      if (existingProject?.id) {
        resolvedProjectId =
          existingProject.id;
      } else {
        const importedTitle =
          ownedVideo.title ||
          "Published YouTube video";

        const {
          data: importedProject,
          error: importedProjectError,
        } = await supabase
          .from("youtube_ai_projects")
          .insert({
            user_id: user.id,

            source_type: "manual",
            source_video_id:
              ownedVideo.videoId,
            source_video_title:
              importedTitle,
            source_channel_title:
              "Connected YouTube channel",

            trend_score: 0,
            momentum: null,
            freshness: null,
            opportunity: null,
            saturation: null,
            cluster_keywords: [],

            recommended_angle:
              importedTitle,
            why_this_angle:
              "Imported directly into Brahma Learning Memory.",

            titles: [importedTitle],
            hooks: [],
            video_angles: [],
            outline: [],

            status: "approved",

            youtube_channel_id:
              ownedVideo.channelId,
            published_video_id:
              ownedVideo.videoId,
            published_at:
              ownedVideo.publishedAt,

            learning_status:
              "published",
          })
          .select("id")
          .single();

        if (
          importedProjectError ||
          !importedProject
        ) {
          throw (
            importedProjectError ??
            new Error(
              "Could not create the Learning Memory project."
            )
          );
        }

        resolvedProjectId =
          importedProject.id;
      }
    }

    const {
      data: existingMemoryVideo,
      error: duplicateLookupError,
    } = await supabase
      .from("youtube_learning_videos")
      .select("id")
      .eq("user_id", user.id)
      .eq(
        "published_video_id",
        ownedVideo.videoId
      )
      .limit(1)
      .maybeSingle();

    if (duplicateLookupError) {
      throw duplicateLookupError;
    }

    if (existingMemoryVideo) {
      return NextResponse.json(
        {
          error:
            "Already in Learning Memory. Duplicate videos are not allowed.",
        },
        { status: 409 }
      );
    }

    const { data, error } =
      await supabase
        .from("youtube_learning_videos")
        .insert({
          project_id:
            resolvedProjectId,
          user_id: user.id,

          published_video_id:
            ownedVideo.videoId,

          published_video_url:
            `https://youtu.be/${ownedVideo.videoId}`,

          youtube_title:
            ownedVideo.title,

          youtube_channel_id:
            ownedVideo.channelId,

          published_at:
            ownedVideo.publishedAt,

          learning_status:
            "published",
        })
        .select("*")
        .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          {
            error:
              "Already in Learning Memory. Duplicate videos are not allowed.",
          },
          { status: 409 }
        );
      }

      throw error;
    }

    return NextResponse.json(
      {
        success: true,
        video: data,
        projectId:
          resolvedProjectId,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error(
      "Learning video add failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to add video to Learning Memory.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const memoryVideoId =
      String(
        body?.memoryVideoId ?? ""
      ).trim();

    const publishedVideo =
      String(
        body?.publishedVideo ?? ""
      ).trim();

    if (
      !memoryVideoId ||
      !publishedVideo
    ) {
      return NextResponse.json(
        {
          error:
            "memoryVideoId and publishedVideo are required.",
        },
        { status: 400 }
      );
    }

    const { data: existing, error: existingError } =
      await supabase
        .from("youtube_learning_videos")
        .select("id, project_id")
        .eq("id", memoryVideoId)
        .eq("user_id", user.id)
        .maybeSingle();

    if (existingError) {
      throw existingError;
    }

    if (!existing) {
      return NextResponse.json(
        {
          error:
            "Learning Memory video not found.",
        },
        { status: 404 }
      );
    }

    await loadLearningProject(
      supabase,
      user.id,
      existing.project_id
    );

    const videoId =
      extractYouTubeVideoId(
        publishedVideo
      );

    if (!videoId) {
      return NextResponse.json(
        {
          error:
            "Enter a valid YouTube URL or 11-character video ID.",
        },
        { status: 400 }
      );
    }

    const ownedVideo =
      await loadOwnedYouTubeVideo(
        supabase,
        user.id,
        videoId
      );

    const now =
      new Date().toISOString();

    const { data, error } =
      await supabase
        .from("youtube_learning_videos")
        .update({
          published_video_id:
            ownedVideo.videoId,

          published_video_url:
            publishedVideo,

          youtube_title:
            ownedVideo.title,

          youtube_channel_id:
            ownedVideo.channelId,

          published_at:
            ownedVideo.publishedAt,

          learning_status:
            "published",

          actual_views: null,
          actual_performance_ratio: null,
          learning_summary: null,
          measurement_age_hours: null,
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

          updated_at: now,
        })
        .eq("id", memoryVideoId)
        .eq("user_id", user.id)
        .select("*")
        .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          {
            error:
              "This YouTube video is already in Learning Memory.",
          },
          { status: 409 }
        );
      }

      throw error;
    }

    return NextResponse.json({
      success: true,
      video: data,
    });
  } catch (error) {
    console.error(
      "Learning video edit failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to edit Learning Memory video.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body =
      await request.json();

    const memoryVideoId =
      String(
        body?.memoryVideoId ?? ""
      ).trim();

    if (!memoryVideoId) {
      return NextResponse.json(
        {
          error:
            "memoryVideoId is required.",
        },
        { status: 400 }
      );
    }

    const { data, error } =
      await supabase
        .from("youtube_learning_videos")
        .delete()
        .eq("id", memoryVideoId)
        .eq("user_id", user.id)
        .select("id")
        .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return NextResponse.json(
        {
          error:
            "Learning Memory video not found.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      deletedVideoId:
        memoryVideoId,
    });
  } catch (error) {
    console.error(
      "Learning video delete failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete Learning Memory video.",
      },
      { status: 500 }
    );
  }
}
