import { NextResponse } from "next/server";
import type {
  YouTubePlaylistItem,
  YouTubeVideoItem,
} from "@/lib/youtube/api-types";

import { createClient } from "@/lib/supabase/server";


type UploadedVideo = {
  id: string;
  title: string;
  description: string;
  publishedAt: string | null;
  thumbnail: string | null;
  duration: string | null;
  definition: string | null;
  privacyStatus: string | null;
  categoryId: string | null;
  tags: string[];
  liveBroadcastContent: string | null;
  madeForKids: boolean | null;
  embeddable: boolean | null;
  license: string | null;
  views: number;
  likes: number;
  comments: number;
};

type YouTubeAccount = {
  platform_user_id: string;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
};

type YouTubeApiError = {
  error?: {
    message?: string;
    errors?: Array<{
      reason?: string;
    }>;
  };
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

async function youtubeFetch(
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
  request: Request
) {
  try {
    const { searchParams } = new URL(
      request.url
    );

    const pageToken =
      searchParams.get("pageToken");

    const requestedPageSize =
      Number(
        searchParams.get("pageSize") ??
          "25"
      );

    const pageSize =
      Number.isFinite(requestedPageSize)
        ? Math.max(
            1,
            Math.min(
              50,
              Math.floor(
                requestedPageSize
              )
            )
          )
        : 25;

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
      if (!youtubeAccount.refresh_token) {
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

      const newExpiry =
        new Date(
          Date.now() +
            refreshed.expiresIn * 1000
        ).toISOString();

      const { error: updateError } =
        await supabase
          .from("connected_accounts")
          .update({
            access_token:
              accessToken,
            token_expires_at:
              newExpiry,
            updated_at:
              new Date().toISOString(),
          })
          .eq("user_id", authenticatedUserId)
          .eq("platform", "youtube")
      .eq("platform_user_id", account!.platform_user_id);

      if (updateError) {
        console.error(
          "Failed to persist refreshed token:",
          updateError
        );
      }
    }

    const expiresAt =
      youtubeAccount.token_expires_at
        ? new Date(
            youtubeAccount.token_expires_at
          ).getTime()
        : 0;

    if (
      expiresAt > 0 &&
      Date.now() >=
        expiresAt - 60_000 &&
      youtubeAccount.refresh_token
    ) {
      await persistRefreshedToken();
    }

    async function fetchChannel() {
      const url = new URL(
        "https://www.googleapis.com/youtube/v3/channels"
      );

      url.searchParams.set(
        "part",
        "snippet,contentDetails,statistics"
      );

      url.searchParams.set(
        "mine",
        "true"
      );

      return youtubeFetch(
        url,
        accessToken
      );
    }

    let channelResponse =
      await fetchChannel();

    if (
      channelResponse.status === 401 &&
      youtubeAccount.refresh_token
    ) {
      await persistRefreshedToken();

      channelResponse =
        await fetchChannel();
    }

    const channelData =
      await channelResponse.json();

    if (!channelResponse.ok) {
      const errorData =
        channelData as YouTubeApiError;

      console.error(
        "YouTube channels API error:",
        errorData
      );

      return NextResponse.json(
        {
          error:
            errorData?.error?.message ??
            "Failed to load YouTube channel.",
          youtubeErrorReason:
            errorData?.error?.errors?.[0]
              ?.reason ?? null,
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

    const channel =
      channelData?.items?.[0];

    if (!channel) {
      return NextResponse.json(
        {
          error:
            "No YouTube channel was found for this connected account.",
        },
        {
          status: 404,
        }
      );
    }

    const uploadsPlaylistId =
      channel.contentDetails
        ?.relatedPlaylists?.uploads;

    if (!uploadsPlaylistId) {
      return NextResponse.json(
        {
          error:
            "YouTube uploads playlist could not be resolved.",
        },
        {
          status: 502,
        }
      );
    }

    const playlistUrl = new URL(
      "https://www.googleapis.com/youtube/v3/playlistItems"
    );

    playlistUrl.searchParams.set(
      "part",
      "contentDetails"
    );

    playlistUrl.searchParams.set(
      "playlistId",
      uploadsPlaylistId
    );

    playlistUrl.searchParams.set(
      "maxResults",
      String(pageSize)
    );

    if (pageToken) {
      playlistUrl.searchParams.set(
        "pageToken",
        pageToken
      );
    }

    const playlistResponse =
      await youtubeFetch(
        playlistUrl,
        accessToken
      );

    const playlistData =
      await playlistResponse.json();

    if (!playlistResponse.ok) {
      const errorData =
        playlistData as YouTubeApiError;

      console.error(
        "YouTube uploads API error:",
        errorData
      );

      return NextResponse.json(
        {
          error:
            errorData?.error?.message ??
            "Failed to load YouTube uploads.",
          youtubeErrorReason:
            errorData?.error?.errors?.[0]
              ?.reason ?? null,
          reconnectRequired:
            playlistResponse.status ===
            401,
        },
        {
          status:
            playlistResponse.status,
        }
      );
    }

    const videoIds = (
      playlistData?.items ?? []
    )
      .map(
        (item: YouTubePlaylistItem) =>
          item.contentDetails?.videoId
      )
      .filter(Boolean);

    let videos: UploadedVideo[] = [];

    if (videoIds.length > 0) {
      const videosUrl = new URL(
        "https://www.googleapis.com/youtube/v3/videos"
      );

      videosUrl.searchParams.set(
        "part",
        "snippet,statistics,contentDetails,status"
      );

      videosUrl.searchParams.set(
        "id",
        videoIds.join(",")
      );

      videosUrl.searchParams.set(
        "maxResults",
        "50"
      );

      const videosResponse =
        await youtubeFetch(
          videosUrl,
          accessToken
        );

      const videosData =
        await videosResponse.json();

      if (!videosResponse.ok) {
        const errorData =
          videosData as YouTubeApiError;

        console.error(
          "YouTube videos API error:",
          errorData
        );

        return NextResponse.json(
          {
            error:
              errorData?.error?.message ??
              "Failed to load YouTube video details.",
            youtubeErrorReason:
              errorData?.error?.errors?.[0]
                ?.reason ?? null,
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

      const byId = new Map<string, YouTubeVideoItem>(
        (videosData?.items ?? []).map(
          (video: YouTubeVideoItem) => [
            video.id,
            video,
          ]
        )
      );

      videos = videoIds
        .map((id: string) =>
          byId.get(id)
        )
        .filter(Boolean)
        .map((video: YouTubeVideoItem) => ({
          id: video.id,

          title:
            video.snippet?.title ??
            "Untitled",

          description:
            video.snippet
              ?.description ?? "",

          publishedAt:
            video.snippet
              ?.publishedAt ?? null,

          thumbnail:
            video.snippet
              ?.thumbnails?.high
              ?.url ??
            video.snippet
              ?.thumbnails?.medium
              ?.url ??
            video.snippet
              ?.thumbnails?.default
              ?.url ??
            null,

          duration:
            video.contentDetails
              ?.duration ?? null,

          definition:
            video.contentDetails
              ?.definition ?? null,

          privacyStatus:
            video.status
              ?.privacyStatus ??
            null,

          categoryId:
            video.snippet
              ?.categoryId ?? null,

          tags:
            Array.isArray(
              video.snippet?.tags
            )
              ? video.snippet.tags
              : [],

          liveBroadcastContent:
            video.snippet
              ?.liveBroadcastContent ??
            null,

          madeForKids:
            video.status
              ?.madeForKids ?? null,

          embeddable:
            video.status
              ?.embeddable ?? null,

          license:
            video.status
              ?.license ?? null,

          views: Number(
            video.statistics
              ?.viewCount ?? 0
          ),

          likes: Number(
            video.statistics
              ?.likeCount ?? 0
          ),

          comments: Number(
            video.statistics
              ?.commentCount ?? 0
          ),
        }));
    }

    return NextResponse.json({
      channel: {
        id: channel.id,

        title:
          channel.snippet?.title ??
          "YouTube",

        description:
          channel.snippet
            ?.description ?? "",

        thumbnail:
          channel.snippet
            ?.thumbnails?.high
            ?.url ??
          channel.snippet
            ?.thumbnails?.medium
            ?.url ??
          channel.snippet
            ?.thumbnails?.default
            ?.url ??
          null,

        subscribers: Number(
          channel.statistics
            ?.subscriberCount ?? 0
        ),

        views: Number(
          channel.statistics
            ?.viewCount ?? 0
        ),

        videoCount: Number(
          channel.statistics
            ?.videoCount ?? 0
        ),
      },

      videos,

      returnedVideos:
        videos.length,

      pagination: {
        pageSize,
        nextPageToken:
          playlistData?.nextPageToken ??
          null,
        prevPageToken:
          playlistData?.prevPageToken ??
          null,
        totalResults: Number(
          playlistData?.pageInfo
            ?.totalResults ??
            channel.statistics
              ?.videoCount ??
            videos.length
        ),
      },

      fetchedAt:
        new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      "YouTube videos route error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected YouTube videos error.",
      },
      {
        status: 500,
      }
    );
  }
}
