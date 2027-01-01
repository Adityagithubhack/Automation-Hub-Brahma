import { NextRequest, NextResponse } from "next/server";
import type { YouTubeVideoItem } from "@/lib/youtube/api-types";

import { createClient } from "@/lib/supabase/server";
import {
  createAuthenticatedYouTubeClient,
  YouTubeClientError,
} from "@/lib/youtube/client";

export const runtime = "nodejs";

type RangeKey =
  | "7d"
  | "28d"
  | "90d"
  | "365d"
  | "lifetime"
  | "custom";

type ContentType =
  | "all"
  | "video"
  | "shorts"
  | "live";

type Report = {
  columnHeaders?: Array<{ name?: string }>;
  rows?: unknown[][];
};

type YouTubeClient = Awaited<
  ReturnType<typeof createAuthenticatedYouTubeClient>
>;

const SUMMARY_METRICS = [
  "views",
  "estimatedMinutesWatched",
  "averageViewDuration",
  "averageViewPercentage",
  "likes",
  "comments",
  "shares",
  "subscribersGained",
  "subscribersLost",
].join(",");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

function dayCount(startDate: string, endDate: string) {
  return (
    Math.floor(
      (new Date(`${endDate}T00:00:00.000Z`).getTime() -
        new Date(`${startDate}T00:00:00.000Z`).getTime()) /
        86_400_000
    ) + 1
  );
}

function resolveRange(
  key: RangeKey,
  channelPublishedAt: string,
  customStart: string,
  customEnd: string
) {
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const endDate = isoDate(yesterday);

  if (
    key === "custom" &&
    DATE_PATTERN.test(customStart) &&
    DATE_PATTERN.test(customEnd) &&
    customStart <= customEnd &&
    customEnd <= endDate
  ) {
    return {
      key,
      startDate: customStart,
      endDate: customEnd,
    };
  }

  if (key === "lifetime") {
    const publishedDate = channelPublishedAt.slice(0, 10);
    return {
      key,
      startDate: DATE_PATTERN.test(publishedDate)
        ? publishedDate
        : shiftDate(endDate, -364),
      endDate,
    };
  }

  const days =
    key === "7d"
      ? 7
      : key === "90d"
        ? 90
        : key === "365d"
          ? 365
          : 28;

  return {
    key: key === "custom" ? "28d" : key,
    startDate: shiftDate(endDate, -(days - 1)),
    endDate,
  };
}

function yesterdayIso() {
  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return isoDate(yesterday);
}

function comparisonRange(startDate: string, endDate: string) {
  const days = dayCount(startDate, endDate);
  const comparisonEndDate = shiftDate(startDate, -1);

  return {
    startDate: shiftDate(comparisonEndDate, -(days - 1)),
    endDate: comparisonEndDate,
  };
}

function contentFilter(contentType: ContentType) {
  if (contentType === "shorts") {
    return "creatorContentType==SHORTS";
  }

  if (contentType === "live") {
    return "creatorContentType==LIVE_STREAM";
  }

  if (contentType === "video") {
    return "creatorContentType==VIDEO_ON_DEMAND";
  }

  return "";
}

async function requestJson(
  youtube: YouTubeClient,
  url: URL,
  fallbackMessage: string
) {
  const response = await youtube.request(url);
  const data = await response.json();

  if (!response.ok) {
    throw new YouTubeClientError(
      data?.error?.message ?? fallbackMessage,
      response.status,
      response.status === 401
    );
  }

  return data;
}

async function report(
  youtube: YouTubeClient,
  channelId: string,
  input: {
    startDate: string;
    endDate: string;
    metrics: string;
    dimensions?: string;
    filters?: string;
    sort?: string;
    maxResults?: number;
  }
) {
  const url = new URL(
    "https://youtubeanalytics.googleapis.com/v2/reports"
  );

  url.searchParams.set("ids", `channel==${channelId}`);
  url.searchParams.set("startDate", input.startDate);
  url.searchParams.set("endDate", input.endDate);
  url.searchParams.set("metrics", input.metrics);

  if (input.dimensions) {
    url.searchParams.set("dimensions", input.dimensions);
  }

  if (input.filters) {
    url.searchParams.set("filters", input.filters);
  }

  if (input.sort) {
    url.searchParams.set("sort", input.sort);
  }

  if (input.maxResults) {
    url.searchParams.set("maxResults", String(input.maxResults));
  }

  return (await requestJson(
    youtube,
    url,
    "YouTube Analytics report could not be loaded."
  )) as Report;
}

function headers(data: Report) {
  return (data.columnHeaders ?? []).map(
    (header) => header.name ?? ""
  );
}

function numberAt(names: string[], row: unknown[], name: string) {
  const index = names.indexOf(name);
  return index >= 0 ? Number(row[index] ?? 0) : 0;
}

