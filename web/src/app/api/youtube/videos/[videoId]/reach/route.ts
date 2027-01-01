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

type AnalyticsRange =
  | "7d"
  | "28d"
  | "90d"
  | "lifetime";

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

function parseReport(
  data: unknown
): {
  headers: string[];
  rows: unknown[][];
} {
  const report =
    data as {
      columnHeaders?: Array<{
        name?: string;
      }>;
      rows?: unknown[][];
    };

  return {
    headers: Array.isArray(
      report?.columnHeaders
    )
      ? report.columnHeaders.map(
          (header) =>
            header?.name ?? ""
        )
      : [],

    rows: Array.isArray(report?.rows)
      ? report.rows
      : [],
  };
}

function getNumber(
  headers: string[],
  row: unknown[],
  name: string
) {
  const index =
    headers.indexOf(name);

  if (index < 0) {
    return 0;
  }

  return Number(
    row[index] ?? 0
  );
}

function getString(
  headers: string[],
  row: unknown[],
  name: string
) {
  const index =
    headers.indexOf(name);

  if (index < 0) {
    return "";
  }

  return String(
    row[index] ?? ""
  );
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

    const range: AnalyticsRange =
      requestedRange === "7d" ||
      requestedRange === "28d" ||
      requestedRange === "90d" ||
      requestedRange === "lifetime"
        ? requestedRange
        : "28d";

    if (!videoId) {
      return NextResponse.json(
        {
          error:
            "Video ID is required.",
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

    let accessToken =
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
     * Resolve authenticated channel.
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
     * Verify video ownership and obtain
     * publication date for Lifetime.
     */
    const videoUrl =
      new URL(
        "https://www.googleapis.com/youtube/v3/videos"
      );

    videoUrl.searchParams.set(
      "part",
      "snippet"
    );

    videoUrl.searchParams.set(
      "id",
      videoId
    );

    const videoResponse =
      await authorizedFetch(
        videoUrl
      );

    const videoData =
      await videoResponse.json();

    if (!videoResponse.ok) {
      return NextResponse.json(
        {
          error:
            videoData?.error
              ?.message ??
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

    const endDate =
      new Date();

    const startDate =
      new Date(endDate);

    if (range === "7d") {
      startDate.setUTCDate(
        startDate.getUTCDate() - 6
      );
    } else if (
      range === "28d"
    ) {
      startDate.setUTCDate(
        startDate.getUTCDate() - 27
      );
    } else if (
      range === "90d"
    ) {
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

    async function queryBreakdown(
      dimension: string
    ) {
      const url =
        new URL(
          "https://youtubeanalytics.googleapis.com/v2/reports"
        );

      url.searchParams.set(
        "ids",
        "channel==MINE"
      );

      url.searchParams.set(
        "startDate",
        startDateString
      );

      url.searchParams.set(
        "endDate",
        endDateString
      );

      url.searchParams.set(
        "metrics",
        "views,estimatedMinutesWatched"
      );

      url.searchParams.set(
        "dimensions",
        dimension
      );

      url.searchParams.set(
        "filters",
        `video==${videoId}`
      );

      url.searchParams.set(
        "sort",
        "-views"
      );

      url.searchParams.set(
        "maxResults",
        "25"
      );

      const response =
        await authorizedFetch(url);

      const data =
        await response.json();

      if (!response.ok) {
        return {
          ok: false as const,
          status: response.status,
          error:
            data?.error?.message ??
            `Failed to load ${dimension} analytics.`,
          data: null,
        };
      }

      return {
        ok: true as const,
        status: response.status,
        error: null,
        data,
      };
    }

    const [
      trafficResult,
      geographyResult,
      deviceResult,
    ] = await Promise.all([
      queryBreakdown(
        "insightTrafficSourceType"
      ),
      queryBreakdown("country"),
      queryBreakdown("deviceType"),
    ]);

    function mapBreakdown(
      result:
        | typeof trafficResult
        | typeof geographyResult
        | typeof deviceResult,
      dimension: string
    ) {
      if (
        !result.ok ||
        !result.data
      ) {
        return [];
      }

      const {
        headers,
        rows,
      } = parseReport(
        result.data
      );

      return rows.map(
        (row) => ({
          key: getString(
            headers,
            row,
            dimension
          ),
          views: getNumber(
            headers,
            row,
            "views"
          ),
          estimatedMinutesWatched:
            getNumber(
              headers,
              row,
              "estimatedMinutesWatched"
            ),
        })
      );
    }

    const trafficSources =
      mapBreakdown(
        trafficResult,
        "insightTrafficSourceType"
      );

    const geography =
      mapBreakdown(
        geographyResult,
        "country"
      );

    const devices =
      mapBreakdown(
        deviceResult,
        "deviceType"
      );

    const errors = [
      !trafficResult.ok
        ? {
            section:
              "trafficSources",
            error:
              trafficResult.error,
          }
        : null,

      !geographyResult.ok
        ? {
            section:
              "geography",
            error:
              geographyResult.error,
          }
        : null,

      !deviceResult.ok
        ? {
            section:
              "devices",
            error:
              deviceResult.error,
          }
        : null,
    ].filter(Boolean);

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
      },

      trafficSources,
      geography,
      devices,

      availability: {
        trafficSources:
          trafficResult.ok,
        geography:
          geographyResult.ok,
        devices:
          deviceResult.ok,
      },

      errors,

      fetchedAt:
        new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      "YouTube video reach route error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected YouTube Reach analytics error.",
      },
      {
        status: 500,
      }
    );
  }
}
