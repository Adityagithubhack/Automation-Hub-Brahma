import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  createAuthenticatedYouTubeClient,
  YouTubeClientError,
} from "@/lib/youtube/client";

export const runtime = "nodejs";

type YouTubeClient = Awaited<
  ReturnType<
    typeof createAuthenticatedYouTubeClient
  >
>;

type SearchItem = {
  id?: {
    kind?: string;
    videoId?: string;
    channelId?: string;
    playlistId?: string;
  };
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    channelId?: string;
    publishedAt?: string;
    thumbnails?: ThumbnailSet;
  };
};

type ThumbnailSet = {
  high?: { url?: string };
  medium?: { url?: string };
  default?: { url?: string };
};

type VideoItem = {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    channelId?: string;
    publishedAt?: string;
    thumbnails?: ThumbnailSet;
  };
  contentDetails?: {
    duration?: string;
  };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
    commentCount?: string;
  };
};

type ChannelItem = {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    customUrl?: string;
    thumbnails?: ThumbnailSet;
  };
  statistics?: {
    subscriberCount?: string;
    videoCount?: string;
    viewCount?: string;
    hiddenSubscriberCount?: boolean;
  };
  contentDetails?: {
    relatedPlaylists?: {
      uploads?: string;
    };
  };
  brandingSettings?: {
    image?: {
      bannerExternalUrl?: string;
    };
  };
};

type PlaylistItem = {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    channelId?: string;
    publishedAt?: string;
    thumbnails?: ThumbnailSet;
  };
  contentDetails?: {
    itemCount?: number;
  };
};

type PlaylistVideoItem = {
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    publishedAt?: string;
    thumbnails?: ThumbnailSet;
    resourceId?: {
      videoId?: string;
    };
  };
  contentDetails?: {
    videoId?: string;
  };
};

function thumbnail(
  thumbnails?: ThumbnailSet
) {
  return (
    thumbnails?.high?.url ??
    thumbnails?.medium?.url ??
    thumbnails?.default?.url ??
    ""
  );
}

function normalizeVideo(
  video: VideoItem
) {
  return {
    type: "video" as const,
    id: video.id ?? "",
    title:
      video.snippet?.title ??
      "Untitled YouTube video",
    description:
      video.snippet?.description ?? "",
    channelTitle:
      video.snippet?.channelTitle ??
      "YouTube",
    channelId:
      video.snippet?.channelId ?? "",
    channelThumbnail: "",
    publishedAt:
      video.snippet?.publishedAt ?? null,
    thumbnail:
      thumbnail(
        video.snippet?.thumbnails
      ),
    duration:
      video.contentDetails?.duration ?? null,
    views: Number(
      video.statistics?.viewCount ?? 0
    ),
    likes: Number(
      video.statistics?.likeCount ?? 0
    ),
    comments: Number(
      video.statistics?.commentCount ?? 0
    ),
  };
}

function normalizeChannel(
  channel: ChannelItem
) {
  return {
    type: "channel" as const,
    id: channel.id ?? "",
    title:
      channel.snippet?.title ??
      "YouTube channel",
    description:
      channel.snippet?.description ?? "",
    customUrl:
      channel.snippet?.customUrl ?? "",
    thumbnail:
      thumbnail(
        channel.snippet?.thumbnails
      ),
    banner:
      channel.brandingSettings?.image
        ?.bannerExternalUrl ?? "",
    subscribers:
      channel.statistics
        ?.hiddenSubscriberCount
        ? null
        : Number(
            channel.statistics
              ?.subscriberCount ?? 0
          ),
    videoCount: Number(
      channel.statistics?.videoCount ?? 0
    ),
    views: Number(
      channel.statistics?.viewCount ?? 0
    ),
    uploadsPlaylistId:
      channel.contentDetails
        ?.relatedPlaylists?.uploads ?? "",
  };
}

function normalizePlaylist(
  playlist: PlaylistItem
) {
  return {
    type: "playlist" as const,
    id: playlist.id ?? "",
    title:
      playlist.snippet?.title ??
      "YouTube playlist",
    description:
      playlist.snippet?.description ?? "",
    channelTitle:
      playlist.snippet?.channelTitle ??
      "YouTube",
    channelId:
      playlist.snippet?.channelId ?? "",
    publishedAt:
      playlist.snippet?.publishedAt ?? null,
    thumbnail:
      thumbnail(
        playlist.snippet?.thumbnails
      ),
    itemCount: Number(
      playlist.contentDetails
        ?.itemCount ?? 0
    ),
  };
}