function stringAt(names: string[], row: unknown[], name: string) {
  const index = names.indexOf(name);
  return index >= 0 ? String(row[index] ?? "") : "";
}

function summary(data: Report) {
  const names = headers(data);
  const row = data.rows?.[0] ?? [];
  const subscribersGained = numberAt(
    names,
    row,
    "subscribersGained"
  );
  const subscribersLost = numberAt(
    names,
    row,
    "subscribersLost"
  );

  return {
    views: numberAt(names, row, "views"),
    estimatedMinutesWatched: numberAt(
      names,
      row,
      "estimatedMinutesWatched"
    ),
    averageViewDuration: numberAt(
      names,
      row,
      "averageViewDuration"
    ),
    averageViewPercentage: numberAt(
      names,
      row,
      "averageViewPercentage"
    ),
    likes: numberAt(names, row, "likes"),
    comments: numberAt(names, row, "comments"),
    shares: numberAt(names, row, "shares"),
    subscribersGained,
    subscribersLost,
    netSubscribers: subscribersGained - subscribersLost,
  };
}

function rowsByDimension(
  data: Report,
  dimension: string,
  metrics: string[]
) {
  const names = headers(data);

  return (data.rows ?? []).map((row) => ({
    key: stringAt(names, row, dimension),
    ...Object.fromEntries(
      metrics.map((metric) => [
        metric,
        numberAt(names, row, metric),
      ])
    ),
  }));
}

