import { NextResponse } from "next/server";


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

type LearningVideoRow = LearningHistoryRow & {
  id: string;
  project_id: string | null;
  published_video_id: string | null;
  ratio_24h: number | null;
  ratio_72h: number | null;
  ratio_7d: number | null;
  measured_24h_at: string | null;
  measured_72h_at: string | null;
  measured_7d_at: string | null;
};
import { createClient } from "@/lib/supabase/server";
import { createAuthenticatedYouTubeClient } from "@/lib/youtube/client";
import { youtubeLearningCheckpointWindows } from "@/lib/youtube/learning-config";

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

    const projectId =
      String(body?.projectId ?? "").trim();

    const memoryVideoId =
      String(body?.memoryVideoId ?? "").trim();

    if (!projectId) {
      return NextResponse.json(
        { error: "projectId is required." },
        { status: 400 }
      );
    }

    const { data: project, error: projectError } =
      await supabase
        .from("youtube_ai_projects")
        .select(`
          id,
          source_type,
          youtube_channel_id,
          predicted_opportunity_score,
          predicted_channel_fit,
          published_video_id,
          views_24h,
          views_72h,
          views_7d,
          ratio_24h,
          ratio_72h,
          ratio_7d,
          measured_24h_at,
          measured_72h_at,
          measured_7d_at
        `)
        .eq("id", projectId)
        .eq("user_id", user.id)
        .maybeSingle();

    if (projectError) {
      throw projectError;
    }

    if (!project) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }


    let learningVideo: LearningVideoRow | null = null;

    if (memoryVideoId) {
      const {
        data: memoryVideo,
        error: memoryVideoError,
      } = await supabase
        .from("youtube_learning_videos")
        .select(`
          id,
          project_id,
          published_video_id,
          actual_views,
          measurement_age_hours,
          views_24h,
          views_72h,
          views_7d,
          ratio_24h,
          ratio_72h,
          ratio_7d,
          measured_24h_at,
          measured_72h_at,
          measured_7d_at
        `)
        .eq("id", memoryVideoId)
        .eq("project_id", projectId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (memoryVideoError) {
        throw memoryVideoError;
      }

      if (!memoryVideo) {
        return NextResponse.json(
          {
            error:
              "Learning Memory video not found.",
          },
          { status: 404 }
        );
      }

      learningVideo = memoryVideo;
    }

    const publishedVideoId =
      learningVideo?.published_video_id ??
      project.published_video_id;

    if (!publishedVideoId) {
      return NextResponse.json(
        {
          error:
            "Link a published YouTube video before syncing results.",
        },
        { status: 400 }
      );
    }

    if (!project.youtube_channel_id) return NextResponse.json({ error: "Project channel unavailable." }, { status: 409 });
    const youtube = await createAuthenticatedYouTubeClient(
      supabase,
      user.id,
      project.youtube_channel_id
    );

    const channelUrl = new URL(
      "https://www.googleapis.com/youtube/v3/channels"
    );

    channelUrl.searchParams.set("part", "id");
    channelUrl.searchParams.set("mine", "true");

    const channelResponse = await youtube.request(channelUrl);

    if (!channelResponse.ok) {
      const text = await channelResponse.text();

      throw new Error(
        `Failed to load connected YouTube channel: ${text}`
      );
    }

    const channelData = await channelResponse.json();
    const connectedChannelId =
      channelData?.items?.[0]?.id ?? null;

    if (!connectedChannelId) {
      return NextResponse.json(
        {
          error:
            "Connected YouTube channel could not be resolved.",
        },
        { status: 400 }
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
      publishedVideoId
    );

    const videoResponse = await youtube.request(videoUrl);

    if (!videoResponse.ok) {
      const text = await videoResponse.text();

      throw new Error(
        `Failed to load published YouTube video: ${text}`
      );
    }

    const videoData = await videoResponse.json();
    const video = videoData?.items?.[0];

    if (!video) {
      return NextResponse.json(
        {
          error:
            "Published YouTube video was not found.",
        },
        { status: 404 }
      );
    }

    if (video.snippet?.channelId !== connectedChannelId) {
      return NextResponse.json(
        {
          error:
            "This video does not belong to the connected YouTube channel.",
        },
        { status: 403 }
      );
    }

    const actualViews = Number(
      video.statistics?.viewCount ?? 0
    );

    const publishedAt =
      video.snippet?.publishedAt ?? null;

    const publishedTime = publishedAt
      ? new Date(publishedAt).getTime()
      : NaN;

    const measuredTime = Date.now();

    const measurementAgeHours =
      Number.isFinite(publishedTime)
        ? Math.max(
            0,
            (measuredTime - publishedTime) /
              (1000 * 60 * 60)
          )
        : null;

    let previousProjects: LearningHistoryRow[] = [];

    if (memoryVideoId) {
      const {
        data: memoryHistory,
        error: historyError,
      } = await supabase
        .from("youtube_learning_videos")
        .select(`
          actual_views,
          measurement_age_hours,
          views_24h,
          views_72h,
          views_7d
        `)
        .eq("user_id", user.id)
        .eq(
          "youtube_channel_id",
          project.youtube_channel_id
        )
        .eq("learning_status", "learned")
        .neq("id", memoryVideoId)
        .not("actual_views", "is", null)
        .order("measured_at", {
          ascending: false,
        })
        .limit(25);

      if (historyError) {
        throw historyError;
      }

      previousProjects =
        memoryHistory ?? [];
    } else {
      const {
        data: projectHistory,
        error: historyError,
      } = await supabase
        .from("youtube_ai_projects")
        .select(`
          actual_views,
          measurement_age_hours,
          views_24h,
          views_72h,
          views_7d
        `)
        .eq("user_id", user.id)
        .eq(
          "youtube_channel_id",
          project.youtube_channel_id
        )
        .eq("learning_status", "learned")
        .neq("id", projectId)
        .not("actual_views", "is", null)
        .order("measured_at", {
          ascending: false,
        })
        .limit(25);

      if (historyError) {
        throw historyError;
      }

      previousProjects =
        projectHistory ?? [];
    }

    const historicalVelocities = (previousProjects ?? [])
      .map((item) => {
        const views = Number(item.actual_views);
        const ageHours = Number(
          item.measurement_age_hours
        );

        if (
          !Number.isFinite(views) ||
          !Number.isFinite(ageHours) ||
          views < 0 ||
          ageHours <= 0
        ) {
          return null;
        }

        return views / ageHours;
      })
      .filter(
        (value): value is number =>
          value !== null &&
          Number.isFinite(value)
      );

    const currentViewVelocity =
      measurementAgeHours &&
      measurementAgeHours > 0
        ? actualViews / measurementAgeHours
        : null;

    const baselineViewVelocity =
      historicalVelocities.length > 0
        ? historicalVelocities.reduce(
            (sum, value) => sum + value,
            0
          ) / historicalVelocities.length
        : null;

    const actualPerformanceRatio =
      currentViewVelocity !== null &&
      baselineViewVelocity !== null &&
      baselineViewVelocity > 0
        ? currentViewVelocity /
          baselineViewVelocity
        : null;

    const checkpointUpdate: Record<string, unknown> = {};

    if (measurementAgeHours !== null) {
      const checkpointConfigs = [
        {
          key: "24h",
          minAge:
            youtubeLearningCheckpointWindows["24h"].minAgeHours,
          maxAge:
            youtubeLearningCheckpointWindows["24h"].maxAgeHours,
          viewsField: "views_24h",
          ratioField: "ratio_24h",
          measuredField: "measured_24h_at",
        },
        {
          key: "72h",
          minAge:
            youtubeLearningCheckpointWindows["72h"].minAgeHours,
          maxAge:
            youtubeLearningCheckpointWindows["72h"].maxAgeHours,
          viewsField: "views_72h",
          ratioField: "ratio_72h",
          measuredField: "measured_72h_at",
        },
        {
          key: "7d",
          minAge:
            youtubeLearningCheckpointWindows["7d"].minAgeHours,
          maxAge:
            youtubeLearningCheckpointWindows["7d"].maxAgeHours,
          viewsField: "views_7d",
          ratioField: "ratio_7d",
          measuredField: "measured_7d_at",
        },
      ] as const;

      for (const checkpoint of checkpointConfigs) {
        const checkpointSource =
          learningVideo ?? project;

        const alreadyMeasured =
          checkpointSource[
            checkpoint.measuredField
          ] != null;

        const inWindow =
          measurementAgeHours >= checkpoint.minAge &&
          measurementAgeHours <= checkpoint.maxAge;

        if (!alreadyMeasured && inWindow) {
          const historicalCheckpointViews =
            (previousProjects ?? [])
              .map((item) => {
                const rawValue =
                  item[checkpoint.viewsField];

                if (
                  rawValue === null ||
                  rawValue === undefined
                ) {
                  return null;
                }

                const value =
                  Number(rawValue);

                return Number.isFinite(value) &&
                  value >= 0
                  ? value
                  : null;
              })
              .filter(
                (value): value is number =>
                  value !== null
              );

          const checkpointBaseline =
            historicalCheckpointViews.length > 0
              ? historicalCheckpointViews.reduce(
                  (sum, value) => sum + value,
                  0
                ) / historicalCheckpointViews.length
              : null;

          const checkpointRatio =
            checkpointBaseline !== null &&
            checkpointBaseline > 0
              ? actualViews / checkpointBaseline
              : null;

          checkpointUpdate[checkpoint.viewsField] =
            actualViews;

          checkpointUpdate[checkpoint.ratioField] =
            checkpointRatio !== null
              ? Number(checkpointRatio.toFixed(2))
              : null;

          checkpointUpdate[checkpoint.measuredField] =
            new Date().toISOString();
        }
      }

      /*
       * Complete late checkpoint recovery
       * ---------------------------------
       * A video may be added to Learning Memory days after
       * publication. One manual Sync backfills every checkpoint
       * whose capture window has already closed.
       *
       * The current analytics snapshot is stored with the real
       * recovery timestamp and age. Future checkpoints remain
       * untouched and will still be captured normally.
       */
      const checkpointSource =
        learningVideo ?? project;

      const expiredUnmeasuredCheckpoints =
        checkpointConfigs.filter(
          (checkpoint) => {
            const alreadyMeasured =
              checkpointSource[
                checkpoint.measuredField
              ] != null;

            return (
              !alreadyMeasured &&
              measurementAgeHours >
                checkpoint.maxAge
            );
          }
        );

      if (
        expiredUnmeasuredCheckpoints.length > 0
      ) {
        const recoveredAt =
          new Date().toISOString();

        for (
          const recoveryCheckpoint of
          expiredUnmeasuredCheckpoints
        ) {
          const historicalRecoveryViews =
            (previousProjects ?? [])
              .map((item) => {
                const rawValue =
                  item[
                    recoveryCheckpoint
                      .viewsField
                  ];

                if (
                  rawValue === null ||
                  rawValue === undefined
                ) {
                  return null;
                }

                const value =
                  Number(rawValue);

                return (
                  Number.isFinite(value) &&
                  value >= 0
                )
                  ? value
                  : null;
              })
              .filter(
                (value): value is number =>
                  value !== null
              );

          const recoveryBaseline =
            historicalRecoveryViews.length > 0
              ? historicalRecoveryViews.reduce(
                  (sum, value) =>
                    sum + value,
                  0
                ) /
                historicalRecoveryViews.length
              : null;

          const recoveryRatio =
            recoveryBaseline !== null &&
            recoveryBaseline > 0
              ? actualViews /
                recoveryBaseline
              : actualPerformanceRatio;

          /*
           * Backfill the checkpoint using the current snapshot.
           * measured_*_at remains the real recovery time.
           */
          checkpointUpdate[
            recoveryCheckpoint.viewsField
          ] = actualViews;

          checkpointUpdate[
            recoveryCheckpoint.ratioField
          ] =
            recoveryRatio !== null &&
            Number.isFinite(recoveryRatio)
              ? Number(
                  recoveryRatio.toFixed(2)
                )
              : null;

          checkpointUpdate[
            recoveryCheckpoint.measuredField
          ] = recoveredAt;
        }

        /*
         * recovery_target records the newest checkpoint restored
         * during this sync. Every older expired checkpoint above
         * is also backfilled.
         */
        const newestRecoveredCheckpoint =
          expiredUnmeasuredCheckpoints[
            expiredUnmeasuredCheckpoints.length -
              1
          ];

        checkpointUpdate.recovery_views =
          actualViews;

        checkpointUpdate.recovery_age_hours =
          Number(
            measurementAgeHours.toFixed(2)
          );

        checkpointUpdate.recovery_ratio =
          actualPerformanceRatio !== null &&
          Number.isFinite(
            actualPerformanceRatio
          )
            ? Number(
                actualPerformanceRatio.toFixed(
                  2
                )
              )
            : null;

        checkpointUpdate.recovery_target =
          newestRecoveredCheckpoint.key;

        checkpointUpdate.recovered_at =
          recoveredAt;
      }
    }

    const predictedOpportunity =
      typeof project.predicted_opportunity_score ===
        "number"
        ? project.predicted_opportunity_score
        : null;

    const predictedChannelFit =
      typeof project.predicted_channel_fit ===
        "number"
        ? project.predicted_channel_fit
        : null;

    const predictionSummary =
      predictedOpportunity !== null ||
      predictedChannelFit !== null
        ? `Its recorded prediction was ${
            predictedOpportunity !== null
              ? `${predictedOpportunity}/100 opportunity`
              : "an unavailable opportunity score"
          } and ${
            predictedChannelFit !== null
              ? `${predictedChannelFit}% channel fit`
              : "an unavailable channel-fit score"
          }.`
        : "No prediction snapshot was recorded for this restored project.";

    let learningSummary = "";

    if (
      historicalVelocities.length === 0 ||
      actualPerformanceRatio === null
    ) {
      learningSummary =
        "First measured Growth result. Brahma has stored this video as baseline evidence for future comparisons. No performance ratio is assigned until enough historical data exists.";
    } else if (actualPerformanceRatio >= 1.5) {
      learningSummary =
        `This video strongly outperformed the age-normalized learned baseline at ${actualPerformanceRatio.toFixed(
          2
        )}×. ${predictionSummary} Similar future topics may deserve additional weight.`;
    } else if (actualPerformanceRatio >= 1) {
      learningSummary =
        `This video performed above the age-normalized learned baseline at ${actualPerformanceRatio.toFixed(
          2
        )}×. The prediction was directionally positive and this topic can contribute useful evidence to future recommendations.`;
    } else if (actualPerformanceRatio >= 0.75) {
      learningSummary =
        `This video performed near the age-normalized learned baseline at ${actualPerformanceRatio.toFixed(
          2
        )}×. Brahma should treat this topic as mixed evidence rather than a strong positive or negative signal.`;
    } else {
      learningSummary =
        `This video underperformed the age-normalized learned baseline at ${actualPerformanceRatio.toFixed(
          2
        )}×. Similar future topics should receive more conservative weighting until stronger evidence appears.`;
    }

    const measuredAt = new Date().toISOString();

    const updatePayload = {
      actual_views: actualViews,
      actual_performance_ratio:
        actualPerformanceRatio,
      learning_status: "learned",
      learning_summary: learningSummary,
      published_at: publishedAt,
      measurement_age_hours:
        measurementAgeHours,
      measured_at: measuredAt,
      updated_at: measuredAt,
      ...checkpointUpdate,
    };

    if (memoryVideoId) {
      const { error: updateError } =
        await supabase
          .from("youtube_learning_videos")
          .update(updatePayload)
          .eq("id", memoryVideoId)
          .eq("project_id", projectId)
          .eq("user_id", user.id);

      if (updateError) {
        throw updateError;
      }
    } else {
      const { error: updateError } =
        await supabase
          .from("youtube_ai_projects")
          .update(updatePayload)
          .eq("id", projectId)
          .eq("user_id", user.id);

      if (updateError) {
        throw updateError;
      }
    }

    return NextResponse.json({
      memoryVideoId:
        memoryVideoId || null,
      actualViews,
      actualPerformanceRatio:
        actualPerformanceRatio !== null
          ? Number(
              actualPerformanceRatio.toFixed(2)
            )
          : null,
      learningSummary,
      measuredAt,
    });
  } catch (error) {
    console.error(
      "YouTube Learning Memory sync failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to sync Learning Memory.",
      },
      { status: 500 }
    );
  }
}
