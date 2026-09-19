import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  calculateTrendRanking,
  calculateTopicClustering,
  type RawYouTubeVideo,
} from "@/lib/youtube/trend-ranking";

type YouTubeAccount = {
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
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
    console.error(
      "Google token refresh error:",
      data
    );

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

async function fetchTrendingVideos(
  accessToken: string,
  region: string,
  category: string | null
) {
  const url = new URL(
    "https://www.googleapis.com/youtube/v3/videos"
  );

  url.searchParams.set(
    "part",
    "snippet,statistics"
  );

  url.searchParams.set(
    "chart",
    "mostPopular"
  );

  url.searchParams.set(
    "regionCode",
    region
  );

  /*
   * YouTube allows up to 50 results
   * in one videos.list request.
   */
  url.searchParams.set(
    "maxResults",
    "50"
  );

  /*
   * videoCategoryId is optional.
   * No category = complete regional chart.
   */
  if (category) {
    url.searchParams.set(
      "videoCategoryId",
      category
    );
  }

  return fetch(
    url.toString(),
    {
      headers: {
        Authorization:
          `Bearer ${accessToken}`,
      },

      cache: "no-store",
    }
  );
}

export async function GET(
  request: NextRequest
) {
  try {
    const {
      searchParams,
    } = new URL(
      request.url
    );

    const scope =
      searchParams.get(
        "scope"
      ) ?? "region";

    const region = (
      searchParams.get(
        "region"
      ) ?? "IN"
    ).toUpperCase();

    const rawCategory =
      searchParams.get(
        "category"
      );

    const category =
      rawCategory &&
      rawCategory !== "0"
        ? rawCategory
        : null;

    if (
      scope !== "region"
    ) {
      return NextResponse.json(
        {
          error:
            "Global discovery is not enabled yet.",

          supportedScope:
            "region",
        },
        {
          status: 400,
        }
      );
    }

    if (
      !/^[A-Z]{2}$/.test(
        region
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid region code.",
        },
        {
          status: 400,
        }
      );
    }

    /*
     * YouTube category IDs
     * are numeric strings.
     */
    if (
      category &&
      !/^\d+$/.test(
        category
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid YouTube category.",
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
    } =
      await supabase.auth.getUser();

    if (
      userError ||
      !user
    ) {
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

    const userId = user.id;

    const {
      data: account,
      error:
        accountError,
    } = await supabase
      .from(
        "connected_accounts"
      )
      .select(
        "access_token, refresh_token, token_expires_at"
      )
      .eq(
        "user_id",
        userId
      )
      .eq(
        "platform",
        "youtube"
      )
      .single<YouTubeAccount>();

    if (
      accountError ||
      !account
        ?.access_token
    ) {
      return NextResponse.json(
        {
          error:
            "YouTube account is not connected.",

          reconnectRequired:
            true,
        },
        {
          status: 401,
        }
      );
    }

    let accessToken =
      account.access_token;

    const expiresAt =
      account
        .token_expires_at
        ? new Date(
            account.token_expires_at
          ).getTime()
        : 0;

    const tokenExpired =
      expiresAt > 0 &&
      Date.now() >=
        expiresAt -
          60_000;

    async function persistRefreshedToken() {
      if (
        !account
          ?.refresh_token
      ) {
        throw new Error(
          "YouTube refresh token is unavailable."
        );
      }

      const refreshed =
        await refreshYouTubeAccessToken(
          account.refresh_token
        );

      accessToken =
        refreshed.accessToken;

      const newExpiry =
        new Date(
          Date.now() +
            refreshed.expiresIn *
              1000
        ).toISOString();

      const {
        error:
          updateError,
      } = await supabase
        .from(
          "connected_accounts"
        )
        .update({
          access_token:
            accessToken,

          token_expires_at:
            newExpiry,

          updated_at:
            new Date().toISOString(),
        })
        .eq(
          "user_id",
          userId
        )
        .eq(
          "platform",
          "youtube"
        );

      if (
        updateError
      ) {
        console.error(
          "Failed to persist refreshed token:",
          updateError
        );
      }
    }

    if (
      tokenExpired &&
      account.refresh_token
    ) {
      await persistRefreshedToken();
    }

    let youtubeResponse =
      await fetchTrendingVideos(
        accessToken,
        region,
        category
      );

    /*
     * Token may have been revoked/expired
     * even when our stored expiry says otherwise.
     */
    if (
      youtubeResponse.status ===
        401 &&
      account.refresh_token
    ) {
      await persistRefreshedToken();

      youtubeResponse =
        await fetchTrendingVideos(
          accessToken,
          region,
          category
        );
    }

    const youtubeData =
      await youtubeResponse.json();

    if (
      !youtubeResponse.ok
    ) {
      console.error(
        "YouTube API error:",
        youtubeData
      );

      return NextResponse.json(
        {
          error:
            youtubeData
              ?.error
              ?.message ??
            "Failed to fetch YouTube trending videos.",

          youtubeErrorReason:
            youtubeData
              ?.error
              ?.errors
              ?.[0]
              ?.reason ??
            null,

          reconnectRequired:
            youtubeResponse.status ===
            401,
        },
        {
          status:
            youtubeResponse.status,
        }
      );
    }

    const rawVideos: RawYouTubeVideo[] =
      (
        youtubeData.items ??
        []
      ).map(
        (video: any) => ({
          id:
            video.id,

          title:
            video.snippet
              ?.title ??
            "Untitled",

          description:
            video.snippet
              ?.description ??
            "",

          channelId:
            video.snippet
              ?.channelId ??
            "",

          channelTitle:
            video.snippet
              ?.channelTitle ??
            "Unknown channel",

          categoryId:
            video.snippet
              ?.categoryId ??
            "",

          publishedAt:
            video.snippet
              ?.publishedAt ??
            "",

          thumbnail:
            video.snippet
              ?.thumbnails
              ?.high
              ?.url ??
            video.snippet
              ?.thumbnails
              ?.medium
              ?.url ??
            video.snippet
              ?.thumbnails
              ?.default
              ?.url ??
            null,

          views:
            Number(
              video.statistics
                ?.viewCount ??
                0
            ),

          likes:
            Number(
              video.statistics
                ?.likeCount ??
                0
            ),

          comments:
            Number(
              video.statistics
                ?.commentCount ??
                0
            ),
        })
      );

    const rankedVideos =
      calculateTrendRanking(
        rawVideos
      );

    const videos =
      calculateTopicClustering(
        rankedVideos
      );

    const topFiveCount =
      videos.filter(
        (video) =>
          video.topFivePercent
      ).length;

    return NextResponse.json(
      {
        scope:
          "region",

        region,

        category:
          category ??
          "all",

        fetchedAt:
          new Date().toISOString(),

        candidateLimit:
          50,

        totalResults:
          videos.length,

        topFiveCount,

        scoring: {
          version:
            "trend-score-v1",

          velocityWeight:
            0.45,

          engagementWeight:
            0.3,

          freshnessWeight:
            0.15,

          discussionWeight:
            0.1,
        },

        videos,
      }
    );
  } catch (error) {
    console.error(
      "YouTube Trends route error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Internal server error.",

        reconnectRequired:
          true,
      },
      {
        status: 500,
      }
    );
  }
}
