import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

type YouTubeAccount = {
  platform_user_id: string;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
};

type RouteContext = {
  params: Promise<{
    videoId: string;
  }>;
};

async function refreshYouTubeAccessToken(
  refreshToken: string
) {
  const clientId =
    process.env.GOOGLE_YOUTUBE_CLIENT_ID;

  const clientSecret =
    process.env.GOOGLE_YOUTUBE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Google OAuth credentials are not configured."
    );
  }

  const response = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      cache: "no-store",
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.error_description ??
        data?.error ??
        "Failed to refresh YouTube access token."
    );
  }

  return {
    accessToken: data.access_token as string,
    expiresIn: Number(
      data.expires_in ?? 3600
    ),
  };
}

async function googleFetch(
  url: URL,
  accessToken: string
) {
  return fetch(url.toString(), {
    headers: {
      Authorization:
        `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });
}

export async function GET(
  request: Request,
  context: RouteContext
) {
  try {
    const { videoId } =
      await context.params;

    const { searchParams } =
      new URL(request.url);

    const requestedRange =
      searchParams.get("range") ??
      "28d";

    const range =
      requestedRange === "7d" ||
      requestedRange === "28d" ||
      requestedRange === "90d" ||
      requestedRange === "lifetime"
        ? requestedRange
        : "28d";

    if (!videoId) {
      return NextResponse.json(
        {
          error: "Video ID is required.",
        },
        {
          status: 400,
        }
      );
    }

    const supabase =
      await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        {
          error:
            "Authentication required.",
        },
        {
          status: 401,
        }
      );
    }

    const {
      data: account,
      error: accountError,
    } = await supabase
      .from("connected_accounts")
      .select(
        "platform_user_id, access_token, refresh_token, token_expires_at"
      )
      .eq("user_id", user.id)
      .eq("platform", "youtube")
      .eq("is_active", true)
      .single<YouTubeAccount>();

    if (
      accountError ||
      !account?.access_token
    ) {
      return NextResponse.json(
        {
          error:
            "YouTube account is not connected.",
          reconnectRequired: true,
          neverConnected: true,
        },
        {
          status: 401,
        }
      );
    }

    const authenticatedUserId =
      user.id;

    const youtubeAccount =
      account;

    let accessToken: string =
      youtubeAccount.access_token!;

    async function persistRefreshedToken() {
      if (
        !youtubeAccount.refresh_token
      ) {
        throw new Error(
          "YouTube refresh token is unavailable."
        );
      }

      const refreshed =
        await refreshYouTubeAccessToken(
          youtubeAccount.refresh_token
        );

      accessToken =
        refreshed.accessToken;

      const expiresAt =
        new Date(
          Date.now() +
            refreshed.expiresIn *
              1000
        ).toISOString();

      const { error } =
        await supabase
          .from("connected_accounts")
          .update({
            access_token:
              accessToken,
            token_expires_at:
              expiresAt,
          })
          .eq(
            "user_id",
            authenticatedUserId
          )
          .eq(
            "platform",
            "youtube"
          )
      .eq("platform_user_id", account!.platform_user_id);

      if (error) {
        console.error(
          "Failed to persist refreshed YouTube token:",
          error
        );
      }
    }

    async function authorizedFetch(
      url: URL
    ) {
      let response =
        await googleFetch(
          url,
          accessToken
        );

      if (
        response.status === 401 &&
        youtubeAccount.refresh_token
      ) {
        await persistRefreshedToken();

        response =
          await googleFetch(
            url,
            accessToken
          );
      }

      return response;
    }

    /*
     * Resolve the OAuth owner's channel.
     */
    const channelUrl =
      new URL(
        "https://www.googleapis.com/youtube/v3/channels"
      );

    channelUrl.searchParams.set(
      "part",
      "id"
    );

    channelUrl.searchParams.set(
      "mine",
      "true"
    );

    const channelResponse =
      await authorizedFetch(
        channelUrl
      );

    const channelData =
      await channelResponse.json();

    if (!channelResponse.ok) {
      return NextResponse.json(
        {
          error:
            channelData?.error
              ?.message ??
            "Failed to resolve YouTube channel.",
          reconnectRequired:
            channelResponse.status ===
            401,
        },
        {
          status:
            channelResponse.status,
        }
      );
    }

    const channelId =
      channelData?.items?.[0]?.id;

    if (!channelId) {
      return NextResponse.json(
        {
          error:
            "No YouTube channel was found for this account.",
        },
        {
          status: 404,
        }
      );
    }

    /*
     * Verify that the requested video belongs
     * to the authenticated user's channel.
     */
    const videoUrl =
      new URL(
        "https://www.googleapis.com/youtube/v3/videos"
      );

    videoUrl.searchParams.set(
      "part",
      "snippet,status"
    );

    videoUrl.searchParams.set(
      "id",
      videoId
    );

    const videoResponse =
      await authorizedFetch(videoUrl);

    const videoData =
      await videoResponse.json();

    if (!videoResponse.ok) {
      return NextResponse.json(
        {
          error:
            videoData?.error?.message ??
            "Failed to verify YouTube video.",
        },
        {
          status:
            videoResponse.status,
        }
      );
    }

    const video =
      videoData?.items?.[0];

    if (
      !video ||
      video.snippet?.channelId !==
        channelId
    ) {
      return NextResponse.json(
        {
          error:
            "This video does not belong to the connected YouTube channel.",
        },
        {
          status: 403,
        }
      );
    }

    /*
     * Query lifetime analytics.
     *
     * A very early start date is used so
     * existing uploads are covered.
     */
    const analyticsUrl =
      new URL(
        "https://youtubeanalytics.googleapis.com/v2/reports"
      );

    analyticsUrl.searchParams.set(
      "ids",
      "channel==MINE"
    );

    const endDate =
      new Date();

    const startDate =
      new Date(endDate);

    if (range === "7d") {
      startDate.setUTCDate(
        startDate.getUTCDate() - 6
      );
    } else if (range === "28d") {
      startDate.setUTCDate(
        startDate.getUTCDate() - 27
      );
    } else if (range === "90d") {
      startDate.setUTCDate(
        startDate.getUTCDate() - 89
      );
    } else {
      const publishedAt =
        video.snippet?.publishedAt;

      if (publishedAt) {
        startDate.setTime(
          new Date(
            publishedAt
          ).getTime()
        );
      } else {
        startDate.setUTCFullYear(
          2005,
          0,
          1
        );
      }
    }

    const startDateString =
      startDate
        .toISOString()
        .slice(0, 10);

    const endDateString =
      endDate
        .toISOString()
        .slice(0, 10);

    analyticsUrl.searchParams.set(
      "startDate",
      startDateString
    );

    analyticsUrl.searchParams.set(
      "endDate",
      endDateString
    );

    analyticsUrl.searchParams.set(
      "metrics",
      [
        "views",
        "estimatedMinutesWatched",
        "averageViewDuration",
        "averageViewPercentage",
        "likes",
        "comments",
        "shares",
        "subscribersGained",
        "subscribersLost",
      ].join(",")
    );

    analyticsUrl.searchParams.set(
      "filters",
      `video==${videoId}`
    );

    const analyticsResponse =
      await authorizedFetch(
        analyticsUrl
      );

    const analyticsData =
      await analyticsResponse.json();

    if (!analyticsResponse.ok) {
      const message =
        analyticsData?.error
          ?.message ??
        "Failed to load YouTube Analytics.";

      const insufficientScope =
        analyticsResponse.status ===
          403 &&
        /scope|permission|insufficient/i.test(
          message
        );

      return NextResponse.json(
        {
          error: message,
          reconnectRequired:
            insufficientScope,
        },
        {
          status:
            analyticsResponse.status,
        }
      );
    }

    const headers =
      Array.isArray(
        analyticsData?.columnHeaders
      )
        ? analyticsData.columnHeaders
        : [];

    const row =
      Array.isArray(
        analyticsData?.rows?.[0]
      )
        ? analyticsData.rows[0]
        : [];

    const metrics:
      Record<string, number> = {};

    headers.forEach(
      (
        header: {
          name?: string;
        },
        index: number
      ) => {
        if (!header?.name) {
          return;
        }

        metrics[header.name] =
          Number(row[index] ?? 0);
      }
    );

    /*
     * Previous equal-length period for comparison.
     * Lifetime intentionally has no previous period.
     */
    let comparison: {
      startDate: string;
      endDate: string;
      analytics: {
        views: number;
        estimatedMinutesWatched: number;
        likes: number;
        comments: number;
        shares: number;
        subscribersGained: number;
        subscribersLost: number;
        netSubscribers: number;
      };
    } | null = null;

    if (range !== "lifetime") {
      const periodDays =
        range === "7d"
          ? 7
          : range === "90d"
            ? 90
            : 28;

      const previousEndDate =
        new Date(startDate);

      previousEndDate.setUTCDate(
        previousEndDate.getUTCDate() - 1
      );

      const previousStartDate =
        new Date(previousEndDate);

      previousStartDate.setUTCDate(
        previousStartDate.getUTCDate() -
          (periodDays - 1)
      );

      const previousStartDateString =
        previousStartDate
          .toISOString()
          .slice(0, 10);

      const previousEndDateString =
        previousEndDate
          .toISOString()
          .slice(0, 10);

      const comparisonUrl =
        new URL(
          "https://youtubeanalytics.googleapis.com/v2/reports"
        );

      comparisonUrl.searchParams.set(
        "ids",
        "channel==MINE"
      );

      comparisonUrl.searchParams.set(
        "startDate",
        previousStartDateString
      );

      comparisonUrl.searchParams.set(
        "endDate",
        previousEndDateString
      );

      comparisonUrl.searchParams.set(
        "metrics",
        [
          "views",
          "estimatedMinutesWatched",
          "likes",
          "comments",
          "shares",
          "subscribersGained",
          "subscribersLost",
        ].join(",")
      );

      comparisonUrl.searchParams.set(
        "filters",
        `video==${videoId}`
      );

      const comparisonResponse =
        await authorizedFetch(
          comparisonUrl
        );

      const comparisonData =
        await comparisonResponse.json();

      if (comparisonResponse.ok) {
        const comparisonHeaders =
          Array.isArray(
            comparisonData?.columnHeaders
          )
            ? comparisonData.columnHeaders
            : [];

        const comparisonRow =
          Array.isArray(
            comparisonData?.rows?.[0]
          )
            ? comparisonData.rows[0]
            : [];

        const comparisonMetrics:
          Record<string, number> = {};

        comparisonHeaders.forEach(
          (
            header: {
              name?: string;
            },
            index: number
          ) => {
            if (!header?.name) {
              return;
            }

            comparisonMetrics[
              header.name
            ] = Number(
              comparisonRow[index] ?? 0
            );
          }
        );

        const subscribersGained =
          comparisonMetrics.subscribersGained ??
          0;

        const subscribersLost =
          comparisonMetrics.subscribersLost ??
          0;

        comparison = {
          startDate:
            previousStartDateString,
          endDate:
            previousEndDateString,

          analytics: {
            views:
              comparisonMetrics.views ??
              0,

            estimatedMinutesWatched:
              comparisonMetrics
                .estimatedMinutesWatched ??
              0,

            likes:
              comparisonMetrics.likes ??
              0,

            comments:
              comparisonMetrics.comments ??
              0,

            shares:
              comparisonMetrics.shares ??
              0,

            subscribersGained,

            subscribersLost,

            netSubscribers:
              subscribersGained -
              subscribersLost,
          },
        };
      } else {
        console.error(
          "YouTube Analytics comparison error:",
          comparisonData
        );
      }
    }

    /*
     * Daily time-series for charts.
     */
    const timeSeriesUrl =
      new URL(
        "https://youtubeanalytics.googleapis.com/v2/reports"
      );

    timeSeriesUrl.searchParams.set(
      "ids",
      "channel==MINE"
    );

    timeSeriesUrl.searchParams.set(
      "startDate",
      startDateString
    );

    timeSeriesUrl.searchParams.set(
      "endDate",
      endDateString
    );

    timeSeriesUrl.searchParams.set(
      "metrics",
      [
        "views",
        "estimatedMinutesWatched",
        "likes",
        "comments",
        "shares",
        "subscribersGained",
        "subscribersLost",
      ].join(",")
    );

    timeSeriesUrl.searchParams.set(
      "dimensions",
      "day"
    );

    timeSeriesUrl.searchParams.set(
      "filters",
      `video==${videoId}`
    );

    timeSeriesUrl.searchParams.set(
      "sort",
      "day"
    );

    const timeSeriesResponse =
      await authorizedFetch(
        timeSeriesUrl
      );

    const timeSeriesData =
      await timeSeriesResponse.json();

    let timeSeries: Array<{
      date: string;
      views: number;
      estimatedMinutesWatched: number;
      likes: number;
      comments: number;
      shares: number;
      subscribersGained: number;
      subscribersLost: number;
      netSubscribers: number;
    }> = [];

    if (timeSeriesResponse.ok) {
      const seriesHeaders =
        Array.isArray(
          timeSeriesData?.columnHeaders
        )
          ? timeSeriesData.columnHeaders
          : [];

      const headerIndexes =
        new Map<string, number>();

      seriesHeaders.forEach(
        (
          header: {
            name?: string;
          },
          index: number
        ) => {
          if (header?.name) {
            headerIndexes.set(
              header.name,
              index
            );
          }
        }
      );

      const getValue = (
        row: unknown[],
        name: string
      ) => {
        const index =
          headerIndexes.get(name);

        if (index === undefined) {
          return 0;
        }

        return Number(
          row[index] ?? 0
        );
      };

      timeSeries =
        Array.isArray(
          timeSeriesData?.rows
        )
          ? timeSeriesData.rows.map(
              (row: unknown[]) => {
                const dayIndex =
                  headerIndexes.get(
                    "day"
                  );

                const subscribersGained =
                  getValue(
                    row,
                    "subscribersGained"
                  );

                const subscribersLost =
                  getValue(
                    row,
                    "subscribersLost"
                  );

                return {
                  date:
                    dayIndex ===
                    undefined
                      ? ""
                      : String(
                          row[
                            dayIndex
                          ] ?? ""
                        ),

                  views:
                    getValue(
                      row,
                      "views"
                    ),

                  estimatedMinutesWatched:
                    getValue(
                      row,
                      "estimatedMinutesWatched"
                    ),

                  likes:
                    getValue(
                      row,
                      "likes"
                    ),

                  comments:
                    getValue(
                      row,
                      "comments"
                    ),

                  shares:
                    getValue(
                      row,
                      "shares"
                    ),

                  subscribersGained,

                  subscribersLost,

                  netSubscribers:
                    subscribersGained -
                    subscribersLost,
                };
              }
            )
          : [];
    } else {
      console.error(
        "YouTube Analytics time-series error:",
        timeSeriesData
      );
    }

    return NextResponse.json({
      range: {
        key: range,
        startDate:
          startDateString,
        endDate:
          endDateString,
      },

      video: {
        id: videoId,
        title:
          video.snippet?.title ??
          "Untitled video",
        channelId,
        privacyStatus:
          video.status
            ?.privacyStatus ??
          null,
      },

      analytics: {
        views:
          metrics.views ?? 0,

        estimatedMinutesWatched:
          metrics.estimatedMinutesWatched ??
          0,

        averageViewDuration:
          metrics.averageViewDuration ??
          0,

        averageViewPercentage:
          metrics.averageViewPercentage ??
          0,

        likes:
          metrics.likes ?? 0,

        comments:
          metrics.comments ?? 0,

        shares:
          metrics.shares ?? 0,

        subscribersGained:
          metrics.subscribersGained ??
          0,

        subscribersLost:
          metrics.subscribersLost ??
          0,

        netSubscribers:
          (metrics.subscribersGained ??
            0) -
          (metrics.subscribersLost ??
            0),
      },

      timeSeries,

      comparison,

      fetchedAt:
        new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      "YouTube video analytics route error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected YouTube Analytics error.",
      },
      {
        status: 500,
      }
    );
  }
}
