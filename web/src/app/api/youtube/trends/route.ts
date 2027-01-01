import { NextRequest, NextResponse } from "next/server";
import type { YouTubeVideoItem } from "@/lib/youtube/api-types";
import { createClient } from "@/lib/supabase/server";
import {
  calculateTrendRanking,
  calculateTopicClustering,
  type RawYouTubeVideo,
} from "@/lib/youtube/trend-ranking";

/*
 * YouTube does not expose a single official worldwide
 * mostPopular chart. Global scope aggregates signals
 * across a geographically diverse set of content regions.
 */
const GLOBAL_TREND_REGIONS = [
  "US",
  "IN",
  "GB",
  "CA",
  "BR",
  "MX",
  "DE",
  "FR",
  "ES",
  "IT",
  "JP",
  "KR",
  "ID",
  "PH",
  "AU",
  "ZA",
] as const;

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

function mapYouTubeVideos(
  items: YouTubeVideoItem[]
): RawYouTubeVideo[] {
  return (items ?? []).map(
    (video: YouTubeVideoItem) => ({
      id: video.id,
      title:
        video.snippet?.title ??
        "Untitled",
      description:
        video.snippet?.description ??
        "",
      channelId:
        video.snippet?.channelId ??
        "",
      channelTitle:
        video.snippet?.channelTitle ??
        "Unknown channel",
      categoryId:
        video.snippet?.categoryId ??
        "",
      publishedAt:
        video.snippet?.publishedAt ??
        "",
      thumbnail:
        video.snippet?.thumbnails?.high?.url ??
        video.snippet?.thumbnails?.medium?.url ??
        video.snippet?.thumbnails?.default?.url ??
        null,
      views: Number(
        video.statistics?.viewCount ?? 0
      ),
      likes: Number(
        video.statistics?.likeCount ?? 0
      ),
      comments: Number(
        video.statistics?.commentCount ?? 0
      ),
    })
  );
}