// In-memory cache for public YouTube data. Search costs 100 quota
// units per call, so identical searches are reused for hours instead
// of spending quota again. Nothing private is cached here.
const responseCache = new Map<string, { at: number; data: unknown }>();

function cacheTtlMs(url: URL): number {
  if (url.pathname.endsWith("/search")) return 6 * 60 * 60 * 1000;
  if (url.pathname.endsWith("/channels")) return 24 * 60 * 60 * 1000;
  if (url.pathname.endsWith("/playlists")) return 60 * 60 * 1000;
  return 30 * 60 * 1000;
}

const QUOTA_MESSAGE =
  "YouTube's daily limit is reached for now. Showing saved videos where possible. Please try again later.";

async function requestJson(
  youtube: YouTubeClient,
  url: URL,
  fallbackMessage: string
) {
  const key = url.toString();
  const cached = responseCache.get(key);
  if (cached && Date.now() - cached.at < cacheTtlMs(url)) {
    return cached.data;
  }

  const response =
    await youtube.request(url);

  const data = await response.json();

  if (!response.ok) {
    const raw = String(data?.error?.message ?? "");
    if (/quota|rateLimitExceeded|dailyLimitExceeded/i.test(raw)) {
      // Serve a stale cached copy rather than an error when we have one.
      if (cached) return cached.data;
      throw new Error(QUOTA_MESSAGE);
    }
    throw new Error(raw || fallbackMessage);
  }

  if (responseCache.size > 400) responseCache.clear();
  responseCache.set(key, { at: Date.now(), data });
  return data;
}


async function enrichChannelThumbnails(
  youtube: YouTubeClient,
  videos: ReturnType<typeof normalizeVideo>[]
) {
  try {
    const channels = await loadChannels(
      youtube,
      videos.map((video) => video.channelId)
    );
    const byId = new Map(
      channels.map((channel) => [channel.id, channel.thumbnail])
    );
    return videos.map((video) => ({
      ...video,
      channelThumbnail: byId.get(video.channelId) ?? "",
    }));
  } catch {
    return videos;
  }
}

async function loadVideos(
  youtube: YouTubeClient,
  videoIds: string[]
) {
  const uniqueIds = [
    ...new Set(
      videoIds.filter((id) =>
        /^[A-Za-z0-9_-]{11}$/.test(id)
      )
    ),
  ].slice(0, 50);

  if (uniqueIds.length === 0) {
    return [];
  }

  const url = new URL(
    "https://www.googleapis.com/youtube/v3/videos"
  );

  url.searchParams.set(
    "part",
    "snippet,contentDetails,statistics"
  );
  url.searchParams.set(
    "id",
    uniqueIds.join(",")
  );

  const data = await requestJson(
    youtube,
    url,
    "YouTube video details failed."
  );

  return enrichChannelThumbnails(
    youtube,
    ((data.items ?? []) as VideoItem[]).map(normalizeVideo)
  );
}

async function loadChannels(
  youtube: YouTubeClient,
  channelIds: string[]
) {
  const uniqueIds = [
    ...new Set(
      channelIds.filter(Boolean)
    ),
  ].slice(0, 50);

  if (uniqueIds.length === 0) {
    return [];
  }

  const url = new URL(
    "https://www.googleapis.com/youtube/v3/channels"
  );

  url.searchParams.set(
    "part",
    "snippet,statistics,contentDetails,brandingSettings"
  );
  url.searchParams.set(
    "id",
    uniqueIds.join(",")
  );

  const data = await requestJson(
    youtube,
    url,
    "YouTube channel details failed."
  );

  return (
    (data.items ?? []) as ChannelItem[]
  ).map(normalizeChannel);
}

async function loadPlaylists(
  youtube: YouTubeClient,
  playlistIds: string[]
) {
  const uniqueIds = [
    ...new Set(
      playlistIds.filter(Boolean)
    ),
  ].slice(0, 50);

  if (uniqueIds.length === 0) {
    return [];
  }

  const url = new URL(
    "https://www.googleapis.com/youtube/v3/playlists"
  );

  url.searchParams.set(
    "part",
    "snippet,contentDetails"
  );
  url.searchParams.set(
    "id",
    uniqueIds.join(",")
  );

  const data = await requestJson(
    youtube,
    url,
    "YouTube playlist details failed."
  );

  return (
    (data.items ?? []) as PlaylistItem[]
  ).map(normalizePlaylist);
}

