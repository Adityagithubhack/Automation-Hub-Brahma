import { timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createAdminClient } from "@/lib/supabase/admin";
import { createAuthenticatedYouTubeClient } from "@/lib/youtube/client";
import { youtubeLearningCheckpointWindows } from "@/lib/youtube/learning-config";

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


type LearningHistoryRow = {
  views_24h: number | null;
  views_72h: number | null;
  views_7d: number | null;
  actual_views: number | null;
  measurement_age_hours: number | null;
  recovery_views?: number | null;
  recovery_age_hours?: number | null;
  [key: string]: unknown;
};

type DueProject = {
  projectId: string;
  userId: string;
  youtubeChannelId: string;
  publishedVideoId: string;
  ageHours: number;
  checkpoints: DueCheckpoint[];
  recoveryTarget?: DueCheckpoint | null;
  memoryVideoId?: string | null;
};

async function loadDueVideo(
  supabase: SupabaseClient,
  item: DueProject
) {
  const youtube =
    await createAuthenticatedYouTubeClient(
      supabase,
      item.userId,
      item.youtubeChannelId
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

  const publishedAt =
    video.snippet?.publishedAt ?? null;

  if (!publishedAt) {
    throw new Error(
      `Published time missing for project ${item.projectId}.`
    );
  }

  return {
    actualViews: Number(
      video.statistics?.viewCount ?? 0
    ),
    publishedAt,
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

  let history: LearningHistoryRow[] = [];

  if (item.memoryVideoId) {
    const {
      data: memoryHistory,
      error: historyError,
    } = await supabase
      .from("youtube_learning_videos")
      .select(`
        views_24h,
        views_72h,
        views_7d,
        actual_views,
        measurement_age_hours,
        recovery_views,
        recovery_age_hours
      `)
      .eq("user_id", item.userId)
      .eq("youtube_channel_id", item.youtubeChannelId)
      .eq("learning_status", "learned")
      .neq("id", item.memoryVideoId);

    if (historyError) {
      throw historyError;
    }

    history = memoryHistory ?? [];
  } else {
    const {
      data: projectHistory,
      error: historyError,
    } = await supabase
      .from("youtube_ai_projects")
      .select(`
        views_24h,
        views_72h,
        views_7d,
        actual_views,
        measurement_age_hours,
        recovery_views,
        recovery_age_hours
      `)
      .eq("user_id", item.userId)
      .eq("youtube_channel_id", item.youtubeChannelId)
      .eq("source_type", "growth")
      .eq("learning_status", "learned")
      .neq("id", item.projectId);

    if (historyError) {
      throw historyError;
    }

    history = projectHistory ?? [];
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

  const capturedRatios: Array<{
    checkpoint: DueCheckpoint;
    ratio: number;
  }> = [];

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
          project[
            config.views as keyof typeof project
          ]
        )
        .filter(
          (value) =>
            value !== null &&
            value !== undefined
        )
        .map((value) => Number(value))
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
        : null;

    const roundedRatio =
      baseline !== null && baseline > 0
        ? Number(
            (actualViews / baseline).toFixed(2)
          )
        : null;

    update[config.views] = actualViews;
    update[config.ratio] = roundedRatio;
    update[config.measured] = now;

    if (roundedRatio !== null) {
      capturedRatios.push({
        checkpoint,
        ratio: roundedRatio,
      });
    }
  }

  const preferredCheckpoint =
    capturedRatios.find(
      (item) => item.checkpoint === "7d"
    ) ??
    capturedRatios.find(
      (item) => item.checkpoint === "72h"
    ) ??
    capturedRatios.find(
      (item) => item.checkpoint === "24h"
    ) ??
    null;

  if (preferredCheckpoint) {
    update.actual_performance_ratio =
      preferredCheckpoint.ratio;

    update.learning_summary =
      `Automated ${preferredCheckpoint.checkpoint} checkpoint: ` +
      `${actualViews.toLocaleString()} views, ` +
      `${preferredCheckpoint.ratio.toFixed(2)}× versus the ` +
      `historical ${preferredCheckpoint.checkpoint} baseline.`;
  } else {
    const latestCapturedCheckpoint =
      item.checkpoints.includes("7d")
        ? "7d"
        : item.checkpoints.includes("72h")
          ? "72h"
          : item.checkpoints.includes("24h")
            ? "24h"
            : null;

    if (latestCapturedCheckpoint) {
      update.learning_summary =
        `Automated ${latestCapturedCheckpoint} checkpoint: ` +
        `${actualViews.toLocaleString()} views captured. ` +
        `Historical ${latestCapturedCheckpoint} baseline is not available yet.`;
    }
  }

  if (
    item.recoveryTarget &&
    item.checkpoints.length === 0
  ) {
    const historicalRates =
      (history ?? [])
        .map((project) => {
          const recoveryViews =
            project.recovery_views;
          const recoveryAge =
            project.recovery_age_hours;

          if (
            recoveryViews !== null &&
            recoveryViews !== undefined &&
            recoveryAge !== null &&
            recoveryAge !== undefined &&
            Number(recoveryAge) > 0
          ) {
            return (
              Number(recoveryViews) /
              Number(recoveryAge)
            );
          }

          const measuredViews =
            project.actual_views;
          const measuredAge =
            project.measurement_age_hours;

          if (
            measuredViews !== null &&
            measuredViews !== undefined &&
            measuredAge !== null &&
            measuredAge !== undefined &&
            Number(measuredAge) > 0
          ) {
            return (
              Number(measuredViews) /
              Number(measuredAge)
            );
          }

          return null;
        })
        .filter(
          (value): value is number =>
            value !== null &&
            Number.isFinite(value) &&
            value >= 0
        );

    const currentViewsPerHour =
      item.ageHours > 0
        ? actualViews / item.ageHours
        : null;

    const historicalViewsPerHour =
      historicalRates.length > 0
        ? historicalRates.reduce(
            (sum, value) => sum + value,
            0
          ) / historicalRates.length
        : null;

    const recoveryRatio =
      currentViewsPerHour !== null &&
      historicalViewsPerHour !== null &&
      historicalViewsPerHour > 0
        ? Number(
            (
              currentViewsPerHour /
              historicalViewsPerHour
            ).toFixed(2)
          )
        : null;

    update.recovery_views = actualViews;
    update.recovery_age_hours = item.ageHours;
    update.recovery_ratio = recoveryRatio;
    update.recovery_target =
      item.recoveryTarget;
    update.recovered_at = now;

    update.learning_summary =
      recoveryRatio !== null
        ? `Late recovery for missed ${item.recoveryTarget} checkpoint: ` +
          `${actualViews.toLocaleString()} cumulative views captured at ` +
          `${item.ageHours.toFixed(1)}h after publish, ` +
          `${recoveryRatio.toFixed(2)}× versus the age-normalized historical baseline.`
        : `Late recovery for missed ${item.recoveryTarget} checkpoint: ` +
          `${actualViews.toLocaleString()} cumulative views captured at ` +
          `${item.ageHours.toFixed(1)}h after publish. ` +
          `Historical recovery baseline is not available yet.`;
  }

  if (item.memoryVideoId) {
    const { error: updateError } =
      await supabase
        .from("youtube_learning_videos")
        .update(update)
        .eq("id", item.memoryVideoId)
        .eq("project_id", item.projectId)
        .eq("user_id", item.userId);

    if (updateError) {
      throw updateError;
    }
  } else {
    const { error: updateError } =
      await supabase
        .from("youtube_ai_projects")
        .update(update)
        .eq("id", item.projectId)
        .eq("user_id", item.userId);

    if (updateError) {
      throw updateError;
    }
  }

  return {
    projectId: item.projectId,
    memoryVideoId: item.memoryVideoId ?? null,
    checkpoints: item.checkpoints,
    recoveryTarget:
      item.recoveryTarget ?? null,
    actualViews,
  };
}

export async function GET(request: Request) {
  try {
    const authHeader =
      request.headers.get("authorization");

    const expectedSecret =
      process.env.CRON_SECRET;

    // Fail closed without revealing server configuration to callers.
    if (!expectedSecret) {
      console.error(
        "Learning cron rejected: CRON_SECRET is not configured."
      );
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const presented = Buffer.from(authHeader ?? "");
    const expected = Buffer.from(
      `Bearer ${expectedSecret}`
    );
    const authorized =
      presented.length === expected.length &&
      timingSafeEqual(presented, expected);

    if (!authorized) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const supabase = createAdminClient();

    const {
      data: memoryVideos,
      error,
    } = await supabase
      .from("youtube_learning_videos")
      .select(`
        id,
        project_id,
        user_id,
        youtube_channel_id,
        published_video_id,
        published_at,
        measured_24h_at,
        measured_72h_at,
        measured_7d_at,
        recovered_at,
        recovery_target
      `)
      .not("published_video_id", "is", null)
      .limit(500);

    if (error) {
      throw error;
    }

    const now = Date.now();

    const validDue: DueProject[] = [];
    let bootstrappedCount = 0;

    const bootstrapFailures: Array<{
      projectId: string;
      memoryVideoId?: string;
      error: string;
    }> = [];

    for (const memoryVideo of memoryVideos ?? []) {
      try {
        if (!memoryVideo.published_video_id) {
          continue;
        }

        if (!memoryVideo.youtube_channel_id) {
          throw new Error(
            `YouTube channel missing for Learning Memory video ${memoryVideo.id}.`
          );
        }

        let publishedAt =
          memoryVideo.published_at ?? null;

        if (!publishedAt) {
          const bootstrapItem: DueProject = {
            projectId:
              memoryVideo.project_id,
            memoryVideoId:
              memoryVideo.id,
            userId:
              memoryVideo.user_id,
            youtubeChannelId:
              memoryVideo.youtube_channel_id,
            publishedVideoId:
              memoryVideo.published_video_id,
            ageHours: 0,
            checkpoints: [],
          };

          const video =
            await loadDueVideo(
              supabase,
              bootstrapItem
            );

          publishedAt = video.publishedAt;

          const {
            error: bootstrapUpdateError,
          } = await supabase
            .from("youtube_learning_videos")
            .update({
              published_at: publishedAt,
              learning_status: "published",
              updated_at:
                new Date().toISOString(),
            })
            .eq("id", memoryVideo.id)
            .eq(
              "project_id",
              memoryVideo.project_id
            )
            .eq(
              "user_id",
              memoryVideo.user_id
            );

          if (bootstrapUpdateError) {
            throw bootstrapUpdateError;
          }

          bootstrappedCount += 1;
        }

        const publishedTime =
          new Date(publishedAt).getTime();

        if (!Number.isFinite(publishedTime)) {
          throw new Error(
            `Invalid published time for Learning Memory video ${memoryVideo.id}.`
          );
        }

        const ageHours =
          (now - publishedTime) /
          (1000 * 60 * 60);

        const checkpoints: DueCheckpoint[] = [];

        if (
          isDueForCheckpoint(
            ageHours,
            memoryVideo.measured_24h_at,
            youtubeLearningCheckpointWindows["24h"].minAgeHours,
            youtubeLearningCheckpointWindows["24h"].maxAgeHours
          )
        ) {
          checkpoints.push("24h");
        }

        if (
          isDueForCheckpoint(
            ageHours,
            memoryVideo.measured_72h_at,
            youtubeLearningCheckpointWindows["72h"].minAgeHours,
            youtubeLearningCheckpointWindows["72h"].maxAgeHours
          )
        ) {
          checkpoints.push("72h");
        }

        if (
          isDueForCheckpoint(
            ageHours,
            memoryVideo.measured_7d_at,
            youtubeLearningCheckpointWindows["7d"].minAgeHours,
            youtubeLearningCheckpointWindows["7d"].maxAgeHours
          )
        ) {
          checkpoints.push("7d");
        }

        let recoveryTarget:
          DueCheckpoint | null = null;

        if (!checkpoints.length) {
          const recoveryAlreadyCaptured =
            Boolean(
              memoryVideo.recovered_at
            );

          if (!recoveryAlreadyCaptured) {
            if (
              !memoryVideo.measured_7d_at &&
              ageHours >
                youtubeLearningCheckpointWindows["7d"].maxAgeHours
            ) {
              recoveryTarget = "7d";
            } else if (
              !memoryVideo.measured_72h_at &&
              !memoryVideo.measured_7d_at &&
              ageHours >
                youtubeLearningCheckpointWindows["72h"].maxAgeHours
            ) {
              recoveryTarget = "72h";
            } else if (
              !memoryVideo.measured_24h_at &&
              !memoryVideo.measured_72h_at &&
              !memoryVideo.measured_7d_at &&
              ageHours >
                youtubeLearningCheckpointWindows["24h"].maxAgeHours
            ) {
              recoveryTarget = "24h";
            }
          }
        }

        if (
          !checkpoints.length &&
          recoveryTarget === null
        ) {
          continue;
        }

        validDue.push({
          projectId:
            memoryVideo.project_id,
          memoryVideoId:
            memoryVideo.id,
          userId:
            memoryVideo.user_id,
          youtubeChannelId:
            memoryVideo.youtube_channel_id,
          publishedVideoId:
            memoryVideo.published_video_id,
          ageHours: Number(
            ageHours.toFixed(1)
          ),
          checkpoints,
          recoveryTarget,
        });
      } catch (error) {
        console.error(
          "Learning Memory bootstrap failed:",
          memoryVideo.id,
          error
        );

        bootstrapFailures.push({
          projectId:
            memoryVideo.project_id,
          memoryVideoId:
            memoryVideo.id,
          error:
            error instanceof Error
              ? error.message
              : "Unknown bootstrap error",
        });
      }
    }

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
      scanned: memoryVideos?.length ?? 0,
      bootstrappedCount,
      bootstrapFailedCount:
        bootstrapFailures.length,
      bootstrapFailures,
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
        // Internal error detail stays in server logs, not the response.
        error: "Learning cron failed.",
      },
      { status: 500 }
    );
  }
}