async function fetchTrendingRegionData(
  accessToken: string,
  region: string,
  category: string | null
) {
  const response = await fetchTrendingVideos(
    accessToken,
    region,
    category
  );

  const data = await response.json();

  return {
    region,
    response,
    data,
  };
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

    let region = (
      searchParams.get(
        "region"
      ) ?? "IN"
    ).toUpperCase();

    const rawCategory =
      searchParams.get(
        "category"
      );

    let category =
      rawCategory &&
      rawCategory !== "0"
        ? rawCategory
        : null;

    if (
      scope !== "region" &&
      scope !== "global" &&
      scope !== "foryou"
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid trends scope.",
          supportedScopes: [
            "foryou",
            "region",
            "global",
          ],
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
          neverConnected: true,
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
        )
      .eq("platform_user_id", account!.platform_user_id);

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

    if (scope === "foryou") {
      // Personalise from the signed-in user's own channel: its country
      // sets the chart region and its topic sets the category, so the
      // feed differs per creator instead of being one generic chart.
      try {
        const chRes = await fetch(
          "https://www.googleapis.com/youtube/v3/channels?part=snippet,topicDetails,brandingSettings&mine=true",
          { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" }
        );
        const chData = await chRes.json();
        const ch = chData?.items?.[0];
        const country = ch?.snippet?.country ?? ch?.brandingSettings?.channel?.country;
        if (typeof country === "string" && /^[A-Z]{2}$/.test(country)) region = country;
        const topics: string = (ch?.topicDetails?.topicCategories ?? []).join(" ").toLowerCase();
        const topicMap: [string, string][] = [["music","10"],["video_game","20"],["gaming","20"],["entertainment","24"],["education","27"],["science","28"],["technology","28"],["how-to","26"],["lifestyle","26"],["society","22"],["film","1"],["vehicle","2"],["sport","17"],["travel","19"],["comedy","23"],["news","25"],["pet","15"],["food","26"],["fitness","17"]];
        if (!category) {
          const hit = topicMap.find(([k]) => topics.includes(k));
          if (hit) category = hit[1];
        }
      } catch { /* fall back to default region chart */ }
    }

    let rawVideos: RawYouTubeVideo[] = [];

    if (scope === "global") {
      /*
       * YouTube has no single worldwide mostPopular chart.
       * Aggregate multiple regional charts and deduplicate
       * videos that trend in more than one region.
       */
      async function fetchGlobalRegions() {
        return Promise.all(
          GLOBAL_TREND_REGIONS.map((globalRegion) =>
            fetchTrendingRegionData(
              accessToken,
              globalRegion,
              category
            )
          )
        );
      }

      let regionalResults =
        await fetchGlobalRegions();

      /*
       * If authorization expired unexpectedly, refresh once
       * and retry the complete worldwide snapshot.
       */
      const hasUnauthorizedResponse =
        regionalResults.some(
          ({ response }) =>
            response.status === 401
        );

      if (
        hasUnauthorizedResponse &&
        account.refresh_token
      ) {
        await persistRefreshedToken();
        regionalResults =
          await fetchGlobalRegions();
      }

      const successfulResults =
        regionalResults.filter(
          ({ response }) =>
            response.ok
        );

      if (successfulResults.length === 0) {
        const firstFailure =
          regionalResults[0];

        console.error(
          "YouTube global trends API error:",
          firstFailure?.data
        );

        return NextResponse.json(
          {
            error:
              firstFailure?.data?.error?.message ??
              "Failed to fetch worldwide YouTube trends.",
            youtubeErrorReason:
              firstFailure?.data?.error?.errors?.[0]?.reason ??
              null,
            reconnectRequired:
              regionalResults.some(
                ({ response }) =>
                  response.status === 401
              ),
          },
          {
            status:
              firstFailure?.response?.status ??
              502,
          }
        );
      }

      /*
       * A video can appear in several regional charts.
       * Keep one canonical copy per YouTube video ID while
       * preserving its cross-region discovery footprint.
       */
      type GlobalRawYouTubeVideo =
        RawYouTubeVideo & {
          regionCount: number;
          regions: string[];
        };

      const uniqueVideos =
        new Map<
          string,
          GlobalRawYouTubeVideo
        >();

      for (
        const { region, data }
        of successfulResults
      ) {
        const regionalVideos =
          mapYouTubeVideos(
            data.items ?? []
          );

        for (
          const video
          of regionalVideos
        ) {
          const existingVideo =
            uniqueVideos.get(
              video.id
            );

          if (existingVideo) {
            if (
              !existingVideo.regions.includes(
                region
              )
            ) {
              existingVideo.regions.push(
                region
              );

              existingVideo.regionCount =
                existingVideo.regions.length;
            }

            continue;
          }

          uniqueVideos.set(
            video.id,
            {
              ...video,
              regionCount: 1,
              regions: [region],
            }
          );
        }
      }

      rawVideos =
        Array.from(
          uniqueVideos.values()
        );
    } else {
      let youtubeResponse =
        await fetchTrendingVideos(
          accessToken,
          region,
          category
        );

      /*
       * Token may have been revoked/expired even when
       * our stored expiry says otherwise.
       */
      if (
        youtubeResponse.status === 401 &&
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

      if (!youtubeResponse.ok) {
        console.error(
          "YouTube API error:",
          youtubeData
        );

        return NextResponse.json(
          {
            error:
              youtubeData?.error?.message ??
              "Failed to fetch YouTube trending videos.",
            youtubeErrorReason:
              youtubeData?.error?.errors?.[0]?.reason ??
              null,
            reconnectRequired:
              youtubeResponse.status === 401,
          },
          {
            status:
              youtubeResponse.status,
          }
        );
      }

      rawVideos =
        mapYouTubeVideos(
          youtubeData.items ?? []
        );
    }

    const baseRankedVideos =
      calculateTrendRanking(
        rawVideos
      );

    /*
     * Global Trend Score V2
     *
     * Preserve the existing Trend Score V1 and add a
     * controlled cross-region reach bonus only for the
     * worldwide aggregation.
     *
     * A video appearing in one region gets no bonus.
     * Broader regional reach can add up to 10 points.
     * Region mode remains completely unchanged.
     */
    const rankedVideos =
      scope === "global"
        ? baseRankedVideos
            .map((video) => {
              const regionCount =
                Math.max(
                  1,
                  video.regionCount ?? 1
                );

              const maxRegionCount =
                GLOBAL_TREND_REGIONS.length;

              const globalReachScore =
                maxRegionCount > 1
                  ? Math.min(
                      1,
                      (regionCount - 1) /
                        (maxRegionCount - 1)
                    )
                  : 0;

              const globalReachBonus =
                Math.round(
                  globalReachScore * 10
                );

              return {
                ...video,
                baseTrendScore:
                  video.trendScore,
                globalReachScore:
                  Number(
                    globalReachScore.toFixed(
                      4
                    )
                  ),
                globalReachBonus,
                trendScore:
                  Math.min(
                    100,
                    video.trendScore +
                      globalReachBonus
                  ),
              };
            })
            .sort(
              (a, b) =>
                b.trendScore -
                  a.trendScore ||
                (b.regionCount ?? 1) -
                  (a.regionCount ?? 1) ||
                b.viewsPerHour -
                  a.viewsPerHour ||
                b.views - a.views
            )
            .map(
              (video, index, all) => ({
                ...video,
                rank: index + 1,
                topFivePercent:
                  index <
                  Math.max(
                    1,
                    Math.ceil(
                      all.length * 0.05
                    )
                  ),
              })
            )
        : baseRankedVideos;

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
        scope,

        region:
          scope === "global"
            ? null
            : region,

        regions:
          scope === "global"
            ? [...GLOBAL_TREND_REGIONS]
            : [region],

        category:
          category ??
          "all",

        fetchedAt:
          new Date().toISOString(),

        candidateLimit:
          scope === "global"
            ? GLOBAL_TREND_REGIONS.length * 50
            : 50,

        totalResults:
          videos.length,

        topFiveCount,

        scoring: {
          version:
            scope === "global"
              ? "global-trend-score-v2"
              : "trend-score-v1",

          velocityWeight:
            0.45,

          engagementWeight:
            0.3,

          freshnessWeight:
            0.15,

          discussionWeight:
            0.1,

          ...(scope === "global"
            ? {
                globalReachBonusMax:
                  10,

                globalReachRegionCount:
                  GLOBAL_TREND_REGIONS.length,
              }
            : {}),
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
