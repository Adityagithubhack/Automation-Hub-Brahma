import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdminClient } from "@/lib/supabase/admin";
import { createAuthenticatedYouTubeClient } from "@/lib/youtube/client";

function isDueForCheckpoint(
  ageHours: number,
  measuredAt: string | null,
  minAge: number,
  maxAge: number
) {
  return (
    !measuredAt &&
    ageHours >= minAge &&
    ageHours <= maxAge
  );
}

type DueCheckpoint = "24h" | "72h" | "7d";

type DueProject = {
  projectId: string;
  userId: string;
  publishedVideoId: string;
  ageHours: number;
  checkpoints: DueCheckpoint[];
};

async function loadDueVideo(
  supabase: SupabaseClient,
  item: DueProject
) {
  const youtube =
    await createAuthenticatedYouTubeClient(
      supabase,
      item.userId
    );

  const channelUrl = new URL(
    "https://www.googleapis.com/youtube/v3/channels"
  );

  channelUrl.searchParams.set("part", "id");
  channelUrl.searchParams.set("mine", "true");

  const channelResponse =
    await youtube.request(channelUrl);

  if (!channelResponse.ok) {
    throw new Error(
      `Failed to resolve YouTube channel for project ${item.projectId}.`
    );
  }

  const channelData =
    await channelResponse.json();

  const connectedChannelId =
    channelData?.items?.[0]?.id ?? null;

  if (!connectedChannelId) {
    throw new Error(
      `Connected YouTube channel missing for project ${item.projectId}.`
    );
  }

  const videoUrl = new URL(
    "https://www.googleapis.com/youtube/v3/videos"
  );

  videoUrl.searchParams.set(
    "part",
    "snippet,statistics"
  );

  videoUrl.searchParams.set(
    "id",
    item.publishedVideoId
  );

  const videoResponse =
    await youtube.request(videoUrl);

  if (!videoResponse.ok) {
    throw new Error(
      `Failed to load YouTube video for project ${item.projectId}.`
    );
  }

  const videoData =
    await videoResponse.json();

  const video = videoData?.items?.[0];

  if (!video) {
    throw new Error(
      `Published video not found for project ${item.projectId}.`
    );
  }

  if (
    video.snippet?.channelId !==
    connectedChannelId
  ) {
    throw new Error(
      `Published video ownership mismatch for project ${item.projectId}.`
    );
  }

  return {
    actualViews: Number(
      video.statistics?.viewCount ?? 0
    ),
  };
}

async function syncDueProject(
  supabase: SupabaseClient,
  item: DueProject
) {
  const { actualViews } =
    await loadDueVideo(
      supabase,
      item
    );

  const { data: history, error: historyError } =
    await supabase
      .from("youtube_ai_projects")
      .select(`
        views_24h,
        views_72h,
        views_7d
      `)
      .eq("user_id", item.userId)
      .eq("source_type", "growth")
      .eq("learning_status", "learned")
      .neq("id", item.projectId);

  if (historyError) {
    throw historyError;
  }

  const now = new Date().toISOString();

  const update: Record<string, unknown> = {
    actual_views: actualViews,
    measurement_age_hours:
      item.ageHours,
    measured_at: now,
    updated_at: now,
    learning_status: "learned",
  };

  for (const checkpoint of item.checkpoints) {
    const config =
      checkpoint === "24h"
        ? {
            views: "views_24h",
            ratio: "ratio_24h",
            measured: "measured_24h_at",
          }
        : checkpoint === "72h"
          ? {
              views: "views_72h",
              ratio: "ratio_72h",
              measured: "measured_72h_at",
            }
          : {
              views: "views_7d",
              ratio: "ratio_7d",
              measured: "measured_7d_at",
            };

    const historicalViews =
      (history ?? [])
        .map((project) =>
          Number(
            project[
              config.views as keyof typeof project
            ]
          )
        )
        .filter(
          (value) =>
            Number.isFinite(value) &&
            value >= 0
        );

    const baseline =
      historicalViews.length > 0
        ? historicalViews.reduce(
            (sum, value) => sum + value,
            0
          ) / historicalViews.length
        : actualViews;

    const ratio =
      baseline > 0
        ? actualViews / baseline
        : 1;

    update[config.views] = actualViews;
    update[config.ratio] =
      Number(ratio.toFixed(2));
    update[config.measured] = now;
  }

  const { error: updateError } =
    await supabase
      .from("youtube_ai_projects")
      .update(update)
      .eq("id", item.projectId)
      .eq("user_id", item.userId);

  if (updateError) {
    throw updateError;
  }

  return {
    projectId: item.projectId,
    checkpoints: item.checkpoints,
    actualViews,
  };
}

export async function GET(request: Request) {
  try {
    const authHeader =
      request.headers.get("authorization");

    const expectedSecret =
      process.env.CRON_SECRET;

    if (!expectedSecret) {
      throw new Error(
        "CRON_SECRET is not configured."
      );
    }

    if (
      authHeader !== `Bearer ${expectedSecret}`
    ) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const supabase = createAdminClient();

    const { data: projects, error } =
      await supabase
        .from("youtube_ai_projects")
        .select(`
          id,
          user_id,
          published_video_id,
          published_at,
          measured_24h_at,
          measured_72h_at,
          measured_7d_at
        `)
        .eq("source_type", "growth")
        .not("published_video_id", "is", null)
        .not("published_at", "is", null)
        .limit(200);

    if (error) {
      throw error;
    }

    const now = Date.now();

    const due = (projects ?? [])
      .map((project) => {
        const publishedTime =
          project.published_at
            ? new Date(
                project.published_at
              ).getTime()
            : NaN;

        if (!Number.isFinite(publishedTime)) {
          return null;
        }

        const ageHours =
          (now - publishedTime) /
          (1000 * 60 * 60);

        const checkpoints: string[] = [];

        if (
          isDueForCheckpoint(
            ageHours,
            project.measured_24h_at,
            20,
            30
          )
        ) {
          checkpoints.push("24h");
        }

        if (
          isDueForCheckpoint(
            ageHours,
            project.measured_72h_at,
            60,
            84
          )
        ) {
          checkpoints.push("72h");
        }

        if (
          isDueForCheckpoint(
            ageHours,
            project.measured_7d_at,
            156,
            180
          )
        ) {
          checkpoints.push("7d");
        }

        if (!checkpoints.length) {
          return null;
        }

        return {
          projectId: project.id,
          userId: project.user_id,
          ageHours: Number(
            ageHours.toFixed(1)
          ),
          checkpoints,
        };
      })
      .filter(Boolean);

    const validDue =
      due.filter(
        (item): item is DueProject =>
          item !== null
      );

    const results: Array<{
      projectId: string;
      checkpoints?: DueCheckpoint[];
      actualViews?: number;
      error?: string;
    }> = [];

    for (const item of validDue) {
      try {
        const result =
          await syncDueProject(
            supabase,
            item
          );

        results.push(result);
      } catch (error) {
        console.error(
          "Learning checkpoint sync failed:",
          item.projectId,
          error
        );

        results.push({
          projectId: item.projectId,
          error:
            error instanceof Error
              ? error.message
              : "Checkpoint sync failed.",
        });
      }
    }

    return NextResponse.json({
      scanned: projects?.length ?? 0,
      dueCount: validDue.length,
      syncedCount: results.filter(
        (item) => !item.error
      ).length,
      failedCount: results.filter(
        (item) => Boolean(item.error)
      ).length,
      results,
    });
  } catch (error) {
    console.error(
      "Learning cron scan failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Learning cron failed.",
      },
      { status: 500 }
    );
  }
}