async function loadChannelPlaylists(
  youtube: YouTubeClient,
  channelId: string
) {
  const url = new URL(
    "https://www.googleapis.com/youtube/v3/playlists"
  );

  url.searchParams.set(
    "part",
    "snippet,contentDetails"
  );
  url.searchParams.set(
    "channelId",
    channelId
  );
  url.searchParams.set(
    "maxResults",
    "50"
  );

  const data = await requestJson(
    youtube,
    url,
    "Channel playlists failed."
  );

  return (
    (data.items ?? []) as PlaylistItem[]
  ).map(normalizePlaylist);
}

async function loadPlaylistVideoIds(
  youtube: YouTubeClient,
  playlistId: string,
  maxResults = 30
) {
  const url = new URL(
    "https://www.googleapis.com/youtube/v3/playlistItems"
  );

  url.searchParams.set(
    "part",
    "snippet,contentDetails"
  );
  url.searchParams.set(
    "playlistId",
    playlistId
  );
  url.searchParams.set(
    "maxResults",
    String(
      Math.min(maxResults, 50)
    )
  );

  const data = await requestJson(
    youtube,
    url,
    "Playlist videos failed."
  );

  return (
    (data.items ?? []) as
      PlaylistVideoItem[]
  )
    .map(
      (item) =>
        item.contentDetails?.videoId ??
        item.snippet?.resourceId
          ?.videoId ??
        ""
    )
    .filter(Boolean);
}

