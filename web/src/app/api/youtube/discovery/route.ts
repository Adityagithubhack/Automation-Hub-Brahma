import {
  NextRequest,
  NextResponse,
} from "next/server";

import { createClient } from "@/lib/supabase/server";

import {
  calculateTrendRanking,
  calculateTopicClustering,
  type RawYouTubeVideo,
} from "@/lib/youtube/trend-ranking";

type YouTubeAccount = {
  platform_user_id: string;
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
    accessToken:
      data.access_token as string,
    expiresIn: Number(
      data.expires_in ?? 3600
    ),
  };
}

async function searchYouTubeVideos(
  accessToken: string,
  query: string,
  region: string,
  category: string | null,
  publishedAfter: string
) {
  const url = new URL(
    "https://www.googleapis.com/youtube/v3/search"
  );

  url.searchParams.set(
    "part",
    "snippet"
  );

  url.searchParams.set(
    "type",
    "video"
  );

  url.searchParams.set(
    "q",
    query
  );

  url.searchParams.set(
    "regionCode",
    region
  );

  url.searchParams.set(
    "publishedAfter",
    publishedAfter
  );

  url.searchParams.set(
    "order",
    "date"
  );

  url.searchParams.set(
    "maxResults",
    "50"
  );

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

async function fetchVideoStatistics(
  accessToken: string,
  videoIds: string[]
) {
  const url = new URL(
    "https://www.googleapis.com/youtube/v3/videos"
  );

  url.searchParams.set(
    "part",
    "snippet,statistics"
  );

  url.searchParams.set(
    "id",
    videoIds.join(",")
  );

  url.searchParams.set(
    "maxResults",
    "50"
  );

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
    const { searchParams } =
      new URL(request.url);

    const query = (
      searchParams.get("q") ?? ""
    ).trim();

    const region = (
      searchParams.get("region") ??
      "IN"
    ).toUpperCase();

    const rawCategory =
      searchParams.get("category");

    const category =
      rawCategory &&
      rawCategory !== "0"
        ? rawCategory
        : null;

    const requestedDays =
      Number(
        searchParams.get("days") ??
          "7"
      );

    const days =
      Number.isFinite(
        requestedDays
      )
        ? Math.min(
            Math.max(
              Math.floor(
                requestedDays
              ),
              1
            ),
            30
          )
        : 7;

    if (!query) {
      return NextResponse.json(
        {
          error:
            "A niche search query is required.",
        },
        {
          status: 400,
        }
      );
    }

    if (query.length > 100) {
      return NextResponse.json(
        {
          error:
            "Search query must be 100 characters or fewer.",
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
            "Invalid YouTube region code.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      category &&
      !/^\d+$/.test(
        category
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid YouTube category ID.",
        },
        {
          status: 400,
        }
      );
    }

    const publishedAfter =
      new Date(
        Date.now() -
          days *
            24 *
            60 *
            60 *
            1000
      ).toISOString();

    const supabase =
      await createClient();

    const {
      data: {
        user,
      },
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
      data: accountData,
      error: accountError,
    } =
      await supabase
        .from(
          "connected_accounts"
        )
        .select(
          "platform_user_id, access_token, refresh_token, token_expires_at"
        )
        .eq(
          "user_id",
          userId
        )
        .eq(
          "platform",
          "youtube"
        )
      .eq("is_active", true)
        .maybeSingle();

    if (accountError) {
      console.error(
        "YouTube account lookup error:",
        accountError
      );

      return NextResponse.json(
        {
          error:
            "Failed to load connected YouTube account.",
        },
        {
          status: 500,
        }
      );
    }

    const account =
      accountData as YouTubeAccount | null;

    if (
      !account ||
      !account.access_token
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

    const refreshToken =
      account.refresh_token;

    const expiresAt =
      account.token_expires_at
        ? new Date(
            account.token_expires_at
          ).getTime()
        : 0;

    const tokenExpired =
      expiresAt > 0 &&
      Date.now() >=
        expiresAt - 60_000;

    async function persistRefreshedToken() {
      if (!refreshToken) {
        throw new Error(
          "YouTube refresh token is unavailable."
        );
      }

      const refreshed =
        await refreshYouTubeAccessToken(
          refreshToken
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
        error: updateError,
      } =
        await supabase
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
          )
      .eq("platform_user_id", account!.platform_user_id);

      if (updateError) {
        console.error(
          "Failed to persist refreshed YouTube token:",
          updateError
        );
      }
    }

    if (tokenExpired) {
      await persistRefreshedToken();
    }

    let searchResponse =
      await searchYouTubeVideos(
        accessToken,
        query,
        region,
        category,
        publishedAfter
      );

    if (
      searchResponse.status ===
      401 &&
      refreshToken
    ) {
      await persistRefreshedToken();

      searchResponse =
        await searchYouTubeVideos(
          accessToken,
          query,
          region,
          category,
          publishedAfter
        );
    }

    const searchData =
      await searchResponse.json();

    if (
      !searchResponse.ok
    ) {
      console.error(
        "YouTube search API error:",
        searchData
      );

      return NextResponse.json(
        {
          error:
            searchData?.error
              ?.message ??
            "Failed to search YouTube videos.",

          youtubeErrorReason:
            searchData?.error
              ?.errors?.[0]
              ?.reason ??
            null,

          reconnectRequired:
            searchResponse.status ===
            401,
        },
        {
          status:
            searchResponse.status,
        }
      );
    }

    const videoIds: string[] =
      (
        searchData.items ?? []
      )
        .map(
          (item: {
            id?: {
              videoId?: string;
            };
          }) =>
            item.id?.videoId
        )
        .filter(
          (
            id: string | undefined
          ): id is string =>
            Boolean(id)
        );

    if (!videoIds.length) {
      return NextResponse.json({
        mode:
          "niche-discovery",
        query,
        region,
        category:
          category ?? "all",
        days,
        fetchedAt:
          new Date().toISOString(),
        candidateLimit: 50,
        totalCandidates: 0,
        totalResults: 0,
        topFiveCount: 0,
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
        videos: [],
      });
    }

    let videosResponse =
      await fetchVideoStatistics(
        accessToken,
        videoIds
      );

    if (
      videosResponse.status ===
      401 &&
      refreshToken
    ) {
      await persistRefreshedToken();

      videosResponse =
        await fetchVideoStatistics(
          accessToken,
          videoIds
        );
    }

    const videosData =
      await videosResponse.json();

    if (
      !videosResponse.ok
    ) {
      console.error(
        "YouTube videos API error:",
        videosData
      );

      return NextResponse.json(
        {
          error:
            videosData?.error
              ?.message ??
            "Failed to load YouTube video statistics.",

          youtubeErrorReason:
            videosData?.error
              ?.errors?.[0]
              ?.reason ??
            null,

          reconnectRequired:
            videosResponse.status ===
            401,
        },
        {
          status:
            videosResponse.status,
        }
      );
    }

    const rawVideos: RawYouTubeVideo[] =
      (
        videosData.items ?? []
      ).map(
        (item: any) => ({
          id:
            item.id ?? "",

          title:
            item.snippet
              ?.title ?? "",

          description:
            item.snippet
              ?.description ?? "",

          channelId:
            item.snippet
              ?.channelId ?? "",

          channelTitle:
            item.snippet
              ?.channelTitle ?? "",

          categoryId:
            item.snippet
              ?.categoryId ?? "",

          publishedAt:
            item.snippet
              ?.publishedAt ?? "",

          thumbnail:
            item.snippet
              ?.thumbnails
              ?.high?.url ??
            item.snippet
              ?.thumbnails
              ?.medium?.url ??
            item.snippet
              ?.thumbnails
              ?.default?.url ??
            null,

          views:
            Number(
              item.statistics
                ?.viewCount ?? 0
            ),

          likes:
            Number(
              item.statistics
                ?.likeCount ?? 0
            ),

          comments:
            Number(
              item.statistics
                ?.commentCount ?? 0
            ),
        })
      );

    const rankedVideos =
      calculateTrendRanking(
        rawVideos
      );

    const clusteredVideos =
      calculateTopicClustering(
        rankedVideos
      );

    const topFiveCount =
      clusteredVideos.filter(
        (video) =>
          video.topFivePercent
      ).length;

    const saturationSummary = {
      low: clusteredVideos.filter(
        (video) =>
          video.saturation === "Low"
      ).length,
      medium: clusteredVideos.filter(
        (video) =>
          video.saturation === "Medium"
      ).length,
      high: clusteredVideos.filter(
        (video) =>
          video.saturation === "High"
      ).length,
    };

    return NextResponse.json({
      mode:
        "niche-discovery",

      query,

      region,

      category:
        category ?? "all",

      days,

      fetchedAt:
        new Date().toISOString(),

      candidateLimit: 50,

      totalCandidates:
        videoIds.length,

      totalResults:
        rankedVideos.length,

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

      videos:
        clusteredVideos,
    });
  } catch (error) {
    console.error(
      "YouTube niche discovery error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected YouTube discovery error.",
      },
      {
        status: 500,
      }
    );
  }
}
