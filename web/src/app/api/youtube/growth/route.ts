import { NextResponse } from "next/server";
import type {
  YouTubePlaylistItem,
  YouTubeVideoItem,
} from "@/lib/youtube/api-types";

import { createClient } from "@/lib/supabase/server";
import {
  createAuthenticatedYouTubeClient,
  YouTubeClientError,
} from "@/lib/youtube/client";

export const runtime = "nodejs";

export async function GET() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        {
          error: "Authentication required.",
        },
        {
          status: 401,
        }
      );
    }

    const youtube =
      await createAuthenticatedYouTubeClient(
        supabase,
        user.id
      );

    const channelUrl = new URL(
      "https://www.googleapis.com/youtube/v3/channels"
    );

    channelUrl.searchParams.set(
      "part",
      "snippet,contentDetails,statistics"
    );
    channelUrl.searchParams.set("mine", "true");

    const channelResponse =
      await youtube.request(channelUrl);

    const channelData =
      await channelResponse.json();

    if (!channelResponse.ok) {
      return NextResponse.json(
        {
          error:
            channelData?.error?.message ??
            "Failed to load YouTube channel.",
        },
        {
          status: channelResponse.status,
        }
      );
    }

    const channel = channelData?.items?.[0];

    if (!channel) {
      return NextResponse.json(
        {
          error:
            "No YouTube channel was found.",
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
      "50"
    );

    const playlistResponse =
      await youtube.request(playlistUrl);

    const playlistData =
      await playlistResponse.json();

    if (!playlistResponse.ok) {
      return NextResponse.json(
        {
          error:
            playlistData?.error?.message ??
            "Failed to load YouTube uploads.",
        },
        {
          status: playlistResponse.status,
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

    let videos: Array<{
      id: string;
      title: string;
      publishedAt: string | null;
      views: number;
      likes: number;
      comments: number;
    }> = [];

    if (videoIds.length > 0) {
      const videosUrl = new URL(
        "https://www.googleapis.com/youtube/v3/videos"
      );

      videosUrl.searchParams.set(
        "part",
        "snippet,statistics"
      );

      videosUrl.searchParams.set(
        "id",
        videoIds.join(",")
      );

      const videosResponse =
        await youtube.request(videosUrl);

      const videosData =
        await videosResponse.json();

      if (!videosResponse.ok) {
        return NextResponse.json(
          {
            error:
              videosData?.error?.message ??
              "Failed to load YouTube videos.",
          },
          {
            status: videosResponse.status,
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
        .map((id: string) => byId.get(id))
        .filter(Boolean)
        .map((video: YouTubeVideoItem) => ({
          id: video.id,
          title:
            video.snippet?.title ??
            "Untitled",
          publishedAt:
            video.snippet?.publishedAt ??
            null,
          views: Number(
            video.statistics?.viewCount ??
              0
          ),
          likes: Number(
            video.statistics?.likeCount ??
              0
          ),
          comments: Number(
            video.statistics
              ?.commentCount ?? 0
          ),
        }));
    }

    const totalViews = videos.reduce(
      (sum, video) => sum + video.views,
      0
    );

    const averageViews =
      videos.length > 0
        ? totalViews / videos.length
        : 0;

    const totalLikes = videos.reduce(
      (sum, video) => sum + video.likes,
      0
    );

    const totalComments = videos.reduce(
      (sum, video) => sum + video.comments,
      0
    );

    const overallEngagementRate =
      totalViews > 0
        ? ((totalLikes + totalComments) /
            totalViews) *
          100
        : 0;

    const performance = videos.map(
      (video) => {
        const engagementRate =
          video.views > 0
            ? ((video.likes +
                video.comments) /
                video.views) *
              100
            : 0;

        const performanceRatio =
          averageViews > 0
            ? video.views / averageViews
            : 0;

        const classification =
          performanceRatio >= 1.5
            ? "winner"
            : performanceRatio >= 0.75
              ? "normal"
              : "underperformer";

        return {
          ...video,
          engagementRate:
            Number(
              engagementRate.toFixed(2)
            ),
          performanceRatio:
            Number(
              performanceRatio.toFixed(2)
            ),
          classification,
        };
      }
    );

    const winners = performance.filter(
      (video) =>
        video.classification === "winner"
    );

    const underperformers =
      performance.filter(
        (video) =>
          video.classification ===
          "underperformer"
      );

    const topPerformers = [...performance]
      .sort(
        (a, b) =>
          b.performanceRatio -
          a.performanceRatio
      )
      .slice(0, 5);

    const engagementOpportunities =
      [...performance]
        .filter(
          (video) =>
            video.views >= averageViews &&
            video.engagementRate >
              overallEngagementRate
        )
        .sort(
          (a, b) =>
            b.engagementRate -
            a.engagementRate
        )
        .slice(0, 5);

    return NextResponse.json({
      engine: "brahma-growth",
      version: "v1",
      channel: {
        id: channel.id,
        title:
          channel.snippet?.title ??
          "YouTube",
        subscribers: Number(
          channel.statistics
            ?.subscriberCount ?? 0
        ),
        views: Number(
          channel.statistics?.viewCount ??
            0
        ),
        videoCount: Number(
          channel.statistics?.videoCount ??
            0
        ),
      },
      analyzedVideos: videos.length,

      baseline: {
        averageViews: Number(
          averageViews.toFixed(2)
        ),
        overallEngagementRate: Number(
          overallEngagementRate.toFixed(2)
        ),
      },

      summary: {
        winners: winners.length,
        normal:
          performance.length -
          winners.length -
          underperformers.length,
        underperformers:
          underperformers.length,
      },

      topPerformers,

      opportunities: {
        highEngagement:
          engagementOpportunities,
      },

      videos: performance,
    });
  } catch (error) {
    console.error(
      "Brahma Growth Engine error:",
      error
    );

    if (error instanceof YouTubeClientError) {
      return NextResponse.json(
        {
          error: error.message,
          reconnectRequired:
            error.reconnectRequired,
            neverConnected: error.neverConnected,
        },
        {
          status: error.status,
        }
      );
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Growth Engine failed.",
      },
      {
        status: 500,
      }
    );
  }
}