function optionalError(error: unknown) {
  const message =
    error instanceof Error ? error.message.toLowerCase() : "";

  if (
    message.includes("internal error") ||
    message.includes("not enough") ||
    message.includes("insufficient")
  ) {
    return "Not enough eligible data is available for this report yet.";
  }

  if (
    message.includes("forbidden") ||
    message.includes("permission") ||
    message.includes("scope")
  ) {
    return "This report needs additional YouTube permission.";
  }

  return "This report is temporarily unavailable.";
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const requestedRange =
      request.nextUrl.searchParams.get("range") ?? "28d";
    const rangeKey: RangeKey = [
      "7d",
      "28d",
      "90d",
      "365d",
      "lifetime",
      "custom",
    ].includes(requestedRange)
      ? (requestedRange as RangeKey)
      : "28d";

    const requestedContentType =
      request.nextUrl.searchParams.get("contentType") ?? "all";
    const selectedContentType: ContentType = [
      "all",
      "video",
      "shorts",
      "live",
    ].includes(requestedContentType)
      ? (requestedContentType as ContentType)
      : "all";

    const customStart =
      request.nextUrl.searchParams.get("startDate") ?? "";
    const customEnd =
      request.nextUrl.searchParams.get("endDate") ?? "";

    if (
      rangeKey === "custom" &&
      (!DATE_PATTERN.test(customStart) ||
        !DATE_PATTERN.test(customEnd) ||
        customStart > customEnd ||
        customEnd > yesterdayIso())
    ) {
      return NextResponse.json(
        {
          error:
            "Choose a valid custom range. Start must be before end, and future dates are not allowed.",
        },
        { status: 400 }
      );
    }

    const youtube = await createAuthenticatedYouTubeClient(
      supabase,
      user.id
    );

    const channelUrl = new URL(
      "https://www.googleapis.com/youtube/v3/channels"
    );
    channelUrl.searchParams.set(
      "part",
      "id,snippet,statistics,contentDetails"
    );
    channelUrl.searchParams.set("mine", "true");

    const channelData = await requestJson(
      youtube,
      channelUrl,
      "YouTube channel could not be loaded."
    );
    const channelItem = channelData?.items?.[0];
    const channelId = channelItem?.id ?? "";

    if (!channelId) {
      return NextResponse.json(
        { error: "No YouTube channel was found." },
        { status: 404 }
      );
    }

    const selectedRange = resolveRange(
      rangeKey,
      channelItem?.snippet?.publishedAt ?? "",
      customStart,
      customEnd
    );
    const previousRange =
      selectedRange.key === "lifetime"
        ? null
        : comparisonRange(
            selectedRange.startDate,
            selectedRange.endDate
          );
    const filter = contentFilter(selectedContentType);

    const coreRequests: Array<Promise<Report>> = [
      report(youtube, channelId, {
        ...selectedRange,
        metrics: SUMMARY_METRICS,
        filters: filter,
      }),
      report(youtube, channelId, {
        ...selectedRange,
        metrics:
          "views,estimatedMinutesWatched,likes,comments,shares,subscribersGained,subscribersLost",
        dimensions: "day",
        filters: filter,
        sort: "day",
      }),
      report(youtube, channelId, {
        ...selectedRange,
        metrics:
          "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained,subscribersLost",
        dimensions: "video",
        filters: filter,
        sort: "-views",
        maxResults: 50,
      }),
    ];

    if (previousRange) {
      coreRequests.push(
        report(youtube, channelId, {
          ...previousRange,
          metrics: SUMMARY_METRICS,
          filters: filter,
        })
      );
    }

    const [summaryReport, timeSeriesReport, contentReport, comparisonReport] =
      await Promise.all(coreRequests);

    const contentNames = headers(contentReport);
    const contentRows = contentReport.rows ?? [];
    const videoIds = contentRows
      .map((row) => stringAt(contentNames, row, "video"))
      .filter(Boolean);

    const videoDetailsUrl = new URL(
      "https://www.googleapis.com/youtube/v3/videos"
    );
    videoDetailsUrl.searchParams.set(
      "part",
      "snippet,contentDetails,status"
    );
    videoDetailsUrl.searchParams.set("id", videoIds.join(","));

    const videoDetails = videoIds.length
      ? await requestJson(
          youtube,
          videoDetailsUrl,
          "Video details could not be loaded."
        )
      : { items: [] };

    const detailsById = new Map<string, YouTubeVideoItem>(
      (videoDetails.items ?? []).map((item: YouTubeVideoItem) => [item.id, item] as const)
    );

    const content = contentRows.map((row) => {
      const id = stringAt(contentNames, row, "video");
      const details = detailsById.get(id);

      return {
        id,
        title: details?.snippet?.title ?? "Untitled video",
        thumbnail:
          details?.snippet?.thumbnails?.medium?.url ??
          details?.snippet?.thumbnails?.default?.url ??
          `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        publishedAt: details?.snippet?.publishedAt ?? null,
        duration: details?.contentDetails?.duration ?? null,
        privacyStatus: details?.status?.privacyStatus ?? null,
        liveBroadcastContent:
          details?.snippet?.liveBroadcastContent ?? "none",
        views: numberAt(contentNames, row, "views"),
        estimatedMinutesWatched: numberAt(
          contentNames,
          row,
          "estimatedMinutesWatched"
        ),
        averageViewDuration: numberAt(
          contentNames,
          row,
          "averageViewDuration"
        ),
        averageViewPercentage: numberAt(
          contentNames,
          row,
          "averageViewPercentage"
        ),
        likes: numberAt(contentNames, row, "likes"),
        comments: numberAt(contentNames, row, "comments"),
        shares: numberAt(contentNames, row, "shares"),
        subscribersGained: numberAt(
          contentNames,
          row,
          "subscribersGained"
        ),
        subscribersLost: numberAt(
          contentNames,
          row,
          "subscribersLost"
        ),
      };
    });

    const optionalDefinitions = {
      trafficSources: {
        dimensions: "insightTrafficSourceType",
        metrics: "views,estimatedMinutesWatched",
        sort: "-views",
      },
      countries: {
        dimensions: "country",
        metrics: "views,estimatedMinutesWatched",
        sort: "-views",
      },
      devices: {
        dimensions: "deviceType",
        metrics: "views,estimatedMinutesWatched",
        sort: "-views",
      },
      subscribedStatus: {
        dimensions: "subscribedStatus",
        metrics: "views,estimatedMinutesWatched",
        sort: "-views",
      },
      demographics: {
        dimensions: "ageGroup,gender",
        metrics: "viewerPercentage",
        sort: "-viewerPercentage",
      },
    } as const;

    const optionalEntries = await Promise.all(
      Object.entries(optionalDefinitions).map(async ([key, definition]) => {
        try {
          const data = await report(youtube, channelId, {
            ...selectedRange,
            ...definition,
            filters: filter,
            maxResults: 25,
          });

          const metricNames = definition.metrics.split(",");
          const dimensionNames = definition.dimensions.split(",");
          const names = headers(data);
          const rows = (data.rows ?? []).map((row) => ({
            key: dimensionNames
              .map((dimension) => stringAt(names, row, dimension))
              .filter(Boolean)
              .join(" · "),
            ...Object.fromEntries(
              metricNames.map((metric) => [
                metric,
                numberAt(names, row, metric),
              ])
            ),
          }));

          return [key, { available: true, rows }] as const;
        } catch (error) {
          if (key === "subscribedStatus") {
            try {
              const fallback = await report(youtube, channelId, {
                ...selectedRange,
                dimensions: "subscribedStatus",
                metrics: "views",
                filters: filter,
                sort: "-views",
              });

              return [
                key,
                {
                  available: true,
                  rows: rowsByDimension(
                    fallback,
                    "subscribedStatus",
                    ["views"]
                  ),
                },
              ] as const;
            } catch {
              // Continue to the privacy-safe unavailable state below.
            }
          }

          return [
            key,
            {
              available: false,
              rows: [],
              error: optionalError(error),
            },
          ] as const;
        }
      })
    );

    let revenue: Record<string, unknown> = {
      status: "scope_required",
      available: false,
      estimatedRevenue: 0,
      estimatedAdRevenue: 0,
      monetizedPlaybacks: 0,
      playbackBasedCpm: 0,
    };

    try {
      const revenueReport = await report(youtube, channelId, {
        ...selectedRange,
        metrics:
          "estimatedRevenue,estimatedAdRevenue,estimatedRedPartnerRevenue,grossRevenue,adImpressions,monetizedPlaybacks,playbackBasedCpm,cpm",
        filters: filter,
      });
      const revenueNames = headers(revenueReport);
      const revenueRow = revenueReport.rows?.[0] ?? [];
      const estimatedRevenue = numberAt(
        revenueNames,
        revenueRow,
        "estimatedRevenue"
      );
      const monetizedPlaybacks = numberAt(
        revenueNames,
        revenueRow,
        "monetizedPlaybacks"
      );

      revenue = {
        status:
          estimatedRevenue > 0 || monetizedPlaybacks > 0
            ? "monetized"
            : "no_revenue",
        available: true,
        estimatedRevenue,
        estimatedAdRevenue: numberAt(
          revenueNames,
          revenueRow,
          "estimatedAdRevenue"
        ),
        estimatedRedPartnerRevenue: numberAt(
          revenueNames,
          revenueRow,
          "estimatedRedPartnerRevenue"
        ),
        grossRevenue: numberAt(
          revenueNames,
          revenueRow,
          "grossRevenue"
        ),
        adImpressions: numberAt(
          revenueNames,
          revenueRow,
          "adImpressions"
        ),
        monetizedPlaybacks,
        playbackBasedCpm: numberAt(
          revenueNames,
          revenueRow,
          "playbackBasedCpm"
        ),
        cpm: numberAt(revenueNames, revenueRow, "cpm"),
      };
    } catch (error) {
      revenue = {
        ...revenue,
        status:
          error instanceof YouTubeClientError &&
          (error.status === 401 || error.status === 403)
            ? "scope_required"
            : "unavailable",
        error: optionalError(error),
      };
    }

    const timeSeriesNames = headers(timeSeriesReport);
    const timeSeries = (timeSeriesReport.rows ?? []).map((row) => {
      const subscribersGained = numberAt(
        timeSeriesNames,
        row,
        "subscribersGained"
      );
      const subscribersLost = numberAt(
        timeSeriesNames,
        row,
        "subscribersLost"
      );

      return {
        date: stringAt(timeSeriesNames, row, "day"),
        views: numberAt(timeSeriesNames, row, "views"),
        estimatedMinutesWatched: numberAt(
          timeSeriesNames,
          row,
          "estimatedMinutesWatched"
        ),
        likes: numberAt(timeSeriesNames, row, "likes"),
        comments: numberAt(timeSeriesNames, row, "comments"),
        shares: numberAt(timeSeriesNames, row, "shares"),
        subscribersGained,
        subscribersLost,
        netSubscribers: subscribersGained - subscribersLost,
      };
    });
    const dataThrough =
      timeSeries.at(-1)?.date ?? selectedRange.endDate;
    const reportingLagDays = Math.max(
      0,
      dayCount(dataThrough, selectedRange.endDate) - 1
    );

    return NextResponse.json({
      channel: {
        id: channelId,
        title: channelItem?.snippet?.title ?? "Your channel",
        thumbnail:
          channelItem?.snippet?.thumbnails?.medium?.url ??
          channelItem?.snippet?.thumbnails?.default?.url ??
          null,
        subscribers: Number(
          channelItem?.statistics?.subscriberCount ?? 0
        ),
        totalViews: Number(channelItem?.statistics?.viewCount ?? 0),
        videoCount: Number(channelItem?.statistics?.videoCount ?? 0),
      },
      range: selectedRange,
      contentType: selectedContentType,
      analytics: summary(summaryReport),
      comparison: previousRange
        ? {
            ...previousRange,
            analytics: summary(comparisonReport),
          }
        : null,
      timeSeries,
      content,
      breakdowns: Object.fromEntries(optionalEntries),
      revenue,
      reach: {
        impressionsAvailable: false,
        note:
          "Thumbnail impressions require the YouTube Reporting reach report and may not be available for every channel.",
      },
      dataThrough,
      reportingLagDays,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Channel analytics failed:", error);

    if (error instanceof YouTubeClientError) {
      return NextResponse.json(
        {
          error: error.message,
          reconnectRequired: error.reconnectRequired,
          neverConnected: error.neverConnected,
        },
        { status: error.status || 500 }
      );
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Channel analytics could not be loaded.",
      },
      { status: 500 }
    );
  }
}
