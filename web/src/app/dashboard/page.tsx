"use client";

import BrahmaOverview from "@/components/BrahmaOverview";
import BrahmaMark from "@/components/BrahmaMark";
import ThemeToggle from "@/components/ThemeToggle";


import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";

// Heavy tab screens load only when their tab is first opened, so the
// dashboard itself opens much faster. Nothing is removed: each screen
// still mounts the same way and stays mounted where it did before.
const VideoExplorer = dynamic(() => import("@/components/VideoExplorer"), {
  loading: () => <div className="youtubeComingSoon"><h3>Loading Explorer...</h3></div>,
});
const ChannelAnalytics = dynamic(() => import("@/components/ChannelAnalytics"));
const WorkspaceSettings = dynamic(() => import("@/components/WorkspaceSettings"));
const HelpSupport = dynamic(() => import("@/components/HelpSupport"));
const HowToUse = dynamic(() => import("@/components/HowToUse"));
const ProviderControls = dynamic(() => import("@/components/ProviderControls"));
const ProviderHub = dynamic(() => import("@/components/ProviderHub"));
import { createClient } from "@/lib/supabase/client";
import { youtubeLearningCheckpointWindows } from "@/lib/youtube/learning-config";
import { requiredCapabilitiesCovered } from "@/lib/ai-providers/routing-core";
import { activateBrahmaBrowserScope } from "@/lib/browser-workspace-scope";
import {
  WORKSPACE_LAST_TAB_KEY,
  WorkspacePreferences,
  applyWorkspaceAppearance,
  cacheWorkspacePreferences,
  isWorkspaceTab,
  normalizeWorkspacePreferences,
  readCachedWorkspacePreferences,
  resolveOpeningTab,
} from "@/lib/workspace-preferences";


type ConnectedAccount = {
  platform: string;
  platform_username?: string | null;
  [key: string]: unknown;
};

type AiProviderState = {
  connected?: boolean;
  [key: string]: unknown;
} | null;

type GrowthVideo = {
  id: string;
  title: string;
  thumbnail?: string | null;
  views?: number;
  performanceRatio?: number;
  engagementRate?: number;
  [key: string]: unknown;
};

type YoutubeGrowthData = {
  analyzedVideos?: number;
  videos?: GrowthVideo[];
  topPerformers?: GrowthVideo[];
  channel?: {
    title?: string;
    subscribers?: number;
    views?: number;
    [key: string]: unknown;
  };
  baseline?: {
    averageViews?: number;
    overallEngagementRate?: number;
    [key: string]: unknown;
  };
  summary?: {
    winners?: number;
    normal?: number;
    underperformers?: number;
    [key: string]: unknown;
  };
  opportunities?: {
    highEngagement?: GrowthVideo[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

type AiStrategy = {
  recommendedAngle?: string;
  whyThisAngle?: string;
  titles?: string[];
  hooks?: string[];
  [key: string]: unknown;
};

type GeneratedScript = {
  title?: string;
  [key: string]: unknown;
};

type RenderResult = {
  publishedVideoId?: string;
  publishMetadata?: { title?: string; [key: string]: unknown };
  thumbnail?: { status?: string; [key: string]: unknown };
  [key: string]: unknown;
};

type YouTubeChannelSummary = {
  id: string;
  title: string;
  description: string;
  thumbnail: string | null;
  subscribers: number;
  views: number;
  videoCount: number;
};

type ConnectedYouTubeChannel = {
  platform_user_id: string;
  platform_username: string;
  is_active: boolean;
  thumbnail: string | null;
};

type YouTubeUploadedVideo = {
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

type YouTubeAnalyticsRange =
  | "7d"
  | "28d"
  | "90d"
  | "lifetime";

type YouTubeAnalyticsChartMetric =
  | "views"
  | "watchTime"
  | "subscribers";

type YouTubeAnalyticsTab =
  | "overview"
  | "reach"
  | "engagement"
  | "audience"
  | "ai-insights";

type YouTubeVideoAnalyticsPoint = {
  date: string;
  views: number;
  estimatedMinutesWatched: number;
  likes: number;
  comments: number;
  shares: number;
  subscribersGained: number;
  subscribersLost: number;
  netSubscribers: number;
};

type YouTubeVideoAnalyticsResponse = {
  range: {
    key: YouTubeAnalyticsRange;
    startDate: string;
    endDate: string;
  };

  video: {
    id: string;
    title: string;
    channelId: string;
    privacyStatus: string | null;
  };

  analytics: {
    views: number;
    estimatedMinutesWatched: number;
    averageViewDuration: number;
    averageViewPercentage: number;
    likes: number;
    comments: number;
    shares: number;
    subscribersGained: number;
    subscribersLost: number;
    netSubscribers: number;
  };

  timeSeries: YouTubeVideoAnalyticsPoint[];

  comparison: {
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
  } | null;

  fetchedAt: string;
};

type YouTubeReachBreakdownItem = {
  key: string;
  views: number;
  estimatedMinutesWatched: number;
};

type YouTubeVideoReachResponse = {
  range: {
    key: YouTubeAnalyticsRange;
    startDate: string;
    endDate: string;
  };

  video: {
    id: string;
    title: string;
    channelId: string;
  };

  trafficSources: YouTubeReachBreakdownItem[];
  geography: YouTubeReachBreakdownItem[];
  devices: YouTubeReachBreakdownItem[];

  availability: {
    trafficSources: boolean;
    geography: boolean;
    devices: boolean;
  };

  errors: Array<{
    section: string;
    error: string;
  }>;

  fetchedAt: string;
};

type YouTubeAudienceDemographicItem = {
  ageGroup: string;
  gender: string;
  viewerPercentage: number;
};

type YouTubeAudienceSubscriptionItem = {
  subscribedStatus: string;
  views: number;
  estimatedMinutesWatched: number;
  averageViewDuration: number;
  averageViewPercentage: number;
};

type YouTubeVideoAudienceResponse = {
  range: {
    key: YouTubeAnalyticsRange;
    startDate: string;
    endDate: string;
  };
  video: {
    id: string;
    title: string;
    channelId: string;
  };
  demographics: YouTubeAudienceDemographicItem[];
  subscriptionStatus: YouTubeAudienceSubscriptionItem[];
  availability: {
    demographics: boolean;
    subscriptionStatus: boolean;
  };
  errors: Array<{
    section: string;
    error: string;
  }>;
  fetchedAt: string;
};

type YouTubeAIInsightsResponse = {
  generatedAt: string;
  model: string;
  insights: {
    summary: string;
    positives: string[];
    concerns: string[];
    opportunities: string[];
    nextActions: string[];
    dataLimitations: string[];
  };
};

type YouTubeVideosResponse = {
  channel: YouTubeChannelSummary;
  videos: YouTubeUploadedVideo[];
  returnedVideos: number;
  pagination: {
    pageSize: number;
    nextPageToken: string | null;
    prevPageToken: string | null;
    totalResults: number;
  };
  fetchedAt: string;
};

type TrendVideo = {
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  categoryId: string;
  publishedAt: string;
  thumbnail: string | null;
  views: number;
  likes: number;
  comments: number;
  rank: number;
  trendScore: number;
  topFivePercent: boolean;
  ageHours: number;
  viewsPerHour: number;
  engagementRate: number;
  commentRate: number;
  momentum: "Very high" | "High" | "Medium" | "Low";
  freshness: "Fresh" | "Recent" | "Aging";
  opportunity: "Exceptional" | "Strong" | "Moderate" | "Low";
  clusterId?: string;
  clusterSize?: number;
  clusterShare?: number;
  clusterKeywords?: string[];
  saturationScore?: number;
  saturation?: "Low" | "Medium" | "High";

  // Worldwide discovery metadata.
  regionCount?: number;
  regions?: string[];
  baseTrendScore?: number;
  globalReachScore?: number;
  globalReachBonus?: number;
};


function normalizeGrowthTokens(value: string) {
  const stopWords = new Set([
    "the", "a", "an", "and", "or", "but", "to", "of",
    "in", "on", "for", "with", "is", "are", "was", "were",
    "this", "that", "these", "those", "how", "why", "what",
    "your", "you", "my", "i", "it", "its", "from", "by",
  ]);

  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(
      (token) =>
        token.length >= 3 &&
        !stopWords.has(token)
    );
}


type GrowthTitleScript =
  | "latin"
  | "hangul"
  | "cjk"
  | "devanagari"
  | "arabic"
  | "unknown";

function detectGrowthTitleScript(
  value: string
): GrowthTitleScript {
  const counts: Record<
    Exclude<GrowthTitleScript, "unknown">,
    number
  > = {
    latin:
      value.match(/[A-Za-z]/g)?.length ?? 0,
    hangul:
      value.match(/[\uAC00-\uD7AF]/g)?.length ?? 0,
    cjk:
      value.match(/[\u3040-\u30FF\u3400-\u9FFF]/g)
        ?.length ?? 0,
    devanagari:
      value.match(/[\u0900-\u097F]/g)?.length ?? 0,
    arabic:
      value.match(/[\u0600-\u06FF]/g)?.length ?? 0,
  };

  const [primary, count] = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])[0] as [
      Exclude<GrowthTitleScript, "unknown">,
      number,
    ];

  return count > 0 ? primary : "unknown";
}

function isGrowthLanguageCompatible(
  trend: TrendVideo,
  channelVideos: Array<{ title?: string }>
) {
  const trendScript =
    detectGrowthTitleScript(trend.title);

  const channelScriptCounts =
    channelVideos.reduce(
      (counts, video) => {
        const script =
          detectGrowthTitleScript(
            video.title ?? ""
          );

        if (script !== "unknown") {
          counts.set(
            script,
            (counts.get(script) ?? 0) + 1
          );
        }

        return counts;
      },
      new Map<GrowthTitleScript, number>()
    );

  const channelScript =
    [...channelScriptCounts.entries()]
      .sort((a, b) => b[1] - a[1])[0]?.[0] ??
    "unknown";

  return (
    trendScript === "unknown" ||
    channelScript === "unknown" ||
    trendScript === channelScript
  );
}

function calculateGrowthChannelFit(
  trend: TrendVideo,
  channelVideos: Array<{ title?: string }>
) {
  const trendTokens = new Set(
    normalizeGrowthTokens(
      [
        trend.title,
        ...(trend.clusterKeywords ?? []),
      ].join(" ")
    )
  );

  if (
    trendTokens.size === 0 ||
    channelVideos.length === 0
  ) {
    return 0;
  }

  let bestFit = 0;

  for (const video of channelVideos) {
    const channelTokens = new Set(
      normalizeGrowthTokens(video.title ?? "")
    );

    if (channelTokens.size === 0) {
      continue;
    }

    let matches = 0;

    for (const token of trendTokens) {
      if (channelTokens.has(token)) {
        matches += 1;
      }
    }

    const fit =
      matches /
      Math.max(
        1,
        Math.min(
          trendTokens.size,
          channelTokens.size
        )
      );

    bestFit = Math.max(bestFit, fit);
  }

  return Math.min(
    100,
    Math.round(bestFit * 100)
  );
}


const growthLearningConfig = {
  similarityThreshold: 0.20,
  strongPredictionThreshold: 60,
  strongPerformanceRatio: 1.0,
  strongPositivePerformanceRatio: 1.5,
  neutralPerformanceRatio: 0.75,
  unreliablePredictionWeight: 0.55,
  maxScoreAdjustment: 8,
  evidenceWeightForFullStrength: 3,
  mediumConfidenceWeight: 1.5,
  highConfidenceWeight: 4,
  recencyHalfLifeDays: 180,
  minimumRecencyWeight: 0.5,
  maturityReliability: {
    "7d": 1,
    "72h": 0.9,
    "24h": 0.75,
    "late-recovery": 0.55,
    "age-normalized": 0.65,
  },
  confidenceEvidence: {
    minimumMatchesForMedium: 2,
    minimumMatchesForHigh: 3,
    minimumMatureMatchesForHigh: 1,
  },
  adjustmentCaps: {
    low: 3,
    medium: 5,
    high: 8,
  },
} as const;

function hasValidLearningNumber(
  value: number | null | undefined
): value is number {
  return (
    value !== null &&
    value !== undefined &&
    Number.isFinite(Number(value))
  );
}

function getPreferredLearningPerformance(
  project: SavedYoutubeProject
) {
  if (hasValidLearningNumber(project.ratio_7d)) {
    return {
      ratio: Number(project.ratio_7d),
      source: "7d" as const,
    };
  }

  if (hasValidLearningNumber(project.ratio_72h)) {
    return {
      ratio: Number(project.ratio_72h),
      source: "72h" as const,
    };
  }

  if (hasValidLearningNumber(project.ratio_24h)) {
    return {
      ratio: Number(project.ratio_24h),
      source: "24h" as const,
    };
  }

  if (
    hasValidLearningNumber(
      project.recovery_ratio
    )
  ) {
    return {
      ratio: Number(project.recovery_ratio),
      source: "late-recovery" as const,
    };
  }

  if (
    hasValidLearningNumber(
      project.actual_performance_ratio
    )
  ) {
    return {
      ratio: Number(
        project.actual_performance_ratio
      ),
      source: "age-normalized" as const,
    };
  }

  return null;
}

function calculateGrowthLearningAdjustment(
  trend: TrendVideo,
  learnedProjects: SavedYoutubeProject[]
) {
  const trendTokens = new Set(
    normalizeGrowthTokens(
      [
        trend.title,
        ...(trend.clusterKeywords ?? []),
      ].join(" ")
    )
  );

  if (trendTokens.size === 0) {
    return {
      adjustment: 0,
      matchedLearnings: 0,
      learnedPerformanceRatio: null as number | null,
      bestMatchTitle: null as string | null,
      bestMatchSimilarity: null as number | null,
      bestMatchPerformanceRatio: null as number | null,
      bestMatchPerformanceSource: null as
        | "7d"
        | "72h"
        | "24h"
        | "age-normalized"
        | null,
      learningConfidence: "none" as
        | "none"
        | "low"
        | "medium"
        | "high",
    };
  }

  const matches = learnedProjects
    .filter(
      (project) =>
        project.learning_status === "learned" &&
        (
          hasValidLearningNumber(project.ratio_7d) ||
          hasValidLearningNumber(project.ratio_72h) ||
          hasValidLearningNumber(project.ratio_24h) ||
          hasValidLearningNumber(project.actual_performance_ratio)
        )
    )
    .map((project) => {
      const projectTokens = new Set(
        normalizeGrowthTokens(
          [
            project.source_video_title ?? "",
            ...(project.cluster_keywords ?? []),
          ].join(" ")
        )
      );

      if (projectTokens.size === 0) {
        return null;
      }

      let overlap = 0;

      for (const token of trendTokens) {
        if (projectTokens.has(token)) {
          overlap += 1;
        }
      }

      const similarity =
        overlap /
        Math.max(
          1,
          Math.min(
            trendTokens.size,
            projectTokens.size
          )
        );

      if (similarity < growthLearningConfig.similarityThreshold) {
        return null;
      }

      const preferredPerformance =
        getPreferredLearningPerformance(project);

      if (!preferredPerformance) {
        return null;
      }

      return {
        similarity,
        performanceRatio: preferredPerformance.ratio,
        performanceSource: preferredPerformance.source,
        predictedOpportunity:
          hasValidLearningNumber(
            project.predicted_opportunity_score
          )
            ? Number(project.predicted_opportunity_score)
            : null,
        predictedChannelFit:
          hasValidLearningNumber(
            project.predicted_channel_fit
          )
            ? Number(project.predicted_channel_fit)
            : null,
        measuredAt: project.measured_at,
        title: project.source_video_title,
      };
    })
    .filter(
      (
        item
      ): item is {
        similarity: number;
        performanceRatio: number;
        performanceSource:
          | "7d"
          | "72h"
          | "24h"
          | "late-recovery"
          | "age-normalized";
        predictedOpportunity: number | null;
        predictedChannelFit: number | null;
        measuredAt: string | null;
        title: string;
      } => item !== null
    );

  if (!matches.length) {
    return {
      adjustment: 0,
      matchedLearnings: 0,
      learnedPerformanceRatio: null as number | null,
      bestMatchTitle: null as string | null,
      bestMatchSimilarity: null as number | null,
      bestMatchPerformanceRatio: null as number | null,
      bestMatchPerformanceSource: null as
        | "7d"
        | "72h"
        | "24h"
        | "age-normalized"
        | null,
      learningConfidence: "none" as
        | "none"
        | "low"
        | "medium"
        | "high",
    };
  }

  const weightedMatches = matches.map((item) => {
    const actuallyStrong =
      item.performanceRatio >= growthLearningConfig.strongPerformanceRatio;

    const predictionReliability =
      item.predictedOpportunity === null
        ? 0.75
        : (
            item.predictedOpportunity >=
              growthLearningConfig.strongPredictionThreshold
          ) === actuallyStrong
          ? 1
          : growthLearningConfig.unreliablePredictionWeight;

    const channelFitReliability =
      item.predictedChannelFit === null
        ? 0.85
        : 0.75 +
          Math.max(
            0,
            Math.min(100, item.predictedChannelFit)
          ) /
            400;

    const maturityReliability =
      growthLearningConfig.maturityReliability[
        item.performanceSource
      ];

    const measuredTime = item.measuredAt
      ? new Date(item.measuredAt).getTime()
      : NaN;

    const ageDays = Number.isFinite(measuredTime)
      ? Math.max(
          0,
          (Date.now() - measuredTime) /
            (1000 * 60 * 60 * 24)
        )
      : null;

    const recencyReliability =
      ageDays === null
        ? 0.75
        : Math.max(
            growthLearningConfig.minimumRecencyWeight,
            Math.exp(
              -Math.LN2 *
                ageDays /
                growthLearningConfig.recencyHalfLifeDays
            )
          );

    const weight =
      item.similarity *
      predictionReliability *
      channelFitReliability *
      maturityReliability *
      recencyReliability;

    return {
      ...item,
      weight,
    };
  });

  const totalWeight = weightedMatches.reduce(
    (sum, item) => sum + item.weight,
    0
  );

  const weightedPerformanceRatio =
    weightedMatches.reduce(
      (sum, item) =>
        sum +
        item.performanceRatio *
          item.weight,
      0
    ) / Math.max(totalWeight, 0.0001);

  const evidenceStrength = Math.min(
    1,
    totalWeight / growthLearningConfig.evidenceWeightForFullStrength
  );

  const matureEvidenceCount =
    weightedMatches.filter(
      (item) =>
        item.performanceSource === "7d" ||
        item.performanceSource === "72h"
    ).length;

  const learningConfidence =
    totalWeight >= growthLearningConfig.highConfidenceWeight &&
    weightedMatches.length >=
      growthLearningConfig.confidenceEvidence.minimumMatchesForHigh &&
    matureEvidenceCount >=
      growthLearningConfig.confidenceEvidence.minimumMatureMatchesForHigh
      ? ("high" as const)
      : totalWeight >= growthLearningConfig.mediumConfidenceWeight &&
          weightedMatches.length >=
            growthLearningConfig.confidenceEvidence.minimumMatchesForMedium
        ? ("medium" as const)
        : ("low" as const);

  const dynamicAdjustmentCap =
    growthLearningConfig.adjustmentCaps[
      learningConfidence
    ];

  const rawAdjustment =
    (weightedPerformanceRatio - 1) *
    dynamicAdjustmentCap *
    evidenceStrength;

  const adjustment = Math.round(
    Math.max(
      -dynamicAdjustmentCap,
      Math.min(
        dynamicAdjustmentCap,
        rawAdjustment
      )
    )
  );

  const bestMatch = [...weightedMatches].sort(
    (a, b) =>
      b.weight - a.weight ||
      b.similarity - a.similarity
  )[0];

  return {
    adjustment,
    matchedLearnings: matches.length,
    learnedPerformanceRatio: Number(
      weightedPerformanceRatio.toFixed(2)
    ),
    bestMatchTitle: bestMatch?.title ?? null,
    bestMatchSimilarity: bestMatch
      ? Math.round(bestMatch.similarity * 100)
      : null,
    bestMatchPerformanceRatio:
      bestMatch?.performanceRatio ?? null,
    bestMatchPerformanceSource:
      bestMatch?.performanceSource ?? null,
    learningConfidence,
  };
}

type GrowthRecommendation = {
  video: TrendVideo;
  baseOpportunityScore: number;
  learningAdjustment: number;
  opportunityScore: number;
  channelFit: number;
  momentumScore: number;
  opportunitySignalScore: number;
  saturationScore: number;
  globalReachScore: number;
  matchedLearnings: number;
  learnedPerformanceRatio: number | null;
  bestMatchTitle: string | null;
  bestMatchSimilarity: number | null;
  bestMatchPerformanceRatio: number | null;
  bestMatchPerformanceSource:
    | "7d"
    | "72h"
    | "24h"
    | "late-recovery"
    | "age-normalized"
    | null;
  learningConfidence:
    | "none"
    | "low"
    | "medium"
    | "high";
};

function calculateGrowthOpportunityScore(
  trend: TrendVideo,
  channelVideos: Array<{ title?: string }>
): GrowthRecommendation {
  const channelFit =
    calculateGrowthChannelFit(
      trend,
      channelVideos
    );

  const momentumScore =
    trend.momentum === "Very high"
      ? 100
      : trend.momentum === "High"
        ? 80
        : trend.momentum === "Medium"
          ? 55
          : 25;

  const opportunitySignalScore =
    trend.opportunity === "Exceptional"
      ? 100
      : trend.opportunity === "Strong"
        ? 80
        : trend.opportunity === "Moderate"
          ? 55
          : 25;

  // saturationScore is topic density:
  // 0 = low saturation, 100 = highly saturated.
  // Invert it because lower competition is better for growth.
  const saturationScore = Math.max(
    0,
    Math.min(
      100,
      100 - (trend.saturationScore ?? 0)
    )
  );

  const globalReachScore =
    Math.round(
      Math.max(
        0,
        Math.min(
          1,
          trend.globalReachScore ?? 0
        )
      ) * 100
    );

  const opportunityScore =
    trend.trendScore * 0.45 +
    channelFit * 0.30 +
    saturationScore * 0.15 +
    globalReachScore * 0.10;

  const baseOpportunityScore =
    Math.round(opportunityScore);

  return {
    video: trend,
    baseOpportunityScore,
    learningAdjustment: 0,
    opportunityScore: baseOpportunityScore,
    channelFit,
    momentumScore,
    opportunitySignalScore,
    saturationScore,
    globalReachScore,
    matchedLearnings: 0,
    learnedPerformanceRatio: null,
    bestMatchTitle: null,
    bestMatchSimilarity: null,
    bestMatchPerformanceRatio: null,
    bestMatchPerformanceSource: null,
    learningConfidence: "none",
  };
}






const youtubeRegions = [
  { code: "IN", name: "India" },
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "CA", name: "Canada" },
  { code: "AU", name: "Australia" },
  { code: "DE", name: "Germany" },
  { code: "FR", name: "France" },
  { code: "JP", name: "Japan" },
  { code: "KR", name: "South Korea" },
  { code: "BR", name: "Brazil" },
  { code: "MX", name: "Mexico" },
  { code: "ID", name: "Indonesia" },
  { code: "PH", name: "Philippines" },
  { code: "VN", name: "Vietnam" },
  { code: "TH", name: "Thailand" },
  { code: "SG", name: "Singapore" },
  { code: "AE", name: "United Arab Emirates" },
  { code: "SA", name: "Saudi Arabia" },
] as const;

type SavedLearningVideo = {
  id: string;
  project_id: string;

  published_video_id: string;
  published_video_url: string | null;
  youtube_title: string | null;
  youtube_channel_id: string | null;

  published_at: string | null;

  learning_status:
    | "pending"
    | "published"
    | "measuring"
    | "learned";

  actual_views: number | null;
  actual_performance_ratio: number | null;
  learning_summary: string | null;
  measurement_age_hours: number | null;
  measured_at: string | null;

  views_24h: number | null;
  views_72h: number | null;
  views_7d: number | null;

  ratio_24h: number | null;
  ratio_72h: number | null;
  ratio_7d: number | null;

  measured_24h_at: string | null;
  measured_72h_at: string | null;
  measured_7d_at: string | null;

  recovery_views: number | null;
  recovery_age_hours: number | null;
  recovery_ratio: number | null;
  recovery_target: "24h" | "72h" | "7d" | null;
  recovered_at: string | null;

  linked_at: string;
};

type SavedYoutubeProject = {
  id: string;

  source_type: "growth" | "trends" | "reference" | "manual" | null;
  source_video_id: string;
  source_video_title: string;
  source_channel_title: string;
  trend_score: number;
  momentum: TrendVideo["momentum"];
  freshness: TrendVideo["freshness"];
  opportunity: TrendVideo["opportunity"];
  saturation: TrendVideo["saturation"] | null;
  cluster_keywords: string[] | null;

  predicted_opportunity_score: number | null;
  predicted_channel_fit: number | null;
  published_video_id: string | null;
  actual_views: number | null;
  actual_performance_ratio: number | null;
  learning_status:
    | "pending"
    | "published"
    | "measuring"
    | "learned"
    | null;
  learning_summary: string | null;
  measured_at: string | null;

  published_at: string | null;
  measurement_age_hours: number | null;

  views_24h: number | null;
  views_72h: number | null;
  views_7d: number | null;

  ratio_24h: number | null;
  ratio_72h: number | null;
  ratio_7d: number | null;

  measured_24h_at: string | null;
  measured_72h_at: string | null;
  measured_7d_at: string | null;

  recovery_views: number | null;
  recovery_age_hours: number | null;
  recovery_ratio: number | null;
  recovery_target: "24h" | "72h" | "7d" | null;
  recovered_at: string | null;
  recommended_angle: string;
  why_this_angle: string;
  titles: string[];
  hooks: string[];
  video_angles: {
    name: string;
    concept: string;
    differentiation: string;
  }[];
  outline: {
    section: string;
    purpose: string;
  }[];
  status: string;
  target_video_minutes: number | null;
  generated_script: GeneratedScript | null;
  scene_plan: Record<string, unknown> | null;
  voice_settings: {
    voice?: string;
    rate?: number;
    pitch?: number;
  } | null;
  voiceover_job_id: string | null;
  voiceover_result: Record<string, unknown> | null;
  render_result: RenderResult | null;
  updated_at: string;
};

type StudioSourceStatusProject = {
  id: string;
  source_type:
    | "growth"
    | "trends"
    | "reference"
    | "manual"
    | null;
  source_video_id: string;
  source_video_title:
    | string
    | null;
  published_video_id:
    | string
    | null;
  render_result:
    | {
        publishedVideoId?: string;
      }
    | null;
  updated_at?: string | null;
};

import YouTubeChannelMenu from "@/components/YouTubeChannelMenu";

const EXTENDED_AI_PROVIDERS = [
  {
    id: "openrouter",
    label: "OpenRouter",
    description:
      "Access multiple AI model families through one personal key with provider-level routing.",
    keyUrl:
      "https://openrouter.ai/settings/keys",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    description:
      "Use Claude models as an optional fallback for scripts, metadata and channel insights.",
    keyUrl:
      "https://console.anthropic.com/settings/keys",
  },
  {
    id: "mistral",
    label: "Mistral",
    description:
      "Use Mistral models for fast structured writing, scripts and metadata fallback.",
    keyUrl:
      "https://console.mistral.ai/api-keys",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    description:
      "Use DeepSeek models as a cost-conscious reasoning and text-generation fallback.",
    keyUrl:
      "https://platform.deepseek.com/api_keys",
  },
  {
    id: "together",
    label: "Together AI",
    description:
      "Connect open-source text models now, with image and video capabilities available for future workflows.",
    keyUrl:
      "https://api.together.ai/settings/api-keys",
  },
  {
    id: "xai",
    label: "xAI",
    description:
      "Connect Grok for optional text generation and future image, video and voice workflows.",
    keyUrl:
      "https://console.x.ai",
  },
  {
    id: "fireworks",
    label: "Fireworks AI",
    description:
      "Use fast open-model inference with structured output support for Brahma text automation.",
    keyUrl:
      "https://app.fireworks.ai/settings/users/api-keys",
  },
  {
    id: "stability",
    label: "Stability AI",
    description:
      "Connect Stability AI for optional thumbnail and image-generation workflows.",
    keyUrl:
      "https://platform.stability.ai/account/keys",
  },
  {
    id: "replicate",
    label: "Replicate",
    description:
      "Use hosted image and video generation models through your personal Replicate account.",
    keyUrl:
      "https://replicate.com/account/api-tokens",
  },
  {
    id: "pixabay",
    label: "Pixabay",
    description:
      "Use Pixabay as an optional stock-image and stock-video visual fallback.",
    keyUrl:
      "https://pixabay.com/api/docs/",
  },
] as const;

type ExtendedAiProviderId =
  (typeof EXTENDED_AI_PROVIDERS)[number]["id"];

type ExtendedAiProviderState = {
  data: unknown;
  loading: boolean;
  saving: boolean;
  removing: boolean;
  error: string;
};


export default function Home() {
  const router = useRouter();
  const supabase = createClient();
  const [browserScopeReady, setBrowserScopeReady] = useState(false);
  const [dashboardLoadTimedOut, setDashboardLoadTimedOut] = useState(false);

  // brahma-workspace-preferences-integration
  const [activeTab, setActiveTab] = useState("overview");
  // Video Explorer stays mounted after its first visit so playback
  // continues as a miniplayer while moving around Brahma.
  const [explorerMounted, setExplorerMounted] = useState(false);
  useEffect(() => {
    if (activeTab === "comments") setExplorerMounted(true);
  }, [activeTab]);
  const tabStackRef = useRef<string[]>([]);
  const lastTabRef = useRef("overview");
  const suppressTabHistoryRef = useRef(false);
  useEffect(() => {
    if (suppressTabHistoryRef.current) {
      suppressTabHistoryRef.current = false;
    } else if (lastTabRef.current !== activeTab) {
      tabStackRef.current.push(lastTabRef.current);
      if (tabStackRef.current.length > 20) tabStackRef.current.shift();
    }
    lastTabRef.current = activeTab;
  }, [activeTab]);
  useEffect(() => {
    if (browserScopeReady) return;
    const timer = window.setTimeout(() => setDashboardLoadTimedOut(true), 10000);
    return () => window.clearTimeout(timer);
  }, [browserScopeReady]);
  const [workspacePreferences, setWorkspacePreferences] =
    useState<WorkspacePreferences | null>(null);

  useEffect(() => {
    if (!browserScopeReady) return;

    let cancelled = false;

    async function loadWorkspacePreferences() {
      let preferences = readCachedWorkspacePreferences();

      try {
        const response = await fetch("/api/workspace/settings", {
          cache: "no-store",
        });
        const data = await response.json();

        if (response.ok) {
          preferences = normalizeWorkspacePreferences(data.settings);
          cacheWorkspacePreferences(preferences);
        }
      } catch {
        // Cached preferences keep navigation usable when the network is offline.
      }

      if (cancelled) return;

      const params = new URLSearchParams(window.location.search);
      const navigation = window.performance?.getEntriesByType?.(
        "navigation"
      )[0] as PerformanceNavigationTiming | undefined;
      const openingTab = resolveOpeningTab({
        preferences,
        requestedTab: params.get("tab"),
        rememberedTab: window.sessionStorage.getItem(
          WORKSPACE_LAST_TAB_KEY
        ),
        navigationType: navigation?.type ?? null,
        returningFromProvider:
          params.get("channel_switched") === "1" ||
          params.has("youtube_error"),
      });

      setWorkspacePreferences(preferences);
      applyWorkspaceAppearance(preferences);
      setActiveTab(openingTab);
    }

    void loadWorkspacePreferences();

    return () => {
      cancelled = true;
    };
  }, [browserScopeReady]);

  useEffect(() => {
    if (!workspacePreferences || !browserScopeReady) return;

    if (workspacePreferences.rememberLastTab) {
      window.sessionStorage.setItem(WORKSPACE_LAST_TAB_KEY, activeTab);
    } else {
      window.sessionStorage.removeItem(WORKSPACE_LAST_TAB_KEY);
    }
  }, [activeTab, workspacePreferences, browserScopeReady]);
  const [activeTabHydrated, setActiveTabHydrated] = useState(false);
  const tabScrollReady = useRef(false);
  useEffect(() => {
    if (!tabScrollReady.current) {
      tabScrollReady.current = true;
      return;
    }
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [activeTab]);

  const [growthView, setGrowthView] = useState<
    "overview" | "performance" | "learning" | "opportunities"
  >("overview");

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showMobileMore, setShowMobileMore] = useState(false);

  const [profileName, setProfileName] = useState("");
  const [profileUsername, setProfileUsername] = useState("");
  const [profileAvatarUrl, setProfileAvatarUrl] = useState("");
  const [, setGreeting] = useState("Good evening");
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedAccount[]>([]);
  const [, setActiveYouTubeChannel] =
    useState<ConnectedYouTubeChannel | null>(null);

  const [groqProvider, setGroqProvider] = useState<AiProviderState>(null);
  const [, setGroqProviderLoading] = useState(false);
  const [, setGroqProviderError] = useState("");
  const [providerGateChecked, setProviderGateChecked] = useState(false);
  const [providerCoverageOk, setProviderCoverageOk] =
    useState<boolean | null>(null);
  const [providerGateNotice, setProviderGateNotice] = useState("");
  const [lockedTab, setLockedTab] = useState<string | null>(null);
  const goBackTab = useCallback(() => {
    const target = tabStackRef.current.pop() || "overview";
    suppressTabHistoryRef.current = true;
    setShowMobileMore(false);
    setLockedTab(null);
    setActiveTab(target);
    window.scrollTo({ top: 0 });
  }, []);
  const [youtubeConnectionNotice, setYoutubeConnectionNotice] =
    useState("");
    const [pollinationsProvider, setPollinationsProvider] =
    useState<AiProviderState>(null);

  const [
    ,
    setPollinationsProviderLoading,
  ] = useState(false);


  const [
    ,
    setPollinationsProviderError,
  ] = useState("");

  const [pexelsProvider, setPexelsProvider] =
    useState<AiProviderState>(null);

  const [
    ,
    setPexelsProviderLoading,
  ] = useState(false);





  const [
    ,
    setPexelsProviderError,
  ] = useState("");

  const [
    ,
    setElevenLabsProvider,
  ] = useState<AiProviderState>(null);

  const [
    ,
    setElevenLabsProviderLoading,
  ] = useState(false);





  const [
    ,
    setElevenLabsProviderError,
  ] = useState("");

  const [, setGeminiProvider] =
    useState<AiProviderState>(null);
  const [
    ,
    setGeminiProviderLoading,
  ] = useState(false);
  const [
    ,
    setGeminiProviderError,
  ] = useState("");

  const [, setOpenAiProvider] =
    useState<AiProviderState>(null);
  const [
    ,
    setOpenAiProviderLoading,
  ] = useState(false);
  const [
    ,
    setOpenAiProviderError,
  ] = useState("");

  const [
    ,
    setExtendedAiProviderStates,
  ] = useState<
    Record<
      ExtendedAiProviderId,
      ExtendedAiProviderState
    >
  >(() =>
    Object.fromEntries(
      EXTENDED_AI_PROVIDERS.map(
        (provider) => [
          provider.id,
          {
            data: null,
            loading: false,
            saving: false,
            removing: false,
            error: "",
          },
        ]
      )
    ) as Record<
      ExtendedAiProviderId,
      ExtendedAiProviderState
    >
  );



  // Unlock when each required capability (text, image, footage)
  // has a connected + enabled provider — the mandatory three, or
  // a connected alternative when one of them is switched off.
  const requiredProvidersConnected = Boolean(
    providerGateChecked &&
      (providerCoverageOk ??
        (groqProvider?.connected &&
          pollinationsProvider?.connected &&
          pexelsProvider?.connected))
  );

  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [trendScope, setTrendScope] = useState<"foryou" | "global" | "region">("foryou");
  const [trendDiscoveryMode, setTrendDiscoveryMode] = useState<
    "popular" | "niche"
  >("popular");
  const [trendRegion, setTrendRegion] = useState("IN");
  const [trendCategory, setTrendCategory] = useState("0");
  const [trendQuery, setTrendQuery] = useState("artificial intelligence");
  const [trendDays, setTrendDays] = useState("7");
  const [youtubeCategories, setYoutubeCategories] = useState<
    {
      id: string;
      title: string;
      trendAvailable: boolean;
    }[]
  >([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);

  const [trendVideos, setTrendVideos] = useState<TrendVideo[]>([]);

  const [youtubeVideosData, setYoutubeVideosData] =
    useState<YouTubeVideosResponse | null>(null);
  const [youtubeVideosLoading, setYoutubeVideosLoading] = useState(false);
  const [youtubeVideosError, setYoutubeVideosError] = useState("");
  const [
    youtubeVideosReconnectRequired,
    setYoutubeVideosReconnectRequired,
  ] = useState(false);
  const [youtubeVideosNeverConnected, setYoutubeVideosNeverConnected] = useState(false);

  const [youtubeVideoSearch, setYoutubeVideoSearch] =
    useState("");

  const [youtubeVisibilityFilter, setYoutubeVisibilityFilter] =
    useState<"all" | "public" | "private" | "unlisted">("all");

  const [youtubeContentFilter, setYoutubeContentFilter] =
    useState<"all" | "shorts" | "videos" | "live">("all");

  const [youtubeVideoSort, setYoutubeVideoSort] =
    useState<
      "newest" |
      "oldest" |
      "views" |
      "likes" |
      "comments" |
      "engagement"
    >("newest");

  const [youtubeVideosLoadingMore, setYoutubeVideosLoadingMore] =
    useState(false);

  const [youtubeVideosRefreshKey, setYoutubeVideosRefreshKey] =
    useState(0);

  // Refresh only the active YouTube workspace. This keeps live counters
  // current without running hidden-tab requests or filling the database.
  const [youtubeLiveRefreshKey, setYoutubeLiveRefreshKey] =
    useState(0);

  useEffect(() => {
    const liveTabs = new Set([
      "videos",
      "trends",
      "growth",
    ]);

    if (!liveTabs.has(activeTab)) {
      return;
    }

    const refreshVisibleWorkspace = () => {
      if (document.visibilityState === "visible") {
        setYoutubeLiveRefreshKey((current) => current + 1);
      }
    };

    // Videos contain lightweight live counters. Trend and Growth refresh
    // less often because those endpoints aggregate substantially more data.
    const intervalMs =
      activeTab === "videos"
        ? 60_000
        : 5 * 60_000;

    const timer = window.setInterval(
      refreshVisibleWorkspace,
      intervalMs
    );

    document.addEventListener(
      "visibilitychange",
      refreshVisibleWorkspace
    );

    return () => {
      window.clearInterval(timer);
      document.removeEventListener(
        "visibilitychange",
        refreshVisibleWorkspace
      );
    };
  }, [activeTab]);

  const [
    selectedYouTubeAnalyticsVideo,
    setSelectedYouTubeAnalyticsVideo,
  ] = useState<YouTubeUploadedVideo | null>(null);

  const [
    youtubeVideoAnalytics,
    setYoutubeVideoAnalytics,
  ] = useState<YouTubeVideoAnalyticsResponse | null>(null);

  const [
    youtubeVideoAnalyticsLoading,
    setYoutubeVideoAnalyticsLoading,
  ] = useState(false);

  const [
    youtubeVideoAnalyticsError,
    setYoutubeVideoAnalyticsError,
  ] = useState("");

  const [
    youtubeVideoAnalyticsReconnectRequired,
    setYoutubeVideoAnalyticsReconnectRequired,
  ] = useState(false);
  const [youtubeVideoAnalyticsNeverConnected, setYoutubeVideoAnalyticsNeverConnected] = useState(false);

  const [
    youtubeVideoAnalyticsRange,
    setYoutubeVideoAnalyticsRange,
  ] = useState<YouTubeAnalyticsRange>("28d");

  const [
    youtubeVideoAnalyticsChartMetric,
    setYoutubeVideoAnalyticsChartMetric,
  ] = useState<YouTubeAnalyticsChartMetric>("views");

  const [
    youtubeVideoAnalyticsTab,
    setYoutubeVideoAnalyticsTab,
  ] = useState<YouTubeAnalyticsTab>("overview");

  const [
    youtubeVideoReach,
    setYoutubeVideoReach,
  ] = useState<YouTubeVideoReachResponse | null>(null);

  const [
    youtubeVideoReachLoading,
    setYoutubeVideoReachLoading,
  ] = useState(false);

  const [
    youtubeVideoReachError,
    setYoutubeVideoReachError,
  ] = useState("");

  const [
    youtubeVideoAudience,
    setYoutubeVideoAudience,
  ] = useState<YouTubeVideoAudienceResponse | null>(null);

  const [
    youtubeVideoAudienceLoading,
    setYoutubeVideoAudienceLoading,
  ] = useState(false);

  const [
    youtubeVideoAudienceError,
    setYoutubeVideoAudienceError,
  ] = useState("");

  const [
    youtubeVideoAIInsights,
    setYoutubeVideoAIInsights,
  ] = useState<YouTubeAIInsightsResponse | null>(null);

  const [
    youtubeVideoAIInsightsLoading,
    setYoutubeVideoAIInsightsLoading,
  ] = useState(false);

  const [
    youtubeVideoAIInsightsError,
    setYoutubeVideoAIInsightsError,
  ] = useState("");

  const [youtubeGrowthData, setYoutubeGrowthData] =
    useState<YoutubeGrowthData | null>(null);

  const [youtubeGrowthLoading, setYoutubeGrowthLoading] =
    useState(false);

  const [youtubeGrowthError, setYoutubeGrowthError] =
    useState("");

  const [youtubeGrowthReconnectRequired, setYoutubeGrowthReconnectRequired] =
    useState(false);
  const [youtubeGrowthNeverConnected, setYoutubeGrowthNeverConnected] = useState(false);

  const [youtubeGrowthTrends, setYoutubeGrowthTrends] =
    useState<TrendVideo[]>([]);

  const [youtubeGrowthTrendsLoading, setYoutubeGrowthTrendsLoading] =
    useState(false);

  const [youtubeGrowthTrendsError, setYoutubeGrowthTrendsError] =
    useState("");

  const [growthAiGeneratingId, setGrowthAiGeneratingId] =
    useState<string | null>(null);

  const [growthAiError, setGrowthAiError] =
    useState("");

  const [growthAiStrategy, setGrowthAiStrategy] =
    useState<AiStrategy | null>(null);

  const [growthAiStrategyVideoId, setGrowthAiStrategyVideoId] =
    useState<string | null>(null);

  const [
    growthAiProjectCreatingId,
    setGrowthAiProjectCreatingId,
  ] = useState<string | null>(null);

  const [growthRecommendationPage, setGrowthRecommendationPage] =
    useState(0);

  const [growthRecommendationJump, setGrowthRecommendationJump] =
    useState("");

  const [
    growthLearningHealthDetail,
    setGrowthLearningHealthDetail,
  ] = useState<
    "waiting" | "due" | "missed" | "recovered" | null
  >(null);


  const [manualMarketFitVideoId, setManualMarketFitVideoId] =
    useState<string | null>(null);

  const [trendRegionCount, setTrendRegionCount] = useState(0);
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState("");

  const [
    trendReconnectRequired,
    setTrendReconnectRequired,
  ] = useState(false);
  const [trendNeverConnected, setTrendNeverConnected] = useState(false);

  useEffect(() => {
    if (activeTab !== "growth") {
      return;
    }

    const controller = new AbortController();

    async function loadGrowthTrends() {
      setYoutubeGrowthTrendsLoading(true);
      setYoutubeGrowthTrendsError("");

      try {
        const params = new URLSearchParams({
          scope: "global",
          category: "0",
        });

        const response = await fetch(
          `/api/youtube/trends?${params.toString()}`,
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data?.error ??
              "Failed to load growth trend intelligence."
          );
        }

        setYoutubeGrowthTrends(
          Array.isArray(data?.videos)
            ? data.videos
            : []
        );
      } catch (loadError) {
        if (
          loadError instanceof DOMException &&
          loadError.name === "AbortError"
        ) {
          return;
        }

        setYoutubeGrowthTrends([]);

        setYoutubeGrowthTrendsError(
          loadError instanceof Error
            ? loadError.message
            : "Failed to load growth trend intelligence."
        );
      } finally {
        if (!controller.signal.aborted) {
          setYoutubeGrowthTrendsLoading(false);
        }
      }
    }

    loadGrowthTrends();

    async function loadYouTubeGrowth() {
      setYoutubeGrowthLoading(true);
      setYoutubeGrowthError("");
      setYoutubeGrowthReconnectRequired(false);
      setYoutubeGrowthNeverConnected(false);

      try {
        const response = await fetch(
          "/api/youtube/growth",
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );

        const data = await response.json();

        if (!response.ok) {
          setYoutubeGrowthReconnectRequired(
            Boolean(data?.reconnectRequired)
          );
          setYoutubeGrowthNeverConnected(Boolean(data?.neverConnected));

          throw new Error(
            data?.error ??
              "Failed to load YouTube growth intelligence."
          );
        }

        setYoutubeGrowthData(data);
      } catch (loadError) {
        if (
          loadError instanceof DOMException &&
          loadError.name === "AbortError"
        ) {
          return;
        }

        setYoutubeGrowthData(null);

        setYoutubeGrowthError(
          loadError instanceof Error
            ? loadError.message
            : "Failed to load YouTube growth intelligence."
        );
      } finally {
        if (!controller.signal.aborted) {
          setYoutubeGrowthLoading(false);
        }
      }
    }

    loadYouTubeGrowth();

    return () => controller.abort();
  }, [activeTab, youtubeLiveRefreshKey]);

  useEffect(() => {
    if (activeTab !== "videos") {
      return;
    }

    const controller = new AbortController();

    async function loadYouTubeVideos() {
      setYoutubeVideosLoading(true);
      setYoutubeVideosError("");
      setYoutubeVideosReconnectRequired(false);
    setYoutubeVideosNeverConnected(false);

      try {
        const response = await fetch(
          "/api/youtube/videos?pageSize=25",
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );

        const data = await response.json();

        if (!response.ok) {
          setYoutubeVideosReconnectRequired(
            Boolean(data?.reconnectRequired)
          );
          setYoutubeVideosNeverConnected(Boolean(data?.neverConnected));

          throw new Error(
            data?.error ??
              "Failed to load YouTube videos."
          );
        }

        setYoutubeVideosData(
          data as YouTubeVideosResponse
        );
      } catch (loadError) {
        if (
          loadError instanceof DOMException &&
          loadError.name === "AbortError"
        ) {
          return;
        }

        setYoutubeVideosData(null);

        setYoutubeVideosError(
          loadError instanceof Error
            ? loadError.message
            : "Failed to load YouTube videos."
        );
      } finally {
        if (!controller.signal.aborted) {
          setYoutubeVideosLoading(false);
        }
      }
    }

    loadYouTubeVideos();

    return () => controller.abort();
  }, [
    activeTab,
    youtubeVideosRefreshKey,
    youtubeLiveRefreshKey,
  ]);

  async function loadYouTubeVideoAnalytics(
    video: YouTubeUploadedVideo,
    range: YouTubeAnalyticsRange = youtubeVideoAnalyticsRange
  ) {
    setSelectedYouTubeAnalyticsVideo(video);
    setYoutubeVideoAnalytics(null);
    setYoutubeVideoAnalyticsError("");
    setYoutubeVideoAIInsights(null);
    setYoutubeVideoAIInsightsError("");
    setYoutubeVideoAnalyticsReconnectRequired(false);
    setYoutubeVideoAnalyticsNeverConnected(false);
    setYoutubeVideoAnalyticsLoading(true);
    setYoutubeVideoAnalyticsRange(range);

    try {
      const response = await fetch(
        `/api/youtube/videos/${encodeURIComponent(
          video.id
        )}/analytics?range=${encodeURIComponent(range)}`,
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        setYoutubeVideoAnalyticsReconnectRequired(
          Boolean(data?.reconnectRequired)
        );
        setYoutubeVideoAnalyticsNeverConnected(Boolean(data?.neverConnected));

        throw new Error(
          data?.error ??
            "Failed to load video analytics."
        );
      }

      setYoutubeVideoAnalytics(
        data as YouTubeVideoAnalyticsResponse
      );
    } catch (analyticsError) {
      setYoutubeVideoAnalyticsError(
        analyticsError instanceof Error
          ? analyticsError.message
          : "Failed to load video analytics."
      );
    } finally {
      setYoutubeVideoAnalyticsLoading(false);
    }
  }

  async function loadYouTubeVideoReach(
    video: YouTubeUploadedVideo,
    range: YouTubeAnalyticsRange = youtubeVideoAnalyticsRange
  ) {
    setYoutubeVideoReachLoading(true);
    setYoutubeVideoReachError("");

    try {
      const response = await fetch(
        `/api/youtube/videos/${encodeURIComponent(
          video.id
        )}/reach?range=${encodeURIComponent(range)}`,
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to load YouTube Reach analytics."
        );
      }

      setYoutubeVideoReach(
        data as YouTubeVideoReachResponse
      );
    } catch (reachError) {
      setYoutubeVideoReach(null);

      setYoutubeVideoReachError(
        reachError instanceof Error
          ? reachError.message
          : "Failed to load YouTube Reach analytics."
      );
    } finally {
      setYoutubeVideoReachLoading(false);
    }
  }

  async function loadYouTubeVideoAudience(
    video: YouTubeUploadedVideo,
    range: YouTubeAnalyticsRange = youtubeVideoAnalyticsRange
  ) {
    setYoutubeVideoAudienceLoading(true);
    setYoutubeVideoAudienceError("");

    try {
      const response = await fetch(
        `/api/youtube/videos/${encodeURIComponent(
          video.id
        )}/audience?range=${encodeURIComponent(range)}`,
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to load YouTube Audience analytics."
        );
      }

      setYoutubeVideoAudience(
        data as YouTubeVideoAudienceResponse
      );
    } catch (audienceError) {
      setYoutubeVideoAudience(null);

      setYoutubeVideoAudienceError(
        audienceError instanceof Error
          ? audienceError.message
          : "Failed to load YouTube Audience analytics."
      );
    } finally {
      setYoutubeVideoAudienceLoading(false);
    }
  }

  async function generateYouTubeVideoAIInsights() {
    if (
      !selectedYouTubeAnalyticsVideo ||
      !youtubeVideoAnalytics ||
      youtubeVideoAIInsightsLoading
    ) {
      return;
    }

    setYoutubeVideoAIInsightsLoading(true);
    setYoutubeVideoAIInsightsError("");

    try {
      const response = await fetch(
        "/api/youtube/videos/ai-insights",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            video: {
              id: selectedYouTubeAnalyticsVideo.id,
              title: selectedYouTubeAnalyticsVideo.title,
            },

            range: youtubeVideoAnalytics.range,

            analytics: youtubeVideoAnalytics.analytics,

            comparison: youtubeVideoAnalytics.comparison,

            reach: youtubeVideoReach
              ? {
                  trafficSources:
                    youtubeVideoReach.trafficSources,
                  geography:
                    youtubeVideoReach.geography,
                  devices:
                    youtubeVideoReach.devices,
                }
              : null,

            audience: youtubeVideoAudience
              ? {
                  demographics:
                    youtubeVideoAudience.demographics,
                  subscriptionStatus:
                    youtubeVideoAudience.subscriptionStatus,
                  availability:
                    youtubeVideoAudience.availability,
                }
              : null,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to generate AI insights."
        );
      }

      setYoutubeVideoAIInsights(
        data as YouTubeAIInsightsResponse
      );
    } catch (insightError) {
      setYoutubeVideoAIInsights(null);

      setYoutubeVideoAIInsightsError(
        insightError instanceof Error
          ? insightError.message
          : "Failed to generate AI insights."
      );
    } finally {
      setYoutubeVideoAIInsightsLoading(false);
    }
  }

  function changeYouTubeVideoAnalyticsRange(
    range: YouTubeAnalyticsRange
  ) {
    if (
      !selectedYouTubeAnalyticsVideo ||
      youtubeVideoAnalyticsLoading
    ) {
      return;
    }

    void loadYouTubeVideoAnalytics(
      selectedYouTubeAnalyticsVideo,
      range
    );

    if (youtubeVideoAnalyticsTab === "reach") {
      void loadYouTubeVideoReach(
        selectedYouTubeAnalyticsVideo,
        range
      );
    }

    if (youtubeVideoAnalyticsTab === "audience") {
      void loadYouTubeVideoAudience(
        selectedYouTubeAnalyticsVideo,
        range
      );
    }
  }

  function closeYouTubeVideoAnalytics() {
    setSelectedYouTubeAnalyticsVideo(null);
    setYoutubeVideoAnalytics(null);
    setYoutubeVideoAnalyticsError("");
    setYoutubeVideoAnalyticsReconnectRequired(false);
    setYoutubeVideoAnalyticsNeverConnected(false);
    setYoutubeVideoAnalyticsRange("28d");
    setYoutubeVideoAnalyticsChartMetric("views");
    setYoutubeVideoAnalyticsTab("overview");
    setYoutubeVideoReach(null);
    setYoutubeVideoReachError("");
    setYoutubeVideoReachLoading(false);
    setYoutubeVideoAudience(null);
    setYoutubeVideoAudienceError("");
    setYoutubeVideoAudienceLoading(false);
    setYoutubeVideoAIInsights(null);
    setYoutubeVideoAIInsightsError("");
    setYoutubeVideoAIInsightsLoading(false);
  }

  async function loadMoreYouTubeVideos() {
    const nextPageToken =
      youtubeVideosData?.pagination
        ?.nextPageToken;

    if (
      !nextPageToken ||
      youtubeVideosLoadingMore
    ) {
      return;
    }

    setYoutubeVideosLoadingMore(true);
    setYoutubeVideosError("");

    try {
      const response = await fetch(
        `/api/youtube/videos?pageSize=25&pageToken=${encodeURIComponent(
          nextPageToken
        )}`,
        {
          cache: "no-store",
        }
      );

      const data =
        (await response.json()) as
          YouTubeVideosResponse & {
            error?: string;
            reconnectRequired?: boolean;
          };

      if (!response.ok) {
        setYoutubeVideosReconnectRequired(
          Boolean(
            data.reconnectRequired
          )
        );
        setYoutubeVideosNeverConnected(Boolean((data as { neverConnected?: boolean }).neverConnected));

        throw new Error(
          data.error ??
            "Failed to load more YouTube videos."
        );
      }

      setYoutubeVideosData(
        (current) => {
          if (!current) {
            return data;
          }

          const existingIds =
            new Set(
              current.videos.map(
                (video) => video.id
              )
            );

          const newVideos =
            data.videos.filter(
              (video) =>
                !existingIds.has(
                  video.id
                )
            );

          return {
            ...data,
            channel:
              current.channel,
            videos: [
              ...current.videos,
              ...newVideos,
            ],
            returnedVideos:
              current.videos.length +
              newVideos.length,
          };
        }
      );
    } catch (loadError) {
      setYoutubeVideosError(
        loadError instanceof Error
          ? loadError.message
          : "Failed to load more YouTube videos."
      );
    } finally {
      setYoutubeVideosLoadingMore(false);
    }
  }

  function refreshYouTubeVideos() {
    setYoutubeVideosData(null);
    setYoutubeVideosError("");
    setYoutubeVideosReconnectRequired(false);
    setYoutubeVideosNeverConnected(false);
    setYoutubeVideosRefreshKey(
      (current) => current + 1
    );
  }

  function parseYouTubeDurationSeconds(
    duration: string | null
  ) {
    if (!duration) {
      return 0;
    }

    const match = duration.match(
      /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/
    );

    if (!match) {
      return 0;
    }

    return (
      Number(match[1] ?? 0) * 3600 +
      Number(match[2] ?? 0) * 60 +
      Number(match[3] ?? 0)
    );
  }

  function formatYouTubeDuration(
    duration: string | null
  ) {
    const totalSeconds =
      parseYouTubeDurationSeconds(duration);

    if (!duration || totalSeconds === 0) {
      return duration === "PT0S"
        ? "0:00"
        : "—";
    }

    const hours =
      Math.floor(totalSeconds / 3600);

    const minutes =
      Math.floor(
        (totalSeconds % 3600) / 60
      );

    const seconds =
      totalSeconds % 60;

    if (hours > 0) {
      return `${hours}:${String(minutes).padStart(
        2,
        "0"
      )}:${String(seconds).padStart(2, "0")}`;
    }

    return `${minutes}:${String(seconds).padStart(
      2,
      "0"
    )}`;
  }

  function getYouTubeEngagementRate(
    video: YouTubeUploadedVideo
  ) {
    if (video.views <= 0) {
      return 0;
    }

    return (
      ((video.likes + video.comments) /
        video.views) *
      100
    );
  }

  const filteredYouTubeVideos =
    (youtubeVideosData?.videos ?? [])
      .filter((video) => {
        const query =
          youtubeVideoSearch
            .trim()
            .toLowerCase();

        if (
          query &&
          !video.title
            .toLowerCase()
            .includes(query) &&
          !video.description
            .toLowerCase()
            .includes(query) &&
          !video.tags.some((tag) =>
            tag
              .toLowerCase()
              .includes(query)
          )
        ) {
          return false;
        }

        if (
          youtubeVisibilityFilter !==
            "all" &&
          video.privacyStatus !==
            youtubeVisibilityFilter
        ) {
          return false;
        }

        if (
          youtubeContentFilter ===
          "live"
        ) {
          return (
            video.liveBroadcastContent ===
              "live" ||
            video.liveBroadcastContent ===
              "upcoming"
          );
        }

        const durationSeconds =
          parseYouTubeDurationSeconds(
            video.duration
          );

        if (
          youtubeContentFilter ===
          "shorts"
        ) {
          return (
            video.liveBroadcastContent !==
              "live" &&
            video.liveBroadcastContent !==
              "upcoming" &&
            durationSeconds > 0 &&
            durationSeconds <= 180
          );
        }

        if (
          youtubeContentFilter ===
          "videos"
        ) {
          return (
            video.liveBroadcastContent !==
              "live" &&
            video.liveBroadcastContent !==
              "upcoming" &&
            durationSeconds > 180
          );
        }

        return true;
      })
      .sort((a, b) => {
        switch (youtubeVideoSort) {
          case "oldest":
            return (
              new Date(
                a.publishedAt ?? 0
              ).getTime() -
              new Date(
                b.publishedAt ?? 0
              ).getTime()
            );

          case "views":
            return b.views - a.views;

          case "likes":
            return b.likes - a.likes;

          case "comments":
            return (
              b.comments -
              a.comments
            );

          case "engagement":
            return (
              getYouTubeEngagementRate(
                b
              ) -
              getYouTubeEngagementRate(
                a
              )
            );

          case "newest":
          default:
            return (
              new Date(
                b.publishedAt ?? 0
              ).getTime() -
              new Date(
                a.publishedAt ?? 0
              ).getTime()
            );
        }
      });

  const [selectedTrendVideo, setSelectedTrendVideo] =
    useState<TrendVideo | null>(null);

  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiGenerationError, setAiGenerationError] = useState("");

  const [trendStudioVideo, setTrendStudioVideo] =
    useState<TrendVideo | null>(null);

  const [trendStudioStrategy, setTrendStudioStrategy] =
    useState<AiStrategy | null>(null);

  const [
    trendStudioStrategyVideoId,
    setTrendStudioStrategyVideoId,
  ] = useState<string | null>(null);

  const [aiApprovalLoading, setAiApprovalLoading] = useState(false);
  const [aiApprovalError, setAiApprovalError] = useState("");
  const [savedYoutubeProjects, setSavedYoutubeProjects] =
    useState<SavedYoutubeProject[]>([]);

  const [
    studioSourceStatusProjects,
    setStudioSourceStatusProjects,
  ] = useState<
    StudioSourceStatusProject[]
  >([]);

  const [savedLearningVideos, setSavedLearningVideos] =
    useState<SavedLearningVideo[]>([]);

  const [growthMemoryError, setGrowthMemoryError] =
    useState("");

  const [growthMemoryProjectId, setGrowthMemoryProjectId] =
    useState("");

  const [growthMemoryNewVideoInput, setGrowthMemoryNewVideoInput] =
    useState("");

  const [growthMemoryAdding, setGrowthMemoryAdding] =
    useState(false);

  const [growthMemorySyncingId, setGrowthMemorySyncingId] =
    useState<string | null>(null);

  const [growthMemoryEditingId, setGrowthMemoryEditingId] =
    useState<string | null>(null);

  const [growthMemoryEditingInput, setGrowthMemoryEditingInput] =
    useState("");

  const [growthMemorySaving, setGrowthMemorySaving] =
    useState(false);

  const [growthMemoryDeletingId, setGrowthMemoryDeletingId] =
    useState<string | null>(null);

  const [
    learningMemoryExpanded,
    setLearningMemoryExpanded,
  ] = useState(false);

  const [
    learningMemorySearch,
    setLearningMemorySearch,
  ] = useState("");

  const [
    recentLearningExpanded,
    setRecentLearningExpanded,
  ] = useState(false);

  const [
    recentLearningSearch,
    setRecentLearningSearch,
  ] = useState("");

  const [aiStudioLibrarySource, setAiStudioLibrarySource] =
    useState<
      | "growth"
      | "trends"
      | "reference"
      | "manual"
      | "published"
    >("growth");

  const [aiStudioLibrarySearch, setAiStudioLibrarySearch] =
    useState("");

  const aiStudioLibraryProjects =
    savedYoutubeProjects.filter((project) => {
      const isPublished =
        Boolean(
          project.published_video_id ||
          project.render_result
            ?.publishedVideoId
        );

      const matchesLibrary =
        aiStudioLibrarySource ===
        "published"
          ? isPublished
          : !isPublished &&
            (
              project.source_type ??
              "trends"
            ) ===
              aiStudioLibrarySource;

      if (!matchesLibrary) {
        return false;
      }

      const query =
        aiStudioLibrarySearch.trim().toLowerCase();

      return (
        !query ||
        JSON.stringify(project)
          .toLowerCase()
          .includes(query)
      );
    });
  const [savedProjectsLoading, setSavedProjectsLoading] =
    useState(false);
  const [savedProjectsError, setSavedProjectsError] =
    useState("");
  const [deletingProjectId, setDeletingProjectId] =
    useState<string | null>(null);

  const [manualProjectCreating, setManualProjectCreating] =
    useState(false);

  const [
    myScriptMenuOpen,
    setMyScriptMenuOpen,
  ] = useState(false);

  const [
    youtubeReferenceUrl,
    setYoutubeReferenceUrl,
  ] = useState("");

  const [
    youtubeReferenceVideo,
    setYoutubeReferenceVideo,
  ] = useState<{
    id: string;
    title: string;
    channelTitle: string;
    thumbnail: string;
    publishedAt: string | null;
    views: number;
    likes: number;
    comments: number;
  } | null>(null);

  const [
    youtubeReferenceAnalyzing,
    setYoutubeReferenceAnalyzing,
  ] = useState(false);

  const [
    youtubeReferenceCreating,
    setYoutubeReferenceCreating,
  ] = useState(false);

  const [
    youtubeReferenceError,
    setYoutubeReferenceError,
  ] = useState("");
  const [manualProjectCreateError, setManualProjectCreateError] =
    useState("");


  // brahma-scroll-to-learning-memory
  useEffect(() => {
    if (
      activeTab !== "growth" ||
      window.location.hash !==
        "#learning-memory"
    ) {
      return;
    }

    /*
     * The Learning library only exists
     * when the Learning view is active.
     */
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    setGrowthView("learning");

    let attempts = 0;

    const scrollToLearningMemory = () => {
      attempts += 1;

      const input =
        document.querySelector<HTMLInputElement>(
          'input[placeholder="Paste YouTube video link or ID"]'
        );

      if (input) {
        const learningSection =
          input.closest(
            ".commentBox, section"
          ) ?? input;

        learningSection.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });

        window.clearInterval(timer);
        return;
      }

      if (attempts >= 30) {
        window.clearInterval(timer);
      }
    };

    const timer =
      window.setInterval(
        scrollToLearningMemory,
        150
      );

    scrollToLearningMemory();

    return () => {
      window.clearInterval(timer);
    };
  }, [
    activeTab,
    savedProjectsLoading,
  ]);

  useEffect(() => {
    let baseline = "";
    let stopped = false;
    async function checkVersion() {
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const d = await r.json();
        if (!baseline) { baseline = d.version ?? ""; return; }
        if (!stopped && d.version && d.version !== baseline) setUpdateAvailable(true);
      } catch {}
    }
    void checkVersion();
    const t = window.setInterval(checkVersion, 60000);
    const onVis = () => { if (document.visibilityState === "visible") void checkVersion(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { stopped = true; window.clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  useEffect(() => {
    if (
      activeTab !== "trends" ||
      trendScope !== "region" ||
      trendDiscoveryMode !== "popular"
    ) {
      return;
    }

    const controller = new AbortController();

    async function loadYoutubeCategories() {
      setCategoriesLoading(true);

      try {
        const response = await fetch(
          `/api/youtube/categories?region=${encodeURIComponent(
            trendRegion
          )}`,
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data?.error || "Failed to load YouTube categories"
          );
        }

        setYoutubeCategories(data.categories ?? []);

        const selectedCategoryStillAvailable =
          trendCategory === "0" ||
          (data.categories ?? []).some(
            (category: { id: string; trendAvailable?: boolean }) =>
              category.id === trendCategory &&
              (trendDiscoveryMode === "niche" ||
                category.trendAvailable)
          );

        if (!selectedCategoryStillAvailable) {
          setTrendCategory("0");
        }
      } catch (error) {
        if (
          error instanceof DOMException &&
          error.name === "AbortError"
        ) {
          return;
        }

        console.error(
          "Failed to load YouTube categories:",
          error
        );

        setYoutubeCategories([]);
      } finally {
        if (!controller.signal.aborted) {
          setCategoriesLoading(false);
        }
      }
    }

    loadYoutubeCategories();

    return () => controller.abort();
  }, [
    activeTab,
    trendScope,
    trendRegion,
    trendCategory,
    trendDiscoveryMode,
  ]);

  useEffect(() => {
    if (activeTab !== "trends") {
      return;
    }

    const controller = new AbortController();

    async function loadTrends() {
      setTrendLoading(true);
      setTrendError("");
      setTrendReconnectRequired(false);
      setTrendNeverConnected(false);

      try {
        const trendsUrl =
          trendScope === "foryou"
            ? `/api/youtube/trends?scope=foryou`
            : trendScope === "global"
            ? `/api/youtube/trends?scope=global&category=${encodeURIComponent(
                trendCategory
              )}`
            : `/api/youtube/trends?scope=region&region=${encodeURIComponent(
                trendRegion
              )}&category=${encodeURIComponent(trendCategory)}`;

        const response = await fetch(
          trendsUrl,
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );

        const data = await response.json();

        if (!response.ok) {
          setTrendReconnectRequired(
            Boolean(
              data?.reconnectRequired
            )
          );
          setTrendNeverConnected(Boolean(data?.neverConnected));

          throw new Error(
            data?.error ||
              "Failed to load YouTube trends"
          );
        }

        setTrendReconnectRequired(false);
        setTrendNeverConnected(false);

        setTrendVideos(
          data.videos ?? []
        );

        setTrendRegionCount(
          Array.isArray(data.regions)
            ? data.regions.length
            : 0
        );
      } catch (error) {
        if (
          error instanceof DOMException &&
          error.name === "AbortError"
        ) {
          return;
        }

        setTrendVideos([]);

        setTrendError(
          error instanceof Error
            ? error.message
            : "Failed to load YouTube trends"
        );
      } finally {
        if (!controller.signal.aborted) {
          setTrendLoading(false);
        }
      }
    }

    loadTrends();

    return () => controller.abort();
  }, [
    activeTab,
    trendScope,
    trendRegion,
    trendCategory,
    youtubeLiveRefreshKey,
  ]);

  useEffect(() => {
    function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
      return Promise.race([
        Promise.resolve(promise),
        new Promise<T>((_, reject) =>
          window.setTimeout(() => reject(new Error("Dashboard load timed out")), ms)
        ),
      ]);
    }

    async function loadDashboard() {
      let authenticatedUserId: string | null = null;

      try {
        const {
          data: { user },
        } = await withTimeout(supabase.auth.getUser(), 8000);

        if (!user) {
          router.replace("/login");
          return;
        }

        authenticatedUserId = user.id;

        const { data: profile } = await withTimeout(supabase
          .from("profiles")
          .select("full_name, username, age, avatar_url")
          .eq("id", user.id)
          .maybeSingle(), 6000);

        setProfileName(profile?.full_name ?? "");
        setProfileUsername(profile?.username ?? "");
        const storedAvatar =
          profile?.avatar_url ??
          (typeof user.user_metadata?.avatar_url === "string"
            ? user.user_metadata.avatar_url
            : typeof user.user_metadata?.picture === "string"
              ? user.user_metadata.picture
              : "");

        if (storedAvatar.startsWith("profile-avatars:")) {
          const objectPath = storedAvatar.slice("profile-avatars:".length);
          const { data: signedAvatar } = await withTimeout(supabase.storage
            .from("profile-avatars")
            .createSignedUrl(objectPath, 60 * 60 * 24 * 7), 5000);
          setProfileAvatarUrl(signedAvatar?.signedUrl ?? "");
        } else {
          setProfileAvatarUrl(storedAvatar);
        }

        const { data: accounts } = await withTimeout(supabase
          .from("connected_accounts")
          .select("platform, platform_username, connected_at")
          .eq("is_active", true)
          .eq("user_id", user.id), 6000);

        setConnectedAccounts(accounts ?? []);

        const channelsController = new AbortController();
        const channelsTimer = window.setTimeout(
          () => channelsController.abort(),
          8000
        );
        const channelsResponse = await fetch(
          "/api/youtube/channels",
          { cache: "no-store", signal: channelsController.signal }
        ).finally(() => window.clearTimeout(channelsTimer));
        const channelsData = await channelsResponse.json().catch(() => null);

        if (channelsResponse.ok) {
          const channels = Array.isArray(channelsData?.channels)
            ? (channelsData.channels as ConnectedYouTubeChannel[])
            : [];

          const activeChannel =
            channels.find((channel) => channel.is_active) ?? null;

          activateBrahmaBrowserScope(
            user.id,
            activeChannel?.platform_user_id
          );
          setActiveYouTubeChannel(activeChannel);
          setBrowserScopeReady(true);
        } else {
          activateBrahmaBrowserScope(user.id, null);
          setActiveYouTubeChannel(null);
          setBrowserScopeReady(true);
        }

        const hour = new Date().getHours();

        if (hour >= 5 && hour < 12) {
          setGreeting("Good morning");
        } else if (hour >= 12 && hour < 17) {
          setGreeting("Good afternoon");
        } else if (hour >= 17 && hour < 21) {
          setGreeting("Good evening");
        } else {
          setGreeting("Good night");
        }

      } catch (err) {
        console.error("Dashboard load error:", err);

        if (authenticatedUserId) {
          activateBrahmaBrowserScope(authenticatedUserId, null);
          setActiveYouTubeChannel(null);
          setBrowserScopeReady(true);
        } else {
          setDashboardLoadTimedOut(true);
        }
      }
    }

    loadDashboard();
  }, [router, supabase]);

  useEffect(() => {
    function syncProfile(event: Event) {
      const detail = (event as CustomEvent<{
        fullName?: string;
        username?: string;
        avatarUrl?: string;
      }>).detail;

      if (typeof detail?.fullName === "string") {
        setProfileName(detail.fullName);
      }
      if (typeof detail?.username === "string") {
        setProfileUsername(detail.username);
      }
      if (typeof detail?.avatarUrl === "string") {
        setProfileAvatarUrl(detail.avatarUrl);
      }
    }

    window.addEventListener("brahma-profile-updated", syncProfile);
    return () =>
      window.removeEventListener("brahma-profile-updated", syncProfile);
  }, []);

  // Re-check provider coverage after any connect / disconnect / on-off
  // change so the workspace unlocks immediately, without a page reload.
  async function refreshProviderGate() {
    try {
      const summaryResponse = await fetch(
        "/api/ai-providers/summary",
        { cache: "no-store" }
      );
      const summaryData = await summaryResponse.json();
      if (
        summaryResponse.ok &&
        Array.isArray(summaryData.providers)
      ) {
        setProviderCoverageOk(
          requiredCapabilitiesCovered(
            summaryData.providers.map(
              (provider: {
                provider: string;
                connected?: boolean;
                isEnabled?: boolean;
              }) => ({
                provider: provider.provider,
                connected: Boolean(provider.connected),
                isEnabled: provider.isEnabled !== false,
              })
            )
          )
        );
      }
    } catch {
      // Keep the previous coverage state; the individual provider
      // loads below still refresh the mandatory-three fallback.
    }
    await Promise.all([
      loadGroqProvider(),
      loadPollinationsProvider(),
      loadPexelsProvider(),
    ]);
    setProviderGateChecked(true);
  }

  function openRequiredProviderTab(
    tab: "trends" | "ai-studio" | "growth"
  ) {
    if (!requiredProvidersConnected) {
      setProviderGateNotice(
        "In AI Providers, connect and turn on one provider each for text (Groq or an alternative), thumbnail image (Pollinations or an alternative), and stock footage (Pexels or Pixabay) — then Trends, AI Studio, and Growth will unlock."
      );
      setLockedTab(tab);
      setActiveTab("providers");
      return;
    }

    setProviderGateNotice("");
    setLockedTab(null);
    setActiveTab(tab);
  }

  async function loadGroqProvider() {
    setGroqProviderLoading(true);
    setGroqProviderError("");

    try {
      const response = await fetch(
        "/api/ai-providers/groq",
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ?? "Failed to load Groq connection."
        );
      }

      setGroqProvider(data);
    } catch (error) {
      setGroqProviderError(
        error instanceof Error
          ? error.message
          : "Failed to load Groq connection."
      );
    } finally {
      setGroqProviderLoading(false);
    }
  }



  async function loadPexelsProvider() {
    setPexelsProviderLoading(true);
    setPexelsProviderError("");

    try {
      const response = await fetch(
        "/api/ai-providers/pexels",
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to load Pexels connection."
        );
      }

      setPexelsProvider(data);
    } catch (error) {
      setPexelsProviderError(
        error instanceof Error
          ? error.message
          : "Failed to load Pexels connection."
      );
    } finally {
      setPexelsProviderLoading(false);
    }
  }



  async function loadElevenLabsProvider() {
    setElevenLabsProviderLoading(true);
    setElevenLabsProviderError("");

    try {
      const response = await fetch(
        "/api/ai-providers/elevenlabs",
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to load ElevenLabs connection."
        );
      }

      setElevenLabsProvider(data);
    } catch (error) {
      setElevenLabsProviderError(
        error instanceof Error
          ? error.message
          : "Failed to load ElevenLabs connection."
      );
    } finally {
      setElevenLabsProviderLoading(false);
    }
  }



  async function loadGeminiProvider() {
    setGeminiProviderLoading(true);
    setGeminiProviderError("");

    try {
      const response = await fetch(
        "/api/ai-providers/gemini",
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to load Gemini connection."
        );
      }

      setGeminiProvider(data);
    } catch (error) {
      setGeminiProviderError(
        error instanceof Error
          ? error.message
          : "Failed to load Gemini connection."
      );
    } finally {
      setGeminiProviderLoading(false);
    }
  }



  async function loadOpenAiProvider() {
    setOpenAiProviderLoading(true);
    setOpenAiProviderError("");

    try {
      const response = await fetch(
        "/api/ai-providers/openai",
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to load OpenAI connection."
        );
      }

      setOpenAiProvider(data);
    } catch (error) {
      setOpenAiProviderError(
        error instanceof Error
          ? error.message
          : "Failed to load OpenAI connection."
      );
    } finally {
      setOpenAiProviderLoading(false);
    }
  }



  const updateExtendedAiProvider =
    useCallback(
      (
        provider: ExtendedAiProviderId,
        patch: Partial<ExtendedAiProviderState>
      ) => {
    setExtendedAiProviderStates(
      (current) => ({
        ...current,
        [provider]: {
          ...current[provider],
          ...patch,
        },
      })
    );
      },
      []
    );

  const loadExtendedAiProvider =
    useCallback(
      async (
        provider: ExtendedAiProviderId
      ) => {
    updateExtendedAiProvider(
      provider,
      {
        loading: true,
        error: "",
      }
    );

    try {
      const response = await fetch(
        `/api/ai-providers/${provider}`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to load provider."
        );
      }

      updateExtendedAiProvider(
        provider,
        {
          data,
          loading: false,
        }
      );
    } catch (error) {
      updateExtendedAiProvider(
        provider,
        {
          loading: false,
          error:
            error instanceof Error
              ? error.message
              : "Failed to load provider.",
        }
      );
    }
      },
      [updateExtendedAiProvider]
    );

  useEffect(() => {
    let cancelled = false;

    async function loadProviderGate() {
      try {
        const summaryResponse = await fetch(
          "/api/ai-providers/summary",
          { cache: "no-store" }
        );
        const summaryData = await summaryResponse.json();
        if (
          summaryResponse.ok &&
          Array.isArray(summaryData.providers)
        ) {
          setProviderCoverageOk(
            requiredCapabilitiesCovered(
              summaryData.providers.map(
                (provider: {
                  provider: string;
                  connected?: boolean;
                  isEnabled?: boolean;
                }) => ({
                  provider: provider.provider,
                  connected: Boolean(provider.connected),
                  isEnabled: provider.isEnabled !== false,
                })
              )
            )
          );
        }
      } catch {
        // Fall back to the mandatory-three check below.
      }

      await Promise.all([
        loadGroqProvider(),
        loadPollinationsProvider(),
        loadPexelsProvider(),
        loadElevenLabsProvider(),
        loadGeminiProvider(),
        loadOpenAiProvider(),
      ]);

      if (!cancelled) {
        setProviderGateChecked(true);
      }
    }

    loadProviderGate();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (
      activeTab !== "providers"
    ) {
      return;
    }

    void Promise.all(
      EXTENDED_AI_PROVIDERS.map(
        (provider) =>
          loadExtendedAiProvider(
            provider.id
          )
      )
    );
  }, [activeTab, loadExtendedAiProvider]);

  useEffect(() => {
    if (requiredProvidersConnected) {
      setProviderGateNotice("");
      setLockedTab(null);
    }
  }, [requiredProvidersConnected]);

  useEffect(() => {
    if (!providerGateChecked || requiredProvidersConnected) {
      return;
    }

    if (
      activeTab === "trends" ||
      activeTab === "ai-studio" ||
      activeTab === "growth"
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
      setProviderGateNotice(
        "In AI Providers, connect and turn on one provider each for text (Groq or an alternative), thumbnail image (Pollinations or an alternative), and stock footage (Pexels or Pixabay) — then Trends, AI Studio, and Growth will unlock."
      );
      setLockedTab(activeTab);
      setActiveTab("providers");
    }
  }, [
    activeTab,
    providerGateChecked,
    requiredProvidersConnected,
  ]);
  async function loadPollinationsProvider() {
    setPollinationsProviderLoading(true);
    setPollinationsProviderError("");

    try {
      const response = await fetch(
        "/api/ai-providers/pollinations",
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to load Pollinations connection."
        );
      }

      setPollinationsProvider(data);
    } catch (error) {
      setPollinationsProviderError(
        error instanceof Error
          ? error.message
          : "Failed to load Pollinations connection."
      );
    } finally {
      setPollinationsProviderLoading(false);
    }
  }

  async function loadSavedYoutubeProjects() {
    setSavedProjectsLoading(true);
    setSavedProjectsError("");

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error || "Failed to load saved projects."
        );
      }

      const projects: SavedYoutubeProject[] =
        data.projects ?? [];

      setSavedYoutubeProjects(projects);

      const statusResponse =
        await fetch(
          "/api/youtube/ai-studio/projects?mode=source-status",
          {
            cache: "no-store",
          }
        );

      const statusData =
        await statusResponse.json();

      if (!statusResponse.ok) {
        throw new Error(
          statusData?.error ||
            "Failed to load AI Studio source statuses."
        );
      }

      setStudioSourceStatusProjects(
        Array.isArray(
          statusData?.projects
        )
          ? statusData.projects
          : []
      );

      const learningResponse = await fetch(
        "/api/youtube/ai-studio/learning-videos",
        {
          cache: "no-store",
        }
      );

      const learningData =
        await learningResponse.json();

      if (!learningResponse.ok) {
        throw new Error(
          learningData?.error ||
            "Failed to load Learning Memory videos."
        );
      }

      setSavedLearningVideos(
        Array.isArray(learningData?.videos)
          ? learningData.videos
          : []
      );
    } catch (error) {
      setSavedProjectsError(
        error instanceof Error
          ? error.message
          : "Failed to load saved projects."
      );
    } finally {
      setSavedProjectsLoading(false);
    }
  }

  async function reloadGrowthLearningMemory() {
    try {
      setGrowthMemoryError("");

      const response = await fetch(
        "/api/youtube/ai-studio/learning-videos",
        {
          cache: "no-store",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to load Learning Memory."
        );
      }

      setSavedLearningVideos(
        Array.isArray(data?.videos)
          ? data.videos
          : []
      );
    } catch (error) {
      setGrowthMemoryError(
        error instanceof Error
          ? error.message
          : "Failed to load Learning Memory."
      );
    }
  }

  async function addGrowthLearningVideo() {
    if (growthMemoryAdding) {
      return;
    }

    const selectedProject =
      growthMemoryProjectId
        ? savedYoutubeProjects.find(
            (project) =>
              project.id === growthMemoryProjectId
          )
        : null;

    const publishedVideo =
      growthMemoryNewVideoInput.trim() ||
      selectedProject?.published_video_id ||
      selectedProject?.render_result
        ?.publishedVideoId ||
      "";

    if (!publishedVideo) {
      setGrowthMemoryError(
        "Paste a YouTube video link or 11-character video ID."
      );
      return;
    }

    try {
      setGrowthMemoryAdding(true);
      setGrowthMemoryError("");

      const response = await fetch(
        "/api/youtube/ai-studio/learning-videos",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId:
              growthMemoryProjectId || null,
            publishedVideo,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to add video to Learning Memory."
        );
      }

      setGrowthMemoryProjectId("");
      setGrowthMemoryNewVideoInput("");

      await Promise.all([
        reloadGrowthLearningMemory(),
        loadSavedYoutubeProjects(),
      ]);
    } catch (error) {
      setGrowthMemoryError(
        error instanceof Error
          ? error.message
          : "Failed to add video to Learning Memory."
      );
    } finally {
      setGrowthMemoryAdding(false);
    }
  }

  async function syncGrowthLearningVideo(
    video: SavedLearningVideo
  ) {
    if (growthMemorySyncingId !== null) {
      return;
    }

    try {
      setGrowthMemorySyncingId(video.id);
      setGrowthMemoryError("");

      const response = await fetch(
        "/api/youtube/ai-studio/learning-sync",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: video.project_id,
            memoryVideoId: video.id,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to sync Learning Memory video."
        );
      }

      await reloadGrowthLearningMemory();
    } catch (error) {
      setGrowthMemoryError(
        error instanceof Error
          ? error.message
          : "Failed to sync Learning Memory video."
      );
    } finally {
      setGrowthMemorySyncingId(null);
    }
  }

  async function updateGrowthLearningVideo(
    memoryVideoId: string
  ) {
    if (
      !growthMemoryEditingInput.trim() ||
      growthMemorySaving
    ) {
      return;
    }

    try {
      setGrowthMemorySaving(true);
      setGrowthMemoryError("");

      const response = await fetch(
        "/api/youtube/ai-studio/learning-videos",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            memoryVideoId,
            publishedVideo:
              growthMemoryEditingInput.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to edit Learning Memory video."
        );
      }

      setGrowthMemoryEditingId(null);
      setGrowthMemoryEditingInput("");

      await reloadGrowthLearningMemory();
    } catch (error) {
      setGrowthMemoryError(
        error instanceof Error
          ? error.message
          : "Failed to edit Learning Memory video."
      );
    } finally {
      setGrowthMemorySaving(false);
    }
  }

  async function deleteGrowthLearningVideo(
    memoryVideoId: string
  ) {
    if (growthMemoryDeletingId !== null) {
      return;
    }

    const confirmed = window.confirm(
      "Delete this video from Learning Memory?"
    );

    if (!confirmed) {
      return;
    }

    try {
      setGrowthMemoryDeletingId(
        memoryVideoId
      );
      setGrowthMemoryError("");

      const response = await fetch(
        "/api/youtube/ai-studio/learning-videos",
        {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            memoryVideoId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to delete Learning Memory video."
        );
      }

      if (
        growthMemoryEditingId ===
        memoryVideoId
      ) {
        setGrowthMemoryEditingId(null);
        setGrowthMemoryEditingInput("");
      }

      await reloadGrowthLearningMemory();
    } catch (error) {
      setGrowthMemoryError(
        error instanceof Error
          ? error.message
          : "Failed to delete Learning Memory video."
      );
    } finally {
      setGrowthMemoryDeletingId(null);
    }
  }

  async function deleteYoutubeProject(
    project: SavedYoutubeProject
  ) {
    const confirmed = window.confirm(
      `Delete "${project.source_video_title}"? This removes the saved project from Brahma.`
    );

    if (!confirmed) {
      return;
    }

    setDeletingProjectId(project.id);
    setSavedProjectsError("");

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error || "Failed to delete project."
        );
      }

      setSavedYoutubeProjects((current) =>
        current.filter(
          (savedProject) =>
            savedProject.id !== project.id
        )
      );
    } catch (error) {
      setSavedProjectsError(
        error instanceof Error
          ? error.message
          : "Failed to delete project."
      );
    } finally {
      setDeletingProjectId(null);
    }
  }

  

  useEffect(() => {
    if (!browserScopeReady) {
      return;
    }


    const lastProject =
      window.sessionStorage.getItem(
        "brahma-last-project-editor"
      );

    const tab = new URLSearchParams(
      window.location.search
    ).get("tab");

    if (
      tab === "overview" &&
      lastProject &&
      /^\/youtube\/ai-studio\/[0-9a-f-]{36}$/i.test(
        lastProject
      )
    ) {
      window.sessionStorage.removeItem(
        "brahma-last-project-editor"
      );
      window.location.replace(lastProject);
      return;
    }
  }, [browserScopeReady]);

  useEffect(() => {
    if (!browserScopeReady) {
      return;
    }

    const params = new URLSearchParams(window.location.search);

    const channelSwitched =
      params.get("channel_switched") === "1";
    const youtubeError = params.get("youtube_error");

    // The opening tab is decided once, from the saved preferences, in
    // loadWorkspacePreferences (resolveOpeningTab). Forcing the URL tab
    // here as well made the Default start page setting do nothing.
    if (channelSwitched) {
      window.history.scrollRestoration = "manual";
      params.delete("channel_switched");

      const cleanQuery = params.toString();
      const cleanUrl =
        window.location.pathname +
        (cleanQuery ? `?${cleanQuery}` : "");

      window.history.replaceState(
        window.history.state,
        "",
        cleanUrl
      );

      window.requestAnimationFrame(() => {
        window.scrollTo({
          top: 0,
          left: 0,
          behavior: "auto",
        });
      });
    }

    if (youtubeError) {
      setYoutubeConnectionNotice(
        youtubeError === "channel_already_connected"
          ? "This YouTube channel is already connected to another Brahma account. Disconnect it there before transferring ownership."
          : "YouTube connection could not be completed. Please try again."
      );

      params.delete("youtube_error");
      const cleanQuery = params.toString();

      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname +
          (cleanQuery ? `?${cleanQuery}` : "")
      );
    }

    setActiveTabHydrated(true);
  }, [browserScopeReady]);

  useEffect(() => {
    const youtubeTabs = [
      "overview",
      "providers",
      "provider-controls",
      "videos",
      "trends",
      "ai-studio",
      "growth",
      "comments",
      "analytics",
      "settings",
    ];

    if (
      !activeTabHydrated ||
      !workspacePreferences ||
      !youtubeTabs.includes(activeTab)
    ) {
      return;
    }

    const params = new URLSearchParams(window.location.search);

    params.set("platform", "youtube");
    params.set("tab", activeTab);

    const nextUrl =
      `${window.location.pathname}?${params.toString()}` +
      window.location.hash;

    // Push a history entry per tab so the browser/phone Back button
    // moves between Brahma tabs (miniplayer keeps playing) instead
    // of leaving the dashboard and stopping the video.
    if (new URLSearchParams(window.location.search).get("tab") !== activeTab) {
      window.history.pushState(window.history.state, "", nextUrl);
    } else {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [activeTab, activeTabHydrated, workspacePreferences]);

  useEffect(() => {
    const onPopState = () => {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab && isWorkspaceTab(tab)) {
        suppressTabHistoryRef.current = true;
        setShowMobileMore(false);
        setActiveTab(tab);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (
      !["growth", "ai-studio"].includes(activeTab)
    ) {
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    loadSavedYoutubeProjects();
  }, [activeTab]);

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Logout error:", error);
      return;
    }

    setShowLogoutConfirm(false);

    router.replace("/login");
    router.refresh();
  }

  async function openGrowthIdeaInAIStudio(
    recommendation: GrowthRecommendation
  ) {
    if (
      !growthAiStrategy ||
      growthAiStrategyVideoId !== recommendation.video.id ||
      growthAiProjectCreatingId !== null
    ) {
      return;
    }

    setGrowthAiProjectCreatingId(
      recommendation.video.id
    );
    setGrowthAiError("");

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sourceType: "growth",
            video: recommendation.video,
            strategy: growthAiStrategy,
            predictedOpportunityScore:
              recommendation.opportunityScore,
            predictedChannelFit:
              recommendation.channelFit,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to create Growth AI Studio project."
        );
      }

      if (!data?.projectId) {
        throw new Error(
          "Growth AI Studio project was created without a project ID."
        );
      }

      router.push(
        `/youtube/ai-studio/${data.projectId}`
      );
    } catch (error) {
      setGrowthAiError(
        error instanceof Error
          ? error.message
          : "Failed to create Growth AI Studio project."
      );
    } finally {
      setGrowthAiProjectCreatingId(null);
    }
  }

  function extractYoutubeReferenceId(
    rawValue: string
  ) {
    const value = rawValue.trim();

    if (
      /^[A-Za-z0-9_-]{11}$/.test(
        value
      )
    ) {
      return value;
    }

    try {
      const url = new URL(value);
      const host =
        url.hostname
          .toLowerCase()
          .replace(/^www\./, "");

      if (host === "youtu.be") {
        const id =
          url.pathname
            .split("/")
            .filter(Boolean)[0] ?? "";

        return /^[A-Za-z0-9_-]{11}$/.test(
          id
        )
          ? id
          : "";
      }

      if (
        host === "youtube.com" ||
        host.endsWith(
          ".youtube.com"
        )
      ) {
        const queryId =
          url.searchParams.get("v") ??
          "";

        if (
          /^[A-Za-z0-9_-]{11}$/.test(
            queryId
          )
        ) {
          return queryId;
        }

        const parts =
          url.pathname
            .split("/")
            .filter(Boolean);

        const markerIndex =
          parts.findIndex(
            (part) =>
              part === "shorts" ||
              part === "embed" ||
              part === "live"
          );

        const pathId =
          markerIndex >= 0
            ? parts[markerIndex + 1] ??
              ""
            : "";

        return /^[A-Za-z0-9_-]{11}$/.test(
          pathId
        )
          ? pathId
          : "";
      }
    } catch {
      return "";
    }

    return "";
  }

  async function analyzeYoutubeReference() {
    const videoId =
      extractYoutubeReferenceId(
        youtubeReferenceUrl
      );

    if (!videoId) {
      setYoutubeReferenceVideo(null);
      setYoutubeReferenceError(
        "Paste a valid YouTube video, Shorts or live-video link."
      );
      return;
    }

    setYoutubeReferenceAnalyzing(true);
    setYoutubeReferenceError("");
    setYoutubeReferenceVideo(null);

    try {
      const response = await fetch(
        "/api/youtube/explorer?videoId=" +
          encodeURIComponent(videoId),
        {
          cache: "no-store",
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "YouTube video could not be loaded."
        );
      }

      const candidates = [
        data?.video,
        data?.result,
        ...(Array.isArray(data?.results)
          ? data.results
          : []),
        ...(Array.isArray(data?.items)
          ? data.items
          : []),
      ].filter(Boolean);

      const video =
        candidates.find(
          (item) =>
            item?.type === "video" ||
            item?.id === videoId
        ) ?? null;

      if (!video?.id || !video?.title) {
        throw new Error(
          "This video is private, unavailable or could not be read."
        );
      }

      setYoutubeReferenceVideo({
        id: video.id,
        title: video.title,
        channelTitle:
          video.channelTitle ??
          "YouTube",
        thumbnail:
          video.thumbnail ??
          "https://i.ytimg.com/vi/" +
            video.id +
            "/hqdefault.jpg",
        publishedAt:
          video.publishedAt ?? null,
        views:
          Number(video.views ?? 0),
        likes:
          Number(video.likes ?? 0),
        comments:
          Number(video.comments ?? 0),
      });

      const existingPublishedVideoId =
        getExistingPublishedVideoId(
          video.id,
          video.title
        );

      const existingReferenceProject =
        findExistingStudioProject(
          video.id,
          video.title
        );

      if (existingPublishedVideoId) {
        setYoutubeReferenceError(
          "This video has already been published through Brahma. Duplicate projects are not allowed."
        );
      } else if (existingReferenceProject) {
        setYoutubeReferenceError(
          "This video is already in AI Studio. Duplicate projects are not allowed."
        );
      }
    } catch (error) {
      setYoutubeReferenceError(
        error instanceof Error
          ? error.message
          : "YouTube video analysis failed."
      );
    } finally {
      setYoutubeReferenceAnalyzing(
        false
      );
    }
  }

  async function createYoutubeReferenceProject() {
    const video =
      youtubeReferenceVideo;

    if (!video) {
      setYoutubeReferenceError(
        "Analyze a YouTube video first."
      );
      return;
    }

    const existingProject =
      findExistingStudioProject(
        video.id,
        video.title
      );

    const publishedVideoId =
      getExistingPublishedVideoId(
        video.id,
        video.title
      );

    if (publishedVideoId) {
      window.open(
        "https://youtu.be/" +
          publishedVideoId,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }

    if (existingProject) {
      router.push(
        "/youtube/ai-studio/" +
          existingProject.id
      );
      return;
    }

    setYoutubeReferenceCreating(true);
    setYoutubeReferenceError("");

    try {
      const publishedTime =
        video.publishedAt
          ? new Date(
              video.publishedAt
            ).getTime()
          : 0;

      const ageHours =
        publishedTime > 0
          ? Math.max(
              1,
              (Date.now() -
                publishedTime) /
                3_600_000
            )
          : 1;

      const viewsPerHour =
        Math.round(
          video.views / ageHours
        );

      const engagementRate =
        video.views > 0
          ? Number(
              (
                ((video.likes +
                  video.comments) /
                  video.views) *
                100
              ).toFixed(2)
            )
          : 0;

      const clusterKeywords =
        video.title
          .split(/\s+/)
          .map((word) =>
            word.replace(
              /[^\p{L}\p{N}]/gu,
              ""
            )
          )
          .filter(
            (word) =>
              word.length >= 4
          )
          .slice(0, 10);

      const strategyResponse =
        await fetch(
          "/api/youtube/ai-studio/generate",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              title: video.title,
              channelTitle:
                video.channelTitle,
              trendScore: 0,
              momentum:
                "Creator-selected reference",
              freshness:
                video.publishedAt ??
                "Unknown",
              opportunity:
                "Direct YouTube video reference selected by the creator",
              saturation: "Unknown",
              clusterKeywords,
              viewsPerHour,
              engagementRate,
            }),
          }
        );

      const strategyData =
        await strategyResponse.json();

      if (!strategyResponse.ok) {
        throw new Error(
          strategyData?.error ??
            "AI concept generation failed."
        );
      }

      const projectResponse =
        await fetch(
          "/api/youtube/ai-studio/projects",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              sourceType: "reference",
              video: {
                id: video.id,
                title: video.title,
                channelTitle:
                  video.channelTitle,
                trendScore: 0,
                momentum:
                  "Creator-selected reference",
                freshness:
                  video.publishedAt,
                opportunity:
                  "Creator-selected reference",
                saturation: null,
                clusterKeywords,
              },
              strategy:
                strategyData.strategy,
            }),
          }
        );

      const projectData =
        await projectResponse.json();

      if (!projectResponse.ok) {
        throw new Error(
          projectData?.error ??
            "AI Studio project creation failed."
        );
      }

      if (!projectData?.projectId) {
        throw new Error(
          "AI Studio did not return a project ID."
        );
      }

      await loadSavedYoutubeProjects();

      router.push(
        "/youtube/ai-studio/" +
          projectData.projectId
      );
    } catch (error) {
      setYoutubeReferenceError(
        error instanceof Error
          ? error.message
          : "Could not create AI Studio project."
      );
    } finally {
      setYoutubeReferenceCreating(
        false
      );
    }
  }

  async function createManualAIStudioProject() {
    if (manualProjectCreating) {
      return;
    }

    setManualProjectCreating(true);
    setManualProjectCreateError("");

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "create-manual",
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to create My Script project."
        );
      }

      if (!data?.projectId) {
        throw new Error(
          "My Script project was created without a project ID."
        );
      }

      router.push(
        `/youtube/ai-studio/${data.projectId}`
      );
    } catch (error) {
      setManualProjectCreateError(
        error instanceof Error
          ? error.message
          : "Failed to create My Script project."
      );
    } finally {
      setManualProjectCreating(false);
    }
  }

  async function createTrendAIStudioProject(
    video: TrendVideo
  ) {
    if (
      !trendStudioStrategy ||
      trendStudioStrategyVideoId !== video.id ||
      aiApprovalLoading
    ) {
      return;
    }

    setAiApprovalLoading(true);
    setAiApprovalError("");

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sourceType: "trends",
            video,
            strategy: trendStudioStrategy,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to create Trend AI Studio project."
        );
      }

      router.push(`/youtube/ai-studio/${data.projectId}`);
    } catch (error) {
      setAiApprovalError(
        error instanceof Error
          ? error.message
          : "Failed to create Trend AI Studio project."
      );
    } finally {
      setAiApprovalLoading(false);
    }
  }

  async function generateTrendVideoIdea(
    video: TrendVideo
  ) {
    setAiGenerating(true);
    setAiGenerationError("");
    setTrendStudioVideo(video);
    setTrendStudioStrategy(null);
    setTrendStudioStrategyVideoId(null);

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/generate",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            title: video.title,
            channelTitle: video.channelTitle,
            trendScore: video.trendScore,
            momentum: video.momentum,
            freshness: video.freshness,
            opportunity: video.opportunity,
            saturation: video.saturation,
            clusterKeywords: video.clusterKeywords,
            viewsPerHour: video.viewsPerHour,
            engagementRate: video.engagementRate,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error || "Trend idea generation failed."
        );
      }

      setTrendStudioStrategy(data.strategy);
      setTrendStudioStrategyVideoId(video.id);
      setSelectedTrendVideo(video);
    } catch (error) {
      setAiGenerationError(
        error instanceof Error
          ? error.message
          : "Trend idea generation failed."
      );
    } finally {
      setAiGenerating(false);
    }
  }

  async function generateGrowthVideoIdea(
    recommendation: GrowthRecommendation
  ) {
    const trend = recommendation.video;

    setGrowthAiGeneratingId(trend.id);
    setGrowthAiError("");
    setGrowthAiStrategy(null);
    setGrowthAiStrategyVideoId(null);

    try {
      const topPerformingTitles = (
        youtubeGrowthData?.topPerformers ?? []
      )
        .slice(0, 5)
        .map((video: GrowthVideo) => video.title)
        .filter(Boolean);

      const response = await fetch(
        "/api/youtube/ai-studio/generate",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            title: trend.title,
            channelTitle: trend.channelTitle,
            trendScore: trend.trendScore,
            momentum: trend.momentum,
            freshness: trend.freshness,
            opportunity: trend.opportunity,
            saturation: trend.saturation,
            clusterKeywords: trend.clusterKeywords,
            viewsPerHour: trend.viewsPerHour,
            engagementRate: trend.engagementRate,

            brahmaOpportunityScore:
              recommendation.opportunityScore,

            channelFit:
              recommendation.channelFit,

            topPerformingTitles,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            "Growth idea generation failed."
        );
      }

      setGrowthAiStrategy(data.strategy);
      setGrowthAiStrategyVideoId(trend.id);
    } catch (error) {
      setGrowthAiError(
        error instanceof Error
          ? error.message
          : "Growth idea generation failed."
      );
    } finally {
      setGrowthAiGeneratingId(null);
    }
  }


  function getStudioSourceLabel(
    sourceType:
      | "growth"
      | "trends"
      | "reference"
      | "manual"
      | null
      | undefined,
    format:
      | "badge"
      | "prefix"
      | "name" = "name"
  ) {
    const source =
      sourceType === "growth"
        ? {
            name: "Growth",
            icon: "↗",
          }
        : sourceType === "trends"
          ? {
              name: "Trends",
              icon: "⌁",
            }
          : sourceType === "reference"
            ? {
                name: "Reference",
                icon: "🔗",
              }
            : {
                name: "My Script",
                icon: "✎",
              };

    if (format === "prefix") {
      return source.name + " · ";
    }

    if (format === "badge") {
      return (
        source.icon +
        " " +
        source.name.toUpperCase()
      );
    }

    return source.name;
  }

  function normalizeStudioSourceTitle(
    value: string | null | undefined
  ): string {
    return (
      String(value ?? "")
        .normalize("NFKD")
        .toLocaleLowerCase()
        .match(/[\p{L}\p{N}]+/gu)
        ?.join(" ")
        .trim() ?? ""
    );
  }

  function findExistingStudioProject(
    sourceVideoId: string,
    sourceVideoTitle = ""
  ): StudioSourceStatusProject | null {
    const exactIdMatches =
      studioSourceStatusProjects.filter(
        (project) =>
          project.source_video_id ===
          sourceVideoId
      );

    const normalizedTitle =
      normalizeStudioSourceTitle(
        sourceVideoTitle
      );

    const exactTitleMatches =
      normalizedTitle.length >= 8
        ? studioSourceStatusProjects.filter(
            (project) =>
              normalizeStudioSourceTitle(
                project.source_video_title
              ) === normalizedTitle
          )
        : [];

    const hasReliableVideoId =
      /^[A-Za-z0-9_-]{11}$/.test(
        sourceVideoId
      );

    const matchingProjects =
      exactIdMatches.length > 0
        ? exactIdMatches
        : hasReliableVideoId
          ? []
          : exactTitleMatches;

    return (
      matchingProjects.find(
        (project) =>
          Boolean(
            project.published_video_id ||
              project.render_result
                ?.publishedVideoId
          )
      ) ??
      matchingProjects[0] ??
      null
    );
  }

  function getExistingPublishedVideoId(
    sourceVideoId: string,
    sourceVideoTitle = ""
  ): string | null {
    const existingProject =
      findExistingStudioProject(
        sourceVideoId,
        sourceVideoTitle
      );

    return (
      existingProject?.published_video_id ||
      existingProject?.render_result
        ?.publishedVideoId ||
      null
    );
  }

  function openExistingStudioProject(
    sourceVideoId: string,
    sourceVideoTitle = ""
  ): boolean {
    const existingProject =
      findExistingStudioProject(
        sourceVideoId,
        sourceVideoTitle
      );

    if (!existingProject) {
      return false;
    }

    const publishedVideoId =
      existingProject.published_video_id ||
      existingProject.render_result
        ?.publishedVideoId ||
      null;

    if (publishedVideoId) {
      window.open(
        `https://youtu.be/${publishedVideoId}`,
        "_blank",
        "noopener,noreferrer"
      );

      return true;
    }

    router.push(
      `/youtube/ai-studio/${existingProject.id}`
    );

    return true;
  }

  const growthLearningEvidence: SavedYoutubeProject[] =
    savedYoutubeProjects.flatMap((project) => {
        const memoryVideos =
          savedLearningVideos.filter(
            (video) =>
              video.project_id === project.id
          );

        if (memoryVideos.length > 0) {
          return memoryVideos.map(
            (video): SavedYoutubeProject => ({
              ...project,

              // Each published memory video is
              // independent learning evidence.
              id: video.id,

              published_video_id:
                video.published_video_id,

              published_at:
                video.published_at,

              learning_status:
                video.learning_status,

              actual_views:
                video.actual_views,

              actual_performance_ratio:
                video.actual_performance_ratio,

              learning_summary:
                video.learning_summary,

              measurement_age_hours:
                video.measurement_age_hours,

              measured_at:
                video.measured_at,

              views_24h:
                video.views_24h,

              views_72h:
                video.views_72h,

              views_7d:
                video.views_7d,

              ratio_24h:
                video.ratio_24h,

              ratio_72h:
                video.ratio_72h,

              ratio_7d:
                video.ratio_7d,

              measured_24h_at:
                video.measured_24h_at,

              measured_72h_at:
                video.measured_72h_at,

              measured_7d_at:
                video.measured_7d_at,

              recovery_views:
                video.recovery_views,

              recovery_age_hours:
                video.recovery_age_hours,

              recovery_ratio:
                video.recovery_ratio,

              recovery_target:
                video.recovery_target,

              recovered_at:
                video.recovered_at,

              // Show the actual uploaded video title
              // when YouTube returned one.
              source_video_title:
                video.youtube_title ||
                project.source_video_title,

              updated_at:
                video.measured_at ||
                video.recovered_at ||
                video.linked_at ||
                project.updated_at,
            })
          );
        }

        // Multi-video Learning Memory is the
        // universal source of truth for channel learning.
        return [];
      });

  function formatLearningSummaryForDisplay(
    project: SavedYoutubeProject
  ) {
    const performance =
      getPreferredLearningPerformance(project);

    const hasPrediction =
      project.predicted_opportunity_score !== null ||
      project.predicted_channel_fit !== null;

    if (
      hasPrediction ||
      performance === null
    ) {
      return project.learning_summary;
    }

    const performanceRatio =
      performance.ratio;

    const ratio =
      performanceRatio.toFixed(2);

    if (performanceRatio >= 1.5) {
      return `This video strongly outperformed the age-normalized channel baseline at ${ratio}×. No prediction snapshot was recorded for this restored project, but its real performance is now active learning evidence.`;
    }

    if (performanceRatio >= 1) {
      return `This video performed above the age-normalized channel baseline at ${ratio}×. No prediction snapshot was recorded, but Brahma will use this result for future recommendations.`;
    }

    if (performanceRatio >= 0.75) {
      return `This video performed near the age-normalized channel baseline at ${ratio}×. Brahma will treat it as balanced learning evidence.`;
    }

    return `This video performed below the age-normalized channel baseline at ${ratio}×. Brahma will use this evidence more conservatively for similar future topics.`;
  }

  const growthLearningProfile = (() => {
    const learnedProjects =
      growthLearningEvidence.filter(
        (project) =>
          project.learning_status === "learned" &&
          getPreferredLearningPerformance(project) !== null
      );

    if (!learnedProjects.length) {
      return {
        learnedCount: 0,
        averagePredictedOpportunity: 0,
        averagePredictedChannelFit: 0,
        averageActualPerformanceRatio: 0,
        actualPerformanceEvidenceCount: 0,
        predictedOpportunityEvidenceCount: 0,
        predictedChannelFitEvidenceCount: 0,
        predictionAccuracyEvidenceCount: 0,
        predictionAccuracy: 0,
        confidence: "none" as const,
      };
    }

    const average = (
      values: number[]
    ) =>
      values.length
        ? values.reduce((sum, value) => sum + value, 0) /
          values.length
        : 0;

    const predictedOpportunityValues =
      learnedProjects
        .filter((project) =>
          hasValidLearningNumber(
            project.predicted_opportunity_score
          )
        )
        .map((project) =>
          Number(project.predicted_opportunity_score)
        );

    const predictedChannelFitValues =
      learnedProjects
        .filter((project) =>
          hasValidLearningNumber(
            project.predicted_channel_fit
          )
        )
        .map((project) =>
          Number(project.predicted_channel_fit)
        );

    const actualPerformanceValues =
      learnedProjects
        .map((project) =>
          getPreferredLearningPerformance(project)
        )
        .filter(
          (
            item
          ): item is {
            ratio: number;
            source:
              | "7d"
              | "72h"
              | "24h"
              | "age-normalized";
          } => item !== null
        )
        .map((item) => item.ratio);

    const learnedCount = learnedProjects.length;

    const accuracyEligibleProjects =
      learnedProjects.filter(
        (project) =>
          hasValidLearningNumber(
            project.predicted_opportunity_score
          ) &&
          getPreferredLearningPerformance(project) !== null
      );

    const alignedPredictions =
      accuracyEligibleProjects.filter((project) => {
        const predicted = Number(
          project.predicted_opportunity_score
        );

        const actual =
          getPreferredLearningPerformance(project)
            ?.ratio ?? 0;

        return (
          (predicted >=
            growthLearningConfig.strongPredictionThreshold) ===
          (actual >=
            growthLearningConfig.strongPerformanceRatio)
        );
      }).length;

    const predictionAccuracy =
      accuracyEligibleProjects.length > 0
        ? Math.round(
            (alignedPredictions /
              accuracyEligibleProjects.length) *
              100
          )
        : 0;

    return {
      learnedCount,
      averagePredictedOpportunity: Math.round(
        average(predictedOpportunityValues)
      ),
      averagePredictedChannelFit: Math.round(
        average(predictedChannelFitValues)
      ),
      averageActualPerformanceRatio: Number(
        average(actualPerformanceValues).toFixed(2)
      ),
      actualPerformanceEvidenceCount:
        actualPerformanceValues.length,
      predictedOpportunityEvidenceCount:
        predictedOpportunityValues.length,
      predictedChannelFitEvidenceCount:
        predictedChannelFitValues.length,
      predictionAccuracyEvidenceCount:
        accuracyEligibleProjects.length,
      predictionAccuracy,
      confidence:
        learnedCount >= 10
          ? ("high" as const)
          : learnedCount >= 4
          ? ("medium" as const)
          : ("low" as const),
    };
  })();

  const growthLearningHealth = (() => {
    /*
     * Health comes from the real Learning Memory table.
     */
    const growthProjects =
      savedLearningVideos;

    const captured24h =
      growthProjects.filter(
        (project) =>
          project.measured_24h_at !== null
      ).length;

    const captured72h =
      growthProjects.filter(
        (project) =>
          project.measured_72h_at !== null
      ).length;

    const captured7d =
      growthProjects.filter(
        (project) =>
          project.measured_7d_at !== null
      ).length;

    const publishedProjects =
      growthProjects.filter(
        (project) =>
          project.published_video_id !== null
      );


    const waitingItems: Array<{
      projectId: string;
      title: string;
      checkpoint: "24h" | "72h" | "7d";
      ageHours: number;
    }> = [];

    const dueItems: Array<{
      projectId: string;
      title: string;
      checkpoint: "24h" | "72h" | "7d";
      ageHours: number;
    }> = [];

    const missedItems: Array<{
      projectId: string;
      title: string;
      checkpoint: "24h" | "72h" | "7d";
      ageHours: number;
    }> = [];

    for (const project of publishedProjects) {
      if (!project.published_at) {
        continue;
      }

      const publishedTime =
        new Date(project.published_at).getTime();

      if (!Number.isFinite(publishedTime)) {
        continue;
      }

      const ageHours =
        (Date.now() - publishedTime) /
        (1000 * 60 * 60);

      const checkpoints = [
        {
          name: "24h" as const,
          measuredAt: project.measured_24h_at,
          minAge:
            youtubeLearningCheckpointWindows["24h"].minAgeHours,
          maxAge:
            youtubeLearningCheckpointWindows["24h"].maxAgeHours,
        },
        {
          name: "72h" as const,
          measuredAt: project.measured_72h_at,
          minAge:
            youtubeLearningCheckpointWindows["72h"].minAgeHours,
          maxAge:
            youtubeLearningCheckpointWindows["72h"].maxAgeHours,
        },
        {
          name: "7d" as const,
          measuredAt: project.measured_7d_at,
          minAge:
            youtubeLearningCheckpointWindows["7d"].minAgeHours,
          maxAge:
            youtubeLearningCheckpointWindows["7d"].maxAgeHours,
        },
      ];

      for (const checkpoint of checkpoints) {
        if (checkpoint.measuredAt) {
          continue;
        }

        const recoveredCheckpoint =
          Boolean(project.recovered_at) &&
          project.recovery_target === checkpoint.name;

        if (recoveredCheckpoint) {
          continue;
        }

        const item = {
          projectId: project.project_id,
          title:
            project.youtube_title ||
            "Untitled published video",
          checkpoint: checkpoint.name,
          ageHours: Number(ageHours.toFixed(1)),
        };

        if (ageHours < checkpoint.minAge) {
          waitingItems.push(item);
        } else if (ageHours <= checkpoint.maxAge) {
          dueItems.push(item);
        } else {
          missedItems.push(item);
        }
      }
    }

    const waitingCheckpoints =
      waitingItems.length;

    const dueCheckpoints =
      dueItems.length;

    const missedCheckpoints =
      missedItems.length;

    const recoveredItems = publishedProjects
      .filter(
        (project) =>
          Boolean(project.recovered_at) &&
          Boolean(project.recovery_target)
      )
      .map((project) => {
        const fallbackAgeHours =
          project.published_at
            ? (Date.now() -
                new Date(project.published_at).getTime()) /
              (1000 * 60 * 60)
            : 0;

        return {
          projectId: project.project_id,
          title:
            project.youtube_title ||
            "Untitled published video",
          checkpoint:
            project.recovery_target as
              | "24h"
              | "72h"
              | "7d",
          ageHours:
            hasValidLearningNumber(
              project.recovery_age_hours
            )
              ? Number(project.recovery_age_hours)
              : Number(fallbackAgeHours.toFixed(1)),
        };
      });

    const recoveredCheckpoints =
      recoveredItems.length;

    const learningDates =
      growthProjects
        .flatMap((project) => [
          project.measured_24h_at,
          project.measured_72h_at,
          project.measured_7d_at,
          project.measured_at,
          project.recovered_at,
        ])
        .filter(
          (value): value is string =>
            Boolean(value)
        )
        .map((value) =>
          new Date(value).getTime()
        )
        .filter(Number.isFinite);

    const lastLearningUpdate =
      learningDates.length > 0
        ? new Date(
            Math.max(...learningDates)
          ).toISOString()
        : null;

    const learnedVideos =
      growthProjects.filter(
        (project) =>
          project.learning_status ===
            "learned" &&
          (
            hasValidLearningNumber(
              project.ratio_24h
            ) ||
            hasValidLearningNumber(
              project.ratio_72h
            ) ||
            hasValidLearningNumber(
              project.ratio_7d
            ) ||
            hasValidLearningNumber(
              project.recovery_ratio
            ) ||
            hasValidLearningNumber(
              project.actual_performance_ratio
            )
          )
      ).length;

    const confidence =
      learnedVideos >= 10
        ? ("high" as const)
        : learnedVideos >= 4
          ? ("medium" as const)
          : learnedVideos > 0
            ? ("low" as const)
            : ("none" as const);

    return {
      trackedVideos:
        growthProjects.length,
      learnedVideos,
      captured24h,
      captured72h,
      captured7d,
      waitingCheckpoints,
      dueCheckpoints,
      missedCheckpoints,
      recoveredCheckpoints,
      waitingItems,
      dueItems,
      missedItems,
      recoveredItems,
      confidence,
      lastLearningUpdate,
    };
  })();

  const learnedGrowthProjects =
    growthLearningEvidence.filter(
      (project) =>
        project.learning_status === "learned" &&
        getPreferredLearningPerformance(project) !== null
    );

  const recentGrowthLearnings =
    growthLearningEvidence
      .filter(
        (project) =>
          project.learning_status === "learned" &&
          getPreferredLearningPerformance(project) !== null
      )
      .sort((a, b) => {
        const aTime = a.measured_at
          ? new Date(a.measured_at).getTime()
          : 0;

        const bTime = b.measured_at
          ? new Date(b.measured_at).getTime()
          : 0;

        return bTime - aTime;
      });

  const learningMemorySearchQuery =
    learningMemorySearch.trim().toLowerCase();

  const filteredLearningMemoryVideos =
    savedLearningVideos.filter((video) => {
      if (!learningMemorySearchQuery) {
        return true;
      }

      const sourceProject =
        savedYoutubeProjects.find(
          (project) =>
            project.id === video.project_id
        );

      return [
        video.youtube_title,
        video.published_video_id,
        sourceProject?.source_video_title,
        sourceProject?.render_result
          ?.publishMetadata?.title,
        sourceProject?.source_type,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(learningMemorySearchQuery);
    });

  const visibleLearningMemoryVideos =
    learningMemoryExpanded
      ? filteredLearningMemoryVideos
      : savedLearningVideos.slice(0, 3);

  const recentLearningSearchQuery =
    recentLearningSearch.trim().toLowerCase();

  const filteredRecentGrowthLearnings =
    recentGrowthLearnings.filter(
      (project) =>
        !recentLearningSearchQuery ||
        [
          project.source_video_title,
          project.learning_summary,
          project.source_type,
          ...(project.cluster_keywords ?? []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(recentLearningSearchQuery)
    );

  const visibleRecentGrowthLearnings =
    recentLearningExpanded
      ? filteredRecentGrowthLearnings
      : recentGrowthLearnings.slice(0, 3);

  const allGrowthRecommendations: GrowthRecommendation[] =
    youtubeGrowthData && youtubeGrowthTrends.length > 0
      ? youtubeGrowthTrends
          .filter((trend) =>
            isGrowthLanguageCompatible(
              trend,
              youtubeGrowthData.videos ?? []
            )
          )
          .map((trend) => {
            const base =
              calculateGrowthOpportunityScore(
                trend,
                youtubeGrowthData.videos ?? []
              );

            const learning =
              calculateGrowthLearningAdjustment(
                trend,
                learnedGrowthProjects
              );

            const personalizedScore = Math.max(
              0,
              Math.min(
                100,
                base.baseOpportunityScore +
                  learning.adjustment
              )
            );

            return {
              ...base,
              learningAdjustment:
                learning.adjustment,
              opportunityScore:
                personalizedScore,
              matchedLearnings:
                learning.matchedLearnings,
              learnedPerformanceRatio:
                learning.learnedPerformanceRatio,
              bestMatchTitle:
                learning.bestMatchTitle,
              bestMatchSimilarity:
                learning.bestMatchSimilarity,
              bestMatchPerformanceRatio:
                learning.bestMatchPerformanceRatio,
              bestMatchPerformanceSource:
                learning.bestMatchPerformanceSource,
              learningConfidence:
                learning.learningConfidence,
            };
          })
          .sort(
            (a, b) =>
              b.opportunityScore - a.opportunityScore ||
              b.video.trendScore - a.video.trendScore
          )
      : [];

  const verifiedTopPerformers = [
    ...(youtubeGrowthData?.videos ?? []),
  ]
    .filter((video: GrowthVideo) => {
      const performanceRatio =
        Number(video.performanceRatio ?? 0);

      return (
        Boolean(video?.id) &&
        Number.isFinite(performanceRatio) &&
        performanceRatio > 0
      );
    })
    .sort(
      (a: GrowthVideo, b: GrowthVideo) =>
        Number(b.performanceRatio ?? 0) -
          Number(a.performanceRatio ?? 0) ||
        Number(b.views ?? 0) -
          Number(a.views ?? 0)
    )
    .slice(0, 3);

  const growthRecommendationBatchSize = 5;

  /*
   * Growth must surface only genuinely new opportunities.
   * Anything already selected in AI Studio or published is
   * removed before ranking, pagination and next-best selection.
   */
  /*
   * Only genuinely new opportunities are eligible.
   * Rank #1 is featured in the hero and excluded from
   * the ranked grid to avoid showing the same card twice.
   */
  const availableGrowthRecommendations =
    allGrowthRecommendations.filter(
      (recommendation) =>
        !findExistingStudioProject(
          recommendation.video.id,
          recommendation.video.title
        )
    );

  const nextGrowthRecommendation =
    availableGrowthRecommendations.find(
      (item) => item.channelFit >= 25
    ) ?? null;

  const rankedGrowthRecommendations =
    availableGrowthRecommendations.filter(
      (recommendation) =>
        recommendation.video.id !==
        nextGrowthRecommendation?.video.id
    );

  const growthRecommendationPageCount =
    Math.max(
      1,
      Math.ceil(
        rankedGrowthRecommendations.length /
          growthRecommendationBatchSize
      )
    );

  const safeGrowthRecommendationPage =
    Math.min(
      growthRecommendationPage,
      growthRecommendationPageCount - 1
    );

  const growthRecommendations =
    rankedGrowthRecommendations.slice(
      safeGrowthRecommendationPage *
        growthRecommendationBatchSize,
      (safeGrowthRecommendationPage + 1) *
        growthRecommendationBatchSize
    );


  /*
   * Channel × Market Fit must compare only fresh opportunities.
   * Published projects, AI Studio selections and duplicate titles
   * have already been removed here.
   */
  const marketFitGrowthRecommendations =
    availableGrowthRecommendations.filter(
      (recommendation, index, items) => {
        const normalizedTitle =
          normalizeStudioSourceTitle(
            recommendation.video.title
          );

        return (
          items.findIndex(
            (candidate) =>
              normalizeStudioSourceTitle(
                candidate.video.title
              ) === normalizedTitle
          ) === index
        );
      }
    );

  const channelMarketFit = (() => {
    if (!marketFitGrowthRecommendations.length) {
      return null;
    }

    const top = marketFitGrowthRecommendations.slice(0, 10);

    const averageFit =
      top.reduce(
        (sum, item) => sum + item.channelFit,
        0
      ) / top.length;

    const autoBest = [...marketFitGrowthRecommendations]
      .sort(
        (a, b) =>
          b.channelFit - a.channelFit ||
          b.opportunityScore - a.opportunityScore
      )[0];

    const manualBest =
      manualMarketFitVideoId
        ? marketFitGrowthRecommendations.find(
            (item) =>
              item.video.id === manualMarketFitVideoId
          ) ?? null
        : null;

    const best = manualBest ?? autoBest;

    return {
      averageFit: Math.round(averageFit),
      bestTitle:
        best && (manualBest || best.channelFit > 0)
          ? best.video.title
          : null,
      bestFit: best?.channelFit ?? 0,
      bestVideoId: best?.video.id ?? null,
      isManual: Boolean(manualBest),
      message:
        averageFit >= 60
          ? "Strong channel-market alignment. Double down on adjacent winning topics."
          : averageFit >= 35
            ? "Moderate alignment. Keep your core niche, but test adjacent trend clusters."
            : "Weak current alignment. Explore broader adjacent topics before scaling.",
    };
  })();


  const exploreExploitMix = (() => {
    if (!youtubeGrowthData) {
      return null;
    }

    const analyzed = Number(
      youtubeGrowthData.analyzedVideos ?? 0
    );

    const winners = Number(
      youtubeGrowthData.summary?.winners ?? 0
    );

    const underperformers = Number(
      youtubeGrowthData.summary?.underperformers ?? 0
    );

    if (analyzed < 5) {
      return {
        exploit: 60,
        explore: 40,
        note:
          "Early-stage channel: keep a stable core while testing more new topics.",
      };
    }

    if (winners > underperformers) {
      return {
        exploit: 75,
        explore: 25,
        note:
          "Your proven patterns are working. Lean into them while keeping room for experiments.",
      };
    }

    if (underperformers > winners) {
      return {
        exploit: 50,
        explore: 50,
        note:
          "Current patterns are not clearly winning. Increase experimentation to find stronger topics.",
      };
    }

    return {
      exploit: 65,
      explore: 35,
      note:
        "Keep most uploads around proven themes while exploring adjacent opportunities.",
    };
  })();

  const growthDataConfidence = (() => {
    if (!youtubeGrowthData) {
      return null;
    }

    const videos = youtubeGrowthData.videos ?? [];
    const analyzed = Number(
      youtubeGrowthData.analyzedVideos ?? videos.length ?? 0
    );

    const totalSampleViews = videos.reduce(
      (sum: number, video: GrowthVideo) =>
        sum + Number(video.views ?? 0),
      0
    );

    const averageViews = Number(
      youtubeGrowthData.baseline?.averageViews ?? 0
    );

    const ratios = videos
      .map((video: GrowthVideo) =>
        Number(video.performanceRatio ?? 0)
      )
      .filter((value: number) =>
        Number.isFinite(value)
      );

    const ratioSpread =
      ratios.length > 1
        ? Math.max(...ratios) - Math.min(...ratios)
        : 0;

    let score = 0;

    score += Math.min(40, analyzed * 4);
    score += Math.min(25, totalSampleViews / 200);
    score += Math.min(20, averageViews / 100);

    if (ratios.length >= 3) {
      score += Math.min(15, ratioSpread * 10);
    }

    const roundedScore = Math.max(
      0,
      Math.min(100, Math.round(score))
    );

    return {
      score: roundedScore,
      label:
        roundedScore >= 70
          ? "High confidence"
          : roundedScore >= 40
            ? "Medium confidence"
            : "Low confidence",
      detail:
        roundedScore >= 70
          ? "Brahma has enough recent performance evidence for stronger recommendations."
          : roundedScore >= 40
            ? "Brahma has a usable sample, but more uploads will improve reliability."
            : "More uploads and performance history will improve pattern detection.",
    };
  })();

  const growthBottleneck = (() => {
    if (!youtubeGrowthData) {
      return null;
    }

    const engagement = Number(
      youtubeGrowthData.baseline?.overallEngagementRate ?? 0
    );

    const winners = Number(
      youtubeGrowthData.summary?.winners ?? 0
    );

    const underperformers = Number(
      youtubeGrowthData.summary?.underperformers ?? 0
    );

    const confidenceScore =
      growthDataConfidence?.score ?? 0;

    const tentative =
      confidenceScore < 70;

    if (confidenceScore < 40) {
      return {
        label: "Early signal",
        detail:
          "Brahma does not have enough evidence yet to identify a reliable growth bottleneck. Keep publishing so the diagnosis can improve.",
      };
    }

    if (engagement < 2) {
      return {
        label: tentative
          ? "Engagement bottleneck · tentative"
          : "Engagement bottleneck",
        detail:
          "Audience response currently looks like the main constraint. Improve hooks, retention and interaction before scaling reach.",
      };
    }

    if (winners === 0 && underperformers > 0) {
      return {
        label: tentative
          ? "Discovery bottleneck · tentative"
          : "Discovery bottleneck",
        detail:
          "Audience response is acceptable, but recent uploads are not consistently breaking above your channel baseline.",
      };
    }

    if (winners > 0 && engagement >= 2) {
      return {
        label: tentative
          ? "Scaling opportunity · tentative"
          : "Scaling opportunity",
        detail:
          "Positive performance signals are emerging. Repeat the strongest topics and formats while testing adjacent trends.",
      };
    }

    return {
      label: "Stable signal",
      detail:
        "No single growth constraint dominates yet. Keep publishing while Brahma collects more performance evidence.",
    };
  })();

  if (!browserScopeReady) {
    return (
      <main className="loginPage workspaceLoading" aria-busy="true">
        <div className="loginCard">
          <BrahmaMark />
          <span className="cardEyebrow">BRAHMA WORKSPACE</span>
          <h1>Preparing your workspace…</h1>
          {dashboardLoadTimedOut ? (
            <>
              <p>
                This is taking longer than usual. Check your connection, then
                try again.
              </p>
              <button
                type="button"
                className="primaryButton"
                onClick={() => window.location.reload()}
                style={{ minHeight: "46px", padding: "0 22px" }}
              >
                Try again
              </button>
              <a href="/login" style={{ fontSize: "13px", fontWeight: 650 }}>
                Go to sign in
              </a>
            </>
          ) : (
            <>
              <p>
                Loading the signed-in account and active YouTube channel
                securely.
              </p>
              <span className="workspaceLoadingSpinner" aria-hidden="true" />
            </>
          )}
        </div>
      </main>
    );
  }

  return (
    <div className="appShell">
      <aside className="sidebar">
        <div className="sidebarBrand">
          <BrahmaMark />

          <div>
            <strong>BRAHMA</strong>
            <span>YouTube Automation</span>
          </div>
        </div>

        <div className="sidebarSection">
          <span className="sidebarLabel">Workspace</span>

          <button
            className={`navItem ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            <span className="mobileTabIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/></svg></span>
            Overview
          </button>

          <button
            className={`navItem ${activeTab === "providers" ? "active" : ""}`}
            onClick={() => setActiveTab("providers")}
          >
            <span className="mobileTabIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg></span>
            AI Providers
          </button>

          <button
            className={`navItem ${activeTab === "videos" ? "active" : ""}`}
            onClick={() => {
              setProviderGateNotice("");
              setActiveTab("videos");
            }}
          >
            <span>▶</span>
            Videos
          </button>

          <button
            className={`navItem ${activeTab === "trends" ? "active" : ""}`}
            onClick={() => openRequiredProviderTab("trends")}
            aria-disabled={!requiredProvidersConnected}
            title={
              !requiredProvidersConnected
                ? "Connect and turn on text, image, and footage providers in AI Providers to unlock Trends"
                : undefined
            }
          >
            <span>↗</span>
            Trends
          </button>

          <button
            className={`navItem ${activeTab === "ai-studio" ? "active" : ""}`}
            onClick={() => openRequiredProviderTab("ai-studio")}
            aria-disabled={!requiredProvidersConnected}
            title={!requiredProvidersConnected ? "Connect and turn on text, image, and footage providers in AI Providers to unlock AI Studio" : undefined}
          >
            <span className="mobileTabIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg></span>
            AI Studio
          </button>

          <button
            className={`navItem ${activeTab === "growth" ? "active" : ""}`}
            onClick={() => openRequiredProviderTab("growth")}
            aria-disabled={!requiredProvidersConnected}
            title={!requiredProvidersConnected ? "Connect and turn on text, image, and footage providers in AI Providers to unlock Growth" : undefined}
          >
            <span>↑</span>
            Growth
          </button>

          <button
            className={`navItem ${activeTab === "comments" ? "active" : ""}`}
            onClick={() => setActiveTab("comments")}
          >
            <span>▶</span>
            Video Explorer
          </button>

          <button
            className={`navItem ${activeTab === "analytics" ? "active" : ""}`}
            onClick={() => setActiveTab("analytics")}
          >
            <span>▥</span>
            Analytics
          </button>

        </div>

        <div className="sidebarSection">
          <span className="sidebarLabel">System</span>
          <button className={`navItem ${activeTab === "provider-controls" ? "active" : ""}`} onClick={() => setActiveTab("provider-controls")}>
            <span>≡</span>AI Controls
          </button>


          <button
            className={`navItem ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <span>⚙</span>
            Settings
          </button>
          <button
            className={`navItem ${activeTab === "how-to-use" ? "active" : ""}`}
            onClick={() => setActiveTab("how-to-use")}
          >
            <span aria-hidden="true">☰</span>
            How to use
          </button>
          <button
            className={`navItem ${activeTab === "help-support" ? "active" : ""}`}
            onClick={() => setActiveTab("help-support")}
          >
            <span aria-hidden="true">?</span>
            Help &amp; Support
          </button>
        </div>

        <div className="accountSwitcher">
          <button
            className="accountSwitcherTrigger"
            onClick={() =>
              setShowAccountMenu(!showAccountMenu)
            }
          >
            <div className="profileAvatar">
              <span aria-hidden="true">
                {profileName
                  .charAt(0)
                  .toUpperCase() || "•"}
              </span>

              {profileAvatarUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable
                <img
                  src={profileAvatarUrl}
                  alt={`${profileName || "Brahma account"} profile`}
                  referrerPolicy="no-referrer"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              )}
            </div>

            <div className="profileDetails">
              <strong>
                {profileName || "Your account"}
              </strong>
              <span>
                {profileUsername ? `@${profileUsername}` : "Brahma account"}
              </span>
            </div>

            <span className="accountChevron">
              {showAccountMenu ? "▲" : "▼"}
            </span>
          </button>

          {showAccountMenu && (
            <div className="accountMenu">
              <YouTubeChannelMenu />

              <div className="accountMenuDivider" />

              <button
                className="accountMenuItem logoutMenuItem"
                onClick={() => {
                  setShowAccountMenu(false);
                  setShowLogoutConfirm(true);
                }}
              >
                <span className="accountMenuIcon">
                  ↪
                </span>

                <div>
                  <strong>Log out</strong>
                  <small>
                    Sign out of Brahma
                  </small>
                </div>
              </button>
            </div>
          )}
        </div>

      </aside>


      {updateAvailable && (
        <button type="button" className="updateAvailableBar" onClick={() => window.location.reload()}>
          A new version of Brahma is available — tap to update
        </button>
      )}
      {/* Mobile app chrome: compact top bar + bottom tabs (CSS shows <=820px) */}
      <header className="mobileTopBar">
        {activeTab !== "overview" && (
          <button type="button" className="mobileBackButton" aria-label="Go back" onClick={goBackTab}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
            <span>Back</span>
          </button>
        )}
        <BrahmaMark />
        <strong>BRAHMA</strong>
        <ThemeToggle header />
        <button type="button" className="mobileAvatar" aria-label="Account menu"
          onClick={() => setShowMobileMore(true)}>
          {profileAvatarUrl ? <img src={profileAvatarUrl} alt="" /> : (profileName.charAt(0).toUpperCase() || "•")}
        </button>
      </header>
      <nav className="mobileTabBar" aria-label="Mobile navigation">
        <button type="button" className={activeTab === "overview" && !lockedTab ? "active" : ""} aria-current={activeTab === "overview" && !lockedTab ? "page" : undefined} onClick={() => { setShowMobileMore(false); setLockedTab(null); setActiveTab("overview"); }}><span className="mobileTabIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/></svg></span>Home</button>
        <button type="button" className={activeTab === "trends" || lockedTab === "trends" ? "active" : ""} aria-current={activeTab === "trends" || lockedTab === "trends" ? "page" : undefined} onClick={() => { setShowMobileMore(false); openRequiredProviderTab("trends"); }}><span className="mobileTabIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg></span>Trends</button>
        <button type="button" className={`mobileCreateTab ${activeTab === "ai-studio" || lockedTab === "ai-studio" ? "active" : ""}`} aria-label="Create in Studio" aria-current={activeTab === "ai-studio" || lockedTab === "ai-studio" ? "page" : undefined} onClick={() => { setShowMobileMore(false); openRequiredProviderTab("ai-studio"); }}><span className="mobileCreateButton" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg></span>Create</button>
        <button type="button" className={activeTab === "comments" && !lockedTab ? "active" : ""} aria-current={activeTab === "comments" && !lockedTab ? "page" : undefined} onClick={() => { setShowMobileMore(false); setLockedTab(null); setActiveTab("comments"); }}><span className="mobileTabIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg></span>Explorer</button>
        <button type="button" className={showMobileMore || ["videos", "providers", "growth", "analytics", "provider-controls", "settings", "help-support", "how-to-use"].includes(activeTab) || lockedTab === "growth" ? "active" : ""} aria-haspopup="dialog" aria-expanded={showMobileMore} onClick={() => setShowMobileMore(!showMobileMore)}><span className="mobileTabIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg></span>More</button>
      </nav>
      {showMobileMore && (
        <div className="mobileMoreSheet" role="dialog" aria-label="More features menu" onClick={(event) => { if (event.target === event.currentTarget) setShowMobileMore(false); }}>
          <div className="mobileMoreCard">
            <div className="mobileMoreHandle" aria-hidden="true" />
            <div className="mobileMoreHeader">
              <div className="mobileMoreProfile">
                <strong>More features</strong>
                <span>{profileName || "Your account"}{profileUsername ? ` · @${profileUsername}` : ""}</span>
              </div>
              <button type="button" className="mobileMoreCloseX" aria-label="Close" onClick={() => setShowMobileMore(false)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </div>
            <button type="button" onClick={() => { setShowMobileMore(false); setProviderGateNotice(""); setActiveTab("videos"); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z"/></svg></span><span className="mobileMoreLabel">Videos</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
            <button type="button" onClick={() => { setShowMobileMore(false); setActiveTab("providers"); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg></span><span className="mobileMoreLabel">Providers</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
            <button type="button" onClick={() => { setShowMobileMore(false); openRequiredProviderTab("growth"); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></svg></span><span className="mobileMoreLabel">Growth</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
            <button type="button" onClick={() => { setShowMobileMore(false); setActiveTab("analytics"); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4v16h16"/><path d="M8 15l3.5-4 3 2.5L19 8"/></svg></span><span className="mobileMoreLabel">Analytics</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
            <button type="button" onClick={() => { setShowMobileMore(false); setActiveTab("provider-controls"); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="17" r="2"/></svg></span><span className="mobileMoreLabel">AI Controls</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
            <button type="button" onClick={() => { setShowMobileMore(false); setActiveTab("settings"); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg></span><span className="mobileMoreLabel">Settings</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
            <button type="button" onClick={() => { setShowMobileMore(false); setActiveTab("how-to-use"); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></span><span className="mobileMoreLabel">How to use</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
            <button type="button" onClick={() => { setShowMobileMore(false); setActiveTab("help-support"); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5A2.5 2.5 0 1 1 12 12.5V14"/><circle cx="12" cy="17" r=".5" fill="currentColor"/></svg></span><span className="mobileMoreLabel">Help &amp; Support</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
            <div className="mobileMoreDivider" aria-hidden="true" />
            <YouTubeChannelMenu />
            <div className="mobileMoreDivider" aria-hidden="true" />
            <button type="button" className="mobileMoreLogout" onClick={() => { setShowMobileMore(false); setShowLogoutConfirm(true); }}><span className="mobileMoreIcon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3"/><path d="M16 17l5-5-5-5M21 12H9"/></svg></span><span className="mobileMoreLabel">Log out</span><span className="mobileMoreChevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6"/></svg></span></button>
          </div>
        </div>
      )}

      <main className="mainContent">
        <header
          className={`topbar ${activeTab === "overview" ? "topbarOverview" : ""} ${
            activeTab === "videos" &&
            selectedYouTubeAnalyticsVideo
              ? "analyticsTopbarHidden"
              : ""
          }`}
        >
          <div className="greetingRow">
            {activeTab !== "overview" && (
              <button type="button" className="brahmaBackButton desktopBackButton" aria-label="Go back" onClick={goBackTab}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
                <span>Back</span>
              </button>
            )}
            <div className="greetingText">
            <span className="eyebrow">Automation workspace</span>
            <h1>
              <span className="greetingDesktop">{profileName ? `Ready when you are, ${profileName}.` : "Ready when you are."}</span>
              <span className="greetingMobile">{profileName ? `Hi, ${profileName}` : "Hi there"}</span>
            </h1>

            <p className="activePlatformContext">
              YouTube
              {connectedAccounts.find(
                (account) => account.platform === "youtube"
              )?.platform_username
                ? ` · ${
                    connectedAccounts.find(
                      (account) => account.platform === "youtube"
                    )?.platform_username
                  }`
                : ""}
            </p>
            </div>
          </div>

        </header>

        {youtubeConnectionNotice && (
          <div className="providerGateNotice" role="alert">
            <strong>{youtubeConnectionNotice}</strong>
            <button
              type="button"
              className="secondaryButton"
              onClick={() => setYoutubeConnectionNotice("")}
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === "growth" && (
          <section className="platformWorkspace growthWorkspace">
            {youtubeGrowthLoading && !youtubeGrowthData && (
              <div className="youtubeComingSoon">
                <span className="cardEyebrow">BRAHMA GROWTH ENGINE</span>
                <h3>Analyzing your channel...</h3>
                <p>
                  Turning your latest YouTube performance into growth
                  intelligence.
                </p>
              </div>
            )}

            {!youtubeGrowthLoading && youtubeGrowthError && (
              <div className="youtubeComingSoon">
                <span className="cardEyebrow">BRAHMA GROWTH ENGINE</span>
                <h3>Couldn&apos;t load growth intelligence.</h3>
                <p>{youtubeGrowthError}</p>

                {youtubeGrowthReconnectRequired && (
                  <a
                    href="/api/connect/youtube"
                    className="primaryButton"
                  >
                    {youtubeGrowthNeverConnected
                      ? "Connect YouTube"
                      : "Reconnect YouTube"}
                  </a>
                )}
              </div>
            )}

            {youtubeGrowthData && (
              <>
                <section
                  className="contentSection brahmaPageHero"
                  style={{
                    padding: "30px 30px",
                    borderRadius: "22px",
                    border: "1px solid rgba(255,255,255,0.10)",
                    background:
                      "linear-gradient(135deg, #172554 0%, #1e3a8a 48%, #5b21b6 100%)",
                    color: "#ffffff",
                    boxShadow:
                      "0 18px 44px rgba(30,58,138,0.20)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: "20px",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <span className="cardEyebrow">BRAHMA GROWTH ENGINE</span>
                      <h2
                        style={{
                          marginBottom: "7px",
                          fontSize: "28px",
                          fontWeight: 800,
                          letterSpacing: "-0.02em",
                        }}
                      >
                        {youtubeGrowthData.channel?.title ?? "Your channel"}{" "}
                        <span style={{ opacity: 0.72 }}>
                          Growth Pulse
                        </span>
                      </h2>
                      <p style={{ margin: 0, opacity: 0.72 }}>
                        {youtubeGrowthData.analyzedVideos ?? 0} recent video
                        {(youtubeGrowthData.analyzedVideos ?? 0) === 1 ? "" : "s"} analyzed
                      </p>
                    </div>

                    <div
                      style={{
                        minWidth: "180px",
                        padding: "12px 14px",
                        border: "1px solid rgba(255,255,255,0.16)",
                        borderRadius: "14px",
                        background: "rgba(255,255,255,0.08)",
                      }}
                    >
                      <span
                        style={{
                          display: "block",
                          fontSize: "12px",
                          fontWeight: 800,
                          opacity: 0.9,
                          letterSpacing: "0.06em",
                          marginBottom: "6px",
                        }}
                      >
                        DATA CONFIDENCE
                      </span>
                      <strong
                        style={{
                          display: "inline-block",
                          marginTop: "2px",
                          padding: "5px 10px",
                          borderRadius: "999px",
                          background: "rgba(255,255,255,0.14)",
                          border: "1px solid rgba(255,255,255,0.12)",
                          fontSize: "14px",
                          fontWeight: 700,
                        }}
                      >
                        {growthDataConfidence?.label ?? "Low confidence"}
                      </strong>

                      <small
                        style={{
                          display: "block",
                          marginTop: "6px",
                          opacity: 0.8,
                          fontWeight: 700,
                        }}
                      >
                        {growthDataConfidence?.score ?? 0}/100 confidence
                      </small>

                      <small
                        style={{
                          display: "block",
                          marginTop: "4px",
                          opacity: 0.65,
                        }}
                      >
                        {growthDataConfidence?.detail ??
                          "More channel data is needed."}
                      </small>
                    </div>
                  </div>
                </section>

                                  <div
                  className="growthViewTabs"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    marginTop: "18px",
                    marginBottom: "22px",
                    padding: "6px",
                    borderRadius: "14px",
                    background: "rgba(148,163,184,0.08)",
                    border:
                      "1px solid rgba(148,163,184,0.12)",
                    width: "fit-content",
                    maxWidth: "100%",
                    flexWrap: "wrap",
                  }}
                >
                  {[
                    {
                      id: "overview",
                      label: "Growth Pulse",
                    },
                    {
                      id: "performance",
                      label: "Performance",
                    },
                    {
                      id: "learning",
                      label: "Learning",
                    },
                    {
                      id: "opportunities",
                      label: "Opportunities",
                    },
                  ].map((item) => {
                    const active = growthView === item.id;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`growthViewTab ${active ? "active" : ""}`}
                        onClick={() =>
                          setGrowthView(
                            item.id as
                              | "overview"
                              | "performance"
                              | "learning"
                              | "opportunities"
                          )
                        }
                        style={{
                          border: 0,
                          cursor: "pointer",
                          padding: "9px 14px",
                          borderRadius: "10px",
                          fontSize: "12px",
                          fontWeight: 800,
                          color: active
                            ? "#ffffff"
                            : "rgba(51,65,85,0.82)",
                          background: active
                            ? "linear-gradient(135deg, #2563eb, #7c3aed)"
                            : "transparent",
                          boxShadow: active
                            ? "0 6px 18px rgba(37,99,235,0.18)"
                            : "none",
                          transition:
                            "background 160ms ease, color 160ms ease, box-shadow 160ms ease",
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {growthView === "overview" && (
                  <section
                    style={{
                      marginBottom: "18px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-end",
                        justifyContent: "space-between",
                        gap: "12px",
                        flexWrap: "wrap",
                        marginBottom: "12px",
                      }}
                    >
                      <div>
                        <span
                          style={{
                            display: "block",
                            fontSize: "11px",
                            fontWeight: 800,
                            letterSpacing: "0.12em",
                            color: "var(--muted)",
                            marginBottom: "5px",
                          }}
                        >
                          CHANNEL SNAPSHOT
                        </span>

                        <strong
                          style={{
                            display: "block",
                            fontSize: "18px",
                            color: "var(--text)",
                          }}
                        >
                          Current growth position
                        </strong>
                      </div>

                      <button
                        type="button"
                        className="secondaryButton"
                        onClick={() => setGrowthView("performance")}
                      >
                        View full performance →
                      </button>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: "12px",
                      }}
                    >
                      {[
                        {
                          label: "Subscribers",
                          value: Number(
                            youtubeGrowthData.channel?.subscribers ?? 0
                          ).toLocaleString(),
                          detail: "Audience",
                        },
                        {
                          label: "Total views",
                          value: Number(
                            youtubeGrowthData.channel?.views ?? 0
                          ).toLocaleString(),
                          detail: "Lifetime reach",
                        },
                        {
                          label: "Avg views",
                          value: Math.round(
                            Number(
                              youtubeGrowthData.baseline?.averageViews ?? 0
                            )
                          ).toLocaleString(),
                          detail: "Recent baseline",
                        },
                        {
                          label: "Engagement",
                          value: `${Number(
                            youtubeGrowthData.baseline
                              ?.overallEngagementRate ?? 0
                          ).toFixed(2)}%`,
                          detail: "Recent baseline",
                        },
                      ].map((metric) => (
                        <div
                          key={metric.label}
                          style={{
                            padding: "16px 17px",
                            borderRadius: "14px",
                            background: "var(--surface-raised)",
                            border:
                              "1px solid rgba(148,163,184,0.16)",
                            boxShadow:
                              "0 8px 24px rgba(15,23,42,0.035)",
                          }}
                        >
                          <span
                            style={{
                              display: "block",
                              fontSize: "11px",
                              fontWeight: 750,
                              color: "var(--muted)",
                              marginBottom: "7px",
                            }}
                          >
                            {metric.label}
                          </span>

                          <strong
                            style={{
                              display: "block",
                              fontSize: "22px",
                              lineHeight: 1.1,
                              color: "var(--text)",
                            }}
                          >
                            {metric.value}
                          </strong>

                          <small
                            style={{
                              display: "block",
                              marginTop: "6px",
                              color: "var(--muted)",
                              fontWeight: 600,
                            }}
                          >
                            {metric.detail}
                          </small>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {growthView === "overview" && (
                  <>
                    <div
                      className="mobileStackGrid"
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(360px, 1fr))",
                        gap: "16px",
                        alignItems: "stretch",
                        marginBottom: "18px",
                      }}
                    >
                {growthBottleneck && (
<section
                    style={{
                      height: "100%",
                      boxSizing: "border-box",
                      marginTop: 0,
                      marginBottom: 0,
                      padding: "18px 20px",
                      borderRadius: "16px",
                      background:
                        growthBottleneck.label === "Early signal"
                          ? "linear-gradient(135deg, rgba(37,99,235,0.10), rgba(124,58,237,0.07))"
                          : "linear-gradient(135deg, rgba(15,23,42,0.96), rgba(30,41,59,0.94))",
                      color:
                        growthBottleneck.label === "Early signal"
                          ? "var(--foreground)"
                          : "white",
                      border:
                        growthBottleneck.label === "Early signal"
                          ? "1px solid rgba(37,99,235,0.18)"
                          : "1px solid transparent",
                    }}
                  >
                    <span
                      style={{
                        display: "block",
                        fontSize: "11px",
                        fontWeight: 700,
                        letterSpacing: "0.12em",
                        opacity: 0.65,
                        marginBottom: "7px",
                      }}
                    >
                      GROWTH BOTTLENECK
                    </span>

                    <strong
                      style={{
                        display: "block",
                        fontSize: "20px",
                        marginBottom: "6px",
                      }}
                    >
                      {growthBottleneck.label}
                    </strong>

                    <small
                      style={{
                        display: "block",
                        marginBottom: "8px",
                        opacity: 0.68,
                        fontWeight: 600,
                      }}
                    >
                      Based on {growthDataConfidence?.score ?? 0}/100 data confidence
                    </small>

                    <p
                      style={{
                        margin: 0,
                        maxWidth: "820px",
                        lineHeight: 1.6,
                        opacity: 0.78,
                      }}
                    >
                      {growthBottleneck.detail}
                    </p>
                  </section>
                )}

                {exploreExploitMix && (
                  <section
                    className="contentSection"
                    style={{
                      height: "100%",
                      boxSizing: "border-box",
                      padding: "20px 22px",
                      marginTop: 0,
                      marginBottom: 0,
                      borderRadius: "18px",
                      border:
                        "1px solid rgba(124,58,237,0.16)",
                      background:
                        "linear-gradient(135deg, rgba(124,58,237,0.075), rgba(37,99,235,0.045))",
                      boxShadow:
                        "0 8px 24px rgba(76,29,149,0.035)",
                    }}
                  >
                    <div className="sectionHeading">
                      <div>
                        <span className="cardEyebrow">
                          CONTENT STRATEGY MIX
                        </span>
                        <h2>Explore vs Exploit</h2>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        height: "14px",
                        overflow: "hidden",
                        borderRadius: "999px",
                        marginBottom: "14px",
                        background: "rgba(148,163,184,0.16)",
                      }}
                    >
                      <div
                        style={{
                          width: `${exploreExploitMix.exploit}%`,
                          background: "rgba(37,99,235,0.9)",
                        }}
                      />
                      <div
                        style={{
                          width: `${exploreExploitMix.explore}%`,
                          background: "rgba(124,58,237,0.85)",
                        }}
                      />
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: "12px",
                        flexWrap: "wrap",
                        marginBottom: "10px",
                      }}
                    >
                      <strong>
                        Exploit {exploreExploitMix.exploit}% · proven themes
                      </strong>

                      <strong>
                        Explore {exploreExploitMix.explore}% · new opportunities
                      </strong>
                    </div>

                    <p
                      style={{
                        margin: 0,
                        opacity: 0.75,
                        lineHeight: 1.6,
                      }}
                    >
                      {exploreExploitMix.note}
                    </p>
                  </section>
                )}

                    </div>

                    <section
                      style={{
                        padding: "20px 22px",
                        borderRadius: "18px",
                        border:
                          "1px solid rgba(37,99,235,0.14)",
                        background:
                          "linear-gradient(135deg, rgba(37,99,235,0.06), rgba(124,58,237,0.045))",
                        marginBottom: "18px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "18px",
                          flexWrap: "wrap",
                        }}
                      >
                        <div
                          style={{
                            flex: "1 1 520px",
                            minWidth: 0,
                          }}
                        >
                          <span
                            style={{
                              display: "block",
                              fontSize: "11px",
                              fontWeight: 800,
                              letterSpacing: "0.12em",
                              color: "rgba(37,99,235,0.76)",
                              marginBottom: "7px",
                            }}
                          >
                            NEXT BEST ACTION
                          </span>

                          {nextGrowthRecommendation ? (
                            <>
                              <strong
                                style={{
                                  display: "block",
                                  fontSize: "19px",
                                  lineHeight: 1.4,
                                  color: "var(--text)",
                                  marginBottom: "8px",
                                }}
                              >
                                {nextGrowthRecommendation.video.title}
                              </strong>

                              <div
                                style={{
                                  display: "flex",
                                  gap: "8px",
                                  flexWrap: "wrap",
                                  marginBottom: "10px",
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: 750,
                                    padding: "5px 8px",
                                    borderRadius: "999px",
                                    background:
                                      "rgba(37,99,235,0.08)",
                                    color:
                                      "rgba(29,78,216,0.88)",
                                  }}
                                >
                                  Opportunity{" "}
                                  {nextGrowthRecommendation.opportunityScore}/100
                                </span>

                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: 750,
                                    padding: "5px 8px",
                                    borderRadius: "999px",
                                    background:
                                      "rgba(34,197,94,0.09)",
                                    color:
                                      "rgba(21,128,61,0.90)",
                                  }}
                                >
                                  Channel fit{" "}
                                  {nextGrowthRecommendation.channelFit}%
                                </span>

                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: 750,
                                    padding: "5px 8px",
                                    borderRadius: "999px",
                                    background:
                                      "rgba(124,58,237,0.08)",
                                    color:
                                      "rgba(109,40,217,0.88)",
                                  }}
                                >
                                  Trend{" "}
                                  {nextGrowthRecommendation.video.trendScore}/100
                                </span>
                              </div>

                              <p
                                style={{
                                  margin: 0,
                                  color: "var(--text-soft)",
                                  fontSize: "13px",
                                  lineHeight: 1.6,
                                }}
                              >
                                Best current channel-fit opportunity that
                                clears Brahma&apos;s recommendation guardrail.
                                Open Opportunities to review the full market
                                context before creating.
                              </p>
                            </>
                          ) : (
                            <>
                              <strong
                                style={{
                                  display: "block",
                                  fontSize: "17px",
                                  color: "var(--text)",
                                  marginBottom: "7px",
                                }}
                              >
                                No channel-fit recommendation yet
                              </strong>

                              <p
                                style={{
                                  margin: 0,
                                  color: "var(--text-soft)",
                                  fontSize: "13px",
                                  lineHeight: 1.6,
                                }}
                              >
                                Brahma is seeing market signals, but none
                                currently clear the channel-fit guardrail.
                                Review exploration candidates separately.
                              </p>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          className="primaryButton"
                          onClick={() =>
                            setGrowthView("opportunities")
                          }
                        >
                          Open Opportunities →
                        </button>
                      </div>
                    </section>
                  </>
                )}

                                {growthView === "learning" && (
                  <section
                    className="contentSection learningHealthPanel"
                  >
                    <div className="learningHealthHeader">
                      <div>
                        <span className="cardEyebrow">
                          LEARNING HEALTH
                        </span>

                        <h2>
                          Channel learning system
                        </h2>

                        <p>
                          Track how much real publishing evidence
                          Brahma has collected and which measurement
                          checkpoints still need attention.
                        </p>
                      </div>

                      <div
                        className={`learningConfidenceBadge learningConfidence-${growthLearningHealth.confidence}`}
                      >
                        <span />
                        {growthLearningHealth.confidence ===
                        "none"
                          ? "Building evidence"
                          : `${growthLearningHealth.confidence} confidence`}
                      </div>
                    </div>

                    <div className="learningHealthSummary">
                      <div className="learningHealthHeroCard learningHealthTracked">
                        <div className="learningHealthCardIcon">
                          ◎
                        </div>

                        <div>
                          <span>VIDEOS TRACKED</span>
                          <strong>
                            {
                              growthLearningHealth.trackedVideos
                            }
                          </strong>
                          <small>
                            Published videos in active memory
                          </small>
                        </div>
                      </div>

                      <div className="learningHealthHeroCard learningHealthLearned">
                        <div className="learningHealthCardIcon">
                          ✓
                        </div>

                        <div>
                          <span>LEARNING COMPLETE</span>
                          <strong>
                            {
                              growthLearningHealth.learnedVideos
                            }
                          </strong>
                          <small>
                            Videos contributing measured evidence
                          </small>
                        </div>
                      </div>

                      <div className="learningCoverageCard">
                        <div className="learningCoverageHeader">
                          <div>
                            <span>CHECKPOINT COVERAGE</span>
                            <strong>
                              Measurement progress
                            </strong>
                          </div>

                          <small>
                            24h · 72h · 7d
                          </small>
                        </div>

                        <div className="learningCoverageMetrics">
                          <div>
                            <span>24 HOURS</span>
                            <strong>
                              {
                                growthLearningHealth.captured24h
                              }
                            </strong>
                            <small>captured</small>
                          </div>

                          <div>
                            <span>72 HOURS</span>
                            <strong>
                              {
                                growthLearningHealth.captured72h
                              }
                            </strong>
                            <small>captured</small>
                          </div>

                          <div>
                            <span>7 DAYS</span>
                            <strong>
                              {
                                growthLearningHealth.captured7d
                              }
                            </strong>
                            <small>captured</small>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="learningAttentionHeader">
                      <div>
                        <span>CHECKPOINT QUEUE</span>
                        <strong>
                          Measurement activity
                        </strong>
                      </div>

                      <small>
                        Select a status to inspect its videos
                      </small>
                    </div>

                    <div className="learningAttentionGrid">
                      <button
                        type="button"
                        className={`learningStatusCard learningStatusWaiting ${
                          growthLearningHealthDetail ===
                          "waiting"
                            ? "active"
                            : ""
                        }`}
                        onClick={() =>
                          setGrowthLearningHealthDetail(
                            growthLearningHealthDetail ===
                              "waiting"
                              ? null
                              : "waiting"
                          )
                        }
                      >
                        <span className="learningStatusDot" />

                        <div>
                          <span>UPCOMING</span>
                          <strong>
                            {
                              growthLearningHealth.waitingCheckpoints
                            }
                          </strong>
                          <small>
                            Scheduled checkpoints
                          </small>
                        </div>

                        <span className="learningStatusArrow">
                          →
                        </span>
                      </button>

                      <button
                        type="button"
                        className={`learningStatusCard learningStatusDue ${
                          growthLearningHealthDetail ===
                          "due"
                            ? "active"
                            : ""
                        }`}
                        onClick={() =>
                          setGrowthLearningHealthDetail(
                            growthLearningHealthDetail ===
                              "due"
                              ? null
                              : "due"
                          )
                        }
                      >
                        <span className="learningStatusDot" />

                        <div>
                          <span>DUE NOW</span>
                          <strong>
                            {
                              growthLearningHealth.dueCheckpoints
                            }
                          </strong>
                          <small>
                            Ready to measure
                          </small>
                        </div>

                        <span className="learningStatusArrow">
                          →
                        </span>
                      </button>

                      <button
                        type="button"
                        className={`learningStatusCard learningStatusMissed ${
                          growthLearningHealthDetail ===
                          "missed"
                            ? "active"
                            : ""
                        }`}
                        onClick={() =>
                          setGrowthLearningHealthDetail(
                            growthLearningHealthDetail ===
                              "missed"
                              ? null
                              : "missed"
                          )
                        }
                      >
                        <span className="learningStatusDot" />

                        <div>
                          <span>NEEDS ATTENTION</span>
                          <strong>
                            {
                              growthLearningHealth.missedCheckpoints
                            }
                          </strong>
                          <small>
                            Missed checkpoints
                          </small>
                        </div>

                        <span className="learningStatusArrow">
                          →
                        </span>
                      </button>

                      <button
                        type="button"
                        className={`learningStatusCard learningStatusRecovered ${
                          growthLearningHealthDetail ===
                          "recovered"
                            ? "active"
                            : ""
                        }`}
                        onClick={() =>
                          setGrowthLearningHealthDetail(
                            growthLearningHealthDetail ===
                              "recovered"
                              ? null
                              : "recovered"
                          )
                        }
                      >
                        <span className="learningStatusDot" />

                        <div>
                          <span>RECOVERED</span>
                          <strong>
                            {
                              growthLearningHealth.recoveredCheckpoints
                            }
                          </strong>
                          <small>
                            Late measurements saved
                          </small>
                        </div>

                        <span className="learningStatusArrow">
                          →
                        </span>
                      </button>
                    </div>

                    {growthLearningHealthDetail &&
                      (() => {
                        const items =
                          growthLearningHealthDetail ===
                          "waiting"
                            ? growthLearningHealth
                                .waitingItems
                            : growthLearningHealthDetail ===
                                "due"
                              ? growthLearningHealth
                                  .dueItems
                              : growthLearningHealthDetail ===
                                  "missed"
                                ? growthLearningHealth
                                    .missedItems
                                : growthLearningHealth
                                    .recoveredItems;

                        const label =
                          growthLearningHealthDetail ===
                          "waiting"
                            ? "Upcoming checkpoints"
                            : growthLearningHealthDetail ===
                                "due"
                              ? "Checkpoints due now"
                              : growthLearningHealthDetail ===
                                  "missed"
                                ? "Checkpoints needing attention"
                                : "Recovered checkpoints";

                        return (
                          <div className="learningHealthDetail">
                            <div className="learningHealthDetailHeader">
                              <div>
                                <span>
                                  SELECTED STATUS
                                </span>
                                <strong>
                                  {label}
                                </strong>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setGrowthLearningHealthDetail(
                                    null
                                  )
                                }
                                aria-label="Close checkpoint details"
                              >
                                ×
                              </button>
                            </div>

                            {items.length === 0 ? (
                              <div className="learningHealthEmpty">
                                <span>✓</span>
                                <div>
                                  <strong>
                                    Nothing requires action
                                  </strong>
                                  <p>
                                    No videos are currently in
                                    this checkpoint state.
                                  </p>
                                </div>
                              </div>
                            ) : (
                              <div className="learningHealthDetailList">
                                {items.map((item) => (
                                  <div
                                    key={`${item.projectId}-${item.checkpoint}`}
                                  >
                                    <div>
                                      <strong>
                                        {item.title}
                                      </strong>
                                      <small>
                                        Published learning video
                                      </small>
                                    </div>

                                    <span>
                                      {item.checkpoint}
                                    </span>

                                    <small>
                                      {item.ageHours.toFixed(
                                        1
                                      )}
                                      h old
                                    </small>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                    <div className="learningHealthFooter">
                      <span className="learningHealthPulse" />

                      <div>
                        <strong>
                          Learning system active
                        </strong>

                        <small>
                          {growthLearningHealth.lastLearningUpdate
                            ? `Last updated ${new Date(
                                growthLearningHealth.lastLearningUpdate
                              ).toLocaleString()}`
                            : "Waiting for the first completed measurement."}
                        </small>
                      </div>
                    </div>
                  </section>
                )}

{growthView === "learning" && (
                  <section
                    className="contentSection"
                    style={{
                      padding: "22px",
                      marginBottom: "14px",
                      borderRadius: "20px",
                      border:
                        "1px solid rgba(148,163,184,0.16)",
                      background:
                        "var(--surface)",
                      boxShadow:
                        "0 18px 55px rgba(15,23,42,0.055)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: "18px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ maxWidth: "720px" }}>
                        <span className="cardEyebrow">
                          LEARNING MEMORY
                        </span>

                        <h2
                          style={{
                            marginTop: "7px",
                            marginBottom: 0,
                            letterSpacing: "-0.025em",
                          }}
                        >
                          Published video intelligence
                        </h2>

                        <p
                          style={{
                            marginTop: "8px",
                            marginBottom: 0,
                            color: "var(--muted)",
                            lineHeight: 1.55,
                            fontSize: "14px",
                          }}
                        >
                          Brahma learns from the real performance of
                          your Growth, Trends and My Script videos.
                        </p>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "9px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "7px",
                            minHeight: "36px",
                            padding: "0 12px",
                            borderRadius: "11px",
                            color: "#1e40af",
                            background: "rgba(37,99,235,0.08)",
                            border:
                              "1px solid rgba(37,99,235,0.12)",
                            fontSize: "12px",
                            fontWeight: 800,
                          }}
                        >
                          <span
                            style={{
                              width: "7px",
                              height: "7px",
                              borderRadius: "999px",
                              background: "#2563eb",
                              boxShadow:
                                "0 0 0 4px rgba(37,99,235,0.10)",
                            }}
                          />
                          {savedLearningVideos.length} tracked
                        </span>

                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            minHeight: "36px",
                            padding: "0 12px",
                            borderRadius: "11px",
                            color: "#047857",
                            background: "rgba(16,185,129,0.08)",
                            border:
                              "1px solid rgba(16,185,129,0.14)",
                            fontSize: "12px",
                            fontWeight: 800,
                          }}
                        >
                          {
                            savedLearningVideos.filter(
                              (video) =>
                                video.learning_status === "learned"
                            ).length
                          }{" "}
                          learned
                        </span>
                      </div>
                    </div>

                    <details
                      style={{
                        marginTop: "18px",
                        borderRadius: "14px",
                        border:
                          "1px solid rgba(37,99,235,0.13)",
                        background: "rgba(37,99,235,0.035)",
                        overflow: "hidden",
                      }}
                    >
                      <summary
                        style={{
                          minHeight: "46px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "12px",
                          padding: "0 15px",
                          cursor: "pointer",
                          color: "#1d4ed8",
                          fontSize: "13px",
                          fontWeight: 800,
                          listStyle: "none",
                        }}
                      >
                        <span>＋ Add a published video</span>
                        <span
                          style={{
                            color: "var(--muted)",
                            fontSize: "12px",
                            fontWeight: 650,
                          }}
                        >
                          Track another result
                        </span>
                      </summary>

                      <div
                        className="mobileStackGrid"
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "minmax(190px, 0.85fr) minmax(260px, 1.35fr) auto",
                          gap: "10px",
                          padding: "12px",
                          borderTop:
                            "1px solid rgba(37,99,235,0.10)",
                        }}
                      >
                        <select
                          value={growthMemoryProjectId}
                          onChange={(event) => {
                            const projectId =
                              event.target.value;

                            const selectedProject =
                              savedYoutubeProjects.find(
                                (project) =>
                                  project.id === projectId
                              );

                            setGrowthMemoryProjectId(
                              projectId
                            );

                            setGrowthMemoryNewVideoInput(
                              selectedProject
                                ?.published_video_id ||
                                selectedProject
                                  ?.render_result
                                  ?.publishedVideoId ||
                                ""
                            );

                            setGrowthMemoryError("");
                          }}
                          style={{
                            width: "100%",
                            minHeight: "42px",
                            padding: "0 12px",
                            borderRadius: "10px",
                            border:
                              "1px solid rgba(148,163,184,0.28)",
                            background: "var(--surface)",
                            fontSize: "13px",
                            fontWeight: 650,
                            outline: "none",
                          }}
                        >
                          <option value="">
                            {savedYoutubeProjects.some(
                              (project) =>
                                Boolean(
                                  project.published_video_id ||
                                    project.render_result
                                      ?.publishedVideoId
                                ) &&
                                !savedLearningVideos.some(
                                  (video) =>
                                    video.project_id ===
                                    project.id
                                )
                            )
                              ? "Optional: choose a Brahma project"
                              : "No unused Brahma projects — paste a link"}
                          </option>

                          {savedYoutubeProjects
                            .filter((project) =>
                              Boolean(
                                project.published_video_id ||
                                  project.render_result
                                    ?.publishedVideoId
                              )
                            )
                            .filter(
                              (project) =>
                                !savedLearningVideos.some(
                                  (video) =>
                                    video.project_id ===
                                    project.id
                                )
                            )
                            .map((project) => (
                              <option
                                key={project.id}
                                value={project.id}
                              >
                                {getStudioSourceLabel(
                                  project.source_type,
                                  "prefix"
                                )}
                                {project.render_result
                                  ?.publishMetadata?.title ||
                                  project.generated_script?.title ||
                                  project.source_video_title}
                              </option>
                            )
                          )}
                        </select>

                        <input
                          value={growthMemoryNewVideoInput}
                          onChange={(event) => {
                            setGrowthMemoryNewVideoInput(
                              event.target.value
                            );
                            setGrowthMemoryError("");
                          }}
                          placeholder="Paste YouTube video link or ID"
                          style={{
                            width: "100%",
                            minHeight: "42px",
                            padding: "0 13px",
                            borderRadius: "10px",
                            border:
                              "1px solid rgba(148,163,184,0.28)",
                            background: "var(--surface)",
                            fontSize: "13px",
                            outline: "none",
                          }}
                        />

                        <button
                          type="button"
                          className="primaryButton"
                          disabled={
                            growthMemoryAdding ||
                            !growthMemoryNewVideoInput.trim()
                          }
                          style={{
                            opacity:
                              growthMemoryAdding ||
                              !growthMemoryNewVideoInput.trim()
                                ? 0.55
                                : 1,
                            cursor:
                              growthMemoryAdding ||
                              !growthMemoryNewVideoInput.trim()
                                ? "not-allowed"
                                : "pointer",
                          }}
                          onClick={() =>
                            void addGrowthLearningVideo()
                          }
                        >
                          {growthMemoryAdding
                            ? "Saving to Learning Memory..."
                            : "Add to Learning Memory"}
                        </button>
                      </div>
                    </details>

                    {growthMemoryError && (
                      <p
                        className="errorText"
                        style={{
                          marginTop: "12px",
                          marginBottom: 0,
                        }}
                      >
                        {growthMemoryError}
                      </p>
                    )}

                    {savedLearningVideos.length > 3 && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                          marginTop: "14px",
                          flexWrap: "wrap",
                        }}
                      >
                        <div>
                          {learningMemoryExpanded ? (
                            <input
                              type="search"
                              value={learningMemorySearch}
                              onChange={(event) =>
                                setLearningMemorySearch(
                                  event.target.value
                                )
                              }
                              placeholder="Search published videos..."
                              style={{
                                width: "min(360px, 78vw)",
                                minHeight: "40px",
                                padding: "0 13px",
                                borderRadius: "11px",
                                border:
                                  "1px solid rgba(148,163,184,0.24)",
                                background: "var(--surface)",
                                outline: "none",
                              }}
                            />
                          ) : (
                            <span
                              style={{
                                color: "var(--muted)",
                                fontSize: "12px",
                                fontWeight: 650,
                              }}
                            >
                              Showing the latest 3 of{" "}
                              {savedLearningVideos.length}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          className={
                            learningMemoryExpanded
                              ? "secondaryButton"
                              : "primaryButton"
                          }
                          onClick={() => {
                            setLearningMemoryExpanded(
                              (current) => !current
                            );
                            setLearningMemorySearch("");
                          }}
                        >
                          {learningMemoryExpanded
                            ? "← Back to preview"
                            : "See all videos →"}
                        </button>
                      </div>
                    )}

                    {learningMemoryExpanded &&
                      learningMemorySearchQuery &&
                      filteredLearningMemoryVideos.length === 0 && (
                        <div
                          className="emptyState"
                          style={{ marginTop: "14px" }}
                        >
                          No published videos match this search.
                        </div>
                      )}

                    {savedLearningVideos.length === 0 ? (
                      <div
                        className="emptyState"
                        style={{
                          marginTop: "16px",
                          minHeight: "150px",
                          borderRadius: "16px",
                        }}
                      >
                        No published videos are being tracked yet.
                      </div>
                    ) : (
                      <div
                        style={{
                          display: "grid",
                          gap: "10px",
                          marginTop: "16px",
                        }}
                      >
                        {visibleLearningMemoryVideos.map((video) => {
                          const sourceProject =
                            savedYoutubeProjects.find(
                              (project) =>
                                project.id === video.project_id
                            );

                          const sourceType =
                            sourceProject?.source_type ?? "manual";

                          const sourceLabel =
                            sourceType === "growth"
                              ? "Growth"
                              : sourceType === "trends"
                                ? "Trends"
                                : "My Script";

                          const sourceColor =
                            sourceType === "growth"
                              ? "#2563eb"
                              : sourceType === "trends"
                                ? "#7c3aed"
                                : "#0f766e";

                          const performance =
                            video.actual_performance_ratio !== null
                              ? Number(
                                  video.actual_performance_ratio
                                )
                              : null;

                          const learned =
                            video.learning_status === "learned";

                          return (
                            <article
                              key={video.id}
                              style={{
                                display: "grid",
                                gridTemplateColumns:
                                  "minmax(130px, 164px) minmax(0, 1fr)",
                                gap: "16px",
                                padding: "14px",
                                borderRadius: "16px",
                                background: "var(--surface)",
                                border: learned
                                  ? "1px solid rgba(16,185,129,0.17)"
                                  : "1px solid rgba(148,163,184,0.17)",
                                boxShadow:
                                  "0 8px 25px rgba(15,23,42,0.035)",
                              }}
                            >
                              <a
                                href={
                                  video.published_video_url ||
                                  `https://youtu.be/${video.published_video_id}`
                                }
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  display: "block",
                                  position: "relative",
                                  alignSelf: "start",
                                  aspectRatio: "16 / 9",
                                  borderRadius: "12px",
                                  overflow: "hidden",
                                  background:
                                    "linear-gradient(135deg, #0f172a, #1e3a8a)",
                                }}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                                <img
                                  src={`https://i.ytimg.com/vi/${video.published_video_id}/mqdefault.jpg`}
                                  alt=""
                                  loading="lazy"
                                  style={{
                                    width: "100%",
                                    height: "100%",
                                    objectFit: "cover",
                                    display: "block",
                                  }}
                                />

                                <span
                                  style={{
                                    position: "absolute",
                                    left: "8px",
                                    bottom: "8px",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    padding: "4px 7px",
                                    borderRadius: "7px",
                                    color: "#ffffff",
                                    background: "rgba(15,23,42,0.82)",
                                    backdropFilter: "blur(7px)",
                                    fontSize: "10px",
                                    fontWeight: 800,
                                  }}
                                >
                                  Open on YouTube ↗
                                </span>
                              </a>

                              <div style={{ minWidth: 0 }}>
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "flex-start",
                                    justifyContent: "space-between",
                                    gap: "12px",
                                  }}
                                >
                                  <div style={{ minWidth: 0 }}>
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "7px",
                                        flexWrap: "wrap",
                                      }}
                                    >
                                      <span
                                        style={{
                                          padding: "4px 7px",
                                          borderRadius: "7px",
                                          color: sourceColor,
                                          background: `${sourceColor}12`,
                                          border: `1px solid ${sourceColor}20`,
                                          fontSize: "10px",
                                          fontWeight: 850,
                                          textTransform: "uppercase",
                                          letterSpacing: "0.04em",
                                        }}
                                      >
                                        {sourceLabel}
                                      </span>

                                      <span
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: "5px",
                                          padding: "4px 8px",
                                          borderRadius: "999px",
                                          color: learned
                                            ? "#047857"
                                            : "#475569",
                                          background: learned
                                            ? "rgba(16,185,129,0.09)"
                                            : "rgba(148,163,184,0.10)",
                                          fontSize: "10px",
                                          fontWeight: 850,
                                          textTransform: "capitalize",
                                        }}
                                      >
                                        {learned && (
                                          <span
                                            style={{
                                              width: "6px",
                                              height: "6px",
                                              borderRadius: "999px",
                                              background: "#10b981",
                                            }}
                                          />
                                        )}

                                        {learned &&
                                        video.actual_performance_ratio ===
                                          null
                                          ? "Baseline learned"
                                          : video.learning_status}
                                      </span>
                                    </div>

                                    <strong
                                      style={{
                                        display: "block",
                                        marginTop: "8px",
                                        color: "var(--text)",
                                        fontSize: "15px",
                                        lineHeight: 1.35,
                                        letterSpacing: "-0.012em",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                      }}
                                      title={
                                        video.youtube_title ||
                                        video.published_video_id
                                      }
                                    >
                                      {video.youtube_title ||
                                        video.published_video_id}
                                    </strong>

                                    <div
                                      style={{
                                        marginTop: "4px",
                                        color: "var(--muted)",
                                        fontSize: "11px",
                                        fontWeight: 600,
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                      }}
                                      title={
                                        sourceProject?.source_video_title ||
                                        "Unknown project"
                                      }
                                    >
                                      Source:{" "}
                                      {sourceProject
                                        ?.source_video_title ||
                                        "Unknown project"}
                                    </div>
                                  </div>

                                  <span
                                    style={{
                                      flexShrink: 0,
                                      color: "var(--muted)",
                                      fontSize: "10px",
                                      fontWeight: 700,
                                    }}
                                  >
                                    {video.published_video_id}
                                  </span>
                                </div>

                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "stretch",
                                    gap: "8px",
                                    marginTop: "12px",
                                    flexWrap: "wrap",
                                  }}
                                >
                                  {[
                                    {
                                      label: "Views",
                                      value:
                                        video.actual_views !== null
                                          ? Number(
                                              video.actual_views
                                            ).toLocaleString()
                                          : "—",
                                    },
                                    {
                                      label: "Performance",
                                      value:
                                        performance !== null
                                          ? `${performance.toFixed(2)}×`
                                          : "Baseline",
                                    },
                                    {
                                      label: "Last synced",
                                      value: video.measured_at
                                        ? new Date(
                                            video.measured_at
                                          ).toLocaleString()
                                        : "Not synced",
                                    },
                                  ].map((metric) => (
                                    <div
                                      key={metric.label}
                                      style={{
                                        minWidth:
                                          metric.label ===
                                          "Last synced"
                                            ? "175px"
                                            : "95px",
                                        padding: "8px 10px",
                                        borderRadius: "10px",
                                        background: "var(--surface-raised)",
                                        border:
                                          "1px solid rgba(148,163,184,0.14)",
                                      }}
                                    >
                                      <span
                                        style={{
                                          display: "block",
                                          color: "var(--muted)",
                                          fontSize: "9px",
                                          fontWeight: 800,
                                          textTransform: "uppercase",
                                          letterSpacing: "0.045em",
                                        }}
                                      >
                                        {metric.label}
                                      </span>

                                      <strong
                                        style={{
                                          display: "block",
                                          marginTop: "3px",
                                          color: "var(--text)",
                                          fontSize:
                                            metric.label === "Views"
                                              ? "14px"
                                              : "12px",
                                          lineHeight: 1.25,
                                        }}
                                      >
                                        {metric.value}
                                      </strong>
                                    </div>
                                  ))}
                                </div>

                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: "10px",
                                    marginTop: "10px",
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "6px",
                                      flexWrap: "wrap",
                                    }}
                                  >
                                    {[
                                      {
                                        label: "24h",
                                        complete: Boolean(
                                          video.measured_24h_at
                                        ),
                                      },
                                      {
                                        label: "72h",
                                        complete: Boolean(
                                          video.measured_72h_at
                                        ),
                                      },
                                      {
                                        label: "7d",
                                        complete: Boolean(
                                          video.measured_7d_at
                                        ),
                                      },
                                    ].map((checkpoint) => (
                                      <span
                                        key={checkpoint.label}
                                        style={{
                                          padding: "4px 7px",
                                          borderRadius: "7px",
                                          color: checkpoint.complete
                                            ? "#047857"
                                            : "#64748b",
                                          background: checkpoint.complete
                                            ? "rgba(16,185,129,0.08)"
                                            : "rgba(148,163,184,0.08)",
                                          border:
                                            "1px solid rgba(148,163,184,0.11)",
                                          fontSize: "10px",
                                          fontWeight: 800,
                                        }}
                                      >
                                        {checkpoint.complete
                                          ? "✓ "
                                          : "○ "}
                                        {checkpoint.label}
                                      </span>
                                    ))}

                                    {video.recovered_at && (
                                      <span
                                        style={{
                                          padding: "4px 7px",
                                          borderRadius: "7px",
                                          color: "#1d4ed8",
                                          background:
                                            "rgba(37,99,235,0.08)",
                                          fontSize: "10px",
                                          fontWeight: 800,
                                        }}
                                      >
                                        ↗ Recovered
                                      </span>
                                    )}
                                  </div>

                                  {growthMemoryEditingId !==
                                    video.id && (
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "7px",
                                        flexWrap: "wrap",
                                      }}
                                    >
                                      <button
                                        type="button"
                                        className="primaryButton"
                                        disabled={
                                          growthMemorySyncingId ===
                                          video.id
                                        }
                                        onClick={() =>
                                          void syncGrowthLearningVideo(
                                            video
                                          )
                                        }
                                        style={{
                                          minHeight: "34px",
                                          padding: "0 11px",
                                          fontSize: "11px",
                                        }}
                                      >
                                        {growthMemorySyncingId ===
                                        video.id
                                          ? "Syncing..."
                                          : "Sync results"}
                                      </button>

                                      <button
                                        type="button"
                                        className="secondaryButton"
                                        onClick={() => {
                                          setGrowthMemoryEditingId(
                                            video.id
                                          );
                                          setGrowthMemoryEditingInput(
                                            video.published_video_url ||
                                              video.published_video_id
                                          );
                                        }}
                                        style={{
                                          minHeight: "34px",
                                          padding: "0 10px",
                                          fontSize: "11px",
                                        }}
                                      >
                                        Edit
                                      </button>

                                      <button
                                        type="button"
                                        className="secondaryButton"
                                        disabled={
                                          growthMemoryDeletingId ===
                                          video.id
                                        }
                                        onClick={() =>
                                          void deleteGrowthLearningVideo(
                                            video.id
                                          )
                                        }
                                        style={{
                                          minHeight: "34px",
                                          padding: "0 10px",
                                          color: "#b91c1c",
                                          fontSize: "11px",
                                        }}
                                      >
                                        {growthMemoryDeletingId ===
                                        video.id
                                          ? "Deleting..."
                                          : "Delete"}
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {growthMemoryEditingId ===
                                  video.id && (
                                  <div
                                    className="mobileStackGrid"
                                    style={{
                                      display: "grid",
                                      gridTemplateColumns:
                                        "minmax(220px, 1fr) auto auto",
                                      gap: "8px",
                                      marginTop: "10px",
                                      padding: "10px",
                                      borderRadius: "11px",
                                      background:
                                        "rgba(37,99,235,0.04)",
                                      border:
                                        "1px solid rgba(37,99,235,0.10)",
                                    }}
                                  >
                                    <input
                                      value={
                                        growthMemoryEditingInput
                                      }
                                      onChange={(event) =>
                                        setGrowthMemoryEditingInput(
                                          event.target.value
                                        )
                                      }
                                      placeholder="YouTube video link or ID"
                                    />

                                    <button
                                      type="button"
                                      className="primaryButton"
                                      disabled={
                                        growthMemorySaving ||
                                        !growthMemoryEditingInput.trim()
                                      }
                                      onClick={() =>
                                        void updateGrowthLearningVideo(
                                          video.id
                                        )
                                      }
                                    >
                                      {growthMemorySaving
                                        ? "Saving..."
                                        : "Save"}
                                    </button>

                                    <button
                                      type="button"
                                      className="secondaryButton"
                                      onClick={() => {
                                        setGrowthMemoryEditingId(null);
                                        setGrowthMemoryEditingInput("");
                                      }}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {growthView === "learning" && (
<section
                  className="contentSection learningProfilePanel"
                  style={{
                    padding: "24px",
                    marginBottom: "14px",
                    borderRadius: "18px",
                    background:
                      "linear-gradient(135deg, rgba(37,99,235,0.06), rgba(124,58,237,0.04))",
                    border:
                      "1px solid rgba(37,99,235,0.12)",
                  }}
                >
                  <div className="sectionHeading">
                    <div>
                      <span className="cardEyebrow">
                        BRAHMA LEARNING PROFILE
                      </span>
                      <h2>
                        What Brahma has learned from your channel
                      </h2>
                    </div>

                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 800,
                        textTransform:
                          growthLearningProfile.confidence === "none"
                            ? "none"
                            : "capitalize",
                        padding: "6px 10px",
                        borderRadius: "999px",
                        color:
                          growthLearningProfile.confidence === "high"
                            ? "rgba(21,128,61,0.92)"
                            : growthLearningProfile.confidence === "medium"
                              ? "rgba(180,83,9,0.92)"
                              : growthLearningProfile.confidence === "low"
                                ? "rgba(51,65,85,0.88)"
                                : "rgba(71,85,105,0.78)",
                        background:
                          growthLearningProfile.confidence === "high"
                            ? "rgba(34,197,94,0.12)"
                            : growthLearningProfile.confidence === "medium"
                              ? "rgba(245,158,11,0.12)"
                              : growthLearningProfile.confidence === "low"
                                ? "rgba(148,163,184,0.14)"
                                : "rgba(148,163,184,0.10)",
                        border:
                          "1px solid rgba(148,163,184,0.14)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {growthLearningProfile.confidence === "none"
                        ? "No evidence yet"
                        : `${growthLearningProfile.confidence} confidence`}
                    </span>
                  </div>

                  {growthLearningProfile.learnedCount === 0 ? (
                    <div
                      style={{
                        marginTop: "6px",
                        padding: "18px",
                        borderRadius: "14px",
                        background: "var(--surface-raised)",
                        border:
                          "1px solid rgba(148,163,184,0.14)",
                      }}
                    >
                      <strong
                        style={{
                          display: "block",
                          fontSize: "14px",
                          color: "var(--text)",
                          marginBottom: "6px",
                        }}
                      >
                        Waiting for real performance evidence
                      </strong>

                      <p
                        style={{
                          margin: 0,
                          color: "var(--text-soft)",
                          fontSize: "13px",
                          lineHeight: 1.65,
                        }}
                      >
                        Brahma has your published video in Learning Memory,
                        but it needs a real 24h, 72h, 7d, or recovery
                        comparison before it can learn reliable channel
                        performance patterns.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fit, minmax(165px, 1fr))",
                          gap: "12px",
                        }}
                      >
                        <div className="statCard">
                          <span>Learned videos</span>
                          <strong>
                            {growthLearningProfile.learnedCount}
                          </strong>
                        </div>

                        <div className="statCard">
                          <span>Avg predicted opportunity</span>
                          <strong>
                            {growthLearningProfile
                              .predictedOpportunityEvidenceCount > 0
                              ? `${growthLearningProfile.averagePredictedOpportunity}/100`
                              : "—"}
                          </strong>
                        </div>

                        <div className="statCard">
                          <span>Avg channel fit</span>
                          <strong>
                            {growthLearningProfile
                              .predictedChannelFitEvidenceCount > 0
                              ? `${growthLearningProfile.averagePredictedChannelFit}%`
                              : "—"}
                          </strong>
                        </div>

                        <div className="statCard">
                          <span>Avg actual performance</span>
                          <strong>
                            {growthLearningProfile.actualPerformanceEvidenceCount >
                            0
                              ? `${growthLearningProfile.averageActualPerformanceRatio}×`
                              : "—"}
                          </strong>
                        </div>

                        <div className="statCard">
                          <span>Prediction accuracy</span>
                          <strong>
                            {growthLearningProfile
                              .predictionAccuracyEvidenceCount > 0
                              ? `${growthLearningProfile.predictionAccuracy}%`
                              : "—"}
                          </strong>
                        </div>
                      </div>

                      <p
                        style={{
                          marginTop: "16px",
                          marginBottom: 0,
                          color: "var(--text-soft)",
                          fontSize: "13px",
                          lineHeight: 1.65,
                        }}
                      >
                        Future Growth scores are adjusted using similar
                        topics that Brahma has already measured on this
                        channel, weighted by evidence quality, maturity,
                        and recency.
                      </p>
                    </>
                  )}
                </section>
                )}

                {growthView === "learning" &&
                  recentGrowthLearnings.length > 0 && (
                  <section
                    className="contentSection recentLearningPanel"
                    style={{
                      padding: "20px",
                      marginBottom: "18px",
                    }}
                  >
                    <div className="sectionHeading">
                      <div>
                        <span className="cardEyebrow">
                          RECENT LEARNINGS
                        </span>
                        <h2>
                          What Brahma learned from recent uploads
                        </h2>
                      </div>
                    </div>

                    {recentGrowthLearnings.length > 3 && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                          marginBottom: "14px",
                          flexWrap: "wrap",
                        }}
                      >
                        {recentLearningExpanded ? (
                          <input
                            type="search"
                            value={recentLearningSearch}
                            onChange={(event) =>
                              setRecentLearningSearch(
                                event.target.value
                              )
                            }
                            placeholder="Search channel learnings..."
                            style={{
                              width: "min(360px, 78vw)",
                              minHeight: "40px",
                              padding: "0 13px",
                              borderRadius: "11px",
                              border:
                                "1px solid rgba(148,163,184,0.24)",
                              background: "var(--surface)",
                              outline: "none",
                            }}
                          />
                        ) : (
                          <span
                            style={{
                              color: "var(--muted)",
                              fontSize: "12px",
                              fontWeight: 650,
                            }}
                          >
                            Showing the latest 3 learnings
                          </span>
                        )}

                        <button
                          type="button"
                          className={
                            recentLearningExpanded
                              ? "secondaryButton"
                              : "primaryButton"
                          }
                          onClick={() => {
                            setRecentLearningExpanded(
                              (current) => !current
                            );
                            setRecentLearningSearch("");
                          }}
                        >
                          {recentLearningExpanded
                            ? "← Back to preview"
                            : "See all learnings →"}
                        </button>
                      </div>
                    )}

                    {recentLearningExpanded &&
                      recentLearningSearchQuery &&
                      filteredRecentGrowthLearnings.length === 0 && (
                        <div
                          className="emptyState"
                          style={{ marginBottom: "14px" }}
                        >
                          No recent learnings match this search.
                        </div>
                      )}

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(280px, 1fr))",
                        gap: "14px",
                      }}
                    >
                      {visibleRecentGrowthLearnings.map((project) => (
                        <div
                          key={project.id}
                          className="statCard"
                          style={{
                            padding: "18px",
                            borderRadius: "16px",
                            background: "var(--surface-raised)",
                            border:
                              "1px solid rgba(148,163,184,0.16)",
                            boxShadow:
                              "0 10px 28px rgba(15,23,42,0.05)",
                          }}
                        >
                          <strong
                            style={{
                              display: "block",
                              fontSize: "16px",
                              lineHeight: 1.4,
                              color: "var(--text)",
                              letterSpacing: "-0.01em",
                            }}
                          >
                            {project.source_video_title}
                          </strong>

                          <div
                            style={{
                              marginTop: "12px",
                              display: "flex",
                              gap: "8px",
                              flexWrap: "wrap",
                              alignItems: "center",
                            }}
                          >
                            {(() => {
                              const preferredPerformance =
                                getPreferredLearningPerformance(
                                  project
                                );

                              const ratio =
                                preferredPerformance?.ratio ?? null;

                              const signal =
                                ratio === null
                                  ? "Baseline"
                                  : ratio >= growthLearningConfig.strongPositivePerformanceRatio
                                    ? "Strong positive"
                                    : ratio >= growthLearningConfig.strongPerformanceRatio
                                      ? "Positive"
                                      : ratio >= growthLearningConfig.neutralPerformanceRatio
                                        ? "Neutral"
                                        : "Negative";

                              return (
                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: 800,
                                    padding: "5px 9px",
                                    borderRadius: "999px",
                                    color:
                                      ratio === null
                                        ? "rgba(71,85,105,0.88)"
                                        : ratio >= growthLearningConfig.strongPerformanceRatio
                                          ? "rgba(21,128,61,0.94)"
                                          : ratio >= growthLearningConfig.neutralPerformanceRatio
                                            ? "rgba(180,83,9,0.94)"
                                            : "rgba(185,28,28,0.94)",
                                    background:
                                      ratio === null
                                        ? "rgba(148,163,184,0.10)"
                                        : ratio >= growthLearningConfig.strongPerformanceRatio
                                          ? "rgba(34,197,94,0.10)"
                                          : ratio >= growthLearningConfig.neutralPerformanceRatio
                                            ? "rgba(245,158,11,0.10)"
                                            : "rgba(239,68,68,0.10)",
                                    border:
                                      "1px solid rgba(148,163,184,0.12)",
                                  }}
                                >
                                  {signal}
                                </span>
                              );
                            })()}

                            {(() => {
                              const preferredPerformance =
                                getPreferredLearningPerformance(
                                  project
                                );

                              if (!preferredPerformance) {
                                return null;
                              }

                              return (
                                <span
                                  style={{
                                    padding: "5px 9px",
                                    borderRadius: "999px",
                                    background:
                                      "rgba(148,163,184,0.10)",
                                    color: "var(--text-soft)",
                                    border:
                                      "1px solid rgba(148,163,184,0.12)",
                                    fontSize: "11px",
                                    fontWeight: 700,
                                  }}
                                >
                                  Actual{" "}
                                  {preferredPerformance.ratio.toFixed(2)}
                                  ×
                                  {" · "}
                                  {preferredPerformance.source ===
                                  "age-normalized"
                                    ? "age-normalized"
                                    : `${preferredPerformance.source} checkpoint`}
                                </span>
                              );
                            })()}

                            <span
                              style={{
                                padding: "5px 9px",
                                borderRadius: "999px",
                                background:
                                  "rgba(37,99,235,0.08)",
                                color: "rgba(29,78,216,0.88)",
                                border:
                                  "1px solid rgba(37,99,235,0.10)",
                                fontSize: "11px",
                                fontWeight: 700,
                              }}
                            >
                              Predicted{" "}
                              {project.predicted_opportunity_score ??
                                "—"}
                              {project.predicted_opportunity_score !== null &&
                                "/100"}
                            </span>

                            {(() => {
                              const preferredPerformance =
                                getPreferredLearningPerformance(
                                  project
                                );

                              if (
                                !hasValidLearningNumber(
                                  project.predicted_opportunity_score
                                ) ||
                                !preferredPerformance
                              ) {
                                return null;
                              }

                              const predicted = Number(
                                project.predicted_opportunity_score
                              );

                              const actual =
                                preferredPerformance.ratio;

                              const predictedStrong =
                                predicted >=
                                growthLearningConfig.strongPredictionThreshold;

                              const actuallyStrong =
                                actual >=
                                growthLearningConfig.strongPerformanceRatio;

                              const accurate =
                                predictedStrong === actuallyStrong;

                              return (
                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: 800,
                                    padding: "5px 9px",
                                    borderRadius: "999px",
                                    color: accurate
                                      ? "rgba(29,78,216,0.90)"
                                      : "rgba(180,83,9,0.92)",
                                    background: accurate
                                      ? "rgba(37,99,235,0.10)"
                                      : "rgba(245,158,11,0.10)",
                                    border:
                                      "1px solid rgba(148,163,184,0.12)",
                                  }}
                                >
                                  {accurate
                                    ? "Prediction aligned"
                                    : "Prediction missed"}
                                </span>
                              );
                            })()}

                            <span
                              style={{
                                padding: "5px 9px",
                                borderRadius: "999px",
                                background:
                                  "rgba(124,58,237,0.08)",
                                color: "rgba(109,40,217,0.88)",
                                border:
                                  "1px solid rgba(124,58,237,0.10)",
                                fontSize: "11px",
                                fontWeight: 700,
                              }}
                            >
                              Channel fit{" "}
                              {project.predicted_channel_fit !== null
                                ? `${project.predicted_channel_fit}%`
                                : "—"}
                            </span>
                          </div>

                          {project.learning_summary && (
                            <p
                              style={{
                                marginTop: "14px",
                                marginBottom: 0,
                                color: "var(--text-soft)",
                                fontSize: "13px",
                                lineHeight: 1.65,
                              }}
                            >
                              {formatLearningSummaryForDisplay(project)}
                            </p>
                          )}

                          {project.measured_at && (
                            <small
                              style={{
                                display: "block",
                                marginTop: "12px",
                                color: "var(--muted)",
                                fontSize: "11px",
                                fontWeight: 600,
                              }}
                            >
                              Measured{" "}
                              {new Date(
                                project.measured_at
                              ).toLocaleString()}
                            </small>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {growthView === "opportunities" &&
                  channelMarketFit && (
                  <section
                    className="contentSection channelMarketFitPanel"
                    style={{
                      padding: "20px",
                      marginBottom: "18px",
                    }}
                  >
                    <div className="sectionHeading">
                      <div>
                        <div className="channelMarketFitEyebrow">
                          <span className="cardEyebrow">
                            CHANNEL × MARKET FIT
                          </span>

                          <span className="channelMarketLiveBadge">
                            <span />
                            Live opportunity analysis
                          </span>
                        </div>
                        <h2>
                          How well your channel matches current demand
                        </h2>
                      </div>

                      <strong
                        style={{
                          fontSize: "24px",
                          fontWeight: 800,
                        }}
                      >
                        {channelMarketFit.averageFit}%
                      </strong>
                    </div>

                    <div
                      style={{
                        height: "10px",
                        borderRadius: "999px",
                        overflow: "hidden",
                        background: "rgba(148,163,184,0.16)",
                        marginBottom: "16px",
                      }}
                    >
                      <div
                        style={{
                          width: `${channelMarketFit.averageFit}%`,
                          height: "100%",
                          background:
                            "linear-gradient(90deg, rgba(37,99,235,0.95), rgba(124,58,237,0.9))",
                        }}
                      />
                    </div>

                    <div
                      style={{
                        padding: "14px 16px",
                        borderRadius: "12px",
                        border: "1px solid var(--border)",
                        marginBottom: "12px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: "12px",
                          alignItems: "center",
                          flexWrap: "wrap",
                          marginBottom: "8px",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "12px",
                            opacity: 0.65,
                            fontWeight: 700,
                          }}
                        >
                          BEST CURRENT MATCH
                        </span>

                        {channelMarketFit.isManual && (
                          <span
                            style={{
                              fontSize: "11px",
                              fontWeight: 700,
                              padding: "4px 8px",
                              borderRadius: "999px",
                              background: "rgba(37,99,235,0.10)",
                            }}
                          >
                            Manual pick
                          </span>
                        )}
                      </div>

                      <strong
                        style={{
                          display: "block",
                          fontSize: "17px",
                          lineHeight: 1.4,
                        }}
                      >
                        {channelMarketFit.bestTitle ??
                          "No strong channel match yet"}
                      </strong>

                      <small
                        style={{
                          display: "block",
                          marginTop: "6px",
                          opacity: 0.7,
                        }}
                      >
                        {channelMarketFit.bestFit > 0
                          ? `${channelMarketFit.bestFit}% channel fit`
                          : "Brahma needs more channel-topic overlap"}
                      </small>

                      <div
                        style={{
                          display: "flex",
                          gap: "8px",
                          alignItems: "center",
                          flexWrap: "wrap",
                          marginTop: "14px",
                        }}
                      >
                        <select
                          value={manualMarketFitVideoId ?? ""}
                          onChange={(event) =>
                            setManualMarketFitVideoId(
                              event.target.value || null
                            )
                          }
                          style={{
                            width: "100%",
                            minWidth: "260px",
                            maxWidth: "820px",
                            minHeight: "42px",
                            padding: "0 38px 0 12px",
                            borderRadius: "10px",
                            border:
                              "1px solid rgba(148,163,184,0.30)",
                            background: "var(--surface-raised)",
                            color: "var(--text)",
                            fontSize: "13px",
                            fontWeight: 650,
                            outline: "none",
                            cursor: "pointer",
                            boxShadow:
                              "0 4px 14px rgba(15,23,42,0.035)",
                          }}
                        >
                          <option value="">
                            Compare another opportunity...
                          </option>

                          {marketFitGrowthRecommendations
                            .slice(0, 30)
                            .map((item) => (
                              <option
                                key={item.video.id}
                                value={item.video.id}
                              >
                                #{item.video.rank} · {item.video.title}
                              </option>
                            ))}
                        </select>

                        {manualMarketFitVideoId && channelMarketFit.isManual && (
                          <button
                            type="button"
                            className="secondaryButton"
                            onClick={() =>
                              setManualMarketFitVideoId(null)
                            }
                          >
                            Reset to Brahma pick
                          </button>
                        )}
                      </div>
                    </div>

                    <p
                      style={{
                        margin: 0,
                        opacity: 0.76,
                        lineHeight: 1.6,
                      }}
                    >
                      {channelMarketFit.message}
                    </p>
                  </section>
                )}

                {growthView === "performance" && (
<section
                  className="statsGrid growthPerformanceMetrics"
                  style={{
                    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                  }}
                >
                  <div className="statCard">
                    <span
                        style={{
                          fontWeight: 800,
                          fontSize: "15px",
                          color: "var(--foreground)",
                        }}
                      >
                        Subscribers
                      </span>
                    <strong style={{ fontSize: "24px", fontWeight: 800 }}>
                      {Number(
                        youtubeGrowthData.channel?.subscribers ?? 0
                      ).toLocaleString()}
                    </strong>
                    <small style={{ fontWeight: 600, opacity: 0.72 }}>
                      Audience size
                    </small>
                  </div>

                  <div className="statCard">
                    <span
                        style={{
                          fontWeight: 800,
                          fontSize: "15px",
                          color: "var(--foreground)",
                        }}
                      >
                        Total views
                      </span>
                    <strong style={{ fontSize: "24px", fontWeight: 800 }}>
                      {Number(
                        youtubeGrowthData.channel?.views ?? 0
                      ).toLocaleString()}
                    </strong>
                    <small style={{ fontWeight: 600, opacity: 0.72 }}>
                      Lifetime reach
                    </small>
                  </div>

                  <div className="statCard">
                    <span
                        style={{
                          fontWeight: 800,
                          fontSize: "15px",
                          color: "var(--foreground)",
                        }}
                      >
                        Average views
                      </span>
                    <strong style={{ fontSize: "24px", fontWeight: 800 }}>
                      {Math.round(
                        Number(
                          youtubeGrowthData.baseline?.averageViews ?? 0
                        )
                      ).toLocaleString()}
                    </strong>
                    <small style={{ fontWeight: 600, opacity: 0.72 }}>
                      Recent baseline
                    </small>
                  </div>

                  <div className="statCard">
                    <span
                        style={{
                          fontWeight: 800,
                          fontSize: "15px",
                          color: "var(--foreground)",
                        }}
                      >
                        Engagement
                      </span>
                    <strong style={{ fontSize: "24px", fontWeight: 800 }}>
                      {Number(
                        youtubeGrowthData.baseline?.overallEngagementRate ?? 0
                      ).toFixed(2)}
                      %
                    </strong>
                    <small style={{ fontWeight: 600, opacity: 0.72 }}>
                      Likes + comments / views
                    </small>
                  </div>
                </section>
                )}

                {growthView === "performance" && (
<section
                  className="contentSection growthDistributionPanel"
                  style={{
                    padding: "18px 20px",
                  }}
                >
                  <div className="sectionHeading">
                    <div>
                      <span className="cardEyebrow">PERFORMANCE DISTRIBUTION</span>
                      <h2>How your recent uploads are performing</h2>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                      gap: "12px",
                    }}
                  >
                    <div className="statCard">
                      <span
                        style={{
                          fontWeight: 800,
                          fontSize: "15px",
                          color: "var(--foreground)",
                        }}
                      >
                        Winners
                      </span>
                      <strong style={{ fontSize: "22px", fontWeight: 800 }}>{youtubeGrowthData.summary?.winners ?? 0}</strong>
                      <small style={{ fontWeight: 600, opacity: 0.72 }}>
                        1.5×+ above baseline
                      </small>
                    </div>

                    <div className="statCard">
                      <span
                        style={{
                          fontWeight: 800,
                          fontSize: "15px",
                          color: "var(--foreground)",
                        }}
                      >
                        Normal
                      </span>
                      <strong style={{ fontSize: "22px", fontWeight: 800 }}>{youtubeGrowthData.summary?.normal ?? 0}</strong>
                      <small style={{ fontWeight: 600, opacity: 0.72 }}>
                        Near baseline
                      </small>
                    </div>

                    <div className="statCard">
                      <span
                        style={{
                          fontWeight: 800,
                          fontSize: "15px",
                          color: "var(--foreground)",
                        }}
                      >
                        Underperformers
                      </span>
                      <strong style={{ fontSize: "22px", fontWeight: 800 }}>
                        {youtubeGrowthData.summary?.underperformers ?? 0}
                      </strong>
                      <small style={{ fontWeight: 600, opacity: 0.72 }}>
                        Below 0.75× baseline
                      </small>
                    </div>
                  </div>
                </section>
                )}

                {growthView === "performance" && (
<section
                  className="contentSection growthTopPerformersPanel"
                  style={{
                    padding: "18px 20px",
                  }}
                >
                  <div className="sectionHeading">
                    <div>
                      <span className="cardEyebrow">
                        TOP PERFORMERS
                      </span>
                      <h2>What is working</h2>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(280px, 360px))",
                      gap: "12px",
                      marginTop: "10px",
                      alignItems: "stretch",
                    }}
                  >
                    {verifiedTopPerformers.map(
                      (video: GrowthVideo, index: number) => (
                        <div
                          className="statCard growthPerformerCard"
                          key={video.id}
                          style={{
                            padding: "16px",
                          }}
                        >
                          <span className="growthPerformerRank">
                            #{index + 1}
                          </span>

                          {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                          <img
                            src={
                              video.thumbnail ??
                              `https://img.youtube.com/vi/${video.id}/hqdefault.jpg`
                            }
                            alt={video.title}
                            loading="lazy"
                            style={{
                              width: "100%",
                              aspectRatio: "16 / 9",
                              objectFit: "cover",
                              borderRadius: "12px",
                              marginBottom: "14px",
                            }}
                          />

                          <strong
                            style={{
                              display: "block",
                              fontSize: "17px",
                              lineHeight: 1.4,
                              marginBottom: "12px",
                            }}
                          >
                            {video.title}
                          </strong>

                          <div
                            style={{
                              display: "flex",
                              gap: "10px",
                              flexWrap: "wrap",
                            }}
                          >
                            <span
                              style={{
                                fontWeight: 800,
                                fontSize: "16px",
                              }}
                            >
                              {Number(video.views ?? 0).toLocaleString()} Views
                            </span>

                            <span>
                              {Number(
                                video.performanceRatio ?? 0
                              ).toFixed(2)}
                              × baseline
                            </span>

                            <span>
                              {Number(
                                video.engagementRate ?? 0
                              ).toFixed(2)}
                              % engagement
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                </section>
                )}

                {growthView === "opportunities" &&
                  nextGrowthRecommendation && (
                  <section
                    className="contentSection nextUploadBriefPanel"
                    style={{
                      padding: "22px",
                      background:
                        "linear-gradient(135deg, rgba(37,99,235,0.07), rgba(124,58,237,0.05))",
                    }}
                  >
                    <div className="sectionHeading">
                      <div>
                        <span className="cardEyebrow">
                          NEXT UPLOAD BRIEF
                        </span>
                        <h2>Best opportunity to act on now</h2>
                      </div>
                    </div>

                    <div
                      className="mobileStackGrid"
                      style={{
                        display: "grid",
                        gridTemplateColumns: "220px 1fr",
                        gap: "20px",
                        alignItems: "start",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                      <img
                        src={
                          nextGrowthRecommendation.video.thumbnail ??
                          `https://img.youtube.com/vi/${nextGrowthRecommendation.video.id}/hqdefault.jpg`
                        }
                        alt={nextGrowthRecommendation.video.title}
                        style={{
                          width: "100%",
                          height: "auto",
                          alignSelf: "start",
                          aspectRatio: "16 / 9",
                          objectFit: "cover",
                          borderRadius: "12px",
                        }}
                      />

                      <div>
                        <h3
                          style={{
                            marginTop: 0,
                            marginBottom: "10px",
                            fontSize: "21px",
                            lineHeight: 1.35,
                          }}
                        >
                          {nextGrowthRecommendation.video.title}
                        </h3>

                        <div
                          style={{
                            display: "flex",
                            gap: "8px",
                            flexWrap: "wrap",
                            marginBottom: "12px",
                          }}
                        >
                          <span className="cardEyebrow">
                            Opportunity {nextGrowthRecommendation.opportunityScore}/100
                          </span>

                          <span className="cardEyebrow">
                            Channel fit {nextGrowthRecommendation.channelFit}%
                          </span>

                          <span className="cardEyebrow">
                            Trend {nextGrowthRecommendation.video.trendScore}/100
                          </span>
                        </div>

                        <p
                          style={{
                            marginTop: 0,
                            marginBottom: "14px",
                            lineHeight: 1.6,
                            opacity: 0.78,
                          }}
                        >
                          This is currently Brahma&apos;s highest-ranked growth
                          opportunity based on trend strength, channel fit,
                          saturation and global reach.
                        </p>

                        <button
                          type="button"
                          className="primaryButton"
                          disabled={
                            !findExistingStudioProject(
                              nextGrowthRecommendation.video.id,
                              nextGrowthRecommendation.video.title
                            ) &&
                            growthAiGeneratingId ===
                              nextGrowthRecommendation.video.id
                          }
                          onClick={() => {
                            if (
                              openExistingStudioProject(
                                nextGrowthRecommendation.video.id,
                                nextGrowthRecommendation.video.title
                              )
                            ) {
                              return;
                            }

                            void generateGrowthVideoIdea(
                              nextGrowthRecommendation
                            );
                          }}
                          style={{
                            background:
                              getExistingPublishedVideoId(
                                nextGrowthRecommendation.video.id,
                                nextGrowthRecommendation.video.title
                              )
                                ? "linear-gradient(135deg, #059669, #047857)"
                                : findExistingStudioProject(
                                      nextGrowthRecommendation.video.id,
                                      nextGrowthRecommendation.video.title
                                    )
                                  ? "linear-gradient(135deg, #2563eb, #4f46e5)"
                                  : undefined,
                            borderColor:
                              getExistingPublishedVideoId(
                                nextGrowthRecommendation.video.id,
                                nextGrowthRecommendation.video.title
                              )
                                ? "#047857"
                                : undefined,
                          }}
                        >
                          {getExistingPublishedVideoId(
                            nextGrowthRecommendation.video.id,
                            nextGrowthRecommendation.video.title
                          )
                            ? "Published ✓ · Open Video ↗"
                            : findExistingStudioProject(
                                  nextGrowthRecommendation.video.id,
                                  nextGrowthRecommendation.video.title
                                )
                              ? "In AI Studio ✓ · Open →"
                              : growthAiGeneratingId ===
                                    nextGrowthRecommendation.video.id
                                ? "Generating..."
                                : "Generate AI Concept ✦"}
                        </button>


                      </div>
                    </div>

                        {/* brahma-best-growth-concept-panel */}
                        {growthAiStrategyVideoId ===
                          nextGrowthRecommendation.video.id &&
                          growthAiError && (
                            <div
                              className="emptyState errorState"
                              style={{
                                marginTop: "14px",
                              }}
                            >
                              {growthAiError}
                            </div>
                          )}

                        {growthAiStrategy &&
                          growthAiStrategyVideoId ===
                            nextGrowthRecommendation.video.id && (
                            <div
                              className="commentBox"
                              style={{
                                marginTop: "16px",
                                padding: "18px",
                                textAlign: "left",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "12px",
                                  flexWrap: "wrap",
                                }}
                              >
                                <span className="cardEyebrow">
                                  AI VIDEO CONCEPT
                                </span>

                                <button
                                  type="button"
                                  className="secondaryButton"
                                  aria-label="Close AI video concept"
                                  onClick={() => {
                                    setGrowthAiStrategy(
                                      null
                                    );
                                    setGrowthAiStrategyVideoId(
                                      null
                                    );
                                    setGrowthAiError("");
                                  }}
                                  style={{
                                    minHeight: "auto",
                                    padding: "7px 11px",
                                    borderRadius: "9px",
                                    fontSize: "12px",
                                    fontWeight: 800,
                                  }}
                                >
                                  Close ✕
                                </button>
                              </div>

                              <h3
                                style={{
                                  marginTop: "10px",
                                  marginBottom: "8px",
                                }}
                              >
                                {
                                  growthAiStrategy.recommendedAngle
                                }
                              </h3>

                              <p
                                style={{
                                  lineHeight: 1.65,
                                }}
                              >
                                {
                                  growthAiStrategy.whyThisAngle
                                }
                              </p>

                              {Array.isArray(
                                growthAiStrategy.titles
                              ) &&
                                growthAiStrategy.titles.length >
                                  0 && (
                                  <div
                                    style={{
                                      marginTop: "16px",
                                    }}
                                  >
                                    <strong>
                                      Title ideas
                                    </strong>

                                    {growthAiStrategy.titles.map(
                                      (
                                        title: string,
                                        titleIndex: number
                                      ) => (
                                        <p
                                          key={`best-growth-title-${titleIndex}`}
                                        >
                                          {titleIndex + 1}.{" "}
                                          {title}
                                        </p>
                                      )
                                    )}
                                  </div>
                                )}

                              {Array.isArray(
                                growthAiStrategy.hooks
                              ) &&
                                growthAiStrategy.hooks.length >
                                  0 && (
                                  <div
                                    style={{
                                      marginTop: "16px",
                                    }}
                                  >
                                    <strong>
                                      Opening hooks
                                    </strong>

                                    {growthAiStrategy.hooks.map(
                                      (
                                        hook: string,
                                        hookIndex: number
                                      ) => (
                                        <p
                                          key={`best-growth-hook-${hookIndex}`}
                                        >
                                          {hookIndex + 1}.{" "}
                                          {hook}
                                        </p>
                                      )
                                    )}
                                  </div>
                                )}

                              <div
                                className="draftActions"
                                style={{
                                  marginTop: "18px",
                                }}
                              >
                                <button
                                  type="button"
                                  className="secondaryButton"
                                  disabled={
                                    growthAiGeneratingId !==
                                    null
                                  }
                                  onClick={() =>
                                    void generateGrowthVideoIdea(
                                      nextGrowthRecommendation
                                    )
                                  }
                                >
                                  {growthAiGeneratingId ===
                                  nextGrowthRecommendation.video.id
                                    ? "Regenerating..."
                                    : "Regenerate Concept"}
                                </button>

                                <button
                                  type="button"
                                  className="primaryButton"
                                  disabled={
                                    growthAiProjectCreatingId ===
                                    nextGrowthRecommendation.video.id
                                  }
                                  onClick={() =>
                                    void openGrowthIdeaInAIStudio(
                                      nextGrowthRecommendation
                                    )
                                  }
                                >
                                  {growthAiProjectCreatingId ===
                                  nextGrowthRecommendation.video.id
                                    ? "Creating project..."
                                    : "Create in AI Studio →"}
                                </button>
                              </div>
                            </div>
                          )}

                  </section>
                )}

                {growthView === "opportunities" && (
<section className="contentSection rankedOpportunitiesPanel">
                  <div className="sectionHeading">
                    <div>
                      <span className="cardEyebrow">
                        BRAHMA RECOMMENDATIONS
                      </span>
                      <h2>Ranked growth opportunities</h2>
                      <p
                        style={{
                          marginTop: "6px",
                          marginBottom: 0,
                          color: "var(--muted)",
                          fontSize: "13px",
                          lineHeight: 1.55,
                        }}
                      >
                        Recommended ideas meet Brahma&apos;s channel-fit
                        guardrail. Explore ideas have stronger market signals
                        than current channel overlap.
                      </p>
                    </div>

                    {allGrowthRecommendations.length >
                      growthRecommendationBatchSize && (
                      <div
                        className="growthOpportunityNavigation"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          type="button"
                          className="secondaryButton"
                          disabled={safeGrowthRecommendationPage === 0}
                          onClick={() =>
                            setGrowthRecommendationPage((current) =>
                              Math.max(0, current - 1)
                            )
                          }
                        >
                          ← Previous
                        </button>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                          }}
                        >
                          <input
                            type="number"
                            min="1"
                            max={allGrowthRecommendations.length}
                            value={growthRecommendationJump}
                            placeholder="Rank #"
                            aria-label="Jump to recommendation rank"
                            onChange={(event) =>
                              setGrowthRecommendationJump(
                                event.target.value
                              )
                            }
                            onKeyDown={(event) => {
                              if (event.key !== "Enter") return;

                              const rank = Number(
                                growthRecommendationJump
                              );

                              if (
                                Number.isInteger(rank) &&
                                rank >= 1 &&
                                rank <=
                                  allGrowthRecommendations.length
                              ) {
                                setGrowthRecommendationPage(
                                  Math.floor(
                                    (rank - 1) /
                                      growthRecommendationBatchSize
                                  )
                                );
                              }
                            }}
                            style={{
                              width: "88px",
                              minHeight: "38px",
                              padding: "0 10px",
                              borderRadius: "9px",
                              border:
                                "1px solid rgba(148,163,184,0.28)",
                              background: "var(--surface-raised)",
                              fontSize: "13px",
                              fontWeight: 700,
                              outline: "none",
                            }}
                          />

                          <span
                            style={{
                              opacity: 0.7,
                              fontSize: "13px",
                              whiteSpace: "nowrap",
                            }}
                          >
                            of {allGrowthRecommendations.length}
                          </span>

                          <button
                            type="button"
                            className="secondaryButton"
                            onClick={() => {
                              const rank = Number(
                                growthRecommendationJump
                              );

                              if (
                                Number.isInteger(rank) &&
                                rank >= 1 &&
                                rank <=
                                  allGrowthRecommendations.length
                              ) {
                                setGrowthRecommendationPage(
                                  Math.floor(
                                    (rank - 1) /
                                      growthRecommendationBatchSize
                                  )
                                );
                              }
                            }}
                          >
                            Jump
                          </button>
                        </div>

                        <button
                          type="button"
                          className="secondaryButton"
                          disabled={
                            safeGrowthRecommendationPage >=
                            growthRecommendationPageCount - 1
                          }
                          onClick={() =>
                            setGrowthRecommendationPage((current) =>
                              Math.min(
                                growthRecommendationPageCount - 1,
                                current + 1
                              )
                            )
                          }
                        >
                          Next opportunities →
                        </button>
                      </div>
                    )}
                  </div>

                  {youtubeGrowthTrendsLoading && (
                    <div className="youtubeComingSoon">
                      <h3>Scanning global opportunities...</h3>
                      <p>
                        Combining your channel performance with live
                        trend intelligence.
                      </p>
                    </div>
                  )}

                  {!youtubeGrowthTrendsLoading &&
                    youtubeGrowthTrendsError && (
                      <div className="youtubeComingSoon">
                        <h3>Trend intelligence unavailable.</h3>
                        <p>{youtubeGrowthTrendsError}</p>
                      </div>
                    )}

                  {!youtubeGrowthTrendsLoading &&
                    !youtubeGrowthTrendsError &&
                    growthRecommendations.length === 0 && (
                      <div className="youtubeComingSoon">
                        <h3>No strong recommendations yet.</h3>
                        <p>
                          Brahma needs enough channel and trend data to
                          rank opportunities.
                        </p>
                      </div>
                    )}

                  {growthRecommendations.length > 0 && (
                    <div className="statsGrid growthOpportunityGrid">
                      {growthRecommendations.map(
                        (recommendation, index) => {
                          const isRecommended =
                            recommendation.channelFit >= 25;

                          return (
                          <div
                            className="statCard growthOpportunityCard"
                            key={recommendation.video.id}
                            style={{
                              border: isRecommended
                                ? undefined
                                : "1px solid rgba(245,158,11,0.16)",
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                            <img
                              src={`https://img.youtube.com/vi/${recommendation.video.id}/hqdefault.jpg`}
                              alt={recommendation.video.title}
                              loading="lazy"
                              style={{
                                width: "100%",
                                aspectRatio: "16 / 9",
                                objectFit: "cover",
                                borderRadius: "10px",
                                marginBottom: "12px",
                              }}
                            />

                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                padding: "5px 9px",
                                borderRadius: "999px",
                                marginBottom: "10px",
                                fontSize: "11px",
                                fontWeight: 800,
                                color: isRecommended
                                  ? "rgba(21,128,61,0.92)"
                                  : "rgba(180,83,9,0.92)",
                                background: isRecommended
                                  ? "rgba(34,197,94,0.10)"
                                  : "rgba(245,158,11,0.10)",
                                border:
                                  "1px solid rgba(148,163,184,0.12)",
                              }}
                            >
                              {isRecommended
                                ? "Recommended"
                                : "Explore"}
                            </span>

                            <div
                              style={{
                                marginBottom: "10px",
                                fontSize: "11px",
                                fontWeight: 700,
                                color: isRecommended
                                  ? "rgba(21,128,61,0.82)"
                                  : "rgba(180,83,9,0.82)",
                              }}
                            >
                              {isRecommended
                                ? "Meets channel-fit guardrail"
                                : "High market signal · low channel overlap"}
                            </div>

                            <span
                              style={{
                                fontWeight: 700,
                                fontSize: "15px",
                                lineHeight: 1.4,
                              }}
                            >
                              #{
                                safeGrowthRecommendationPage *
                                  growthRecommendationBatchSize +
                                index +
                                2
                              } ·{" "}
                              {recommendation.video.title}
                            </span>

                            <div
                              style={{
                                marginTop: "10px",
                                marginBottom: "6px",
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "12px",
                                  opacity: 0.7,
                                  display: "block",
                                }}
                              >
                                Market Opportunity
                              </span>
                              <strong
                                style={{
                                  fontSize: "20px",
                                }}
                              >
                                {recommendation.opportunityScore}/100
                              </strong>

                            {recommendation.learningAdjustment !== 0 && (
                              <div
                                style={{
                                  marginTop: "6px",
                                  display: "flex",
                                  gap: "8px",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: "12px",
                                    fontWeight: 700,
                                    padding: "4px 8px",
                                    borderRadius: "999px",
                                    background:
                                      recommendation.learningAdjustment > 0
                                        ? "rgba(34,197,94,0.10)"
                                        : "rgba(239,68,68,0.10)",
                                  }}
                                >
                                  Learning{" "}
                                  {recommendation.learningAdjustment > 0
                                    ? "+"
                                    : ""}
                                  {recommendation.learningAdjustment}
                                </span>

                                <small style={{ opacity: 0.68 }}>
                                  Base{" "}
                                  {recommendation.baseOpportunityScore}
                                  /100
                                </small>

                                {recommendation.learningConfidence !== "none" && (
                                  <span
                                    style={{
                                      fontSize: "12px",
                                      fontWeight: 700,
                                      padding: "4px 8px",
                                      borderRadius: "999px",
                                      background: "rgba(37,99,235,0.08)",
                                    }}
                                  >
                                    {recommendation.learningConfidence}
                                    {" "}confidence
                                  </span>
                                )}
                              </div>
                            )}
                            </div>

                            <small>
                              Market opportunity ·{" "}
                              {recommendation.channelFit}% channel fit
                              {" · "}
                              {recommendation.video.trendScore} trend
                              {" · "}
                              {recommendation.video.momentum} momentum
                              {" · "}
                              {recommendation.video.saturation ??
                                "Unknown"}{" "}
                              saturation
                            </small>

                            {!isRecommended && (
                              <div
                                style={{
                                  marginTop: "10px",
                                  padding: "10px 12px",
                                  borderRadius: "10px",
                                  background: "rgba(245,158,11,0.06)",
                                  border:
                                    "1px solid rgba(245,158,11,0.10)",
                                  color: "rgba(146,64,14,0.82)",
                                  fontSize: "12px",
                                  lineHeight: 1.55,
                                  fontWeight: 600,
                                }}
                              >
                                Strong trend signal, but current channel fit is
                                low. Treat this as an exploration candidate,
                                not a primary next-upload recommendation.
                              </div>
                            )}

                            {recommendation.video.clusterKeywords &&
                              recommendation.video.clusterKeywords.length >
                                0 && (
                                <small>
                                  Topic signals:{" "}
                                  {recommendation.video.clusterKeywords
                                    .slice(0, 4)
                                    .join(" · ")}
                                </small>
                              )}

                            {recommendation.bestMatchTitle && (
                              <small
                                style={{
                                  display: "block",
                                  marginTop: "8px",
                                  opacity: 0.72,
                                  lineHeight: 1.5,
                                }}
                              >
                                Learned from:{" "}
                                <strong>
                                  {recommendation.bestMatchTitle}
                                </strong>
                                {" · "}
                                {recommendation.bestMatchSimilarity ?? 0}%
                                similar
                                {" · "}
                                {Number(
                                  recommendation.bestMatchPerformanceRatio ?? 0
                                ).toFixed(2)}
                                × performance
                                {recommendation.bestMatchPerformanceSource && (
                                  <>
                                    {" · "}
                                    {recommendation.bestMatchPerformanceSource ===
                                    "age-normalized"
                                      ? "age-normalized signal"
                                      : recommendation.bestMatchPerformanceSource ===
                                          "late-recovery"
                                        ? "late recovery signal"
                                        : `${recommendation.bestMatchPerformanceSource} checkpoint`}
                                  </>
                                )}
                              </small>
                            )}


                            {recommendation.matchedLearnings > 0 &&
                              recommendation.learnedPerformanceRatio !== null && (
                                <small
                                  style={{
                                    display: "block",
                                    marginTop: "6px",
                                    opacity: 0.68,
                                    lineHeight: 1.5,
                                  }}
                                >
                                  Why score changed:{" "}
                                  <strong>
                                    {recommendation.learningAdjustment > 0
                                      ? "+"
                                      : ""}
                                    {recommendation.learningAdjustment}
                                  </strong>
                                  {" because "}
                                  {recommendation.matchedLearnings} similar
                                  learned{" "}
                                  {recommendation.matchedLearnings === 1
                                    ? "video"
                                    : "videos"}{" "}
                                  averaged{" "}
                                  {recommendation.learnedPerformanceRatio.toFixed(
                                    2
                                  )}
                                  × performance
                                  {" · "}
                                  {recommendation.learningConfidence} confidence
                                </small>
                              )}

                            <div
                              className="draftActions"
                              style={{ marginTop: "14px" }}
                            >
                              <button
                                type="button"
                                className="primaryButton"
                                disabled={
                                  !findExistingStudioProject(
                                    recommendation.video.id,
                                    recommendation.video.title
                                  ) &&
                                  growthAiGeneratingId !== null
                                }
                                onClick={() => {
                                  if (
                                    openExistingStudioProject(
                                      recommendation.video.id,
                                      recommendation.video.title
                                    )
                                  ) {
                                    return;
                                  }

                                  void generateGrowthVideoIdea(
                                    recommendation
                                  );
                                }}
                                style={{
                                  background:
                                    getExistingPublishedVideoId(
                                      recommendation.video.id,
                                      recommendation.video.title
                                    )
                                      ? "linear-gradient(135deg, #059669, #047857)"
                                      : findExistingStudioProject(
                                            recommendation.video.id,
                                            recommendation.video.title
                                          )
                                        ? "linear-gradient(135deg, #2563eb, #4f46e5)"
                                        : undefined,
                                  borderColor:
                                    getExistingPublishedVideoId(
                                      recommendation.video.id,
                                      recommendation.video.title
                                    )
                                      ? "#047857"
                                      : undefined,
                                }}
                              >
                                {getExistingPublishedVideoId(
                                  recommendation.video.id,
                                  recommendation.video.title
                                )
                                  ? "Published ✓ · Open Video ↗"
                                  : findExistingStudioProject(
                                        recommendation.video.id,
                                        recommendation.video.title
                                      )
                                    ? "In AI Studio ✓ · Open →"
                                    : growthAiGeneratingId ===
                                          recommendation.video.id
                                      ? "Generating idea..."
                                      : isRecommended
                                        ? "Generate Next Video Idea ✦"
                                        : "Explore Video Idea ✦"}
                              </button>
                            </div>

                            {growthAiStrategyVideoId ===
                              recommendation.video.id &&
                              growthAiError && (
                                <div
                                  className="emptyState errorState"
                                  style={{ marginTop: "14px" }}
                                >
                                  {growthAiError}
                                </div>
                              )}

                            {growthAiStrategy &&
                              growthAiStrategyVideoId ===
                                recommendation.video.id && (
                                <div
                                  className="commentBox"
                                  style={{ marginTop: "16px" }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: "10px",
                                      flexWrap: "wrap",
                                    }}
                                  >
                                    <span className="cardEyebrow">
                                      NEXT VIDEO IDEA
                                    </span>

                                    <button
                                      type="button"
                                      className="secondaryButton"
                                      aria-label="Close ranked AI video concept"
                                      onClick={() => {
                                        setGrowthAiStrategy(
                                          null
                                        );
                                        setGrowthAiStrategyVideoId(
                                          null
                                        );
                                        setGrowthAiError("");
                                      }}
                                      style={{
                                        minHeight: "auto",
                                        padding: "6px 9px",
                                        borderRadius: "8px",
                                        fontSize: "11px",
                                        fontWeight: 800,
                                      }}
                                    >
                                      Close ✕
                                    </button>
                                  </div>

                                  <h3
                                    style={{
                                      marginTop: "10px",
                                    }}
                                  >
                                    {
                                      growthAiStrategy.recommendedAngle
                                    }
                                  </h3>

                                  <p>
                                    {
                                      growthAiStrategy.whyThisAngle
                                    }
                                  </p>

                                  {Array.isArray(
                                    growthAiStrategy.titles
                                  ) &&
                                    growthAiStrategy.titles.length >
                                      0 && (
                                      <div
                                        style={{
                                          marginTop: "16px",
                                        }}
                                      >
                                        <strong>
                                          Title ideas
                                        </strong>

                                        {growthAiStrategy.titles.map(
                                          (
                                            title: string,
                                            titleIndex: number
                                          ) => (
                                            <p
                                              key={`${recommendation.video.id}-title-${titleIndex}`}
                                            >
                                              {titleIndex + 1}.{" "}
                                              {title}
                                            </p>
                                          )
                                        )}
                                      </div>
                                    )}

                                  {Array.isArray(
                                    growthAiStrategy.hooks
                                  ) &&
                                    growthAiStrategy.hooks.length >
                                      0 && (
                                      <div
                                        style={{
                                          marginTop: "16px",
                                        }}
                                      >
                                        <strong>
                                          Opening hooks
                                        </strong>

                                        {growthAiStrategy.hooks.map(
                                          (
                                            hook: string,
                                            hookIndex: number
                                          ) => (
                                            <p
                                              key={`${recommendation.video.id}-hook-${hookIndex}`}
                                            >
                                              {hookIndex + 1}.{" "}
                                              {hook}
                                            </p>
                                          )
                                        )}
                                      </div>
                                    )}

                                  <div
                                    className="draftActions"
                                    style={{ marginTop: "20px" }}
                                  >
                                    <button
                                      className="primaryButton"
                                      disabled={
                                        !findExistingStudioProject(
                                          recommendation.video.id
                                        ) &&
                                        growthAiProjectCreatingId ===
                                          recommendation.video.id
                                      }
                                      title={
                                        getExistingPublishedVideoId(
                                          recommendation.video.id
                                        )
                                          ? "This video has already been published"
                                          : findExistingStudioProject(
                                                recommendation.video.id
                                              )
                                            ? "This opportunity is already in AI Studio"
                                            : "Create this opportunity in AI Studio"
                                      }
                                      onClick={() => {
                                        if (
                                          openExistingStudioProject(
                                            recommendation.video.id
                                          )
                                        ) {
                                          return;
                                        }

                                        void openGrowthIdeaInAIStudio(
                                          recommendation
                                        );
                                      }}
                                    >
                                      {getExistingPublishedVideoId(
                                        recommendation.video.id
                                      )
                                        ? "Published ✓ · Watch on YouTube ↗"
                                        : findExistingStudioProject(
                                              recommendation.video.id
                                            )
                                          ? "Already in AI Studio ✓ · Open →"
                                          : growthAiProjectCreatingId ===
                                                recommendation.video.id
                                            ? "Creating project..."
                                            : "Create in AI Studio →"}
                                    </button>
                                  </div>
                                </div>
                              )}
                          </div>
                          );
                        }
                      )}
                    </div>
                  )}
                </section>
                )}

                {growthView === "performance" && (
<section
                  className="contentSection growthEngagementPanel"
                  style={{
                    padding: "18px 20px",
                  }}
                >
                  <div className="sectionHeading">
                    <div>
                      <span className="cardEyebrow">
                        GROWTH OPPORTUNITIES
                      </span>

                      <h2>High-engagement patterns</h2>

                      <p
                        style={{
                          marginTop: "6px",
                          marginBottom: 0,
                          color: "var(--text-soft)",
                          fontSize: "13px",
                          lineHeight: 1.6,
                        }}
                      >
                        Engagement signals from your recent uploads that may
                        reveal repeatable audience interest.
                      </p>
                    </div>
                  </div>

                  {(youtubeGrowthData.opportunities?.highEngagement ?? [])
                    .length > 0 ? (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(260px, 1fr))",
                        gap: "14px",
                      }}
                    >
                      {(
                        youtubeGrowthData.opportunities?.highEngagement ?? []
                      )
                        .slice(0, 5)
                        .map((video: GrowthVideo) => (
                          <div
                            key={video.id}
                            className="growthEngagementCard"
                            style={{
                              padding: "18px",
                              borderRadius: "16px",
                              background: "var(--surface-raised)",
                              border:
                                "1px solid rgba(148,163,184,0.16)",
                              boxShadow:
                                "0 8px 24px rgba(15,23,42,0.04)",
                            }}
                          >
                            <span
                              style={{
                                display: "block",
                                fontSize: "11px",
                                fontWeight: 800,
                                color: "rgba(37,99,235,0.78)",
                                marginBottom: "7px",
                                letterSpacing: "0.04em",
                              }}
                            >
                              HIGH ENGAGEMENT
                            </span>

                            <strong
                              style={{
                                display: "block",
                                fontSize: "15px",
                                lineHeight: 1.45,
                                color: "var(--text)",
                              }}
                            >
                              {video.title}
                            </strong>

                            <div
                              style={{
                                display: "flex",
                                alignItems: "baseline",
                                gap: "8px",
                                marginTop: "14px",
                              }}
                            >
                              <strong
                                style={{
                                  fontSize: "22px",
                                  lineHeight: 1,
                                }}
                              >
                                {Number(
                                  video.engagementRate ?? 0
                                ).toFixed(2)}
                                %
                              </strong>

                              <span
                                style={{
                                  fontSize: "12px",
                                  color: "var(--muted)",
                                  fontWeight: 600,
                                }}
                              >
                                engagement
                              </span>
                            </div>

                            <div
                              style={{
                                marginTop: "12px",
                                paddingTop: "12px",
                                borderTop:
                                  "1px solid rgba(148,163,184,0.12)",
                                display: "flex",
                                justifyContent: "space-between",
                                gap: "12px",
                                flexWrap: "wrap",
                                fontSize: "12px",
                                color: "var(--muted)",
                                fontWeight: 600,
                              }}
                            >
                              <span>
                                {Number(
                                  video.views ?? 0
                                ).toLocaleString()}{" "}
                                views
                              </span>

                              <span>
                                Above channel engagement baseline
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: "18px",
                        borderRadius: "16px",
                        background:
                          "linear-gradient(135deg, rgba(37,99,235,0.035), rgba(124,58,237,0.025))",
                        border:
                          "1px solid rgba(148,163,184,0.14)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          justifyContent: "space-between",
                          gap: "18px",
                          flexWrap: "wrap",
                        }}
                      >
                        <div
                          style={{
                            maxWidth: "720px",
                          }}
                        >
                          <strong
                            style={{
                              display: "block",
                              fontSize: "15px",
                              color: "var(--text)",
                              marginBottom: "6px",
                            }}
                          >
                            Building an engagement baseline
                          </strong>

                          <p
                            style={{
                              margin: 0,
                              color: "var(--text-soft)",
                              fontSize: "13px",
                              lineHeight: 1.65,
                            }}
                          >
                            Brahma needs more recent upload performance before
                            it can separate one-off engagement spikes from
                            repeatable content patterns.
                          </p>
                        </div>

                        <span
                          style={{
                            padding: "6px 10px",
                            borderRadius: "999px",
                            background: "rgba(148,163,184,0.10)",
                            border:
                              "1px solid rgba(148,163,184,0.12)",
                            color: "var(--muted)",
                            fontSize: "11px",
                            fontWeight: 800,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {Number(
                            youtubeGrowthData.analyzedVideos ?? 0
                          )}{" "}
                          recent videos analyzed
                        </span>
                      </div>
                    </div>
                  )}
                </section>
                )}
              </>
            )}
          </section>
        )}

        {activeTab === "provider-controls" && (
          <ProviderControls
            onChange={() => {
              void refreshProviderGate();
            }}
          />
        )}
        {activeTab === "providers" && (
          <section className="platformWorkspace">
            {providerGateNotice && <div className="providerGateNotice" role="alert"><strong>{providerGateNotice}</strong></div>}
            <ProviderHub onControls={() => setActiveTab("provider-controls")} onChange={() => {
              void refreshProviderGate();
            }} />
          </section>
        )}

        {activeTab === "videos" && (
          <section className="platformWorkspace">
            {youtubeVideosLoading && !youtubeVideosData && (
              <div className="youtubeComingSoon">
                <span className="cardEyebrow">YOUTUBE VIDEOS</span>
                <h3>Loading your channel videos...</h3>
                <p>
                  Fetching uploads and performance data from your
                  connected YouTube channel.
                </p>
              </div>
            )}

            {!youtubeVideosLoading && youtubeVideosError && (
              <div className="youtubeComingSoon">
                <span className="cardEyebrow">YOUTUBE VIDEOS</span>
                <h3>Couldn&apos;t load your videos.</h3>
                <p>{youtubeVideosError}</p>

                {youtubeVideosReconnectRequired && (
                  <a
                    href="/api/connect/youtube"
                    className="primaryButton"
                  >
                    {youtubeVideosNeverConnected
                      ? "Connect YouTube"
                      : "Reconnect YouTube"}
                  </a>
                )}
              </div>
            )}

            {youtubeVideosData && (
              <>
                {!selectedYouTubeAnalyticsVideo && (
                  <>
                <div className="platformHero brahmaPageHero">
                  <div>
                    <span className="cardEyebrow">
                      CHANNEL VIDEOS
                    </span>

                    <h2>
                      {youtubeVideosData.channel.title}
                    </h2>

                    <p>
                      Your uploaded videos and current channel
                      performance.
                    </p>
                  </div>

                  <div className="platformStatus">
                    <span className="onlineDot" />
                    {youtubeVideosData.returnedVideos} loaded
                  </div>
                </div>

                <div
                  className="mobileStatsGrid"
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: "12px",
                    marginBottom: "18px",
                  }}
                >
                  <div className="youtubeComingSoon">
                    <span className="cardEyebrow">
                      SUBSCRIBERS
                    </span>
                    <h3>
                      {youtubeVideosData.channel.subscribers.toLocaleString()}
                    </h3>
                  </div>

                  <div className="youtubeComingSoon">
                    <span className="cardEyebrow">
                      CHANNEL VIEWS
                    </span>
                    <h3>
                      {youtubeVideosData.channel.views.toLocaleString()}
                    </h3>
                  </div>

                  <div className="youtubeComingSoon">
                    <span className="cardEyebrow">
                      TOTAL VIDEOS
                    </span>
                    <h3>
                      {youtubeVideosData.channel.videoCount.toLocaleString()}
                    </h3>
                  </div>
                </div>

                <div
                  className="youtubeComingSoon"
                  style={{
                    marginBottom: "18px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      flexWrap: "wrap",
                      marginBottom: "14px",
                    }}
                  >
                    <div>
                      <span className="cardEyebrow">
                        CONTENT MANAGER
                      </span>
                      <h3>
                        {filteredYouTubeVideos.length} of{" "}
                        {youtubeVideosData.videos.length} loaded videos
                      </h3>
                    </div>

                    <button
                      type="button"
                      className="primaryButton"
                      onClick={refreshYouTubeVideos}
                      disabled={youtubeVideosLoading}
                    >
                      {youtubeVideosLoading
                        ? "Refreshing..."
                        : "Refresh"}
                    </button>
                  </div>

                  <div
                    className="videoFilterGrid"
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "minmax(220px, 2fr) repeat(3, minmax(150px, 1fr))",
                      gap: "10px",
                    }}
                  >
                    <input
                      type="search"
                      value={youtubeVideoSearch}
                      onChange={(event) =>
                        setYoutubeVideoSearch(
                          event.target.value
                        )
                      }
                      placeholder="Search title, description or tags..."
                      aria-label="Search YouTube videos"
                    />

                    <select
                      value={youtubeVisibilityFilter}
                      onChange={(event) =>
                        setYoutubeVisibilityFilter(
                          event.target.value as
                            | "all"
                            | "public"
                            | "private"
                            | "unlisted"
                        )
                      }
                      aria-label="Filter by visibility"
                    >
                      <option value="all">
                        All visibility
                      </option>
                      <option value="public">
                        Public
                      </option>
                      <option value="private">
                        Private
                      </option>
                      <option value="unlisted">
                        Unlisted
                      </option>
                    </select>

                    <select
                      value={youtubeContentFilter}
                      onChange={(event) =>
                        setYoutubeContentFilter(
                          event.target.value as
                            | "all"
                            | "shorts"
                            | "videos"
                            | "live"
                        )
                      }
                      aria-label="Filter by content type"
                    >
                      <option value="all">
                        All content
                      </option>
                      <option value="shorts">
                        Short-form ≤ 3 min
                      </option>
                      <option value="videos">
                        Videos &gt; 3 min
                      </option>
                      <option value="live">
                        Live / upcoming
                      </option>
                    </select>

                    <select
                      value={youtubeVideoSort}
                      onChange={(event) =>
                        setYoutubeVideoSort(
                          event.target.value as
                            | "newest"
                            | "oldest"
                            | "views"
                            | "likes"
                            | "comments"
                            | "engagement"
                        )
                      }
                      aria-label="Sort YouTube videos"
                    >
                      <option value="newest">
                        Newest first
                      </option>
                      <option value="oldest">
                        Oldest first
                      </option>
                      <option value="views">
                        Most views
                      </option>
                      <option value="likes">
                        Most likes
                      </option>
                      <option value="comments">
                        Most comments
                      </option>
                      <option value="engagement">
                        Highest engagement
                      </option>
                    </select>
                  </div>
                </div>

                {youtubeVideosData.videos.length === 0 ? (
                  <div className="youtubeComingSoon">
                    <span className="cardEyebrow">UPLOADS</span>
                    <h3>No uploaded videos found.</h3>
                    <p>
                      Videos uploaded to this connected channel
                      will appear here automatically.
                    </p>
                  </div>
                ) : (
                  <div
                    style={{
                      display: "grid",
                      gap: "14px",
                    }}
                  >
                    {filteredYouTubeVideos.map((video) => (
                      <article
                        key={video.id}
                        className="youtubeComingSoon"
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "minmax(180px, 260px) 1fr",
                          gap: "18px",
                          alignItems: "start",
                        }}
                      >
                        {video.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable
                          <img
                            src={video.thumbnail}
                            alt=""
                            style={{
                              width: "100%",
                              aspectRatio: "16 / 9",
                              objectFit: "cover",
                              borderRadius: "12px",
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: "100%",
                              aspectRatio: "16 / 9",
                              borderRadius: "12px",
                              background:
                                "rgba(255,255,255,0.06)",
                            }}
                          />
                        )}

                        <div>
                          <div
                            style={{
                              display: "flex",
                              gap: "8px",
                              flexWrap: "wrap",
                              marginBottom: "8px",
                            }}
                          >
                            <span className="cardEyebrow">
                              {video.privacyStatus ?? "unknown"}
                            </span>

                            {video.definition && (
                              <span className="cardEyebrow">
                                {video.definition.toUpperCase()}
                              </span>
                            )}

                            {video.duration && (
                              <span className="cardEyebrow">
                                {formatYouTubeDuration(
                                  video.duration
                                )}
                              </span>
                            )}
                          </div>

                          <h3>{video.title}</h3>

                          <p>
                            {video.publishedAt
                              ? new Date(
                                  video.publishedAt
                                ).toLocaleDateString(undefined, {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })
                              : "Publish date unavailable"}
                          </p>

                          <p>
                            {video.views.toLocaleString()} views
                            {" · "}
                            {video.likes.toLocaleString()} likes
                            {" · "}
                            {video.comments.toLocaleString()} comments
                            {" · "}
                            {getYouTubeEngagementRate(video).toFixed(1)}% engagement
                          </p>

                          <div
                            style={{
                              display: "flex",
                              gap: "12px",
                              alignItems: "center",
                              flexWrap: "wrap",
                              marginTop: "12px",
                            }}
                          >
                            <button
                              type="button"
                              className="primaryButton"
                              onClick={() =>
                                loadYouTubeVideoAnalytics(video)
                              }
                              disabled={youtubeVideoAnalyticsLoading}
                            >
                              {youtubeVideoAnalyticsLoading
                                ? "Loading analytics..."
                                : "View Analytics"}
                            </button>

                            <a
                              className="tapLink"
                              href={`https://www.youtube.com/watch?v=${encodeURIComponent(
                                video.id
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Open on YouTube →
                            </a>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                  </>
                )}

                {selectedYouTubeAnalyticsVideo && (
                  <div className="videoAnalyticsPage">
                    <div
                      style={{
                        marginBottom: "24px",
                      }}
                    >
                      <button
                        type="button"
                        className="analyticsBackButton"
                        onClick={closeYouTubeVideoAnalytics}
                      >
                        <span>←</span>
                        Back to Videos
                      </button>

                      <div className="videoAnalyticsHero">
                        {selectedYouTubeAnalyticsVideo.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable
                          <img
                            src={
                              selectedYouTubeAnalyticsVideo.thumbnail
                            }
                            alt=""
                            className="videoAnalyticsThumbnail"
                          />
                        ) : (
                          <div
                            style={{
                              width: "100%",
                              aspectRatio: "16 / 9",
                              borderRadius: "14px",
                              background:
                                "rgba(255,255,255,0.06)",
                            }}
                          />
                        )}

                        <div>
                          <span className="cardEyebrow">
                            VIDEO ANALYTICS
                          </span>

                          <h2
                            style={{
                              marginTop: "10px",
                              marginBottom: "8px",
                            }}
                          >
                            {selectedYouTubeAnalyticsVideo.title}
                          </h2>

                          <p
                            style={{
                              marginTop: 0,
                              marginBottom: "12px",
                              opacity: 0.7,
                            }}
                          >
                            Performance data from YouTube Analytics.
                          </p>

                          <div
                            style={{
                              display: "flex",
                              gap: "8px",
                              flexWrap: "wrap",
                              alignItems: "center",
                            }}
                          >
                            <span className="cardEyebrow">
                              {selectedYouTubeAnalyticsVideo.privacyStatus ??
                                "unknown"}
                            </span>

                            {selectedYouTubeAnalyticsVideo.definition && (
                              <span className="cardEyebrow">
                                {selectedYouTubeAnalyticsVideo.definition.toUpperCase()}
                              </span>
                            )}

                            {selectedYouTubeAnalyticsVideo.duration && (
                              <span className="cardEyebrow">
                                {formatYouTubeDuration(
                                  selectedYouTubeAnalyticsVideo.duration
                                )}
                              </span>
                            )}

                            <span
                              style={{
                                opacity: 0.65,
                                fontSize: "13px",
                              }}
                            >
                              {selectedYouTubeAnalyticsVideo.views.toLocaleString()}{" "}
                              views
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="analyticsTabs">
                      {(
                        [
                          ["overview", "Overview"],
                          ["reach", "Reach"],
                          ["engagement", "Engagement"],
                          ["audience", "Audience"],
                          ["ai-insights", "AI Insights"],
                        ] as const
                      ).map(([tab, label]) => (
                        <button
                          key={tab}
                          type="button"
                          className={`analyticsTab ${
                            youtubeVideoAnalyticsTab === tab
                              ? "active"
                              : ""
                          }`}
                          onClick={() => {
                            setYoutubeVideoAnalyticsTab(tab);

                            if (
                              tab === "reach" &&
                              selectedYouTubeAnalyticsVideo
                            ) {
                              void loadYouTubeVideoReach(
                                selectedYouTubeAnalyticsVideo,
                                youtubeVideoAnalyticsRange
                              );
                            }

                            if (
                              tab === "audience" &&
                              selectedYouTubeAnalyticsVideo
                            ) {
                              void loadYouTubeVideoAudience(
                                selectedYouTubeAnalyticsVideo,
                                youtubeVideoAnalyticsRange
                              );
                            }
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="analyticsPeriodBar">
                      <div className="analyticsPeriodControls">
                        <span
                          style={{
                            opacity: 0.65,
                            fontSize: "13px",
                            marginRight: "4px",
                          }}
                        >
                          Period
                        </span>

                        {(
                          [
                            ["7d", "7D"],
                            ["28d", "28D"],
                            ["90d", "90D"],
                            ["lifetime", "Lifetime"],
                          ] as const
                        ).map(([range, label]) => (
                          <button
                            key={range}
                            type="button"
                            className={`analyticsPeriodButton ${
                              youtubeVideoAnalyticsRange === range
                                ? "active"
                                : ""
                            }`}
                            onClick={() =>
                              changeYouTubeVideoAnalyticsRange(
                                range
                              )
                            }
                            disabled={
                              youtubeVideoAnalyticsLoading ||
                              youtubeVideoReachLoading ||
                              youtubeVideoAudienceLoading
                            }
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {youtubeVideoAnalytics && (
                        <span
                          style={{
                            opacity: 0.7,
                            fontSize: "13px",
                          }}
                        >
                          {youtubeVideoAnalytics.range.startDate}
                          {" → "}
                          {youtubeVideoAnalytics.range.endDate}
                        </span>
                      )}
                    </div>

                    {youtubeVideoAnalyticsTab === "reach" && (
                      <div
                        style={{
                          display: "grid",
                          gap: "18px",
                          marginBottom: "18px",
                        }}
                      >
                        {youtubeVideoReachLoading && (
                          <div className="youtubeComingSoon">
                            <p style={{ margin: 0 }}>
                              Loading real Reach analytics...
                            </p>
                          </div>
                        )}

                        {!youtubeVideoReachLoading &&
                          youtubeVideoReachError && (
                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                REACH ERROR
                              </span>

                              <p>
                                {youtubeVideoReachError}
                              </p>
                            </div>
                          )}

                        {!youtubeVideoReachLoading &&
                          youtubeVideoReach && (
                            <>
                              <div className="youtubeComingSoon">
                                <span className="cardEyebrow">
                                  TRAFFIC SOURCES
                                </span>

                                <h3
                                  style={{
                                    marginTop: "8px",
                                    marginBottom: "6px",
                                  }}
                                >
                                  How viewers found this video
                                </h3>

                                <p
                                  style={{
                                    marginTop: 0,
                                    opacity: 0.7,
                                  }}
                                >
                                  {
                                    youtubeVideoReach.range
                                      .startDate
                                  }
                                  {" → "}
                                  {
                                    youtubeVideoReach.range
                                      .endDate
                                  }
                                </p>

                                {youtubeVideoReach
                                  .trafficSources.length === 0 ? (
                                  <p>
                                    No traffic-source data reported
                                    for this period.
                                  </p>
                                ) : (
                                  <div
                                    style={{
                                      display: "grid",
                                      gap: "10px",
                                      marginTop: "16px",
                                    }}
                                  >
                                    {(() => {
                                      const totalViews =
                                        youtubeVideoReach
                                          .trafficSources.reduce(
                                            (sum, item) =>
                                              sum + item.views,
                                            0
                                          );

                                      const sourceLabels:
                                        Record<string, string> = {
                                          YT_CHANNEL:
                                            "YouTube Channel",
                                          YT_OTHER_PAGE:
                                            "Other YouTube Pages",
                                          EXT_URL:
                                            "External",
                                          NO_LINK_OTHER:
                                            "Direct / Other",
                                          YT_SEARCH:
                                            "YouTube Search",
                                          RELATED_VIDEO:
                                            "Suggested Videos",
                                          SUBSCRIBER:
                                            "Subscriptions",
                                          NOTIFICATION:
                                            "Notifications",
                                          PLAYLIST:
                                            "Playlists",
                                          SHORTS:
                                            "Shorts Feed",
                                        };

                                      return youtubeVideoReach
                                        .trafficSources.map(
                                          (item) => {
                                            const share =
                                              totalViews > 0
                                                ? (item.views /
                                                    totalViews) *
                                                  100
                                                : 0;

                                            return (
                                              <div
                                                key={item.key}
                                                style={{
                                                  padding: "14px",
                                                  border:
                                                    "1px solid rgba(255,255,255,0.08)",
                                                  borderRadius:
                                                    "12px",
                                                }}
                                              >
                                                <div
                                                  style={{
                                                    display: "flex",
                                                    justifyContent:
                                                      "space-between",
                                                    gap: "12px",
                                                    flexWrap:
                                                      "wrap",
                                                  }}
                                                >
                                                  <strong>
                                                    {sourceLabels[
                                                      item.key
                                                    ] ??
                                                      item.key
                                                        .replaceAll(
                                                          "_",
                                                          " "
                                                        )
                                                        .toLowerCase()
                                                        .replace(
                                                          /\b\w/g,
                                                          (letter) =>
                                                            letter.toUpperCase()
                                                        )}
                                                  </strong>

                                                  <span>
                                                    {share.toFixed(
                                                      1
                                                    )}
                                                    %
                                                  </span>
                                                </div>

                                                <div
                                                  style={{
                                                    marginTop:
                                                      "7px",
                                                    opacity: 0.7,
                                                    fontSize:
                                                      "13px",
                                                  }}
                                                >
                                                  {item.views.toLocaleString()}{" "}
                                                  views ·{" "}
                                                  {item.estimatedMinutesWatched.toLocaleString()}{" "}
                                                  min watch time
                                                </div>
                                              </div>
                                            );
                                          }
                                        );
                                    })()}
                                  </div>
                                )}
                              </div>

                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns:
                                    "repeat(auto-fit, minmax(240px, 1fr))",
                                  gap: "18px",
                                }}
                              >
                                <div className="youtubeComingSoon">
                                  <span className="cardEyebrow">
                                    DEVICES
                                  </span>

                                  <h3
                                    style={{
                                      marginTop: "8px",
                                    }}
                                  >
                                    Viewer devices
                                  </h3>

                                  {youtubeVideoReach.devices
                                    .length === 0 ? (
                                    <p>
                                      No device data reported
                                      for this period.
                                    </p>
                                  ) : (
                                    youtubeVideoReach.devices.map(
                                      (item) => (
                                        <div
                                          key={item.key}
                                          style={{
                                            display: "flex",
                                            justifyContent:
                                              "space-between",
                                            gap: "12px",
                                            padding:
                                              "10px 0",
                                            borderBottom:
                                              "1px solid rgba(255,255,255,0.08)",
                                          }}
                                        >
                                          <span>
                                            {item.key
                                              .replaceAll(
                                                "_",
                                                " "
                                              )
                                              .toLowerCase()
                                              .replace(
                                                /\b\w/g,
                                                (letter) =>
                                                  letter.toUpperCase()
                                              )}
                                          </span>

                                          <strong>
                                            {item.views.toLocaleString()}{" "}
                                            views
                                          </strong>
                                        </div>
                                      )
                                    )
                                  )}
                                </div>

                                <div className="youtubeComingSoon">
                                  <span className="cardEyebrow">
                                    GEOGRAPHY
                                  </span>

                                  <h3
                                    style={{
                                      marginTop: "8px",
                                    }}
                                  >
                                    Top countries
                                  </h3>

                                  {youtubeVideoReach.geography
                                    .length === 0 ? (
                                    <p>
                                      No geography data reported
                                      by YouTube for this period.
                                    </p>
                                  ) : (
                                    youtubeVideoReach.geography.map(
                                      (item) => (
                                        <div
                                          key={item.key}
                                          style={{
                                            display: "flex",
                                            justifyContent:
                                              "space-between",
                                            gap: "12px",
                                            padding:
                                              "10px 0",
                                            borderBottom:
                                              "1px solid rgba(255,255,255,0.08)",
                                          }}
                                        >
                                          <span>
                                            {item.key}
                                          </span>

                                          <strong>
                                            {item.views.toLocaleString()}{" "}
                                            views
                                          </strong>
                                        </div>
                                      )
                                    )
                                  )}
                                </div>
                              </div>
                            </>
                          )}
                      </div>
                    )}

                    {youtubeVideoAnalyticsTab === "engagement" &&
                      !youtubeVideoAnalyticsLoading &&
                      youtubeVideoAnalytics && (
                        <div
                          style={{
                            display: "grid",
                            gap: "18px",
                            marginBottom: "18px",
                          }}
                        >
                          <div>
                            <span className="cardEyebrow">
                              ENGAGEMENT
                            </span>

                            <h3
                              style={{
                                marginTop: "8px",
                                marginBottom: "6px",
                              }}
                            >
                              Viewer engagement
                            </h3>

                            <p
                              style={{
                                margin: 0,
                                opacity: 0.7,
                              }}
                            >
                              Real engagement metrics reported by
                              YouTube Analytics for the selected period.
                            </p>
                          </div>

                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                "repeat(auto-fit, minmax(160px, 1fr))",
                              gap: "12px",
                            }}
                          >
                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                WATCH TIME
                              </span>

                              <h3>
                                {youtubeVideoAnalytics.analytics
                                  .estimatedMinutesWatched.toLocaleString()}{" "}
                                min
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                AVG VIEW DURATION
                              </span>

                              <h3>
                                {Math.floor(
                                  youtubeVideoAnalytics.analytics
                                    .averageViewDuration / 60
                                )}
                                :
                                {Math.floor(
                                  youtubeVideoAnalytics.analytics
                                    .averageViewDuration % 60
                                )
                                  .toString()
                                  .padStart(2, "0")}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                AVG VIEWED
                              </span>

                              <h3>
                                {youtubeVideoAnalytics.analytics
                                  .averageViewPercentage.toFixed(1)}
                                %
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                LIKES
                              </span>

                              <h3>
                                {youtubeVideoAnalytics.analytics
                                  .likes.toLocaleString()}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                COMMENTS
                              </span>

                              <h3>
                                {youtubeVideoAnalytics.analytics
                                  .comments.toLocaleString()}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                SHARES
                              </span>

                              <h3>
                                {youtubeVideoAnalytics.analytics
                                  .shares.toLocaleString()}
                              </h3>
                            </div>
                          </div>

                          <div className="youtubeComingSoon">
                            <span className="cardEyebrow">
                              ENGAGEMENT ACTIVITY
                            </span>

                            <h3
                              style={{
                                marginTop: "8px",
                                marginBottom: "6px",
                              }}
                            >
                              Daily interactions
                            </h3>

                            <p
                              style={{
                                marginTop: 0,
                                opacity: 0.7,
                              }}
                            >
                              Likes, comments and shares reported
                              for each available day.
                            </p>

                            {youtubeVideoAnalytics.timeSeries.length ===
                            0 ? (
                              <p>
                                No daily engagement activity reported
                                for this period.
                              </p>
                            ) : (
                              <div
                                style={{
                                  display: "grid",
                                  gap: "8px",
                                  marginTop: "16px",
                                  maxHeight: "320px",
                                  overflowY: "auto",
                                }}
                              >
                                {youtubeVideoAnalytics.timeSeries
                                  .filter(
                                    (point) =>
                                      point.likes !== 0 ||
                                      point.comments !== 0 ||
                                      point.shares !== 0
                                  )
                                  .map((point) => (
                                    <div
                                      key={point.date}
                                      style={{
                                        display: "grid",
                                        gridTemplateColumns:
                                          "minmax(100px, 1fr) repeat(3, minmax(70px, auto))",
                                        gap: "12px",
                                        alignItems: "center",
                                        padding: "10px 0",
                                        borderBottom:
                                          "1px solid rgba(255,255,255,0.08)",
                                      }}
                                    >
                                      <span>
                                        {new Date(
                                          `${point.date}T00:00:00`
                                        ).toLocaleDateString(
                                          undefined,
                                          {
                                            month: "short",
                                            day: "numeric",
                                          }
                                        )}
                                      </span>

                                      <span>
                                        {point.likes} likes
                                      </span>

                                      <span>
                                        {point.comments} comments
                                      </span>

                                      <span>
                                        {point.shares} shares
                                      </span>
                                    </div>
                                  ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                    {youtubeVideoAnalyticsTab === "audience" && (
                      <div
                        style={{
                          display: "grid",
                          gap: "18px",
                          marginBottom: "18px",
                        }}
                      >
                        <div>
                          <span className="cardEyebrow">
                            AUDIENCE
                          </span>

                          <h3
                            style={{
                              marginTop: "8px",
                              marginBottom: "6px",
                            }}
                          >
                            Who is watching
                          </h3>

                          <p
                            style={{
                              margin: 0,
                              opacity: 0.7,
                            }}
                          >
                            Audience data reported by YouTube Analytics
                            for the selected period.
                          </p>
                        </div>

                        {youtubeVideoAudienceLoading && (
                          <div className="youtubeComingSoon">
                            <p style={{ margin: 0 }}>
                              Loading audience analytics...
                            </p>
                          </div>
                        )}

                        {!youtubeVideoAudienceLoading &&
                          youtubeVideoAudienceError && (
                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                AUDIENCE DATA
                              </span>

                              <h3
                                style={{
                                  marginTop: "8px",
                                  marginBottom: "6px",
                                }}
                              >
                                Unable to load audience analytics
                              </h3>

                              <p
                                style={{
                                  margin: 0,
                                  opacity: 0.7,
                                }}
                              >
                                {youtubeVideoAudienceError}
                              </p>
                            </div>
                          )}

                        {!youtubeVideoAudienceLoading &&
                          !youtubeVideoAudienceError &&
                          youtubeVideoAudience && (
                            <>
                              <div className="youtubeComingSoon">
                                <span className="cardEyebrow">
                                  AGE & GENDER
                                </span>

                                <h3
                                  style={{
                                    marginTop: "8px",
                                    marginBottom: "6px",
                                  }}
                                >
                                  Viewer demographics
                                </h3>

                                {youtubeVideoAudience.demographics
                                  .length === 0 ? (
                                  <p
                                    style={{
                                      marginBottom: 0,
                                      opacity: 0.7,
                                    }}
                                  >
                                    No demographic data was reported
                                    by YouTube Analytics for this
                                    video and period.
                                  </p>
                                ) : (
                                  <div
                                    style={{
                                      display: "grid",
                                      gap: "10px",
                                      marginTop: "16px",
                                    }}
                                  >
                                    {youtubeVideoAudience.demographics.map(
                                      (item, index) => (
                                        <div
                                          key={`${item.ageGroup}-${item.gender}-${index}`}
                                          style={{
                                            display: "grid",
                                            gridTemplateColumns:
                                              "minmax(100px, 1fr) minmax(90px, 1fr) auto",
                                            gap: "12px",
                                            alignItems: "center",
                                            padding: "10px 0",
                                            borderBottom:
                                              "1px solid rgba(255,255,255,0.08)",
                                          }}
                                        >
                                          <strong>
                                            {item.ageGroup}
                                          </strong>

                                          <span>
                                            {item.gender}
                                          </span>

                                          <strong>
                                            {item.viewerPercentage.toFixed(
                                              1
                                            )}
                                            %
                                          </strong>
                                        </div>
                                      )
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="youtubeComingSoon">
                                <span className="cardEyebrow">
                                  SUBSCRIPTION STATUS
                                </span>

                                <h3
                                  style={{
                                    marginTop: "8px",
                                    marginBottom: "6px",
                                  }}
                                >
                                  Subscriber viewing
                                </h3>

                                {!youtubeVideoAudience.availability
                                  .subscriptionStatus ? (
                                  <p
                                    style={{
                                      marginBottom: 0,
                                      opacity: 0.7,
                                    }}
                                  >
                                    Subscriber-status analytics are
                                    temporarily unavailable from
                                    YouTube Analytics for this video
                                    and period.
                                  </p>
                                ) : youtubeVideoAudience
                                    .subscriptionStatus.length ===
                                  0 ? (
                                  <p
                                    style={{
                                      marginBottom: 0,
                                      opacity: 0.7,
                                    }}
                                  >
                                    No subscriber-status data was
                                    reported for this video and
                                    period.
                                  </p>
                                ) : (
                                  <div
                                    style={{
                                      display: "grid",
                                      gap: "10px",
                                      marginTop: "16px",
                                    }}
                                  >
                                    {youtubeVideoAudience.subscriptionStatus.map(
                                      (item, index) => (
                                        <div
                                          key={`${item.subscribedStatus}-${index}`}
                                          style={{
                                            display: "grid",
                                            gridTemplateColumns:
                                              "minmax(140px, 1fr) auto auto",
                                            gap: "16px",
                                            alignItems: "center",
                                            padding: "10px 0",
                                            borderBottom:
                                              "1px solid rgba(255,255,255,0.08)",
                                          }}
                                        >
                                          <strong>
                                            {item.subscribedStatus ===
                                            "SUBSCRIBED"
                                              ? "Subscribed"
                                              : item.subscribedStatus ===
                                                  "UNSUBSCRIBED"
                                                ? "Not subscribed"
                                                : item.subscribedStatus}
                                          </strong>

                                          <span>
                                            {item.views.toLocaleString()}{" "}
                                            views
                                          </span>

                                          <span>
                                            {item.estimatedMinutesWatched.toLocaleString()}{" "}
                                            min
                                          </span>
                                        </div>
                                      )
                                    )}
                                  </div>
                                )}

                                {youtubeVideoAudience.errors
                                  .filter(
                                    (item) =>
                                      item.section ===
                                      "subscriptionStatus"
                                  )
                                  .map((item) => (
                                    <p
                                      key={item.section}
                                      style={{
                                        marginBottom: 0,
                                        opacity: 0.55,
                                        fontSize: "12px",
                                      }}
                                    >
                                      YouTube API: {item.error}
                                    </p>
                                  ))}
                              </div>
                            </>
                          )}
                      </div>
                    )}

                    {youtubeVideoAnalyticsTab === "ai-insights" && (
                      <div
                        style={{
                          display: "grid",
                          gap: "18px",
                          marginBottom: "18px",
                        }}
                      >
                        <div className="youtubeComingSoon">
                          <span className="cardEyebrow">
                            AI INSIGHTS
                          </span>

                          <h3
                            style={{
                              marginTop: "8px",
                              marginBottom: "6px",
                            }}
                          >
                            AI performance analysis
                          </h3>

                          <p
                            style={{
                              marginTop: 0,
                              opacity: 0.7,
                            }}
                          >
                            Analyze the real YouTube Analytics data
                            currently loaded for this video and period.
                          </p>

                          <button
                            type="button"
                            className="primaryButton"
                            onClick={() =>
                              void generateYouTubeVideoAIInsights()
                            }
                            disabled={
                              youtubeVideoAIInsightsLoading ||
                              youtubeVideoAnalyticsLoading ||
                              !youtubeVideoAnalytics
                            }
                          >
                            {youtubeVideoAIInsightsLoading
                              ? "Analyzing..."
                              : youtubeVideoAIInsights
                                ? "Regenerate AI Insights"
                                : "Generate AI Insights"}
                          </button>

                          {youtubeVideoAIInsightsError && (
                            <p
                              style={{
                                marginBottom: 0,
                                opacity: 0.8,
                              }}
                            >
                              {youtubeVideoAIInsightsError}
                            </p>
                          )}
                        </div>

                        {youtubeVideoAIInsights && (
                          <>
                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                PERFORMANCE SUMMARY
                              </span>

                              <p
                                style={{
                                  marginBottom: 0,
                                  lineHeight: 1.6,
                                }}
                              >
                                {
                                  youtubeVideoAIInsights.insights
                                    .summary
                                }
                              </p>
                            </div>

                            {(
                              [
                                [
                                  "POSITIVE SIGNALS",
                                  youtubeVideoAIInsights.insights
                                    .positives,
                                ],
                                [
                                  "CONCERNS",
                                  youtubeVideoAIInsights.insights
                                    .concerns,
                                ],
                                [
                                  "OPPORTUNITIES",
                                  youtubeVideoAIInsights.insights
                                    .opportunities,
                                ],
                                [
                                  "NEXT ACTIONS",
                                  youtubeVideoAIInsights.insights
                                    .nextActions,
                                ],
                                [
                                  "DATA LIMITATIONS",
                                  youtubeVideoAIInsights.insights
                                    .dataLimitations,
                                ],
                              ] as const
                            ).map(([title, items]) => (
                              <div
                                key={title}
                                className="youtubeComingSoon"
                              >
                                <span className="cardEyebrow">
                                  {title}
                                </span>

                                {items.length === 0 ? (
                                  <p
                                    style={{
                                      marginBottom: 0,
                                      opacity: 0.7,
                                    }}
                                  >
                                    None reported.
                                  </p>
                                ) : (
                                  <ul
                                    style={{
                                      marginBottom: 0,
                                      paddingLeft: "20px",
                                      display: "grid",
                                      gap: "8px",
                                    }}
                                  >
                                    {items.map(
                                      (item, index) => (
                                        <li
                                          key={`${title}-${index}`}
                                          style={{
                                            lineHeight: 1.5,
                                          }}
                                        >
                                          {item}
                                        </li>
                                      )
                                    )}
                                  </ul>
                                )}
                              </div>
                            ))}

                            <p
                              style={{
                                margin: 0,
                                opacity: 0.55,
                                fontSize: "12px",
                              }}
                            >
                              AI-generated interpretation of the
                              supplied analytics. Recommendations are
                              experiments, not guaranteed outcomes.
                            </p>
                          </>
                        )}
                      </div>
                    )}

                    {youtubeVideoAnalyticsLoading && (
                      <p>
                        Loading detailed analytics...
                      </p>
                    )}

                    {!youtubeVideoAnalyticsLoading &&
                      youtubeVideoAnalyticsError && (
                        <div>
                          <p>
                            {youtubeVideoAnalyticsError}
                          </p>

                          {youtubeVideoAnalyticsReconnectRequired && (
                            <a
                              href="/api/connect/youtube"
                              className="primaryButton"
                            >
                              {youtubeVideoAnalyticsNeverConnected
                                ? "Connect YouTube"
                                : "Reconnect YouTube"}
                            </a>
                          )}
                        </div>
                      )}

                    {youtubeVideoAnalyticsTab === "overview" &&
                      !youtubeVideoAnalyticsLoading &&
                      youtubeVideoAnalytics && (
                        <>
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                "repeat(auto-fit, minmax(160px, 1fr))",
                              gap: "12px",
                            }}
                          >
                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                VIEWS
                              </span>
                              <h3>
                                {youtubeVideoAnalytics.analytics.views.toLocaleString()}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                WATCH TIME
                              </span>
                              <h3>
                                {youtubeVideoAnalytics.analytics.estimatedMinutesWatched.toLocaleString()}{" "}
                                min
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                AVG VIEW DURATION
                              </span>
                              <h3>
                                {Math.floor(
                                  youtubeVideoAnalytics.analytics
                                    .averageViewDuration / 60
                                )}
                                :
                                {String(
                                  Math.round(
                                    youtubeVideoAnalytics.analytics
                                      .averageViewDuration % 60
                                  )
                                ).padStart(2, "0")}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                AVG VIEWED
                              </span>
                              <h3>
                                {youtubeVideoAnalytics.analytics.averageViewPercentage.toFixed(
                                  1
                                )}
                                %
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                LIKES
                              </span>
                              <h3>
                                {youtubeVideoAnalytics.analytics.likes.toLocaleString()}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                COMMENTS
                              </span>
                              <h3>
                                {youtubeVideoAnalytics.analytics.comments.toLocaleString()}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                SHARES
                              </span>
                              <h3>
                                {youtubeVideoAnalytics.analytics.shares.toLocaleString()}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                SUBSCRIBERS GAINED
                              </span>
                              <h3>
                                +
                                {youtubeVideoAnalytics.analytics.subscribersGained.toLocaleString()}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                SUBSCRIBERS LOST
                              </span>
                              <h3>
                                -
                                {youtubeVideoAnalytics.analytics.subscribersLost.toLocaleString()}
                              </h3>
                            </div>

                            <div className="youtubeComingSoon">
                              <span className="cardEyebrow">
                                NET SUBSCRIBERS
                              </span>
                              <h3>
                                {youtubeVideoAnalytics.analytics.netSubscribers >
                                0
                                  ? "+"
                                  : ""}
                                {youtubeVideoAnalytics.analytics.netSubscribers.toLocaleString()}
                              </h3>
                            </div>
                          </div>

                          {youtubeVideoAnalytics.comparison && (
                            <div
                              className="youtubeComingSoon"
                              style={{
                                marginTop: "18px",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "flex-start",
                                  gap: "12px",
                                  flexWrap: "wrap",
                                  marginBottom: "16px",
                                }}
                              >
                                <div>
                                  <span className="cardEyebrow">
                                    PERIOD COMPARISON
                                  </span>

                                  <h3
                                    style={{
                                      marginTop: "7px",
                                      marginBottom: "4px",
                                    }}
                                  >
                                    vs previous{" "}
                                    {youtubeVideoAnalyticsRange === "7d"
                                      ? "7 days"
                                      : youtubeVideoAnalyticsRange === "90d"
                                        ? "90 days"
                                        : "28 days"}
                                  </h3>
                                </div>

                                <span
                                  style={{
                                    opacity: 0.7,
                                    fontSize: "13px",
                                  }}
                                >
                                  {
                                    youtubeVideoAnalytics.comparison
                                      .startDate
                                  }
                                  {" → "}
                                  {
                                    youtubeVideoAnalytics.comparison
                                      .endDate
                                  }
                                </span>
                              </div>

                              {(() => {
                                const comparisonItems = [
                                  {
                                    label: "Views",
                                    current:
                                      youtubeVideoAnalytics.analytics
                                        .views,
                                    previous:
                                      youtubeVideoAnalytics.comparison
                                        .analytics.views,
                                  },
                                  {
                                    label: "Watch Time",
                                    current:
                                      youtubeVideoAnalytics.analytics
                                        .estimatedMinutesWatched,
                                    previous:
                                      youtubeVideoAnalytics.comparison
                                        .analytics
                                        .estimatedMinutesWatched,
                                    suffix: " min",
                                  },
                                  {
                                    label: "Likes",
                                    current:
                                      youtubeVideoAnalytics.analytics
                                        .likes,
                                    previous:
                                      youtubeVideoAnalytics.comparison
                                        .analytics.likes,
                                  },
                                  {
                                    label: "Shares",
                                    current:
                                      youtubeVideoAnalytics.analytics
                                        .shares,
                                    previous:
                                      youtubeVideoAnalytics.comparison
                                        .analytics.shares,
                                  },
                                  {
                                    label: "Net Subscribers",
                                    current:
                                      youtubeVideoAnalytics.analytics
                                        .netSubscribers,
                                    previous:
                                      youtubeVideoAnalytics.comparison
                                        .analytics.netSubscribers,
                                  },
                                ];

                                return (
                                  <div
                                    style={{
                                      display: "grid",
                                      gridTemplateColumns:
                                        "repeat(auto-fit, minmax(150px, 1fr))",
                                      gap: "12px",
                                    }}
                                  >
                                    {comparisonItems.map((item) => {
                                      const difference =
                                        item.current - item.previous;

                                      let changeLabel =
                                        "No change";

                                      if (
                                        item.previous === 0 &&
                                        item.current !== 0
                                      ) {
                                        changeLabel =
                                          item.current > 0
                                            ? "New ↑"
                                            : "New ↓";
                                      } else if (
                                        item.previous !== 0
                                      ) {
                                        const percentage =
                                          (difference /
                                            Math.abs(
                                              item.previous
                                            )) *
                                          100;

                                        changeLabel = `${
                                          difference > 0
                                            ? "↑ "
                                            : difference < 0
                                              ? "↓ "
                                              : ""
                                        }${Math.abs(
                                          percentage
                                        ).toFixed(1)}%`;
                                      }

                                      return (
                                        <div
                                          key={item.label}
                                          style={{
                                            padding: "14px",
                                            border:
                                              "1px solid rgba(255,255,255,0.08)",
                                            borderRadius: "12px",
                                          }}
                                        >
                                          <span className="cardEyebrow">
                                            {item.label}
                                          </span>

                                          <h3
                                            style={{
                                              marginTop: "8px",
                                              marginBottom: "4px",
                                            }}
                                          >
                                            {item.current.toLocaleString()}
                                            {item.suffix ?? ""}
                                          </h3>

                                          <div
                                            style={{
                                              fontSize: "13px",
                                              opacity: 0.75,
                                            }}
                                          >
                                            {changeLabel}
                                            {" · "}
                                            prev{" "}
                                            {item.previous.toLocaleString()}
                                            {item.suffix ?? ""}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                );
                              })()}
                            </div>
                          )}

                          <div
                            className="youtubeComingSoon"
                            style={{
                              marginTop: "18px",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: "12px",
                                flexWrap: "wrap",
                                marginBottom: "18px",
                              }}
                            >
                              <div>
                                <span className="cardEyebrow">
                                  PERFORMANCE TREND
                                </span>

                                <h3
                                  style={{
                                    marginTop: "7px",
                                    marginBottom: 0,
                                  }}
                                >
                                  {youtubeVideoAnalyticsChartMetric ===
                                  "views"
                                    ? "Daily views"
                                    : youtubeVideoAnalyticsChartMetric ===
                                        "watchTime"
                                      ? "Daily watch time"
                                      : "Daily net subscribers"}
                                </h3>
                              </div>

                              <div
                                style={{
                                  display: "flex",
                                  gap: "8px",
                                  flexWrap: "wrap",
                                }}
                              >
                                {(
                                  [
                                    ["views", "Views"],
                                    ["watchTime", "Watch Time"],
                                    [
                                      "subscribers",
                                      "Subscribers",
                                    ],
                                  ] as const
                                ).map(([metric, label]) => (
                                  <button
                                    key={metric}
                                    type="button"
                                    className={
                                      youtubeVideoAnalyticsChartMetric ===
                                      metric
                                        ? "primaryButton"
                                        : ""
                                    }
                                    onClick={() =>
                                      setYoutubeVideoAnalyticsChartMetric(
                                        metric
                                      )
                                    }
                                  >
                                    {label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {(() => {
                              const rawPoints =
                                youtubeVideoAnalytics.timeSeries;

                              const values = rawPoints.map(
                                (point) =>
                                  youtubeVideoAnalyticsChartMetric ===
                                  "views"
                                    ? point.views
                                    : youtubeVideoAnalyticsChartMetric ===
                                        "watchTime"
                                      ? point.estimatedMinutesWatched
                                      : point.netSubscribers
                              );

                              const maxValue = Math.max(
                                1,
                                ...values.map((value) =>
                                  Math.abs(value)
                                )
                              );

                              const width = 900;
                              const height = 260;
                              const paddingX = 34;
                              const paddingY = 28;
                              const chartWidth =
                                width - paddingX * 2;
                              const chartHeight =
                                height - paddingY * 2;

                              const points =
                                rawPoints.length <= 1
                                  ? ""
                                  : rawPoints
                                      .map((point, index) => {
                                        const value =
                                          youtubeVideoAnalyticsChartMetric ===
                                          "views"
                                            ? point.views
                                            : youtubeVideoAnalyticsChartMetric ===
                                                "watchTime"
                                              ? point.estimatedMinutesWatched
                                              : point.netSubscribers;

                                        const x =
                                          paddingX +
                                          (index /
                                            Math.max(
                                              1,
                                              rawPoints.length - 1
                                            )) *
                                            chartWidth;

                                        const normalized =
                                          youtubeVideoAnalyticsChartMetric ===
                                          "subscribers"
                                            ? (value + maxValue) /
                                              (maxValue * 2)
                                            : value / maxValue;

                                        const y =
                                          paddingY +
                                          chartHeight -
                                          normalized *
                                            chartHeight;

                                        return `${x},${y}`;
                                      })
                                      .join(" ");

                              return (
                                <>
                                  {rawPoints.length === 0 ? (
                                    <div
                                      style={{
                                        minHeight: "220px",
                                        display: "grid",
                                        placeItems: "center",
                                        textAlign: "center",
                                        opacity: 0.7,
                                      }}
                                    >
                                      No activity recorded in this
                                      period.
                                    </div>
                                  ) : (
                                    <div
                                      style={{
                                        width: "100%",
                                        overflowX: "auto",
                                      }}
                                    >
                                      <svg
                                        viewBox={`0 0 ${width} ${height}`}
                                        role="img"
                                        aria-label="YouTube video performance trend"
                                        style={{
                                          width: "100%",
                                          minWidth: "620px",
                                          height: "280px",
                                          display: "block",
                                        }}
                                      >
                                        {[0, 0.25, 0.5, 0.75, 1].map(
                                          (fraction) => {
                                            const y =
                                              paddingY +
                                              fraction *
                                                chartHeight;

                                            return (
                                              <line
                                                key={fraction}
                                                x1={paddingX}
                                                x2={
                                                  width -
                                                  paddingX
                                                }
                                                y1={y}
                                                y2={y}
                                                stroke="currentColor"
                                                strokeOpacity="0.1"
                                                strokeWidth="1"
                                              />
                                            );
                                          }
                                        )}

                                        {youtubeVideoAnalyticsChartMetric ===
                                          "subscribers" && (
                                          <line
                                            x1={paddingX}
                                            x2={
                                              width -
                                              paddingX
                                            }
                                            y1={
                                              paddingY +
                                              chartHeight / 2
                                            }
                                            y2={
                                              paddingY +
                                              chartHeight / 2
                                            }
                                            stroke="currentColor"
                                            strokeOpacity="0.3"
                                            strokeDasharray="6 6"
                                          />
                                        )}

                                        {points && (
                                          <polyline
                                            points={points}
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="3"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                          />
                                        )}

                                        {rawPoints.map(
                                          (point, index) => {
                                            const value =
                                              values[index] ?? 0;

                                            const x =
                                              paddingX +
                                              (index /
                                                Math.max(
                                                  1,
                                                  rawPoints.length -
                                                    1
                                                )) *
                                                chartWidth;

                                            const normalized =
                                              youtubeVideoAnalyticsChartMetric ===
                                              "subscribers"
                                                ? (value +
                                                    maxValue) /
                                                  (maxValue * 2)
                                                : value /
                                                  maxValue;

                                            const y =
                                              paddingY +
                                              chartHeight -
                                              normalized *
                                                chartHeight;

                                            return (
                                              <circle
                                                key={`${point.date}-${index}`}
                                                cx={x}
                                                cy={y}
                                                r="4"
                                                fill="currentColor"
                                              >
                                                <title>
                                                  {point.date}:{" "}
                                                  {value.toLocaleString()}
                                                  {youtubeVideoAnalyticsChartMetric ===
                                                  "watchTime"
                                                    ? " min"
                                                    : ""}
                                                </title>
                                              </circle>
                                            );
                                          }
                                        )}
                                      </svg>
                                    </div>
                                  )}

                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent:
                                        "space-between",
                                      gap: "12px",
                                      flexWrap: "wrap",
                                      marginTop: "8px",
                                      fontSize: "13px",
                                      opacity: 0.7,
                                    }}
                                  >
                                    <span>
                                      {youtubeVideoAnalytics.range.startDate}
                                    </span>

                                    <span>
                                      Peak:{" "}
                                      {maxValue.toLocaleString()}
                                      {youtubeVideoAnalyticsChartMetric ===
                                      "watchTime"
                                        ? " min"
                                        : ""}
                                    </span>

                                    <span>
                                      {youtubeVideoAnalytics.range.endDate}
                                    </span>
                                  </div>
                                </>
                              );
                            })()}
                          </div>

                          <p
                            style={{
                              marginTop: "14px",
                              opacity: 0.7,
                            }}
                          >
                            Analytics updated{" "}
                            {new Date(
                              youtubeVideoAnalytics.fetchedAt
                            ).toLocaleString()}.
                          </p>
                        </>
                      )}
                  </div>
                )}

                {youtubeVideosData.videos.length > 0 &&
                  filteredYouTubeVideos.length === 0 && (
                    <div
                      className="youtubeComingSoon"
                      style={{
                        marginTop: "14px",
                      }}
                    >
                      <span className="cardEyebrow">
                        NO MATCHES
                      </span>
                      <h3>
                        No videos match these filters.
                      </h3>
                      <p>
                        Try changing the search, visibility,
                        content type or sort options.
                      </p>
                    </div>
                  )}

                {youtubeVideosData.pagination.nextPageToken && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      marginTop: "18px",
                    }}
                  >
                    <button
                      type="button"
                      className="primaryButton"
                      onClick={loadMoreYouTubeVideos}
                      disabled={youtubeVideosLoadingMore}
                    >
                      {youtubeVideosLoadingMore
                        ? "Loading..."
                        : "Load more videos"}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {activeTab === "overview" && (
          <BrahmaOverview onNavigate={setActiveTab} />
        )}

        {activeTab === "trends" && (
          <section className="contentSection">
            <div className="pageIntro brahmaPageHero">
              <span className="cardEyebrow">GLOBAL TREND SCOUT</span>
              <h2>What is winning on YouTube right now</h2>
              <p>
                AI will scan global YouTube signals, rank high-momentum topics,
                and surface the strongest opportunities for original content.
              </p>
            </div>

            <div className="trendScopePanel">
              <div className="trendScopeButtons">
                <button
                  className={`secondaryButton ${
                    trendScope === "foryou" ? "activeScopeButton" : ""
                  }`}
                  onClick={() => setTrendScope("foryou")}
                >
                  For you
                </button>
                <button
                  className={`secondaryButton ${
                    trendScope === "global" ? "activeScopeButton" : ""
                  }`}
                  onClick={() => setTrendScope("global")}
                >
                  Global
                </button>

                <button
                  className={`secondaryButton ${
                    trendScope === "region" ? "activeScopeButton" : ""
                  }`}
                  onClick={() => setTrendScope("region")}
                >
                  Region
                </button>
              </div>

              {trendScope === "region" && (
                <div className="trendRegionPicker">
                  <label>Discovery type</label>

                  <div className="trendScopeToggle">
                    <button
                      type="button"
                      className={
                        trendDiscoveryMode === "popular"
                          ? "active"
                          : ""
                      }
                      onClick={() =>
                        setTrendDiscoveryMode("popular")
                      }
                    >
                      Popular Trends
                    </button>

                    <button
                      type="button"
                      className={
                        trendDiscoveryMode === "niche"
                          ? "active"
                          : ""
                      }
                      onClick={() =>
                        setTrendDiscoveryMode("niche")
                      }
                    >
                      Niche Discovery
                    </button>
                  </div>
                </div>
              )}

              {trendScope === "region" && (
                <div className="trendRegionPicker">
                  <label htmlFor="trend-region">Country</label>

                  <select
                    id="trend-region"
                    value={trendRegion}
                    onChange={(event) => setTrendRegion(event.target.value)}
                  >
                    {youtubeRegions.map((region) => (
                      <option key={region.code} value={region.code}>
                        {region.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {trendScope === "region" && (
                <div className="trendRegionPicker">
                  <label htmlFor="trend-category">Niche / Category</label>

                  <select
                    id="trend-category"
                    value={trendCategory}
                    onChange={(event) =>
                      setTrendCategory(event.target.value)
                    }
                    disabled={categoriesLoading}
                  >
                    <option value="0">
                      {categoriesLoading
                        ? "Loading categories..."
                        : "All categories"}
                    </option>

                    {youtubeCategories.map((category) => (
                      <option
                        key={category.id}
                        value={category.id}
                        disabled={
                          trendDiscoveryMode === "popular" &&
                          !category.trendAvailable
                        }
                      >
                        {category.title}
                        {trendDiscoveryMode === "popular" &&
                        !category.trendAvailable
                          ? " — unavailable for popular trends"
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {trendScope === "region" &&
                trendDiscoveryMode === "niche" && (
                  <>
                    <div className="trendRegionPicker">
                      <label htmlFor="trend-query">
                        Search niche
                      </label>

                      <input
                        id="trend-query"
                        type="text"
                        value={trendQuery}
                        onChange={(event) =>
                          setTrendQuery(event.target.value)
                        }
                        placeholder="e.g. artificial intelligence"
                        maxLength={100}
                      />
                    </div>

                    <div className="trendRegionPicker">
                      <label htmlFor="trend-days">
                        Time range
                      </label>

                      <select
                        id="trend-days"
                        value={trendDays}
                        onChange={(event) =>
                          setTrendDays(event.target.value)
                        }
                      >
                        <option value="1">Last 24 hours</option>
                        <option value="3">Last 3 days</option>
                        <option value="7">Last 7 days</option>
                        <option value="14">Last 14 days</option>
                        <option value="30">Last 30 days</option>
                      </select>
                    </div>

                    <div className="trendRegionPicker">
                      <label>&nbsp;</label>

                      <button
                        type="button"
                        className="primaryButton"
                        disabled={trendLoading}
                        onClick={async () => {
                          const query = trendQuery.trim();

                          if (!query) {
                            setTrendError(
                              "Please enter a niche to search."
                            );
                            return;
                          }

                          setTrendLoading(true);
                          setTrendError("");
                          setTrendVideos([]);

                          try {
                            const response = await fetch(
                              `/api/youtube/discovery?q=${encodeURIComponent(
                                query
                              )}&region=${encodeURIComponent(
                                trendRegion
                              )}&category=${encodeURIComponent(
                                trendCategory
                              )}&days=${encodeURIComponent(
                                trendDays
                              )}`,
                              {
                                cache: "no-store",
                              }
                            );

                            const data = await response.json();

                            if (!response.ok) {
                              throw new Error(
                                data?.error ||
                                  "Failed to discover niche videos."
                              );
                            }

                            setTrendVideos(data.videos ?? []);
                          } catch (error) {
                            setTrendVideos([]);

                            setTrendError(
                              error instanceof Error
                                ? error.message
                                : "Failed to discover niche videos."
                            );
                          } finally {
                            setTrendLoading(false);
                          }
                        }}
                      >
                        {trendLoading ? "Discovering..." : "Discover"}
                      </button>
                    </div>
                  </>
                )}

              <div className="trendScopeSummary">
                <span className="cardEyebrow">DISCOVERY MODE</span>
                <strong>
                  {trendScope === "global"
                    ? "Global cross-region discovery"
                    : `${
                        youtubeRegions.find(
                          (region) => region.code === trendRegion
                        )?.name || trendRegion
                      } discovery`}
                </strong>
                <small>
                  {trendScope === "global"
                    ? "Signals from multiple countries will be fetched separately and aggregated."
                    : "This country will be fetched and scored independently from every other region."}
                </small>
              </div>
            </div>

            <div className="statsGrid">
              <div className="statCard">
                <span>Videos scanned</span>
                <strong>{trendVideos.length}</strong>
                <small>
                  {trendLoading
                    ? "Scanning candidates..."
                    : "Current discovery result set"}
                </small>
              </div>

              <div className="statCard">
                <span>Top 5% opportunities</span>
                <strong>
                  {
                    trendVideos.filter(
                      (video) => video.topFivePercent
                    ).length
                  }
                </strong>
                <small>Highest ranked candidates</small>
              </div>

              <div className="statCard">
                <span>Discovery scope</span>
                <strong>
                  {trendScope === "global"
                    ? "Global"
                    : trendDiscoveryMode === "niche"
                      ? "Niche"
                      : "Popular"}
                </strong>
                <small>
                  {trendScope === "region"
                    ? `${
                        youtubeRegions.find(
                          (region) =>
                            region.code === trendRegion
                        )?.name || trendRegion
                      } · ${
                        trendDiscoveryMode === "niche"
                          ? trendQuery
                          : "Most popular"
                      }`
                    : "Cross-region discovery"}
                </small>
              </div>

              <div className="statCard">
                <span>AI mode</span>
                <strong>Assisted</strong>
                <small>Approval before publish</small>
              </div>
            </div>

            {(
              <>

                <div
                  className="pageIntro"
                  style={{ marginTop: "28px" }}
                >
                  <span className="cardEyebrow">
                    REAL TOP 5% CANDIDATES
                  </span>

                  <h2>
                    {trendDiscoveryMode === "niche"
                      ? `Opportunities for "${trendQuery}"`
                      : trendScope === "global"
                        ? "Worldwide trend opportunities"
                        : "Trend opportunities"}
                  </h2>

                  <p>
                    {trendDiscoveryMode === "niche"
                      ? "Search-discovered YouTube candidates ranked by Trend Score v1."
                      : trendScope === "global"
                        ? "Cross-region YouTube popular videos ranked by Trend Score v1."
                        : "Live YouTube regional popular videos ranked by Trend Score v1."}
                  </p>
                </div>

                {trendLoading && (
                  <div className="commentBox">
                    Loading live YouTube trends...
                  </div>
                )}

                {!trendLoading && trendError && (
                  <div className="commentBox">
                    <strong
                      style={{
                        display: "block",
                        marginBottom: "6px",
                      }}
                    >
                      {trendNeverConnected
                        ? "Connect your YouTube channel"
                        : trendReconnectRequired
                          ? "YouTube connection expired"
                          : "Trend intelligence unavailable"}
                    </strong>

                    <span>
                      {trendNeverConnected
                        ? "Connect YouTube to load live Global and Regional trends."
                        : trendReconnectRequired
                          ? "Reconnect YouTube to load live Global and Regional trends."
                          : trendError}
                    </span>

                    {trendReconnectRequired && (
                      <div
                        style={{
                          marginTop: "12px",
                        }}
                      >
                        <a
                          href="/api/connect/youtube"
                          className="primaryButton"
                          style={{
                            display: "inline-flex",
                            textDecoration: "none",
                          }}
                        >
                          {trendNeverConnected
                            ? "Connect YouTube →"
                            : "Reconnect YouTube →"}
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {!trendLoading &&
                  !trendError &&
                  trendVideos.length > 0 && (
                    <div className="draftList">
                      {trendVideos.map((video) => (
                        <article
                          className="draftCard"
                          key={video.id}
                        >
                          {/* brahma-trend-project-badge */}
                          {video.thumbnail && (
                            <div
                              style={{
                                position: "relative",
                                marginBottom: "18px",
                              }}
                            >
                              <a
                                href={`https://www.youtube.com/watch?v=${video.id}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                                <img
                                  src={video.thumbnail}
                                  alt={video.title}
                                  style={{
                                    width: "100%",
                                    maxHeight: "320px",
                                    objectFit: "cover",
                                    borderRadius: "14px",
                                    display: "block",
                                  }}
                                />
                              </a>

                              {findExistingStudioProject(
                                video.id
                              ) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openExistingStudioProject(
                                      video.id
                                    )
                                  }
                                  aria-label={
                                    getExistingPublishedVideoId(
                                      video.id
                                    )
                                      ? "Watch published video on YouTube"
                                      : "Open existing AI Studio project"
                                  }
                                  style={{
                                    position: "absolute",
                                    top: "14px",
                                    right: "14px",
                                    zIndex: 2,
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "7px",
                                    padding: "9px 13px",
                                    border: getExistingPublishedVideoId(
                                      video.id
                                    )
                                      ? "1px solid rgba(255,255,255,0.38)"
                                      : "1px solid rgba(255,255,255,0.32)",
                                    borderRadius: "999px",
                                    color: "#ffffff",
                                    background:
                                      getExistingPublishedVideoId(
                                        video.id
                                      )
                                        ? "linear-gradient(135deg, #059669, #047857)"
                                        : "linear-gradient(135deg, #2563eb, #4f46e5)",
                                    boxShadow:
                                      "0 10px 28px rgba(15,23,42,0.28)",
                                    backdropFilter:
                                      "blur(10px)",
                                    fontSize: "12px",
                                    fontWeight: 900,
                                    letterSpacing: "0.04em",
                                    cursor: "pointer",
                                  }}
                                >
                                  <span
                                    style={{
                                      width: "18px",
                                      height: "18px",
                                      display: "grid",
                                      placeItems: "center",
                                      borderRadius: "999px",
                                      color:
                                        getExistingPublishedVideoId(
                                          video.id
                                        )
                                          ? "#047857"
                                          : "#2563eb",
                                      background: "var(--surface)",
                                      fontSize: "11px",
                                    }}
                                  >
                                    ✓
                                  </span>

                                  {getExistingPublishedVideoId(
                                    video.id
                                  )
                                    ? "PUBLISHED ↗"
                                    : "IN AI STUDIO →"}
                                </button>
                              )}
                            </div>
                          )}

                          <div className="draftHeader">
                            <div>
                              <strong>
                                #{video.rank} · {video.title}
                              </strong>

                              <div className="draftTags">
                                <span>
                                  {video.channelTitle}
                                </span>

                                {video.topFivePercent && (
                                  <span>TOP 5%</span>
                                )}

                                <span>
                                  Trend score{" "}
                                  {video.trendScore}
                                </span>

                                {trendScope === "global" &&
                                  typeof video.regionCount === "number" &&
                                  trendRegionCount > 0 && (
                                    <span>
                                      Trending in{" "}
                                      {video.regionCount}/
                                      {trendRegionCount} regions
                                    </span>
                                  )}

                                <span>
                                  {video.opportunity}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="commentBox">
                            <strong>
                              Momentum:
                            </strong>{" "}
                            {video.momentum}
                            <br />

                            <strong>
                              Engagement:
                            </strong>{" "}
                            {video.engagementRate.toFixed(2)}%
                            <br />

                            <strong>
                              Approx. views/hour:
                            </strong>{" "}
                            {Math.round(
                              video.viewsPerHour
                            ).toLocaleString()}
                            <br />

                            <strong>
                              Freshness:
                            </strong>{" "}
                            {video.freshness}
                            <br />

                            <strong>
                              Opportunity:
                            </strong>{" "}
                            {video.opportunity}
                            <br />

                            <strong>
                              Saturation:
                            </strong>{" "}
                            {video.saturation
                              ? `${video.saturation} · ${video.clusterSize ?? 1} competing video${(video.clusterSize ?? 1) === 1 ? "" : "s"} · ${(video.clusterShare ?? 0).toFixed(1)}% of results`
                              : "Not calculated"}
                            <br />
                            {(video.clusterKeywords?.length ?? 0) > 0 && (
                              <>
                                <strong>
                                  Topic cluster:
                                </strong>{" "}
                                {video.clusterKeywords?.join(", ")}
                                <br />
                              </>
                            )}
                            <br />

                            <strong>
                              Views:
                            </strong>{" "}
                            {video.views.toLocaleString()}
                            <br />

                            <strong>
                              Likes:
                            </strong>{" "}
                            {video.likes.toLocaleString()}
                            <br />

                            <strong>
                              Comments:
                            </strong>{" "}
                            {video.comments.toLocaleString()}
                          </div>

                          <div className="draftActions">
                            <a
                              className="secondaryButton"
                              href={`https://www.youtube.com/watch?v=${video.id}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Watch ↗
                            </a>

                            <button
                              className="secondaryButton"
                              onClick={() =>
                                setSelectedTrendVideo(
                                  selectedTrendVideo?.id === video.id
                                    ? null
                                    : video
                                )
                              }
                            >
                              {selectedTrendVideo?.id === video.id
                                ? "Close analysis"
                                : "Analyze trend"}
                            </button>

                            <button
                              type="button"
                              className="primaryButton"
                              disabled={
                                !findExistingStudioProject(
                                  video.id
                                ) &&
                                aiGenerating
                              }
                              onClick={() => {
                                if (
                                  openExistingStudioProject(
                                    video.id
                                  )
                                ) {
                                  return;
                                }

                                setSelectedTrendVideo(
                                  video
                                );

                                void generateTrendVideoIdea(
                                  video
                                );
                              }}
                              style={{
                                background:
                                  getExistingPublishedVideoId(
                                    video.id
                                  )
                                    ? "linear-gradient(135deg, #059669, #047857)"
                                    : findExistingStudioProject(
                                          video.id
                                        )
                                      ? "linear-gradient(135deg, #2563eb, #4f46e5)"
                                      : undefined,
                                borderColor:
                                  getExistingPublishedVideoId(
                                    video.id
                                  )
                                    ? "#047857"
                                    : undefined,
                                boxShadow:
                                  findExistingStudioProject(
                                    video.id
                                  )
                                    ? "0 8px 22px rgba(15,23,42,0.16)"
                                    : undefined,
                              }}
                            >
                              {getExistingPublishedVideoId(
                                video.id
                              )
                                ? "Published ✓ · Open Video ↗"
                                : findExistingStudioProject(
                                      video.id
                                    )
                                  ? "In AI Studio ✓ · Open →"
                                  : aiGenerating &&
                                      trendStudioVideo?.id ===
                                        video.id
                                    ? "Generating concept..."
                                    : "Generate AI Concept ✦"}
                            </button>
                          </div>

                          {selectedTrendVideo?.id === video.id && (
                            <div
                              className="commentBox"
                              style={{ marginTop: "18px" }}
                            >
                              <span className="cardEyebrow">
                                TREND ANALYSIS
                              </span>

                              <h3 style={{ marginTop: "10px" }}>
                                Why this video is moving
                              </h3>

                              <p>
                                <strong>Trend Score:</strong>{" "}
                                {video.trendScore}/100
                              </p>

                              <p>
                                <strong>Momentum:</strong>{" "}
                                {video.momentum} · approximately{" "}
                                {Math.round(
                                  video.viewsPerHour
                                ).toLocaleString()}{" "}
                                views/hour.
                              </p>

                              <p>
                                <strong>Engagement:</strong>{" "}
                                {video.engagementRate.toFixed(2)}%
                              </p>

                              <p>
                                <strong>Freshness:</strong>{" "}
                                {video.freshness}
                              </p>

                              <h3>Competition</h3>

                              <p>
                                {video.saturation
                                  ? `${video.saturation} saturation · ${video.clusterSize ?? 1} competing video${(video.clusterSize ?? 1) === 1 ? "" : "s"} · ${(video.clusterShare ?? 0).toFixed(1)}% of discovered results.`
                                  : "Competition clustering is not available for this result."}
                              </p>

                              {(video.clusterKeywords?.length ?? 0) > 0 && (
                                <p>
                                  <strong>Topic signals:</strong>{" "}
                                  {video.clusterKeywords?.join(", ")}
                                </p>
                              )}

                              <h3>Opportunity</h3>

                              <p>
                                <strong>{video.opportunity}</strong>{" "}
                                opportunity.
                                {video.topFivePercent
                                  ? " This candidate is currently in the top 5% of the discovered set."
                                  : ""}
                              </p>

                              <h3>Suggested content angle</h3>

                              <p>
                                {video.saturation === "High"
                                  ? "Demand is validated, but competition is strong. Differentiate with a narrower sub-topic, stronger hook, comparison, experiment, fresh data, or contrarian angle."
                                  : video.saturation === "Medium"
                                    ? "Demand is validated with moderate competition. Use a more specific audience promise and a stronger hook than the current competing videos."
                                    : "Competition is relatively low in this result set. Consider moving quickly with a focused video around the same audience need."}
                              </p>

                              <div
                                style={{ marginTop: "16px" }}
                              >
                                {trendStudioStrategy &&
                                trendStudioStrategyVideoId === video.id ? (
                                  <div className="commentBox">
                                    <span className="cardEyebrow">
                                      AI VIDEO CONCEPT
                                    </span>

                                    <h3 style={{ marginTop: "10px" }}>
                                      {trendStudioStrategy.recommendedAngle}
                                    </h3>

                                    <p>
                                      {trendStudioStrategy.whyThisAngle}
                                    </p>

                                    {(trendStudioStrategy.titles?.length ?? 0) > 0 && (
                                      <>
                                        <h3>Title ideas</h3>
                                        <ul>
                                          {trendStudioStrategy.titles
                                            ?.slice(0, 3)
                                            .map(
                                              (
                                                title: string,
                                                index: number
                                              ) => (
                                                <li key={index}>
                                                  {title}
                                                </li>
                                              )
                                            )}
                                        </ul>
                                      </>
                                    )}

                                    {(trendStudioStrategy.hooks?.length ?? 0) > 0 && (
                                      <>
                                        <h3>Hook ideas</h3>
                                        <ul>
                                          {trendStudioStrategy.hooks
                                            ?.slice(0, 3)
                                            .map(
                                              (
                                                hook: string,
                                                index: number
                                              ) => (
                                                <li key={index}>
                                                  {hook}
                                                </li>
                                              )
                                            )}
                                        </ul>
                                      </>
                                    )}

                                    {aiApprovalError && (
                                      <p className="errorText">
                                        {aiApprovalError}
                                      </p>
                                    )}

                                    <div
                                      className="draftActions"
                                      style={{ marginTop: "16px" }}
                                    >
                                      <button
                                        className="secondaryButton"
                                        disabled={aiGenerating}
                                        onClick={() =>
                                          void generateTrendVideoIdea(
                                            video
                                          )
                                        }
                                      >
                                        {aiGenerating
                                          ? "Regenerating..."
                                          : "Regenerate Concept"}
                                      </button>

                                      <button
                                        className="primaryButton"
                                        style={{
                                          display:
                                            findExistingStudioProject(
                                              video.id
                                            )
                                              ? "none"
                                              : undefined,
                                        }}
                                        disabled={
                                          !findExistingStudioProject(
                                            video.id
                                          ) &&
                                          aiApprovalLoading
                                        }
                                        onClick={() => {
                                          if (
                                            openExistingStudioProject(
                                              video.id
                                            )
                                          ) {
                                            return;
                                          }

                                          void createTrendAIStudioProject(
                                            video
                                          );
                                        }}
                                      >
                                        {getExistingPublishedVideoId(
                                          video.id
                                        )
                                          ? "Published ✓ · Watch on YouTube ↗"
                                          : findExistingStudioProject(
                                                video.id
                                              )
                                            ? "Already in AI Studio ✓ · Open →"
                                            : aiApprovalLoading
                                              ? "Creating..."
                                              : "Create in AI Studio →"}
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <button
                                    className="primaryButton"
                                    style={{
                                      display:
                                        findExistingStudioProject(
                                          video.id
                                        )
                                          ? "none"
                                          : undefined,
                                    }}
                                    disabled={
                                      !findExistingStudioProject(
                                        video.id
                                      ) &&
                                      aiGenerating
                                    }
                                    onClick={() => {
                                      if (
                                        openExistingStudioProject(
                                          video.id
                                        )
                                      ) {
                                        return;
                                      }

                                      void generateTrendVideoIdea(
                                        video
                                      );
                                    }}
                                  >
                                    {getExistingPublishedVideoId(
                                      video.id
                                    )
                                      ? "Published ✓ · Watch on YouTube ↗"
                                      : findExistingStudioProject(
                                            video.id
                                          )
                                        ? "Already in AI Studio ✓ · Open →"
                                        : aiGenerating &&
                                            trendStudioVideo?.id ===
                                              video.id
                                          ? "Generating concept..."
                                          : "Generate AI Concept ✦"}
                                  </button>
                                )}

                                {aiGenerationError &&
                                  trendStudioVideo?.id === video.id && (
                                    <p className="errorText">
                                      {aiGenerationError}
                                    </p>
                                  )}
                              </div>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}

                {!trendLoading &&
                  !trendError &&
                  trendVideos.length === 0 && (
                    <div className="commentBox">
                      No videos returned for this
                      {trendScope === "global"
                        ? " worldwide discovery."
                        : " region."}
                    </div>
                  )}
              </>
            )}

          </section>
        )}

        {activeTab === "ai-studio" && (
          <section className="contentSection">
            <div className="pageIntro brahmaPageHero mStudioHero">
              <span className="cardEyebrow">YOUTUBE AI STUDIO</span>
              <h2>Create your next YouTube video</h2>
              <p>
                Start from Brahma&apos;s Growth and Trend intelligence,
                or bring your own script and build the complete
                production from scratch.
              </p>
            </div>

            <div
              className="mFlatSection mCreateLink"
              style={{
                padding: "24px",
                marginBottom: "18px",
                borderRadius: "20px",
                border:
                  "1px solid rgba(124,58,237,0.18)",
                background:
                  "linear-gradient(135deg, rgba(124,58,237,0.08), rgba(37,99,235,0.055))",
                boxShadow:
                  "0 10px 30px rgba(76,29,149,0.05)",
              }}
            >
              <span className="cardEyebrow">
                START FROM A YOUTUBE VIDEO
              </span>

              <h3 style={{ marginTop: "8px" }}>
                From a YouTube link
              </h3>

              <p className="mCreateHint">
                Paste a link. Brahma builds an original video on its topic.
              </p>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void analyzeYoutubeReference();
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  marginTop: "16px",
                  flexWrap: "wrap",
                }}
              >
                <input
                  value={youtubeReferenceUrl}
                  onChange={(event) => {
                    setYoutubeReferenceUrl(
                      event.target.value
                    );
                    setYoutubeReferenceVideo(
                      null
                    );
                    setYoutubeReferenceError(
                      ""
                    );
                  }}
                  placeholder="Paste YouTube video link"
                  aria-label="YouTube video link"
                  style={{
                    flex: "1 1 480px",
                    minWidth: 0,
                    minHeight: "44px",
                    padding: "11px 14px",
                    borderRadius: "12px",
                    border:
                      "1px solid rgba(148,163,184,0.26)",
                    background: "var(--surface)",
                    fontSize: "14px",
                    outline: "none",
                  }}
                />

                <button
                  type="submit"
                  className="primaryButton"
                  disabled={
                    youtubeReferenceAnalyzing ||
                    !youtubeReferenceUrl.trim()
                  }
                  style={{
                    flex: "0 0 auto",
                    minWidth: "180px",
                    minHeight: "44px",
                  }}
                >
                  {youtubeReferenceAnalyzing
                    ? "Analyzing video..."
                    : "Analyze Video →"}
                </button>
              </form>

              <div className="mCreateChips">
                {[
                  "Video link",
                  "Topic analysis",
                  "Original concept",
                  "Full production",
                ].map((label) => (
                  <span
                    key={label}
                    style={{
                      padding: "6px 9px",
                      borderRadius: "999px",
                      background:
                        "rgba(37,99,235,0.075)",
                      fontSize: "12px",
                      fontWeight: 600,
                    }}
                  >
                    {label}
                  </span>
                ))}
              </div>

              {youtubeReferenceVideo && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "14px",
                    marginTop: "16px",
                    padding: "13px",
                    borderRadius: "14px",
                    border:
                      "1px solid rgba(37,99,235,0.14)",
                    background:
                      "var(--surface-raised)",
                    flexWrap: "wrap",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                  <img
                    src={
                      youtubeReferenceVideo.thumbnail
                    }
                    alt={
                      youtubeReferenceVideo.title
                    }
                    style={{
                      width: "160px",
                      maxWidth: "100%",
                      aspectRatio: "16 / 9",
                      objectFit: "cover",
                      borderRadius: "10px",
                    }}
                  />

                  <div
                    style={{
                      flex: "1 1 320px",
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        color: "#047857",
                        fontSize: "11px",
                        fontWeight: 800,
                      }}
                    >
                      VIDEO FOUND ✓
                    </span>

                    <strong
                      style={{
                        display: "block",
                        marginTop: "6px",
                        fontSize: "15px",
                        lineHeight: 1.4,
                      }}
                    >
                      {youtubeReferenceVideo.title}
                    </strong>

                    <div
                      style={{
                        marginTop: "4px",
                        fontSize: "12px",
                        opacity: 0.65,
                      }}
                    >
                      {
                        youtubeReferenceVideo
                          .channelTitle
                      }
                    </div>
                  </div>

                  <button
                    type="button"
                    className="primaryButton"
                    disabled={
                      youtubeReferenceCreating
                    }
                    onClick={() =>
                      void createYoutubeReferenceProject()
                    }
                    style={{
                      flex: "0 0 auto",
                      minHeight: "42px",
                      background:
                        getExistingPublishedVideoId(
                          youtubeReferenceVideo.id,
                          youtubeReferenceVideo.title
                        )
                          ? "linear-gradient(135deg, #059669, #047857)"
                          : findExistingStudioProject(
                                youtubeReferenceVideo.id,
                                youtubeReferenceVideo.title
                              )
                            ? "linear-gradient(135deg, #2563eb, #4f46e5)"
                            : undefined,
                    }}
                  >
                    {youtubeReferenceCreating
                      ? "Creating project..."
                      : getExistingPublishedVideoId(
                            youtubeReferenceVideo.id,
                            youtubeReferenceVideo.title
                          )
                        ? "Published ✓ · Open ↗"
                        : findExistingStudioProject(
                              youtubeReferenceVideo.id,
                              youtubeReferenceVideo.title
                            )
                          ? "In AI Studio ✓ · Open →"
                          : "Create in AI Studio ✦"}
                  </button>
                </div>
              )}

              {youtubeReferenceError && (
                <div
                  className="emptyState errorState"
                  role="alert"
                  style={{
                    marginTop: "14px",
                    minHeight: "auto",
                    textAlign: "left",
                  }}
                >
                  {youtubeReferenceError}
                </div>
              )}
            </div>

            <div className="mProjectsBox">
              <div className="mProjectsHead">
                <h3>Your projects</h3>
              </div>

              <div className="mLibraryBar">
              <div className="mLibraryChips">
                <button
                  type="button"
                  className={
                    aiStudioLibrarySource === "growth"
                      ? "primaryButton"
                      : "secondaryButton"
                  }
                  onClick={() => {
                    setAiStudioLibrarySource("growth");
                    setAiStudioLibrarySearch("");
                  }}
                >
                  ↗ Growth
                </button>

                <button
                  type="button"
                  className={
                    aiStudioLibrarySource === "trends"
                      ? "primaryButton"
                      : "secondaryButton"
                  }
                  onClick={() => {
                    setAiStudioLibrarySource("trends");
                    setAiStudioLibrarySearch("");
                  }}
                >
                  ⌁ Trends
                </button>

                <button
                  type="button"
                  className={
                    aiStudioLibrarySource === "reference"
                      ? "primaryButton"
                      : "secondaryButton"
                  }
                  onClick={() => {
                    setAiStudioLibrarySource(
                      "reference"
                    );
                    setAiStudioLibrarySearch(
                      ""
                    );
                    setMyScriptMenuOpen(
                      false
                    );
                  }}
                >
                  🔗 References
                </button>

                <div
                  style={{
                    position: "relative",
                    display: "grid",
                    gap: "6px",
                  }}
                >
                  <button
                    type="button"
                    className={
                      aiStudioLibrarySource === "manual"
                        ? "primaryButton"
                        : "secondaryButton"
                    }
                    aria-expanded={
                      myScriptMenuOpen
                    }
                    onClick={() =>
                      setMyScriptMenuOpen(
                        (current) => !current
                      )
                    }
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent:
                        "space-between",
                      gap: "8px",
                    }}
                  >
                    <span>✎ My Script</span>
                    <span
                      aria-hidden="true"
                      style={{
                        fontSize: "10px",
                        opacity: 0.72,
                      }}
                    >
                      {myScriptMenuOpen
                        ? "▲"
                        : "▼"}
                    </span>
                  </button>

                  {myScriptMenuOpen && (
                    <div
                      style={{
                        position: "absolute",
                        top: "calc(100% + 8px)",
                        left: 0,
                        zIndex: 40,
                        width: "min(220px, calc(100vw - 32px))",
                        padding: "7px",
                        borderRadius: "13px",
                        border:
                          "1px solid rgba(15,23,42,0.12)",
                        background: "var(--surface)",
                        boxShadow:
                          "0 18px 42px rgba(15,23,42,0.16)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setAiStudioLibrarySource(
                            "manual"
                          );
                          setAiStudioLibrarySearch(
                            ""
                          );
                          setMyScriptMenuOpen(
                            false
                          );
                        }}
                        style={{
                          width: "100%",
                          padding: "10px 11px",
                          border:
                          "1px solid rgba(148,163,184,0.18)",
                          borderRadius: "9px",
                          textAlign: "left",
                          color: "var(--text-soft)",
                          background:
                            "var(--surface-raised)",
                          cursor: "pointer",
                          fontSize: "13px",
                          fontWeight: 700,
                        }}
                      >
                        View My Script projects
                      </button>

                      <button
                        type="button"
                        disabled={
                          manualProjectCreating
                        }
                        onClick={() => {
                          setMyScriptMenuOpen(
                            false
                          );
                          void createManualAIStudioProject();
                        }}
                        style={{
                          width: "100%",
                          marginTop: "4px",
                          padding: "10px 11px",
                          border:
                          "1px solid rgba(124,58,237,0.18)",
                          borderRadius: "9px",
                          textAlign: "left",
                          color: "#5b21b6",
                          background:
                            "rgba(124,58,237,0.075)",
                          cursor:
                            manualProjectCreating
                              ? "wait"
                              : "pointer",
                          fontSize: "13px",
                          fontWeight: 800,
                        }}
                      >
                        {manualProjectCreating
                          ? "Creating script project..."
                          : "Create a new script →"}
                      </button>
                    </div>
                  )}

                  {manualProjectCreateError && (
                    <span
                      role="alert"
                      style={{
                        position: "absolute",
                        top: "calc(100% + 6px)",
                        left: 0,
                        zIndex: 35,
                        width: "min(220px, calc(100vw - 32px))",
                        color: "#b91c1c",
                        fontSize: "10px",
                        lineHeight: 1.35,
                      }}
                    >
                      {
                        manualProjectCreateError
                      }
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className={
                    aiStudioLibrarySource === "published"
                      ? "primaryButton"
                      : "secondaryButton"
                  }
                  onClick={() => {
                    setAiStudioLibrarySource(
                      "published"
                    );
                    setAiStudioLibrarySearch("");
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      display: "grid",
                      placeItems: "center",
                      width: "18px",
                      height: "18px",
                      borderRadius: "999px",
                      color:
                        aiStudioLibrarySource ===
                        "published"
                          ? "#ffffff"
                          : "#15803d",
                      background:
                        aiStudioLibrarySource ===
                        "published"
                          ? "rgba(255,255,255,0.18)"
                          : "rgba(34,197,94,0.12)",
                      fontSize: "11px",
                      fontWeight: 900,
                    }}
                  >
                    ✓
                  </span>
                  Published Videos
                </button>

              </div>
                <label className="mLibrarySearch">
                  <span
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      left: "13px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      opacity: 0.58,
                      pointerEvents: "none",
                    }}
                  >
                    ⌕
                  </span>

                  <input
                    type="search"
                    value={aiStudioLibrarySearch}
                    onChange={(event) =>
                      setAiStudioLibrarySearch(event.target.value)
                    }
                    placeholder={
                      aiStudioLibrarySource === "growth"
                        ? "Search growth projects"
                        : aiStudioLibrarySource === "trends"
                          ? "Search trend projects"
                          : aiStudioLibrarySource === "published"
                            ? "Search published videos"
                            : aiStudioLibrarySource === "reference"
                        ? "Search reference projects"
                        : "Search my script projects"
                    }
                    aria-label="Search AI Studio projects"
                    style={{
                      width: "100%",
                      height: "46px",
                      boxSizing: "border-box",
                      borderRadius: "12px",
                      border: "1px solid rgba(37,99,235,0.28)",
                      background: "var(--surface-raised)",
                      color: "inherit",
                      padding: "0 14px 0 36px",
                      outline: "none",
                      boxShadow: "0 6px 18px rgba(15,23,42,0.05)",
                    }}
                  />
                </label>

                <button
                  type="button"
                  className="secondaryButton mLibraryRefresh"
                  disabled={savedProjectsLoading}
                  onClick={loadSavedYoutubeProjects}
                >
                  {savedProjectsLoading
                    ? "Loading..."
                    : "Refresh"}
                </button>
              </div>

              {savedProjectsError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "16px" }}
                >
                  {savedProjectsError}
                </div>
              )}

              <div className="mProjectsListHead">
                <div>
                  <span className="cardEyebrow">
                    {aiStudioLibrarySource === "growth"
                      ? "GROWTH VIDEOS"
                      : aiStudioLibrarySource === "trends"
                        ? "TREND VIDEOS"
                        : aiStudioLibrarySource === "published"
                          ? "PUBLISHED VIDEOS"
                          : aiStudioLibrarySource === "reference"
                        ? "REFERENCE PROJECTS"
                        : "MY SCRIPT PROJECTS"}
                  </span>

                  <h3 style={{ marginTop: "6px" }}>
                    {aiStudioLibrarySource === "growth"
                      ? "Growth projects"
                      : aiStudioLibrarySource === "trends"
                        ? "Trend projects"
                        : aiStudioLibrarySource === "published"
                          ? "Published video library"
                          : aiStudioLibrarySource === "reference"
                          ? "Reference projects"
                          : "My Script projects"}
                  </h3>
                </div>

                <span style={{ opacity: 0.65 }}>
                  {
                    aiStudioLibraryProjects.length
                  }{" "}
                  projects
                </span>
              </div>

              {!savedProjectsLoading &&
                aiStudioLibraryProjects.length === 0 && (
                  <div
                    className="emptyState"
                    style={{ marginTop: "16px" }}
                  >
                    No{" "}
                    {aiStudioLibrarySource === "growth"
                      ? "Growth"
                      : aiStudioLibrarySource === "trends"
                        ? "Trend"
                        : aiStudioLibrarySource === "published"
                          ? "published video"
                          : aiStudioLibrarySource === "reference"
                            ? "Reference"
                            : "My Script"}{" "}
                    projects yet.
                  </div>
                )}

              {aiStudioLibraryProjects.length > 0 && (
                <div
                  className="studioProjectRail"
                  style={{
                    display: "flex",
                    gap: "16px",
                    overflowX: "auto",
                    padding: "16px 2px 10px",
                    scrollSnapType: "x mandatory",
                  }}
                >
                  {aiStudioLibraryProjects
                    .map((project) => (
                      <article
                        className="studioProjectCard"
                        key={project.id}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          router.push(
                            `/youtube/ai-studio/${project.id}`
                          )
                        }
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" ||
                            event.key === " "
                          ) {
                            event.preventDefault();

                            router.push(
                              `/youtube/ai-studio/${project.id}`
                            );
                          }
                        }}
                        style={{
                          flex: "0 0 300px",
                          minWidth: "300px",
                          scrollSnapAlign: "start",
                          cursor: "pointer",
                        }}
                      >
                        <div
                          style={{
                            aspectRatio: "16 / 9",
                            borderRadius: "14px",
                            border:
                              "1px solid rgba(255,255,255,0.12)",
                            position: "relative",
                            overflow: "hidden",
                            background: "rgba(15,23,42,0.9)",
                          }}
                        >
                          {project.source_type === "manual" &&
                          project.render_result?.thumbnail?.status !==
                            "ready" ? (
                            <div
                              style={{
                                width: "100%",
                                height: "100%",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                background:
                                  "linear-gradient(135deg, rgba(124,58,237,0.28), rgba(37,99,235,0.18))",
                              }}
                            >
                              <div
                                style={{
                                  textAlign: "center",
                                  padding: "24px",
                                }}
                              >
                                <div
                                  style={{
                                    fontSize: "34px",
                                    lineHeight: 1,
                                  }}
                                >
                                  ✎
                                </div>

                                <strong
                                  style={{
                                    display: "block",
                                    marginTop: "12px",
                                    fontSize: "16px",
                                  }}
                                >
                                  My Script
                                </strong>

                                <div
                                  style={{
                                    marginTop: "6px",
                                    fontSize: "12px",
                                    opacity: 0.7,
                                  }}
                                >
                                  Creator-led production
                                </div>
                              </div>
                            </div>
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable
                            <img
                              src={`https://i.ytimg.com/vi/${project.source_video_id}/hqdefault.jpg`}
                              data-fallback={
                                project.source_video_id
                                  ? `https://i.ytimg.com/vi/${project.source_video_id}/hqdefault.jpg`
                                  : ""
                              }
                              onError={(event) => {
                                const fallback =
                                  event.currentTarget.dataset.fallback;
                                if (
                                  fallback &&
                                  event.currentTarget.src !== fallback
                                ) {
                                  event.currentTarget.src = fallback;
                                }
                              }}
                              alt={project.source_video_title}
                              loading="lazy"
                              style={{
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                                display: "block",
                              }}
                            />
                          )}

                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              background:
                                "linear-gradient(to top, rgba(0,0,0,0.72), transparent 60%)",
                              pointerEvents: "none",
                            }}
                          />

                          {Boolean(
                            project.published_video_id ||
                            project.render_result?.publishedVideoId
                          ) && (
                            <div
                              style={{
                                position: "absolute",
                                top: "12px",
                                right: "12px",
                                zIndex: 2,
                                display: "flex",
                                alignItems: "center",
                                gap: "7px",
                                padding: "7px 10px 7px 7px",
                                borderRadius: "999px",
                                color: "#ffffff",
                                background:
                                  "linear-gradient(135deg, rgba(16,185,129,0.98), rgba(5,150,105,0.98))",
                                border:
                                  "1px solid rgba(255,255,255,0.3)",
                                boxShadow:
                                  "0 8px 22px rgba(5,150,105,0.34)",
                                backdropFilter: "blur(10px)",
                                fontSize: "11px",
                                fontWeight: 800,
                                letterSpacing: "0.04em",
                                pointerEvents: "none",
                              }}
                            >
                              <span
                                style={{
                                  width: "20px",
                                  height: "20px",
                                  display: "grid",
                                  placeItems: "center",
                                  borderRadius: "999px",
                                  color: "#047857",
                                  background: "var(--surface)",
                                  fontSize: "12px",
                                  fontWeight: 900,
                                }}
                              >
                                ✓
                              </span>
                              PUBLISHED
                            </div>
                          )}

                          <span
                            className="cardEyebrow"
                            style={{
                              position: "absolute",
                              left: "12px",
                              bottom: "12px",
                              padding: "6px 9px",
                              borderRadius: "8px",
                              background: "rgba(0,0,0,0.72)",
                              backdropFilter: "blur(8px)",
                            }}
                          >
                            {getStudioSourceLabel(
                              project.source_type,
                              "badge"
                            )}
                          </span>
                        </div>
                        <div style={{ padding: "12px 4px 4px" }}>
                          <strong
                            style={{
                              display: "block",
                              lineHeight: 1.4,
                            }}
                          >
                            {project.source_type === "manual"
                              ? project.generated_script?.title ||
                                project.source_video_title ||
                                "My Script Project"
                              : project.source_video_title}
                          </strong>

                          <div
                            style={{
                              marginTop: "5px",
                              opacity: 0.65,
                              fontSize: "13px",
                            }}
                          >
                            {project.source_type === "manual"
                              ? "Creator-led Brahma production"
                              : project.source_channel_title ||
                                "Brahma AI Studio"}
                          </div>

                          <div
                            className="draftTags"
                            style={{ marginTop: "10px" }}
                          >
                            {project.generated_script && (
                              <span>Script Ready ✓</span>
                            )}

                            {project.scene_plan && (
                              <span>Scenes Ready ✓</span>
                            )}

                            {project.voiceover_result && (
                              <span>Voice Ready ✓</span>
                            )}

                            {project.render_result && (
                              <span>Rendered ✓</span>
                            )}

                            {project.render_result?.thumbnail
                              ?.status === "ready" && (
                              <span>Thumbnail Ready ✓</span>
                            )}

                            {Boolean(
                              project.published_video_id ||
                              project.render_result?.publishedVideoId
                            ) && (
                              <span
                                style={{
                                  color: "#047857",
                                  borderColor:
                                    "rgba(16,185,129,0.3)",
                                  background:
                                    "rgba(16,185,129,0.1)",
                                  fontWeight: 700,
                                }}
                              >
                                Published ✓
                              </span>
                            )}
                          </div>

                          {Boolean(
                            project.published_video_id ||
                            project.render_result?.publishedVideoId
                          ) && (
                            <div
                              style={{
                                marginTop: "10px",
                                padding: "9px 11px",
                                display: "flex",
                                alignItems: "center",
                                gap: "8px",
                                borderRadius: "10px",
                                color: "#047857",
                                border:
                                  "1px solid rgba(16,185,129,0.24)",
                                background:
                                  "rgba(16,185,129,0.075)",
                                fontSize: "12px",
                                fontWeight: 700,
                              }}
                            >
                              <span
                                style={{
                                  width: "18px",
                                  height: "18px",
                                  display: "grid",
                                  placeItems: "center",
                                  borderRadius: "999px",
                                  color: "#ffffff",
                                  background: "#10b981",
                                  fontSize: "11px",
                                }}
                              >
                                ✓
                              </span>
                              Published · All steps complete
                            </div>
                          )}

                          <div
                            style={{
                              display: "flex",
                              gap: "8px",
                              marginTop: "14px",
                            }}
                          >
                            <div
                              className="primaryButton"
                              style={{
                                flex: 1,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                boxSizing: "border-box",
                                textAlign: "center",
                              }}
                            >
                              {project.published_video_id ||
                              project.render_result?.publishedVideoId
                                ? "View Published Project →"
                                : project.render_result
                                  ? "Open Production →"
                                  : "Continue Project →"}
                            </div>

                            <button
                              type="button"
                              className="secondaryButton"
                              disabled={deletingProjectId === project.id}
                              onClick={(event) => {
                                event.stopPropagation();
                                deleteYoutubeProject(project);
                              }}
                              onKeyDown={(event) => {
                                event.stopPropagation();
                              }}
                              style={{
                                flex: "0 0 auto",
                              }}
                            >
                              {deletingProjectId === project.id
                                ? "Deleting..."
                                : "Delete"}
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                </div>
              )}
            </div>

          </section>
        )}

        {explorerMounted && (
          <VideoExplorer
            active={activeTab === "comments"}
            onOpenPlayer={() => setActiveTab("comments")}
          />
        )}

        {activeTab === "analytics" && (
          <ChannelAnalytics />
        )}

        {activeTab === "settings" && (
          <WorkspaceSettings onNavigate={setActiveTab} />
        )}

        {activeTab === "how-to-use" && <HowToUse />}
        {activeTab === "help-support" && <HelpSupport />}

      </main>

      {showLogoutConfirm && (
        <div className="logoutOverlay">
          <div className="logoutModal">
            <h3>Log out of Brahma?</h3>

            <p>
              You will be signed out of Brahma on this device.
              <br />
              Your saved work and YouTube connection will remain secure.
            </p>

            <div className="draftActions">
              <button
                className="secondaryButton"
                onClick={() =>
                  setShowLogoutConfirm(false)
                }
              >
                Cancel
              </button>

              <button
                className="primaryButton"
                onClick={handleLogout}
              >
                Log out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