export async function GET(
  request: NextRequest
) {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        {
          error:
            "Authentication required.",
        },
        { status: 401 }
      );
    }

    const query =
      request.nextUrl.searchParams
        .get("q")
        ?.trim() ?? "";

    const home =
      request.nextUrl.searchParams
        .get("home") === "1";

    const homeCategoryId =
      request.nextUrl.searchParams
        .get("categoryId")
        ?.trim() ?? "";

    const videoId =
      request.nextUrl.searchParams
        .get("videoId")
        ?.trim() ?? "";

    const channelId =
      request.nextUrl.searchParams
        .get("channelId")
        ?.trim() ?? "";

    const playlistId =
      request.nextUrl.searchParams
        .get("playlistId")
        ?.trim() ?? "";

    const pageToken =
      request.nextUrl.searchParams
        .get("pageToken")
        ?.trim() ?? "";

    // Refresh seed: each Refresh walks to a different page of the chart
    // so the user sees new videos instead of the same first page.
    const refreshSeed = Math.min(
      Math.max(
        Number.parseInt(
          request.nextUrl.searchParams.get("seed") ?? "0",
          10
        ) || 0,
        0
      ),
      20
    );

    const requestedResultType =
      request.nextUrl.searchParams
        .get("resultType")
        ?.trim() ?? "";

    let searchResultType =
      requestedResultType === "video" ||
      requestedResultType === "channel" ||
      requestedResultType === "playlist"
        ? requestedResultType
        : "video,channel,playlist";

    const order =
      request.nextUrl.searchParams
        .get("order")
        ?.trim() ?? "";

    const publishedAfter =
      request.nextUrl.searchParams
        .get("publishedAfter")
        ?.trim() ?? "";

    const safeSearch =
      request.nextUrl.searchParams
        .get("safeSearch")
        ?.trim() ?? "";

    const regionCode =
      request.nextUrl.searchParams
        .get("regionCode")
        ?.trim()
        .toUpperCase() ?? "";

    const relevanceLanguage =
      request.nextUrl.searchParams
        .get("relevanceLanguage")
        ?.trim() ?? "";

    const eventType =
      request.nextUrl.searchParams
        .get("eventType")
        ?.trim() ?? "";

    const videoDuration =
      request.nextUrl.searchParams
        .get("videoDuration")
        ?.trim() ?? "";

    const videoCaption =
      request.nextUrl.searchParams
        .get("videoCaption")
        ?.trim() ?? "";

    const videoDefinition =
      request.nextUrl.searchParams
        .get("videoDefinition")
        ?.trim() ?? "";

    const videoDimension =
      request.nextUrl.searchParams
        .get("videoDimension")
        ?.trim() ?? "";

    const videoEmbeddable =
      request.nextUrl.searchParams
        .get("videoEmbeddable")
        ?.trim() ?? "";

    const videoLicense =
      request.nextUrl.searchParams
        .get("videoLicense")
        ?.trim() ?? "";

    const videoPaidProductPlacement =
      request.nextUrl.searchParams
        .get("videoPaidProductPlacement")
        ?.trim() ?? "";

    const videoSyndicated =
      request.nextUrl.searchParams
        .get("videoSyndicated")
        ?.trim() ?? "";

    const videoType =
      request.nextUrl.searchParams
        .get("videoType")
        ?.trim() ?? "";

    const videoCategoryId =
      request.nextUrl.searchParams
        .get("videoCategoryId")
        ?.trim() ?? "";

    const hasVideoOnlyFilter =
      Boolean(
        eventType ||
        videoDuration ||
        videoCaption ||
        videoDefinition ||
        videoDimension ||
        videoEmbeddable ||
        videoLicense ||
        videoPaidProductPlacement ||
        videoSyndicated ||
        videoType ||
        videoCategoryId
      );

    if (hasVideoOnlyFilter) {
      searchResultType = "video";
    }

    if (
      !home &&
      !query &&
      !videoId &&
      !channelId &&
      !playlistId
    ) {
      return NextResponse.json(
        {
          error:
            "Search query, video, channel or playlist ID is required.",
        },
        { status: 400 }
      );
    }

    const youtube =
      await createAuthenticatedYouTubeClient(
        supabase,
        user.id
      );

    if (home) {
      const homeUrl = new URL(
        "https://www.googleapis.com/youtube/v3/videos"
      );

      homeUrl.searchParams.set(
        "part",
        "snippet,contentDetails,statistics"
      );

      homeUrl.searchParams.set(
        "chart",
        "mostPopular"
      );

      homeUrl.searchParams.set(
        "regionCode",
        /^[A-Z]{2}$/.test(regionCode)
          ? regionCode
          : "IN"
      );

      homeUrl.searchParams.set(
        "maxResults",
        "24"
      );

      if (pageToken) {
        homeUrl.searchParams.set(
          "pageToken",
          pageToken
        );
      }

      if (
        /^\d+$/.test(homeCategoryId)
      ) {
        homeUrl.searchParams.set(
          "videoCategoryId",
          homeCategoryId
        );
      }

      let homeData =
        await requestJson(
          youtube,
          homeUrl,
          "YouTube Home feed failed."
        );

      // Walk forward `refreshSeed` pages for a fresh set on Refresh.
      // If the chart runs out, wrap back to the first page.
      if (!pageToken && refreshSeed > 0) {
        let token =
          typeof homeData.nextPageToken === "string"
            ? homeData.nextPageToken
            : null;
        for (let step = 0; step < refreshSeed && token; step += 1) {
          homeUrl.searchParams.set("pageToken", token);
          homeData = await requestJson(
            youtube,
            homeUrl,
            "YouTube Home feed failed."
          );
          token =
            typeof homeData.nextPageToken === "string"
              ? homeData.nextPageToken
              : null;
        }
        if (!Array.isArray(homeData.items) || homeData.items.length === 0) {
          homeUrl.searchParams.delete("pageToken");
          homeData = await requestJson(
            youtube,
            homeUrl,
            "YouTube Home feed failed."
          );
        }
      }

      const videos = await enrichChannelThumbnails(
        youtube,
        (
          (homeData.items ?? []) as
            VideoItem[]
        )
          .map(normalizeVideo)
          .filter((video) =>
            Boolean(
              video.id &&
              video.thumbnail
            )
          )
      );

      return NextResponse.json({
        mode: "home",
        regionCode:
          /^[A-Z]{2}$/.test(regionCode)
            ? regionCode
            : "IN",
        categoryId:
          homeCategoryId || null,
        results: videos,
        videos,
        nextPageToken:
          typeof homeData.nextPageToken ===
            "string"
            ? homeData.nextPageToken
            : null,
      });
    }

    if (videoId) {
      if (
        !/^[A-Za-z0-9_-]{11}$/.test(
          videoId
        )
      ) {
        return NextResponse.json(
          {
            error:
              "Invalid YouTube video ID.",
          },
          { status: 400 }
        );
      }

      const videos =
        await loadVideos(
          youtube,
          [videoId]
        );

      return NextResponse.json({
        mode: "video",
        videos,
        results: videos,
      });
    }

    if (channelId) {
      const channels =
        await loadChannels(
          youtube,
          [channelId]
        );

      const channel = channels[0];

      if (!channel) {
        return NextResponse.json(
          {
            error:
              "YouTube channel not found.",
          },
          { status: 404 }
        );
      }

      const [
        playlists,
        uploadVideoIds,
      ] = await Promise.all([
        loadChannelPlaylists(
          youtube,
          channelId
        ),
        channel.uploadsPlaylistId
          ? loadPlaylistVideoIds(
              youtube,
              channel.uploadsPlaylistId,
              24
            )
          : Promise.resolve([]),
      ]);

      const videos =
        await loadVideos(
          youtube,
          uploadVideoIds
        );

      const videoOrder =
        new Map(
          uploadVideoIds.map(
            (id, index) => [
              id,
              index,
            ]
          )
        );

      videos.sort(
        (a, b) =>
          (videoOrder.get(a.id) ?? 999) -
          (videoOrder.get(b.id) ?? 999)
      );

      return NextResponse.json({
        mode: "channel",
        channel,
        playlists,
        videos,
      });
    }

    if (playlistId) {
      const playlists =
        await loadPlaylists(
          youtube,
          [playlistId]
        );

      const playlist =
        playlists[0];

      if (!playlist) {
        return NextResponse.json(
          {
            error:
              "YouTube playlist not found.",
          },
          { status: 404 }
        );
      }

      const videoIds =
        await loadPlaylistVideoIds(
          youtube,
          playlistId,
          50
        );

      const videos =
        await loadVideos(
          youtube,
          videoIds
        );

      const videoOrder =
        new Map(
          videoIds.map(
            (id, index) => [
              id,
              index,
            ]
          )
        );

      videos.sort(
        (a, b) =>
          (videoOrder.get(a.id) ?? 999) -
          (videoOrder.get(b.id) ?? 999)
      );

      return NextResponse.json({
        mode: "playlist",
        playlist,
        videos,
      });
    }

    const searchUrl = new URL(
      "https://www.googleapis.com/youtube/v3/search"
    );

    searchUrl.searchParams.set(
      "part",
      "snippet"
    );
    searchUrl.searchParams.set(
      "type",
      searchResultType
    );
    searchUrl.searchParams.set(
      "maxResults",
      "50"
    );
    searchUrl.searchParams.set(
      "safeSearch",
      "moderate"
    );
    searchUrl.searchParams.set(
      "q",
      query
    );

    if (pageToken) {
      searchUrl.searchParams.set(
        "pageToken",
        pageToken
      );
    }

    if (
      [
        "date",
        "rating",
        "relevance",
        "title",
        "videoCount",
        "viewCount",
      ].includes(order)
    ) {
      searchUrl.searchParams.set(
        "order",
        order
      );
    }

    if (
      publishedAfter &&
      Number.isFinite(
        new Date(
          publishedAfter
        ).getTime()
      )
    ) {
      searchUrl.searchParams.set(
        "publishedAfter",
        new Date(
          publishedAfter
        ).toISOString()
      );
    }

    if (
      ["none", "moderate", "strict"].includes(
        safeSearch
      )
    ) {
      searchUrl.searchParams.set(
        "safeSearch",
        safeSearch
      );
    }

    if (
      /^[A-Z]{2}$/.test(regionCode)
    ) {
      searchUrl.searchParams.set(
        "regionCode",
        regionCode
      );
    }

    if (
      /^[A-Za-z-]{2,12}$/.test(
        relevanceLanguage
      )
    ) {
      searchUrl.searchParams.set(
        "relevanceLanguage",
        relevanceLanguage
      );
    }

    if (
      ["completed", "live", "upcoming"].includes(
        eventType
      )
    ) {
      searchUrl.searchParams.set(
        "eventType",
        eventType
      );
    }

    if (
      ["any", "short", "medium", "long"].includes(
        videoDuration
      )
    ) {
      searchUrl.searchParams.set(
        "videoDuration",
        videoDuration
      );
    }

    if (
      ["any", "closedCaption", "none"].includes(
        videoCaption
      )
    ) {
      searchUrl.searchParams.set(
        "videoCaption",
        videoCaption
      );
    }

    if (
      ["any", "high", "standard"].includes(
        videoDefinition
      )
    ) {
      searchUrl.searchParams.set(
        "videoDefinition",
        videoDefinition
      );
    }

    if (
      ["any", "2d", "3d"].includes(
        videoDimension
      )
    ) {
      searchUrl.searchParams.set(
        "videoDimension",
        videoDimension
      );
    }

    if (
      ["any", "true"].includes(
        videoEmbeddable
      )
    ) {
      searchUrl.searchParams.set(
        "videoEmbeddable",
        videoEmbeddable
      );
    }

    if (
      [
        "any",
        "creativeCommon",
        "youtube",
      ].includes(videoLicense)
    ) {
      searchUrl.searchParams.set(
        "videoLicense",
        videoLicense
      );
    }

    if (
      ["any", "true"].includes(
        videoPaidProductPlacement
      )
    ) {
      searchUrl.searchParams.set(
        "videoPaidProductPlacement",
        videoPaidProductPlacement
      );
    }

    if (
      ["any", "true"].includes(
        videoSyndicated
      )
    ) {
      searchUrl.searchParams.set(
        "videoSyndicated",
        videoSyndicated
      );
    }

    if (
      ["any", "episode", "movie"].includes(
        videoType
      )
    ) {
      searchUrl.searchParams.set(
        "videoType",
        videoType
      );
    }

    if (
      /^\d+$/.test(videoCategoryId)
    ) {
      searchUrl.searchParams.set(
        "videoCategoryId",
        videoCategoryId
      );
    }

    const searchData =
      await requestJson(
        youtube,
        searchUrl,
        "YouTube search failed."
      );

    const searchItems =
      (searchData.items ?? []) as
        SearchItem[];

    const videoIds =
      searchItems
        .map(
          (item) =>
            item.id?.videoId ?? ""
        )
        .filter(Boolean);

    const channelIds =
      searchItems
        .map(
          (item) =>
            item.id?.channelId ?? ""
        )
        .filter(Boolean);

    const playlistIds =
      searchItems
        .map(
          (item) =>
            item.id?.playlistId ?? ""
        )
        .filter(Boolean);

    const [
      videos,
      channels,
      playlists,
    ] = await Promise.all([
      loadVideos(
        youtube,
        videoIds
      ),
      loadChannels(
        youtube,
        channelIds
      ),
      loadPlaylists(
        youtube,
        playlistIds
      ),
    ]);

    const videoMap =
      new Map(
        videos.map((item) => [
          item.id,
          item,
        ])
      );

    const channelMap =
      new Map(
        channels.map((item) => [
          item.id,
          item,
        ])
      );

    const playlistMap =
      new Map(
        playlists.map((item) => [
          item.id,
          item,
        ])
      );

    const results =
      searchItems
        .map((item) => {
          if (item.id?.videoId) {
            return (
              videoMap.get(
                item.id.videoId
              ) ?? null
            );
          }

          if (item.id?.channelId) {
            return (
              channelMap.get(
                item.id.channelId
              ) ?? null
            );
          }

          if (item.id?.playlistId) {
            return (
              playlistMap.get(
                item.id.playlistId
              ) ?? null
            );
          }

          return null;
        })
        .filter(Boolean);

    return NextResponse.json({
      mode: "search",
      results,
      videos,
      channels,
      playlists,
      nextPageToken:
        typeof searchData.nextPageToken ===
        "string"
          ? searchData.nextPageToken
          : null,
      totalResults:
        Number(
          searchData.pageInfo
            ?.totalResults ?? 0
        ),
    });
  } catch (error) {
    console.error(
      "YouTube Explorer failed:",
      error
    );

    if (
      error instanceof
      YouTubeClientError
    ) {
      return NextResponse.json(
        {
          error: error.message,
          reconnectRequired:
            error.reconnectRequired,
            neverConnected: error.neverConnected,
        },
        {
          status:
            error.status || 500,
        }
      );
    }

    const rawMessage =
      error instanceof Error ? error.message : "";
    const quota = /quota|daily limit/i.test(rawMessage);
    return NextResponse.json(
      {
        error: quota
          ? QUOTA_MESSAGE
          : rawMessage || "YouTube Explorer failed. Please try again.",
        quotaExceeded: quota,
      },
      { status: quota ? 429 : 500 }
    );
  }
}
