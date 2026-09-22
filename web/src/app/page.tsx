"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type YouTubeChannelSummary = {
  id: string;
  title: string;
  description: string;
  thumbnail: string | null;
  subscribers: number;
  views: number;
  videoCount: number;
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

type Post = {
  author: string;
  role: string;
  engagement: string;
  topic: string;
  summary: string;
  url: string;
  relevance_score?: number;
  likes?: number;
  comments?: number;
};

const drafts = [
  {
    author: "Ritik Jain",
    reaction: "LIKE",
    pattern: "T2",
    comment:
      "The interesting part is how quickly AI engineering is moving from experimentation into real production workflows. The hard part now seems less about generating output and more about building reliable systems around it.",
  },
  {
    author: "Brian Houck",
    reaction: "INSIGHT",
    pattern: "T4",
    comment:
      "I think this is where the conversation gets interesting. AI can improve developer speed, but the engineering judgment behind what gets built still matters a lot.",
  },
];

const platformConfig = {
  linkedin: { label: "LinkedIn", icon: "in" },
  youtube: { label: "YouTube", icon: "▶" },
  telegram: { label: "Telegram", icon: "✈" },
  x: { label: "X", icon: "𝕏" },
} as const;

const allPlatforms = ["linkedin", "youtube", "telegram", "x"] as const;

const networkingOpportunities = [
  {
    title: "Software Engineering Professionals",
    degree: "2nd-degree opportunity",
    reason:
      "Relevant to your software engineering and backend development goals.",
    note: "Hi! I’m exploring software engineering and backend development. Would be great to connect and learn from your experience.",
  },
  {
    title: "AI & ML Engineers",
    degree: "2nd-degree opportunity",
    reason:
      "Strong match for your interest in AI-assisted engineering and practical AI systems.",
    note: "Hi! I’m currently learning AI-assisted software engineering and would love to connect and follow your work.",
  },
  {
    title: "Cloud & DevOps Engineers",
    degree: "2nd-degree opportunity",
    reason:
      "Useful network category for your cloud and DevOps career direction.",
    note: "Hi! I’m building my skills in cloud and DevOps and would love to connect and learn from your experience.",
  },
  {
    title: "Cybersecurity Professionals",
    degree: "2nd-degree opportunity",
    reason:
      "Matches your interest in combining software engineering with security knowledge.",
    note: "Hi! I’m exploring software engineering with a growing interest in cybersecurity. Would be great to connect.",
  },
  {
    title: "Full-Stack Developers",
    degree: "2nd-degree opportunity",
    reason:
      "Relevant to your full-stack development learning path.",
    note: "Hi! I’m currently learning full-stack development and would love to connect and learn from your experience.",
  },
];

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

type SavedYoutubeProject = {
  id: string;
  source_video_id: string;
  source_video_title: string;
  source_channel_title: string;
  trend_score: number;
  momentum: TrendVideo["momentum"];
  freshness: TrendVideo["freshness"];
  opportunity: TrendVideo["opportunity"];
  saturation: TrendVideo["saturation"] | null;
  cluster_keywords: string[] | null;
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
  generated_script: any | null;
  scene_plan: any | null;
  voice_settings: {
    voice?: string;
    rate?: number;
    pitch?: number;
  } | null;
  voiceover_job_id: string | null;
  voiceover_result: any | null;
  render_result: any | null;
  updated_at: string;
};

export default function Home() {
  const router = useRouter();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState("overview");
  const [copied, setCopied] = useState("");
  const [posts, setPosts] = useState<Post[]>([]);
  const [editingDraft, setEditingDraft] = useState<string | null>(null);
  const [skippedDrafts, setSkippedDrafts] = useState<string[]>([]);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showAddAccountMenu, setShowAddAccountMenu] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [profileName, setProfileName] = useState("Aditya");
  const [greeting, setGreeting] = useState("Good evening");
  const [connectedAccounts, setConnectedAccounts] = useState<any[]>([]);
  const [activePlatform, setActivePlatform] = useState("linkedin");
  const [trendScope, setTrendScope] = useState<"global" | "region">("global");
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

  const [trendRegionCount, setTrendRegionCount] = useState(0);
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState("");

  useEffect(() => {
    if (
      activePlatform !== "youtube" ||
      activeTab !== "videos"
    ) {
      return;
    }

    const controller = new AbortController();

    async function loadYouTubeVideos() {
      setYoutubeVideosLoading(true);
      setYoutubeVideosError("");
      setYoutubeVideosReconnectRequired(false);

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
    activePlatform,
    activeTab,
    youtubeVideosRefreshKey,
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
  const [aiStrategyVideoId, setAiStrategyVideoId] = useState<string | null>(
    null
  );

  const [aiStrategy, setAiStrategy] = useState<{
    recommendedAngle: string;
    whyThisAngle: string;
    titles: string[];
    hooks: string[];
    videoAngles: {
      name: string;
      concept: string;
      differentiation: string;
    }[];
    outline: {
      section: string;
      purpose: string;
    }[];
  } | null>(null);

  const [aiApprovalLoading, setAiApprovalLoading] = useState(false);
  const [aiApprovalError, setAiApprovalError] = useState("");
  const [approvedProjectId, setApprovedProjectId] = useState<string | null>(
    null
  );

  const [aiScriptGenerating, setAiScriptGenerating] = useState(false);
  const [aiScriptError, setAiScriptError] = useState("");
  const [aiScript, setAiScript] = useState<{
    title: string;
    hook: string;
    intro: string;
    sections: {
      heading: string;
      narration: string;
      visualNotes: string;
    }[];
    outro: string;
    callToAction: string;
  } | null>(null);

  const [aiScriptDiagnostics, setAiScriptDiagnostics] = useState<{
    wordCount: number;
    estimatedMinutes: number;
    targetVideoMinutes: number;
    targetWordCount: number;
    minimumWordCount: number;
    maximumWordCount: number;
    durationTargetMet: boolean;
    expansionAttempts: number;
    shorteningAttempts: number;
  } | null>(null);

  const [scenePlanLoading, setScenePlanLoading] = useState(false);
  const [scenePlanError, setScenePlanError] = useState("");

  const [voiceLanguage, setVoiceLanguage] = useState<
    "hi-IN" | "en-IN" | "character"
  >("en-IN");
  const [voiceGender, setVoiceGender] = useState<
    "male" | "female"
  >("male");
  const [voiceName, setVoiceName] = useState(
    "en-US-AndrewNeural"
  );
  const [voiceRate, setVoiceRate] = useState(-5);
  const [voicePitch, setVoicePitch] = useState(-3);
  const [voicePreviewLoading, setVoicePreviewLoading] =
    useState(false);
  const [voicePreviewError, setVoicePreviewError] =
    useState("");

  const [targetVideoMinutes, setTargetVideoMinutes] =
    useState(10);

  const [voiceoverGenerating, setVoiceoverGenerating] =
    useState(false);
  const [voiceoverError, setVoiceoverError] =
    useState("");
  const [voiceoverResult, setVoiceoverResult] = useState<{
    jobId: string;
    status: string;
    totalDurationSeconds: number;
    durationDiagnostics: {
      targetVideoMinutes: number;
      targetDurationSeconds: number;
      actualDurationSeconds: number;
      durationDifferenceSeconds: number;
      durationDifferencePercent: number;
      durationTargetMet: boolean;
      totalNarrationWords: number;
      effectiveWpm: number;
    };
    sceneCount: number;
    voice: {
      name: string;
      rate: number;
      pitch: number;
    };
    scenes: {
      sceneNumber: number;
      fileName: string;
      durationSeconds: number;
    }[];
  } | null>(null);
  const [visualsResolving, setVisualsResolving] =
    useState(false);
  const [visualsResolveError, setVisualsResolveError] =
    useState("");
  const [visualsResolveResult, setVisualsResolveResult] =
    useState<{
      jobId: string;
      status: string;
      sceneCount: number;
      resolvedCount: number;
      failedCount: number;
      failures: {
        sceneNumber: number;
        reason: string;
      }[];
    } | null>(null);

  const [bgmGenerating, setBgmGenerating] =
    useState(false);
  const [bgmError, setBgmError] =
    useState("");
  const [bgmResult, setBgmResult] = useState<{
    jobId: string;
    status: string;
    bgm: {
      enabled: boolean;
      provider: string;
      model: string;
      fileName: string;
      relativePath: string;
      durationSeconds: number;
      prompt: string;
    };
  } | null>(null);

  const [videoRendering, setVideoRendering] =
    useState(false);
  const [videoRenderError, setVideoRenderError] =
    useState("");
  const [videoRenderResult, setVideoRenderResult] =
    useState<{
      jobId: string;
      status: string;
      fileName: string;
      sceneCount: number;
      totalDurationSeconds: number;
    } | null>(null);

  const [savedYoutubeProjects, setSavedYoutubeProjects] =
    useState<SavedYoutubeProject[]>([]);
  const [savedProjectsLoading, setSavedProjectsLoading] =
    useState(false);
  const [savedProjectsError, setSavedProjectsError] =
    useState("");
  const [deletingProjectId, setDeletingProjectId] =
    useState<string | null>(null);

  const [scenePlan, setScenePlan] = useState<{
    videoTitle: string;
    estimatedDurationSeconds: number;
    scenes: {
      sceneNumber: number;
      purpose: string;
      narration: string;
      durationSeconds: number;
      visualType:
        | "stock-video"
        | "generated-image"
        | "screen-recording"
        | "text-card";
      visualQuery: string;
      visualPrompt: string;
      caption: string;
      transition: string;
    }[];
  } | null>(null);


  useEffect(() => {
    if (
      activePlatform !== "youtube" ||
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
            (category: any) =>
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
    activePlatform,
    activeTab,
    trendScope,
    trendRegion,
    trendCategory,
    trendDiscoveryMode,
  ]);

  useEffect(() => {
    if (
      activePlatform !== "youtube" ||
      activeTab !== "trends"
    ) {
      return;
    }

    const controller = new AbortController();

    async function loadTrends() {
      setTrendLoading(true);
      setTrendError("");

      try {
        const trendsUrl =
          trendScope === "global"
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
          throw new Error(
            data?.error ||
              "Failed to load YouTube trends"
          );
        }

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
    activePlatform,
    activeTab,
    trendScope,
    trendRegion,
    trendCategory,
  ]);

  useEffect(() => {
    async function loadDashboard() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          router.replace("/login");
          return;
        }

        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, username, age, avatar_url")
          .eq("id", user.id)
          .maybeSingle();

        if (profile?.full_name) {
          setProfileName(profile.full_name);
        }

        const { data: accounts } = await supabase
          .from("connected_accounts")
          .select("platform, platform_username, connected_at")
          .eq("user_id", user.id);

        setConnectedAccounts(accounts ?? []);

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

        const response = await fetch("/api/queue");

        if (!response.ok) {
          throw new Error("Failed to load queue");
        }

        const data = await response.json();

        const mappedPosts: Post[] = (data.posts ?? []).map(
          (post: any) => ({
            author:
              post.author?.name ??
              post.author ??
              "Unknown",
            role:
              post.author?.headline ??
              post.author?.role ??
              "LinkedIn Creator",
            engagement: `${post.likes ?? 0} reactions · ${
              post.comments ?? 0
            } comments`,
            topic: post.topic ?? "General",
            summary:
              post.text?.slice(0, 180) ??
              post.summary ??
              "Relevant discussion from your LinkedIn discovery queue.",
            url:
              post.url ??
              post.linkedin_url ??
              "#",
            relevance_score:
              post.relevance_score ?? 0,
            likes: post.likes ?? 0,
            comments: post.comments ?? 0,
          })
        );

        setPosts(mappedPosts);
      } catch (err) {
        console.error(err);
        setError("Unable to load today's queue");
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, [router, supabase]);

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

      setSavedYoutubeProjects(data.projects ?? []);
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

      if (approvedProjectId === project.id) {
        setApprovedProjectId(null);
        setSelectedTrendVideo(null);
        setAiStrategyVideoId(null);
        setAiStrategy(null);
        setAiScript(null);
        setScenePlan(null);
        setVoiceoverResult(null);
        setVideoRenderResult(null);
      }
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

  function continueYoutubeProject(
    project: SavedYoutubeProject
  ) {
    setApprovedProjectId(project.id);

    setSelectedTrendVideo({
      id: project.source_video_id,
      title: project.source_video_title,
      description: "",
      channelId: "",
      channelTitle: project.source_channel_title,
      categoryId: "",
      publishedAt: project.updated_at,
      thumbnail: null,
      views: 0,
      likes: 0,
      comments: 0,
      rank: 0,
      trendScore: project.trend_score ?? 0,
      topFivePercent: false,
      ageHours: 0,
      viewsPerHour: 0,
      engagementRate: 0,
      commentRate: 0,
      momentum: project.momentum ?? "Medium",
      freshness: project.freshness ?? "Recent",
      opportunity: project.opportunity ?? "Moderate",
      clusterKeywords: project.cluster_keywords ?? [],
      saturation: project.saturation ?? undefined,
    });

    setAiStrategyVideoId(project.source_video_id);

    setAiStrategy({
      recommendedAngle: project.recommended_angle,
      whyThisAngle: project.why_this_angle,
      titles: project.titles ?? [],
      hooks: project.hooks ?? [],
      videoAngles: project.video_angles ?? [],
      outline: project.outline ?? [],
    });

    setTargetVideoMinutes(
      project.target_video_minutes ?? 10
    );

    setAiScript(project.generated_script ?? null);
    setScenePlan(project.scene_plan ?? null);

    if (project.voice_settings) {
      if (project.voice_settings.voice) {
        setVoiceName(project.voice_settings.voice);
      }

      if (
        typeof project.voice_settings.rate === "number"
      ) {
        setVoiceRate(project.voice_settings.rate);
      }

      if (
        typeof project.voice_settings.pitch === "number"
      ) {
        setVoicePitch(project.voice_settings.pitch);
      }
    }

    setVoiceoverResult(
      project.voiceover_result ?? null
    );

    setVideoRenderResult(
      project.render_result ?? null
    );

    setAiGenerationError("");
    setAiApprovalError("");
    setAiScriptError("");
    setScenePlanError("");
    setVoiceoverError("");
    setVideoRenderError("");

    setActivePlatform("youtube");
    setActiveTab("ai-studio");
  }

  useEffect(() => {
    if (
      activePlatform !== "youtube" ||
      activeTab !== "ai-studio"
    ) {
      return;
    }

    loadSavedYoutubeProjects();
  }, [activePlatform, activeTab]);

  function copyText(text: string, label: string) {
    navigator.clipboard.writeText(text);
    setCopied(label);

    setTimeout(() => {
      setCopied("");
    }, 1500);
  }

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

  function openLinkedIn(url: string) {
    if (!url || url === "#") {
      return;
    }

    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="appShell">
      <aside className="sidebar">
        <div className="sidebarBrand">
          <div className="brandMark">A</div>

          <div>
            <strong>Automation Hub</strong>
            <span>Multi-platform</span>
          </div>
        </div>

        <div className="sidebarSection">
          <span className="sidebarLabel">Workspace</span>

          {activePlatform === "youtube" ? (
            <>
              <button
                className={`navItem ${activeTab === "overview" ? "active" : ""}`}
                onClick={() => setActiveTab("overview")}
              >
                <span>⌂</span>
                Overview
              </button>

              <button
                className={`navItem ${activeTab === "videos" ? "active" : ""}`}
                onClick={() => setActiveTab("videos")}
              >
                <span>▶</span>
                Videos
              </button>

              <button
                className={`navItem ${activeTab === "trends" ? "active" : ""}`}
                onClick={() => setActiveTab("trends")}
              >
                <span>↗</span>
                Trends
              </button>

              <button
                className={`navItem ${activeTab === "ai-studio" ? "active" : ""}`}
                onClick={() => setActiveTab("ai-studio")}
              >
                <span>✦</span>
                AI Studio
              </button>

              <button
                className={`navItem ${activeTab === "growth" ? "active" : ""}`}
                onClick={() => setActiveTab("growth")}
              >
                <span>↑</span>
                Growth
              </button>

              <button
                className={`navItem ${activeTab === "comments" ? "active" : ""}`}
                onClick={() => setActiveTab("comments")}
              >
                <span>◌</span>
                Comments
              </button>

              <button
                className={`navItem ${activeTab === "analytics" ? "active" : ""}`}
                onClick={() => setActiveTab("analytics")}
              >
                <span>▥</span>
                Analytics
              </button>
            </>
          ) : activePlatform === "linkedin" ? (
            <>
              <button
                className={`navItem ${activeTab === "overview" ? "active" : ""}`}
                onClick={() => setActiveTab("overview")}
              >
                <span>⌂</span>
                Overview
              </button>

              <button
                className={`navItem ${activeTab === "posts" ? "active" : ""}`}
                onClick={() => setActiveTab("posts")}
              >
                <span>◫</span>
                Posts
                <small>5</small>
              </button>

              <button
                className={`navItem ${activeTab === "comments" ? "active" : ""}`}
                onClick={() => setActiveTab("comments")}
              >
                <span>◌</span>
                Comments
                <small>2</small>
              </button>

              <button
                className={`navItem ${activeTab === "networking" ? "active" : ""}`}
                onClick={() => setActiveTab("networking")}
              >
                <span>◎</span>
                Networking
              </button>

              <button
                className={`navItem ${activeTab === "messages" ? "active" : ""}`}
                onClick={() => setActiveTab("messages")}
              >
                <span>✉</span>
                Messages
              </button>
            </>
          ) : (
            <button
              className={`navItem ${activeTab === "overview" ? "active" : ""}`}
              onClick={() => setActiveTab("overview")}
            >
              <span>⌂</span>
              Overview
            </button>
          )}
        </div>

        <div className="sidebarSection">
          <span className="sidebarLabel">System</span>

          <button
            className={`navItem ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <span>⚙</span>
            Settings
          </button>
        </div>

        <div className="approvalStatus">
          <div>
            <strong>Human approval</strong>
            <span>Always required</span>
          </div>

          <div className="statusDot" />
        </div>

        <div className="accountSwitcher">
          <button
            className="accountSwitcherTrigger"
            onClick={() => {
              setShowAccountMenu(!showAccountMenu);
              setShowAddAccountMenu(false);
            }}
          >
            <div className="profileAvatar">
              {profileName.charAt(0).toUpperCase()}
            </div>

            <div className="profileDetails">
              <strong>{profileName}</strong>
              <span>Workspace owner</span>
            </div>

            <span className="accountChevron">
              {showAccountMenu ? "▲" : "▼"}
            </span>
          </button>

          {showAccountMenu && (
            <div className="accountMenu">
              <div className="accountMenuLabel">
                Connected accounts
              </div>

              {(() => {
                const activeConfig =
                  platformConfig[
                    activePlatform as keyof typeof platformConfig
                  ];

                const connectedPlatformNames = connectedAccounts.map(
                  (account) => account.platform
                );

                const activeAccount = connectedAccounts.find(
                  (account) => account.platform === activePlatform
                );

                const otherAccounts = connectedAccounts.filter(
                  (account) => account.platform !== activePlatform
                );

                const availablePlatforms = allPlatforms.filter(
                  (platform) =>
                    platform !== activePlatform &&
                    !connectedPlatformNames.includes(platform)
                );

                return (
                  <>
                    <button className="accountMenuItem activeAccount">
                      <span className="accountMenuIcon">
                        {activeConfig.icon}
                      </span>

                      <div>
                        <strong>{activeConfig.label}</strong>
                        <small>
                          {activeAccount
                            ? activeAccount.platform_username ||
                              "Connected"
                            : "Setup required"}
                        </small>
                      </div>

                      <span className="connectedCheck">
                        {activeAccount ? "✓" : "›"}
                      </span>
                    </button>

                    {otherAccounts.map((account) => {
                      const config =
                        platformConfig[
                          account.platform as keyof typeof platformConfig
                        ];

                      if (!config) {
                        return null;
                      }

                      return (
                        <button
                          key={account.platform}
                          className="accountMenuItem"
                          onClick={() => {
                            setActivePlatform(account.platform);
                            setActiveTab("overview");
                            setShowAccountMenu(false);
                            setShowAddAccountMenu(false);
                          }}
                        >
                          <span className="accountMenuIcon">
                            {config.icon}
                          </span>

                          <div>
                            <strong>{config.label}</strong>
                            <small>
                              {account.platform_username || "Connected"}
                            </small>
                          </div>

                          <span>›</span>
                        </button>
                      );
                    })}





                    {availablePlatforms.length > 0 && (
                      <>
                        <button
                          className="accountMenuItem"
                          onClick={() =>
                            setShowAddAccountMenu(!showAddAccountMenu)
                          }
                        >
                          <span className="accountMenuIcon">＋</span>

                          <div>
                            <strong>Add account</strong>
                            <small>Connect another platform</small>
                          </div>

                          <span>
                            {showAddAccountMenu ? "▲" : "▼"}
                          </span>
                        </button>

                        {showAddAccountMenu && (
                          <div className="addAccountMenu">
                            {availablePlatforms.map((platform) => {
                              const config = platformConfig[platform];

                              return (
                                <button
                                  key={platform}
                                  onClick={() => {
                                    if (platform === "youtube") {
                                      window.location.href =
                                        "/api/connect/youtube";
                                      return;
                                    }

                                    setActivePlatform(platform);
                                    setActiveTab("overview");
                                    setShowAccountMenu(false);
                                    setShowAddAccountMenu(false);
                                  }}
                                >
                                  <span>{config.icon}</span>
                                  {config.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </>
                );
              })()}

              <div className="accountMenuDivider" />

              <button
                className="accountMenuItem logoutMenuItem"
                onClick={() => {
                  setShowAccountMenu(false);
                  setShowLogoutConfirm(true);
                }}
              >
                <span className="accountMenuIcon">↪</span>

                <div>
                  <strong>Log out</strong>
                  <small>Sign out of Automation Hub</small>
                </div>
              </button>
            </div>
          )}
        </div>
      </aside>

      <main className="mainContent">
        <header
          className={`topbar ${
            activePlatform === "youtube" &&
            activeTab === "videos" &&
            selectedYouTubeAnalyticsVideo
              ? "analyticsTopbarHidden"
              : ""
          }`}
        >
          <div>
            <span className="eyebrow">Automation workspace</span>
            <h1>
              Ready when you are, {profileName}.
            </h1>

            <p className="activePlatformContext">
              {platformConfig[
                activePlatform as keyof typeof platformConfig
              ]?.label || "Automation Hub"}
              {connectedAccounts.find(
                (account) => account.platform === activePlatform
              )?.platform_username
                ? ` · ${
                    connectedAccounts.find(
                      (account) => account.platform === activePlatform
                    )?.platform_username
                  }`
                : ""}
            </p>
          </div>

          <div className="topbarStatus">
            <span className="onlineDot" />
            System operational
          </div>
        </header>

        {activeTab === "videos" && activePlatform === "youtube" && (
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
                    Reconnect YouTube
                  </a>
                )}
              </div>
            )}

            {youtubeVideosData && (
              <>
                {!selectedYouTubeAnalyticsVideo && (
                  <>
                <div className="platformHero">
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
                              Reconnect YouTube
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

        {activeTab === "overview" && activePlatform === "youtube" && (
          <section className="platformWorkspace">
            <div className="platformHero">
              <div>
                <span className="cardEyebrow">YOUTUBE WORKSPACE</span>
                <h2>
                  {connectedAccounts.find(
                    (account) => account.platform === "youtube"
                  )?.platform_username || "YouTube"}
                </h2>
                <p>
                  Your YouTube command center is connected and ready.
                </p>
              </div>

              <div className="platformStatus">
                <span className="onlineDot" />
                Connected
              </div>
            </div>

            <div className="youtubeComingSoon">
              <span className="cardEyebrow">CHANNEL INTELLIGENCE</span>
              <h3>Let&apos;s put your channel data to work.</h3>
              <p>
                Analytics, recent videos, comments and AI workflows will appear
                here as we connect the YouTube data layer.
              </p>
            </div>
          </section>
        )}

        {activeTab === "overview" &&
          (activePlatform === "x" || activePlatform === "telegram") && (
            <section className="platformWorkspace">
              <div className="platformHero">
                <div>
                  <span className="cardEyebrow">
                    {platformConfig[
                      activePlatform as keyof typeof platformConfig
                    ]?.label.toUpperCase()} WORKSPACE
                  </span>

                  <h2>
                    {platformConfig[
                      activePlatform as keyof typeof platformConfig
                    ]?.label}
                  </h2>

                  <p>
                    This platform is not connected yet. Connect the account to
                    unlock its automation workspace.
                  </p>
                </div>

                <div className="platformStatus">
                  Setup required
                </div>
              </div>
            </section>
          )}

        {activeTab === "overview" && activePlatform === "linkedin" && (
          <>
            <section className="reviewCard">
              <div className="reviewCopy">
                <span className="cardEyebrow">
                  DAILY REVIEW
                </span>

                <h2>Your LinkedIn queue is ready.</h2>

                <p>
                  Review the strongest conversations discovered today,
                  refine AI drafts, and approve only what you want to
                  publish.
                </p>

                <div className="reviewActions">
                  <button
                    className="primaryButton"
                    onClick={() => setActiveTab("posts")}
                  >
                    Review posts →
                  </button>

                  <button
                    className="secondaryButton"
                    onClick={() => setActiveTab("comments")}
                  >
                    Review drafts
                  </button>
                </div>
              </div>

              <div className="reviewVisual">
                <div className="reviewCircle">
                  <strong>{posts.length || 5}</strong>
                  <span>posts</span>
                </div>
              </div>
            </section>

            <section className="workflowSection">
              <div className="sectionHeading">
                <div>
                  <span className="cardEyebrow">
                    WORKFLOW
                  </span>
                  <h2>From discovery to approval</h2>
                </div>
              </div>

              <div className="workflow">
                <div className="workflowStep complete">
                  <span className="workflowNumber">01</span>
                  <div>
                    <strong>Discover</strong>
                    <small>Find relevant conversations</small>
                  </div>
                </div>

                <div className="workflowLine" />

                <div className="workflowStep complete">
                  <span className="workflowNumber">02</span>
                  <div>
                    <strong>Draft</strong>
                    <small>Prepare contextual responses</small>
                  </div>
                </div>

                <div className="workflowLine" />

                <div className="workflowStep">
                  <span className="workflowNumber">03</span>
                  <div>
                    <strong>Validate</strong>
                    <small>Check length and quality</small>
                  </div>
                </div>

                <div className="workflowLine" />

                <div className="workflowStep">
                  <span className="workflowNumber">04</span>
                  <div>
                    <strong>Approve</strong>
                    <small>You make the final decision</small>
                  </div>
                </div>
              </div>
            </section>

            <section className="statsGrid">
              <div className="statCard">
                <span>Posts discovered</span>
                <strong>{posts.length || 0}</strong>
                <small>Today</small>
              </div>

              <div className="statCard">
                <span>Comments drafted</span>
                <strong>2</strong>
                <small>Awaiting review</small>
              </div>

              <div className="statCard">
                <span>Publishing mode</span>
                <strong>Manual</strong>
                <small>Approval required</small>
              </div>
            </section>

            <section className="contentSection">
              <div className="sectionHeading">
                <div>
                  <span className="cardEyebrow">
                    PRIORITY QUEUE
                  </span>

                  <h2>Best conversations today</h2>
                </div>

                <button
                  className="textButton"
                  onClick={() => setActiveTab("posts")}
                >
                  View all →
                </button>
              </div>

              {loading ? (
                <div className="emptyState">
                  Loading today&apos;s queue...
                </div>
              ) : error ? (
                <div className="emptyState errorState">
                  {error}
                </div>
              ) : posts.length === 0 ? (
                <div className="emptyState">
                  No posts available right now.
                </div>
              ) : (
                <div className="postList">
                  {posts.slice(0, 4).map((post) => (
                    <article
                      className="postCard"
                      key={`${post.author}-${post.url}-${post.relevance_score ?? 0}`}
                    >
                      <div className="postHeader">
                        <div className="postAvatar">
                          {post.author
                            .charAt(0)
                            .toUpperCase()}
                        </div>

                        <div>
                          <strong>{post.author}</strong>
                          <span>{post.role}</span>
                        </div>

                        <span className="scoreBadge">
                          {Math.round(
                            post.relevance_score ?? 0
                          )}
                        </span>
                      </div>

                      <div className="postTopic">
                        {post.topic}
                      </div>

                      <p>{post.summary}</p>

                      <div className="postMeta">
                        <span>{post.engagement}</span>
                      </div>

                      <div className="postActions">
                        <button
                          className="secondaryButton"
                          onClick={() =>
                            openLinkedIn(post.url)
                          }
                        >
                          Open LinkedIn
                        </button>

                        <button
                          className="primaryButton"
                          onClick={() =>
                            copyText(
                              post.url,
                              post.author
                            )
                          }
                        >
                          {copied === post.author
                            ? "Copied"
                            : "Copy link"}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === "posts" && (
          <section className="contentSection">
            <div className="pageIntro">
              <span className="cardEyebrow">
                DISCOVERY QUEUE
              </span>
              <h2>Today&apos;s LinkedIn posts</h2>
              <p>
                Ranked by relevance, discussion quality,
                engagement and conversation potential.
              </p>
            </div>

            {loading ? (
              <div className="emptyState">
                Loading posts...
              </div>
            ) : (
              <div className="postList">
                {posts.map((post) => (
                  <article
                    className="postCard"
                    key={`${post.author}-${post.url}-${post.relevance_score ?? 0}`}
                  >
                    <div className="postHeader">
                      <div className="postAvatar">
                        {post.author
                          .charAt(0)
                          .toUpperCase()}
                      </div>

                      <div>
                        <strong>{post.author}</strong>
                        <span>{post.role}</span>
                      </div>

                      <span className="scoreBadge">
                        {Math.round(
                          post.relevance_score ?? 0
                        )}
                      </span>
                    </div>

                    <div className="postTopic">
                      {post.topic}
                    </div>

                    <p>{post.summary}</p>

                    <div className="postMeta">
                      <span>{post.engagement}</span>
                    </div>

                    <div className="postActions">
                      <button
                        className="secondaryButton"
                        onClick={() =>
                          openLinkedIn(post.url)
                        }
                      >
                        Open LinkedIn
                      </button>

                      <button
                        className="primaryButton"
                        onClick={() =>
                          copyText(
                            post.url,
                            post.author
                          )
                        }
                      >
                        {copied === post.author
                          ? "Copied"
                          : "Copy link"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === "trends" && activePlatform === "youtube" && (
          <section className="contentSection">
            <div className="pageIntro">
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
                    {trendError}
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
                          {video.thumbnail && (
                            <a
                              href={`https://www.youtube.com/watch?v=${video.id}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <img
                                src={video.thumbnail}
                                alt={video.title}
                                style={{
                                  width: "100%",
                                  maxHeight: "320px",
                                  objectFit: "cover",
                                  borderRadius: "14px",
                                  marginBottom: "18px",
                                }}
                              />
                            </a>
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
                              className="primaryButton"
                              onClick={() => {
                                setSelectedTrendVideo(video);
                                setActiveTab("ai-studio");
                              }}
                            >
                              Create video →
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
                                className="draftActions"
                                style={{ marginTop: "16px" }}
                              >
                                <button
                                  className="primaryButton"
                                  onClick={() => {
                                    setSelectedTrendVideo(video);
                                    setActiveTab("ai-studio");
                                  }}
                                >
                                  Use in AI Studio →
                                </button>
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

        {activeTab === "ai-studio" && activePlatform === "youtube" && (
          <section className="contentSection">
            <div className="pageIntro">
              <span className="cardEyebrow">YOUTUBE AI STUDIO</span>
              <h2>Turn trend signals into original content</h2>
              <p>
                Use validated trend data as context, then develop your own
                angle, hook, title and video concept before publishing.
              </p>
            </div>

            <div
              className="commentBox"
              style={{ marginBottom: "22px" }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "12px",
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <span className="cardEyebrow">
                    SAVED PROJECTS
                  </span>

                  <h3 style={{ marginTop: "8px" }}>
                    Continue previous work
                  </h3>

                  <p>
                    Restore your saved script, scenes,
                    voiceover and rendered video.
                  </p>
                </div>

                <button
                  className="secondaryButton"
                  disabled={savedProjectsLoading}
                  onClick={loadSavedYoutubeProjects}
                >
                  {savedProjectsLoading
                    ? "Loading..."
                    : "Refresh projects"}
                </button>
              </div>

              {savedProjectsError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {savedProjectsError}
                </div>
              )}

              {!savedProjectsLoading &&
                savedYoutubeProjects.length === 0 && (
                  <div
                    className="emptyState"
                    style={{ marginTop: "14px" }}
                  >
                    Click Refresh projects to load your
                    saved Brahma projects.
                  </div>
                )}

              {savedYoutubeProjects.length > 0 && (
                <div
                  style={{
                    display: "grid",
                    gap: "12px",
                    marginTop: "16px",
                  }}
                >
                  {savedYoutubeProjects.map((project) => (
                    <div
                      key={project.id}
                      className="emptyState"
                      style={{ textAlign: "left" }}
                    >
                      <strong>
                        {project.source_video_title}
                      </strong>

                      <div style={{ marginTop: "6px" }}>
                        {project.source_channel_title}
                      </div>

                      <div
                        className="draftTags"
                        style={{ marginTop: "10px" }}
                      >
                        {project.generated_script && (
                          <span>Script ✓</span>
                        )}

                        {project.scene_plan && (
                          <span>Scenes ✓</span>
                        )}

                        {project.voiceover_result && (
                          <span>Voice ✓</span>
                        )}

                        {project.render_result && (
                          <span>Video ✓</span>
                        )}
                      </div>

                      <div
                        className="draftActions"
                        style={{ marginTop: "12px" }}
                      >
                        <button
                          className="primaryButton"
                          onClick={() =>
                            continueYoutubeProject(project)
                          }
                        >
                          Continue Project →
                        </button>

                        <button
                          className="secondaryButton"
                          disabled={
                            deletingProjectId === project.id
                          }
                          onClick={() =>
                            deleteYoutubeProject(project)
                          }
                        >
                          {deletingProjectId === project.id
                            ? "Deleting..."
                            : "Delete"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedTrendVideo ? (
              <>
                <div className="reviewCard">
                  <div className="reviewCopy">
                    <span className="cardEyebrow">
                      SELECTED TREND
                    </span>

                    <h2>{selectedTrendVideo.title}</h2>

                    <p>
                      Source channel:{" "}
                      <strong>{selectedTrendVideo.channelTitle}</strong>
                    </p>

                    <div className="draftTags">
                      <span>
                        Trend score {selectedTrendVideo.trendScore}
                      </span>
                      <span>{selectedTrendVideo.momentum} momentum</span>
                      <span>{selectedTrendVideo.opportunity}</span>
                      {selectedTrendVideo.saturation && (
                        <span>
                          {selectedTrendVideo.saturation} saturation
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div
                  className="commentBox"
                  style={{ marginTop: "24px" }}
                >
                  <span className="cardEyebrow">
                    TREND CONTEXT
                  </span>

                  <h3 style={{ marginTop: "10px" }}>
                    Signals carried from Trend Scout
                  </h3>

                  <p>
                    <strong>Momentum:</strong>{" "}
                    {selectedTrendVideo.momentum}
                  </p>

                  <p>
                    <strong>Approx. views/hour:</strong>{" "}
                    {Math.round(
                      selectedTrendVideo.viewsPerHour
                    ).toLocaleString()}
                  </p>

                  <p>
                    <strong>Engagement:</strong>{" "}
                    {selectedTrendVideo.engagementRate.toFixed(2)}%
                  </p>

                  <p>
                    <strong>Freshness:</strong>{" "}
                    {selectedTrendVideo.freshness}
                  </p>

                  <p>
                    <strong>Competition:</strong>{" "}
                    {selectedTrendVideo.saturation
                      ? `${selectedTrendVideo.saturation} · ${
                          selectedTrendVideo.clusterSize ?? 1
                        } competing video${
                          (selectedTrendVideo.clusterSize ?? 1) === 1
                            ? ""
                            : "s"
                        } · ${(
                          selectedTrendVideo.clusterShare ?? 0
                        ).toFixed(1)}% of results`
                      : "Not calculated"}
                  </p>

                  {(selectedTrendVideo.clusterKeywords?.length ?? 0) > 0 && (
                    <p>
                      <strong>Topic signals:</strong>{" "}
                      {selectedTrendVideo.clusterKeywords?.join(", ")}
                    </p>
                  )}
                </div>

                <div
                  className="commentBox"
                  style={{ marginTop: "20px" }}
                >
                  <span className="cardEyebrow">
                    CONTENT DIRECTION
                  </span>

                  <h3 style={{ marginTop: "10px" }}>
                    Recommended starting angle
                  </h3>

                  <p>
                    {selectedTrendVideo.saturation === "High"
                      ? "Competition is strong. Keep the core audience demand, but narrow the topic and differentiate with a comparison, experiment, fresh data, contrarian perspective or a more specific use case."
                      : selectedTrendVideo.saturation === "Medium"
                        ? "Demand is validated with moderate competition. Use a sharper audience promise, stronger hook and a more specific use case than the competing videos."
                        : "Competition is relatively low in this result set. Move quickly with a focused original video addressing the same audience need."}
                  </p>
                </div>

                <div
                  className="draftActions"
                  style={{ marginTop: "20px" }}
                >
                  <a
                    className="secondaryButton"
                    href={`https://www.youtube.com/watch?v=${selectedTrendVideo.id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View source video ↗
                  </a>

                  <button
                    className="secondaryButton"
                    onClick={() => setActiveTab("trends")}
                  >
                    Back to trends
                  </button>
                </div>

                <div
                  className="commentBox"
                  style={{ marginTop: "28px" }}
                >
                  <span className="cardEyebrow">
                    GENERATION ENGINE
                  </span>

                  <h3 style={{ marginTop: "10px" }}>
                    Build an original video strategy
                  </h3>

                  <p>
                    Generate differentiated titles, hooks, video concepts and
                    an outline using the selected trend signals as context.
                  </p>

                  <div
                    className="draftActions"
                    style={{ marginTop: "18px" }}
                  >
                    <button
                      className="primaryButton"
                      disabled={aiGenerating}
                      onClick={async () => {
                        setAiGenerating(true);
                        setAiGenerationError("");
                        setAiStrategy(null);
                        setAiStrategyVideoId(null);

                        try {
                          const response = await fetch(
                            "/api/youtube/ai-studio/generate",
                            {
                              method: "POST",
                              headers: {
                                "Content-Type": "application/json",
                              },
                              body: JSON.stringify({
                                title: selectedTrendVideo.title,
                                channelTitle:
                                  selectedTrendVideo.channelTitle,
                                trendScore:
                                  selectedTrendVideo.trendScore,
                                momentum:
                                  selectedTrendVideo.momentum,
                                freshness:
                                  selectedTrendVideo.freshness,
                                opportunity:
                                  selectedTrendVideo.opportunity,
                                saturation:
                                  selectedTrendVideo.saturation,
                                clusterKeywords:
                                  selectedTrendVideo.clusterKeywords,
                                viewsPerHour:
                                  selectedTrendVideo.viewsPerHour,
                                engagementRate:
                                  selectedTrendVideo.engagementRate,
                              }),
                            }
                          );

                          const data = await response.json();

                          if (!response.ok) {
                            throw new Error(
                              data.error ||
                                "AI generation failed."
                            );
                          }

                          setAiStrategy(data.strategy);
                          setAiStrategyVideoId(
                            selectedTrendVideo.id
                          );
                        } catch (error) {
                          setAiGenerationError(
                            error instanceof Error
                              ? error.message
                              : "AI generation failed."
                          );
                        } finally {
                          setAiGenerating(false);
                        }
                      }}
                    >
                      {aiGenerating
                        ? "Generating strategy..."
                        : "Generate strategy ✦"}
                    </button>
                  </div>

                  {aiGenerationError && (
                    <div
                      className="emptyState errorState"
                      style={{ marginTop: "18px" }}
                    >
                      {aiGenerationError}
                    </div>
                  )}

                  {aiStrategy &&
                    aiStrategyVideoId ===
                      selectedTrendVideo.id && (
                      <div style={{ marginTop: "28px" }}>
                        <span className="cardEyebrow">
                          RECOMMENDED CONCEPT
                        </span>

                        <h3 style={{ marginTop: "10px" }}>
                          {aiStrategy.recommendedAngle}
                        </h3>

                        <p>{aiStrategy.whyThisAngle}</p>

                        <div
                          className="commentBox"
                          style={{ marginTop: "20px" }}
                        >
                          <h3>Title ideas</h3>

                          {aiStrategy.titles.map(
                            (title, index) => (
                              <p key={`${title}-${index}`}>
                                <strong>
                                  {index + 1}.
                                </strong>{" "}
                                {title}
                              </p>
                            )
                          )}
                        </div>

                        <div
                          className="commentBox"
                          style={{ marginTop: "20px" }}
                        >
                          <h3>Opening hooks</h3>

                          {aiStrategy.hooks.map(
                            (hook, index) => (
                              <p key={`${hook}-${index}`}>
                                <strong>
                                  Hook {index + 1}:
                                </strong>{" "}
                                {hook}
                              </p>
                            )
                          )}
                        </div>

                        <div
                          className="commentBox"
                          style={{ marginTop: "20px" }}
                        >
                          <h3>Video angles</h3>

                          {aiStrategy.videoAngles.map(
                            (angle, index) => (
                              <div
                                key={`${angle.name}-${index}`}
                                style={{
                                  marginTop:
                                    index === 0
                                      ? "12px"
                                      : "22px",
                                }}
                              >
                                <strong>
                                  {index + 1}. {angle.name}
                                </strong>

                                <p>{angle.concept}</p>

                                <p>
                                  <strong>
                                    Differentiation:
                                  </strong>{" "}
                                  {angle.differentiation}
                                </p>
                              </div>
                            )
                          )}
                        </div>

                        <div
                          className="commentBox"
                          style={{ marginTop: "20px" }}
                        >
                          <h3>Video outline</h3>

                          {aiStrategy.outline.map(
                            (item, index) => (
                              <p
                                key={`${item.section}-${index}`}
                              >
                                <strong>
                                  {index + 1}.{" "}
                                  {item.section}
                                </strong>
                                <br />
                                {item.purpose}
                              </p>
                            )
                          )}
                        </div>

                        <div
                          className="draftActions"
                          style={{ marginTop: "20px" }}
                        >
                          <button
                            className="secondaryButton"
                            onClick={() => {
                              setAiStrategy(null);
                              setAiStrategyVideoId(null);
                              setAiGenerationError("");
                              setAiApprovalError("");
                              setApprovedProjectId(null);
                              setAiScript(null);
                              setAiScriptError("");
                              setAiScriptGenerating(false);
                              setScenePlan(null);
                              setScenePlanError("");
                              setScenePlanLoading(false);
                            }}
                          >
                            Clear generation
                          </button>

                          <button
                            className="primaryButton"
                            disabled={
                              aiApprovalLoading ||
                              Boolean(approvedProjectId)
                            }
                            onClick={async () => {
                              if (
                                !selectedTrendVideo ||
                                !aiStrategy ||
                                approvedProjectId
                              ) {
                                return;
                              }

                              setAiApprovalLoading(true);
                              setAiApprovalError("");

                              try {
                                const {
                                  data: { user },
                                  error: userError,
                                } = await supabase.auth.getUser();

                                if (userError || !user) {
                                  throw new Error(
                                    "You must be signed in to approve a concept."
                                  );
                                }

                                const { data, error } = await supabase
                                  .from("youtube_ai_projects")
                                  .insert({
                                    user_id: user.id,
                                    source_video_id:
                                      selectedTrendVideo.id,
                                    source_video_title:
                                      selectedTrendVideo.title,
                                    source_channel_title:
                                      selectedTrendVideo.channelTitle,
                                    trend_score:
                                      selectedTrendVideo.trendScore,
                                    momentum:
                                      selectedTrendVideo.momentum,
                                    freshness:
                                      selectedTrendVideo.freshness,
                                    opportunity:
                                      selectedTrendVideo.opportunity,
                                    saturation:
                                      selectedTrendVideo.saturation ??
                                      null,
                                    cluster_keywords:
                                      selectedTrendVideo.clusterKeywords ??
                                      [],
                                    recommended_angle:
                                      aiStrategy.recommendedAngle,
                                    why_this_angle:
                                      aiStrategy.whyThisAngle,
                                    titles: aiStrategy.titles,
                                    hooks: aiStrategy.hooks,
                                    video_angles:
                                      aiStrategy.videoAngles,
                                    outline: aiStrategy.outline,
                                    status: "approved",
                                  })
                                  .select("id")
                                  .single();

                                if (error) {
                                  throw error;
                                }

                                setApprovedProjectId(data.id);
                              } catch (error) {
                                setAiApprovalError(
                                  error instanceof Error
                                    ? error.message
                                    : "Concept approval failed."
                                );
                              } finally {
                                setAiApprovalLoading(false);
                              }
                            }}
                          >
                            {approvedProjectId
                              ? "Approved ✓"
                              : aiApprovalLoading
                                ? "Approving..."
                                : "Approve concept"}
                          </button>
                        </div>

                        {aiApprovalError && (
                          <div
                            className="emptyState errorState"
                            style={{ marginTop: "14px" }}
                          >
                            {aiApprovalError}
                          </div>
                        )}

                        {approvedProjectId ? (
                          <>
                            <div
                              className="commentBox"
                              style={{ marginTop: "14px" }}
                            >
                              <strong>Concept approved.</strong>
                              <p>
                                This strategy has been saved as an
                                approved YouTube AI project. Nothing
                                has been published automatically.
                              </p>

                              <div
                                className="commentBox"
                                style={{ marginTop: "14px" }}
                              >
                                <span className="cardEyebrow">
                                  VIDEO LENGTH
                                </span>

                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    marginTop: "10px",
                                    gap: "16px",
                                  }}
                                >
                                  <strong>
                                    Target:{" "}
                                    {targetVideoMinutes === 0.5
                                      ? "30 sec"
                                      : `${targetVideoMinutes} min`}
                                  </strong>

                                  <span style={{ opacity: 0.7 }}>
                                    30 sec–30 min
                                  </span>
                                </div>

                                <input
                                  type="range"
                                  min="1"
                                  max="60"
                                  step="1"
                                  value={Math.round(
                                    targetVideoMinutes * 2
                                  )}
                                  onChange={(event) => {
                                    setTargetVideoMinutes(
                                      Number(event.target.value) / 2
                                    );

                                    setAiScript(null);
                                    setAiScriptError("");
                                    setScenePlan(null);
                                    setScenePlanError("");
                                    setVoiceoverResult(null);
                                    setVoiceoverError("");
                                  }}
                                  style={{
                                    width: "100%",
                                    marginTop: "14px",
                                  }}
                                />

                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    marginTop: "6px",
                                    opacity: 0.65,
                                    fontSize: "12px",
                                  }}
                                >
                                  <span>30 sec</span>
                                  <span>7.5 min</span>
                                  <span>15 min</span>
                                  <span>22.5 min</span>
                                  <span>30 min</span>
                                </div>

                                <p
                                  style={{
                                    marginTop: "10px",
                                    opacity: 0.7,
                                  }}
                                >
                                  Choose the target video duration before
                                  generating the script. Brahma will build the
                                  script and video plan around this duration.
                                </p>
                              </div>

                              <div
                                className="draftActions"
                                style={{ marginTop: "14px" }}
                              >
                                <button
                                  className="primaryButton"
                                  disabled={aiScriptGenerating}
                                  onClick={async () => {
                                    if (
                                      !approvedProjectId ||
                                      aiScriptGenerating
                                    ) {
                                      return;
                                    }

                                    setAiScriptGenerating(true);
                                    setAiScriptError("");

                                    try {
                                      const response = await fetch(
                                        "/api/youtube/ai-studio/generate-script",
                                        {
                                          method: "POST",
                                          headers: {
                                            "Content-Type":
                                              "application/json",
                                          },
                                          body: JSON.stringify({
                                            projectId:
                                              approvedProjectId,
                                            targetVideoMinutes,
                                          }),
                                        }
                                      );

                                      const data =
                                        await response.json();

                                      if (!response.ok) {
                                        throw new Error(
                                          data?.error ||
                                            "Full script generation failed."
                                        );
                                      }

                                      setAiScript(data.script);

                                      setAiScriptDiagnostics({
                                        wordCount: data.wordCount,
                                        estimatedMinutes:
                                          data.estimatedMinutes,
                                        targetVideoMinutes:
                                          data.targetVideoMinutes,
                                        targetWordCount:
                                          data.targetWordCount,
                                        minimumWordCount:
                                          data.minimumWordCount,
                                        maximumWordCount:
                                          data.maximumWordCount,
                                        durationTargetMet:
                                          data.durationTargetMet,
                                        expansionAttempts:
                                          data.expansionAttempts,
                                        shorteningAttempts:
                                          data.shorteningAttempts,
                                      });

                                      const { error: persistenceError } =
                                        await supabase
                                          .from("youtube_ai_projects")
                                          .update({
                                            generated_script: data.script,
                                            target_video_minutes:
                                              targetVideoMinutes,
                                            updated_at:
                                              new Date().toISOString(),
                                          })
                                          .eq("id", approvedProjectId);

                                      if (persistenceError) {
                                        throw new Error(
                                          `Script generated but could not be saved: ${persistenceError.message}`
                                        );
                                      }
                                    } catch (error) {
                                      setAiScriptError(
                                        error instanceof Error
                                          ? error.message
                                          : "Full script generation failed."
                                      );
                                    } finally {
                                      setAiScriptGenerating(false);
                                    }
                                  }}
                                >
                                  {aiScriptGenerating
                                    ? "Generating full script..."
                                    : aiScript
                                      ? "Regenerate full script ✦"
                                      : "Generate full script ✦"}
                                </button>

                                {aiScript && (
                                  <button
                                    className="secondaryButton"
                                    onClick={() => {
                                      setAiScript(null);
                                      setAiScriptError("");
                                      setScenePlan(null);
                                      setScenePlanError("");
                                    }}
                                  >
                                    Clear script
                                  </button>
                                )}
                              </div>
                            </div>

                            {aiScriptError && (
                              <div
                                className="emptyState errorState"
                                style={{ marginTop: "14px" }}
                              >
                                {aiScriptError}
                              </div>
                            )}

                            {aiScript && (
                              <div
                                className="commentBox"
                                style={{ marginTop: "18px" }}
                              >
                                <span className="cardEyebrow">
                                  GENERATED SCRIPT
                                </span>

                                {aiScriptDiagnostics && (
                                  <div
                                    className="emptyState"
                                    style={{
                                      marginTop: "12px",
                                      textAlign: "left",
                                    }}
                                  >
                                    <strong>
                                      {aiScriptDiagnostics.durationTargetMet
                                        ? "DURATION TARGET MET"
                                        : "OUT OF DURATION RANGE"}
                                    </strong>

                                    <div style={{ marginTop: "8px" }}>
                                      Target:{" "}
                                      {aiScriptDiagnostics.targetWordCount} words
                                      {" · "}
                                      Generated:{" "}
                                      {aiScriptDiagnostics.wordCount} words
                                      {" · "}
                                      Allowed:{" "}
                                      {aiScriptDiagnostics.minimumWordCount}–
                                      {aiScriptDiagnostics.maximumWordCount}
                                      {" · "}
                                      Estimated:{" "}
                                      {aiScriptDiagnostics.estimatedMinutes} min
                                    </div>

                                    <div style={{ marginTop: "6px" }}>
                                      Expansion attempts:{" "}
                                      {aiScriptDiagnostics.expansionAttempts}
                                      {" · "}
                                      Shortening attempts:{" "}
                                      {aiScriptDiagnostics.shorteningAttempts}
                                    </div>
                                  </div>
                                )}

                                <h3 style={{ marginTop: "10px" }}>
                                  {aiScript.title}
                                </h3>

                                <div style={{ marginTop: "18px" }}>
                                  <strong>Opening hook</strong>
                                  <p>{aiScript.hook}</p>
                                </div>

                                <div style={{ marginTop: "18px" }}>
                                  <strong>Intro</strong>
                                  <p>{aiScript.intro}</p>
                                </div>

                                <div style={{ marginTop: "22px" }}>
                                  <strong>Main script</strong>

                                  {aiScript.sections.map(
                                    (section, index) => (
                                      <div
                                        key={`${section.heading}-${index}`}
                                        className="commentBox"
                                        style={{
                                          marginTop: "14px",
                                        }}
                                      >
                                        <h4>
                                          {index + 1}.{" "}
                                          {section.heading}
                                        </h4>

                                        <p
                                          style={{
                                            whiteSpace: "pre-wrap",
                                          }}
                                        >
                                          {section.narration}
                                        </p>

                                        <p
                                          style={{
                                            marginTop: "10px",
                                            opacity: 0.75,
                                          }}
                                        >
                                          <strong>
                                            Visual / B-roll:
                                          </strong>{" "}
                                          {section.visualNotes}
                                        </p>
                                      </div>
                                    )
                                  )}
                                </div>

                                <div style={{ marginTop: "22px" }}>
                                  <strong>Outro</strong>
                                  <p>{aiScript.outro}</p>
                                </div>

                                <div style={{ marginTop: "18px" }}>
                                  <strong>Call to action</strong>
                                  <p>
                                    {aiScript.callToAction}
                                  </p>
                                </div>

                                <p
                                  style={{
                                    marginTop: "18px",
                                    opacity: 0.7,
                                  }}
                                >
                                  Draft only. Nothing is published
                                  automatically.
                                </p>

                                <div
                                  className="draftActions"
                                  style={{ marginTop: "18px" }}
                                >
                                  <button
                                    className="primaryButton"
                                    disabled={scenePlanLoading}
                                    onClick={async () => {
                                      if (
                                        !approvedProjectId ||
                                        !aiScript ||
                                        scenePlanLoading
                                      ) {
                                        return;
                                      }

                                      setScenePlanLoading(true);
                                      setScenePlanError("");

                                      try {
                                        const response = await fetch(
                                          "/api/youtube/ai-studio/scene-plan",
                                          {
                                            method: "POST",
                                            headers: {
                                              "Content-Type":
                                                "application/json",
                                            },
                                            body: JSON.stringify({
                                              projectId:
                                                approvedProjectId,
                                              script: aiScript,
                                      targetVideoMinutes,
                                    }),
                                          }
                                        );

                                        const data =
                                          await response.json();

                                        if (!response.ok) {
                                          throw new Error(
                                            data?.error ||
                                              "Video plan generation failed."
                                          );
                                        }

                                        setScenePlan(
                                          data.scenePlan
                                        );

                                        const { error: persistenceError } =
                                          await supabase
                                            .from("youtube_ai_projects")
                                            .update({
                                              scene_plan: data.scenePlan,
                                              updated_at:
                                                new Date().toISOString(),
                                            })
                                            .eq("id", approvedProjectId);

                                        if (persistenceError) {
                                          throw new Error(
                                            `Video plan generated but could not be saved: ${persistenceError.message}`
                                          );
                                        }
                                      } catch (error) {
                                        setScenePlanError(
                                          error instanceof Error
                                            ? error.message
                                            : "Video plan generation failed."
                                        );
                                      } finally {
                                        setScenePlanLoading(false);
                                      }
                                    }}
                                  >
                                    {scenePlanLoading
                                      ? "Creating video plan..."
                                      : scenePlan
                                        ? "Regenerate video plan ✦"
                                        : "Create video plan ✦"}
                                  </button>

                                  {scenePlan && (
                                    <button
                                      className="secondaryButton"
                                      onClick={() => {
                                        setScenePlan(null);
                                        setScenePlanError("");
                                      }}
                                    >
                                      Clear video plan
                                    </button>
                                  )}
                                </div>

                                {scenePlanError && (
                                  <div
                                    className="emptyState errorState"
                                    style={{
                                      marginTop: "14px",
                                    }}
                                  >
                                    {scenePlanError}
                                  </div>
                                )}

                                {scenePlan && (
                                  <div
                                    className="commentBox"
                                    style={{
                                      marginTop: "20px",
                                    }}
                                  >
                                    <span className="cardEyebrow">
                                      VIDEO PRODUCTION PLAN
                                    </span>

                                    <h3
                                      style={{
                                        marginTop: "10px",
                                      }}
                                    >
                                      {scenePlan.videoTitle}
                                    </h3>

                                    <p>
                                      {scenePlan.scenes.length} scenes
                                      {" · "}
                                      ~
                                      {Math.ceil(
                                        scenePlan.estimatedDurationSeconds /
                                          60
                                      )}{" "}
                                      min estimated
                                    </p>

                                    {scenePlan.scenes.map(
                                      (scene) => (
                                        <div
                                          key={scene.sceneNumber}
                                          className="commentBox"
                                          style={{
                                            marginTop: "16px",
                                          }}
                                        >
                                          <div
                                            style={{
                                              display: "flex",
                                              justifyContent:
                                                "space-between",
                                              gap: "12px",
                                              flexWrap: "wrap",
                                            }}
                                          >
                                            <strong>
                                              Scene{" "}
                                              {scene.sceneNumber}
                                            </strong>

                                            <span>
                                              {
                                                scene.durationSeconds
                                              }
                                              s ·{" "}
                                              {scene.visualType}
                                            </span>
                                          </div>

                                          <p>
                                            <strong>
                                              Purpose:
                                            </strong>{" "}
                                            {scene.purpose}
                                          </p>

                                          <p
                                            style={{
                                              whiteSpace:
                                                "pre-wrap",
                                            }}
                                          >
                                            <strong>
                                              Narration:
                                            </strong>{" "}
                                            {scene.narration}
                                          </p>

                                          <p>
                                            <strong>
                                              Stock search:
                                            </strong>{" "}
                                            {scene.visualQuery}
                                          </p>

                                          <p>
                                            <strong>
                                              AI visual prompt:
                                            </strong>{" "}
                                            {scene.visualPrompt}
                                          </p>

                                          <p>
                                            <strong>
                                              Caption:
                                            </strong>{" "}
                                            {scene.caption}
                                          </p>

                                          <p>
                                            <strong>
                                              Transition:
                                            </strong>{" "}
                                            {scene.transition}
                                          </p>
                                        </div>
                                      )
                                    )}

                                    <div
                                      className="commentBox"
                                      style={{
                                        marginTop: "22px",
                                      }}
                                    >
                                      <span className="cardEyebrow">
                                        VOICE STUDIO
                                      </span>

                                      <h3
                                        style={{
                                          marginTop: "10px",
                                        }}
                                      >
                                        Narrator voice
                                      </h3>

                                      <p>
                                        Choose the voice Brahma will
                                        use for the generated video.
                                      </p>

                                      <div
                                        style={{
                                          display: "grid",
                                          gridTemplateColumns:
                                            "repeat(auto-fit, minmax(240px, 1fr))",
                                          gap: "12px",
                                          marginTop: "16px",
                                        }}
                                      >
                                        <label>
                                          <span>Narrator voice</span>
                                          <select
                                            value={voiceName}
                                            onChange={(event) => {
                                              const nextVoice =
                                                event.target.value;

                                              setVoiceName(nextVoice);

                                              if (
                                                nextVoice ===
                                                "en-US-AndrewNeural"
                                              ) {
                                                setVoiceRate(-5);
                                                setVoicePitch(-3);
                                              } else {
                                                setVoiceRate(0);
                                                setVoicePitch(0);
                                              }

                                              setVoiceoverResult(null);
                                              setVoiceoverError("");
                                            }}
                                          >
                                            <optgroup label="Professional US — Male">
                                              <option value="en-US-AndrewNeural">
                                                Andrew — Professional
                                              </option>
                                              <option value="en-US-ChristopherNeural">
                                                Christopher — Documentary
                                              </option>
                                              <option value="en-US-BrianNeural">
                                                Brian — Conversational
                                              </option>
                                              <option value="en-US-GuyNeural">
                                                Guy — Energetic
                                              </option>
                                            </optgroup>

                                            <optgroup label="Professional US — Female">
                                              <option value="en-US-EmmaNeural">
                                                Emma — Professional
                                              </option>
                                              <option value="en-US-AriaNeural">
                                                Aria — Confident
                                              </option>
                                            </optgroup>

                                            <optgroup label="British English">
                                              <option value="en-GB-RyanNeural">
                                                Ryan — British Male
                                              </option>
                                              <option value="en-GB-SoniaNeural">
                                                Sonia — British Female
                                              </option>
                                            </optgroup>

                                            <optgroup label="Indian English">
                                              <option value="en-IN-PrabhatNeural">
                                                Prabhat — Male
                                              </option>
                                              <option value="en-IN-NeerjaNeural">
                                                Neerja — Female
                                              </option>
                                              <option value="en-IN-NeerjaExpressiveNeural">
                                                Neerja Expressive — Female
                                              </option>
                                            </optgroup>

                                            <optgroup label="Hindi">
                                              <option value="hi-IN-MadhurNeural">
                                                Madhur — Male
                                              </option>
                                              <option value="hi-IN-SwaraNeural">
                                                Swara — Female
                                              </option>
                                            </optgroup>

                                            <optgroup label="Young / Character">
                                              <option value="en-US-AnaNeural">
                                                Ana — Cute / Character
                                              </option>
                                            </optgroup>
                                          </select>
                                        </label>
                                      </div>

                                      <div
                                        style={{
                                          display: "grid",
                                          gridTemplateColumns:
                                            "repeat(auto-fit, minmax(220px, 1fr))",
                                          gap: "16px",
                                          marginTop: "18px",
                                        }}
                                      >
                                        <label>
                                          <span>
                                            Speed:{" "}
                                            {voiceRate > 0
                                              ? "+"
                                              : ""}
                                            {voiceRate}%
                                          </span>

                                          <input
                                            type="range"
                                            min="-30"
                                            max="30"
                                            step="5"
                                            value={voiceRate}
                                            onChange={(event) =>
                                              setVoiceRate(
                                                Number(
                                                  event.target
                                                    .value
                                                )
                                              )
                                            }
                                          />
                                        </label>

                                        <label>
                                          <span>
                                            Pitch:{" "}
                                            {voicePitch > 0
                                              ? "+"
                                              : ""}
                                            {voicePitch}Hz
                                          </span>

                                          <input
                                            type="range"
                                            min="-30"
                                            max="30"
                                            step="5"
                                            value={voicePitch}
                                            onChange={(event) =>
                                              setVoicePitch(
                                                Number(
                                                  event.target
                                                    .value
                                                )
                                              )
                                            }
                                          />
                                        </label>
                                      </div>


                                      <div
                                        className="draftActions"
                                        style={{
                                          marginTop: "18px",
                                        }}
                                      >
                                        <button
                                          className="primaryButton"
                                          disabled={
                                            voicePreviewLoading
                                          }
                                          onClick={async () => {
                                            if (
                                              voicePreviewLoading
                                            ) {
                                              return;
                                            }

                                            setVoicePreviewLoading(
                                              true
                                            );
                                            setVoicePreviewError(
                                              ""
                                            );

                                            try {
                                              const response =
                                                await fetch(
                                                  "/api/youtube/ai-studio/voice-preview",
                                                  {
                                                    method:
                                                      "POST",
                                                    headers: {
                                                      "Content-Type":
                                                        "application/json",
                                                    },
                                                    body: JSON.stringify(
                                                      {
                                                        voice:
                                                          voiceName,
                                                        rate: voiceRate,
                                                        pitch:
                                                          voicePitch,
                                                      }
                                                    ),
                                                  }
                                                );

                                              if (!response.ok) {
                                                const data =
                                                  await response.json();

                                                throw new Error(
                                                  data?.error ||
                                                    "Voice preview failed."
                                                );
                                              }

                                              const blob =
                                                await response.blob();

                                              const url =
                                                URL.createObjectURL(
                                                  blob
                                                );

                                              const audio =
                                                new Audio(url);

                                              audio.onended =
                                                () =>
                                                  URL.revokeObjectURL(
                                                    url
                                                  );

                                              await audio.play();
                                            } catch (error) {
                                              setVoicePreviewError(
                                                error instanceof
                                                  Error
                                                  ? error.message
                                                  : "Voice preview failed."
                                              );
                                            } finally {
                                              setVoicePreviewLoading(
                                                false
                                              );
                                            }
                                          }}
                                        >
                                          {voicePreviewLoading
                                            ? "Generating preview..."
                                            : "Preview voice ▶"}
                                        </button>

                                        <button
                                          className="secondaryButton"
                                          disabled={
                                            voiceoverGenerating ||
                                            !approvedProjectId ||
                                            !scenePlan
                                          }
                                          onClick={async () => {
                                            if (
                                              voiceoverGenerating ||
                                              !approvedProjectId ||
                                              !scenePlan
                                            ) {
                                              return;
                                            }

                                            setVoiceoverGenerating(true);
                                            setVoiceoverError("");
                                            setVoiceoverResult(null);

                                            // A new voiceover creates a new media job.
                                            // Invalidate all downstream artifacts from the previous job.
                                            setVisualsResolveResult(null);
                                            setVisualsResolveError("");
                                            setBgmResult(null);
                                            setVideoRenderResult(null);

                                            try {
                                              const response =
                                                await fetch(
                                                  "/api/youtube/ai-studio/generate-voiceover",
                                                  {
                                                    method: "POST",
                                                    headers: {
                                                      "Content-Type":
                                                        "application/json",
                                                    },
                                                    body: JSON.stringify({
                                                      projectId:
                                                        approvedProjectId,
                                                      targetVideoMinutes,
                                                      scenes:
                                                        scenePlan.scenes.map(
                                                          (scene) => ({
                                                            sceneNumber:
                                                              scene.sceneNumber,
                                                            narration:
                                                              scene.narration,
                                                            visualQuery:
                                                              scene.visualQuery,
                                                            visualPrompt:
                                                              scene.visualPrompt,
                                                            caption:
                                                              scene.caption,
                                                            transition:
                                                              scene.transition,
                                                          })
                                                        ),
                                                      voice: voiceName,
                                                      rate: voiceRate,
                                                      pitch: voicePitch,
                                                    }),
                                                  }
                                                );

                                              const data =
                                                await response.json();

                                              if (!response.ok) {
                                                throw new Error(
                                                  data?.error ||
                                                    "Voiceover generation failed."
                                                );
                                              }

                                              setVoiceoverResult(data);

                                              const {
                                                error: persistenceError,
                                              } = await supabase
                                                .from("youtube_ai_projects")
                                                .update({
                                                  voice_settings: {
                                                    voice: voiceName,
                                                    rate: voiceRate,
                                                    pitch: voicePitch,
                                                  },
                                                  voiceover_job_id:
                                                    data.jobId,
                                                  voiceover_result: data,
                                                  updated_at:
                                                    new Date().toISOString(),
                                                })
                                                .eq(
                                                  "id",
                                                  approvedProjectId
                                                );

                                              if (persistenceError) {
                                                throw new Error(
                                                  `Voiceover generated but could not be saved: ${persistenceError.message}`
                                                );
                                              }
                                            } catch (error) {
                                              setVoiceoverError(
                                                error instanceof Error
                                                  ? error.message
                                                  : "Voiceover generation failed."
                                              );
                                            } finally {
                                              setVoiceoverGenerating(false);
                                            }
                                          }}
                                        >
                                          {voiceoverGenerating
                                            ? "Generating voiceover..."
                                            : "Generate Voiceover 🎙️"}
                                        </button>
                                      </div>

                                      {voicePreviewError && (
                                        <div
                                          className="emptyState errorState"
                                          style={{
                                            marginTop: "14px",
                                          }}
                                        >
                                          {
                                            voicePreviewError
                                          }
                                        </div>
                                      )}

                                      {voiceoverError && (
                                        <div
                                          className="emptyState errorState"
                                          style={{
                                            marginTop: "14px",
                                          }}
                                        >
                                          {voiceoverError}
                                        </div>
                                      )}

                                      {voiceoverResult && (
                                        <div
                                          className="commentBox"
                                          style={{
                                            marginTop: "18px",
                                          }}
                                        >
                                          <span className="cardEyebrow">
                                            VOICEOVER READY
                                          </span>

                                          <h3
                                            style={{
                                              marginTop: "10px",
                                            }}
                                          >
                                            Narration generated ✓
                                          </h3>

                                          <p>
                                            {
                                              voiceoverResult.sceneCount
                                            }{" "}
                                            scenes ·{" "}
                                            {Math.floor(
                                              voiceoverResult.totalDurationSeconds /
                                                60
                                            )}
                                            :
                                            {String(
                                              Math.round(
                                                voiceoverResult.totalDurationSeconds %
                                                  60
                                              )
                                            ).padStart(2, "0")}{" "}
                                            actual narration
                                          </p>

                                          <p
                                            style={{
                                              marginTop: "8px",
                                              opacity: 0.7,
                                            }}
                                          >
                                            Job:{" "}
                                            {voiceoverResult.jobId}
                                          </p>

                                          {voiceoverResult.scenes.map(
                                            (scene) => (
                                              <p
                                                key={
                                                  scene.sceneNumber
                                                }
                                                style={{
                                                  marginTop: "6px",
                                                }}
                                              >
                                                Scene{" "}
                                                {
                                                  scene.sceneNumber
                                                }
                                                {" · "}
                                                {
                                                  scene.durationSeconds
                                                }
                                                s
                                                {" · "}
                                                {
                                                  scene.fileName
                                                }
                                              </p>
                                            )
                                          )}

                                          <div
                                            className="emptyState"
                                            style={{
                                              marginTop: "14px",
                                            }}
                                          >
                                            <div>
                                              Target:{" "}
                                              {voiceoverResult.durationDiagnostics.targetVideoMinutes} min
                                            </div>
                                            <div>
                                              Actual narration:{" "}
                                              {(
                                                voiceoverResult.durationDiagnostics.actualDurationSeconds /
                                                60
                                              ).toFixed(2)} min
                                            </div>
                                            <div>
                                              Difference:{" "}
                                              {voiceoverResult.durationDiagnostics.durationDifferenceSeconds > 0
                                                ? "+"
                                                : ""}
                                              {voiceoverResult.durationDiagnostics.durationDifferenceSeconds.toFixed(
                                                1
                                              )}s ({voiceoverResult.durationDiagnostics.durationDifferencePercent > 0
                                                ? "+"
                                                : ""}
                                              {voiceoverResult.durationDiagnostics.durationDifferencePercent.toFixed(
                                                2
                                              )}%)
                                            </div>
                                            <div>
                                              Voice speed:{" "}
                                              {voiceoverResult.durationDiagnostics.effectiveWpm} WPM
                                            </div>
                                          </div>

                                          {voiceoverResult.durationDiagnostics.durationTargetMet ? (
                                            <div
                                              className="emptyState"
                                              style={{
                                                marginTop: "14px",
                                              }}
                                            >
                                              Duration target reached ✓
                                            </div>
                                          ) : voiceoverResult.durationDiagnostics.durationDifferenceSeconds < 0 ? (
                                            <div
                                              className="emptyState errorState"
                                              style={{
                                                marginTop: "14px",
                                              }}
                                            >
                                              Narration is shorter than the selected target. Script
                                              expansion is recommended before final render.
                                            </div>
                                          ) : null}
                                        </div>
                                      )}

                                      {voiceoverResult && (
                                        <div
                                          style={{
                                            marginTop: "18px",
                                          }}
                                        >
                                          {!visualsResolveResult && (
                                          <div
                                            className="draftActions"
                                            style={{ marginTop: "22px" }}
                                          >
                                            <button
                                            className="primaryButton"
                                            disabled={
                                              visualsResolving ||
                                              videoRendering
                                            }
                                            onClick={async () => {
                                              setVisualsResolving(true);
                                              setVisualsResolveError("");
                                              setVisualsResolveResult(null);

                                              try {
                                                const response =
                                                  await fetch(
                                                    "/api/youtube/ai-studio/resolve-visuals",
                                                    {
                                                      method: "POST",
                                                      headers: {
                                                        "Content-Type":
                                                          "application/json",
                                                      },
                                                      body: JSON.stringify({
                                                        jobId:
                                                          voiceoverResult.jobId,
                                                      }),
                                                    }
                                                  );

                                                const data =
                                                  await response.json();

                                                if (!response.ok) {
                                                  throw new Error(
                                                    data.error ||
                                                      "Visual resolution failed."
                                                  );
                                                }

                                                setVisualsResolveResult(data);
                                              } catch (error) {
                                                setVisualsResolveError(
                                                  error instanceof Error
                                                    ? error.message
                                                    : "Visual resolution failed."
                                                );
                                              } finally {
                                                setVisualsResolving(false);
                                              }
                                            }}
                                          >
                                            {visualsResolving
                                              ? "Resolving visuals..."
                                              : "Resolve Visuals 🎞️"}
                                          </button>
                                          </div>
                                          )}

                                          {visualsResolveError && (
                                            <div
                                              className="emptyState errorState"
                                              style={{ marginTop: "14px" }}
                                            >
                                              {visualsResolveError}
                                            </div>
                                          )}

                                          {visualsResolveResult && (
                                            <div
                                              className="emptyState"
                                              style={{
                                                marginTop: "14px",
                                                marginBottom: "14px",
                                              }}
                                            >
                                              <strong>VISUALS READY ✓</strong>
                                              <div style={{ marginTop: "6px" }}>
                                                {visualsResolveResult.resolvedCount} /{" "}
                                                {visualsResolveResult.sceneCount} scenes resolved
                                                {visualsResolveResult.failedCount > 0 &&
                                                  ` · ${visualsResolveResult.failedCount} failed`}
                                              </div>
                                            </div>
                                          )}

                                          {visualsResolveResult &&
                                            visualsResolveResult.failedCount === 0 &&
                                            !bgmResult && (
                                          <div
                                            className="draftActions"
                                            style={{ marginTop: "22px" }}
                                          >
                                            <button
                                            className="primaryButton"
                                            disabled={
                                              bgmGenerating ||
                                              videoRendering ||
                                              !visualsResolveResult ||
                                              visualsResolveResult.failedCount > 0
                                            }
                                            onClick={async () => {
                                              setBgmGenerating(true);
                                              setBgmError("");
                                              setBgmResult(null);

                                              try {
                                                const response =
                                                  await fetch(
                                                    "/api/youtube/ai-studio/generate-bgm",
                                                    {
                                                      method: "POST",
                                                      headers: {
                                                        "Content-Type":
                                                          "application/json",
                                                      },
                                                      body: JSON.stringify({
                                                        jobId:
                                                          voiceoverResult.jobId,
                                                      }),
                                                    }
                                                  );

                                                const data =
                                                  await response.json();

                                                if (!response.ok) {
                                                  throw new Error(
                                                    data.error ||
                                                      "AI music generation failed."
                                                  );
                                                }

                                                setBgmResult(data);
                                              } catch (error) {
                                                setBgmError(
                                                  error instanceof Error
                                                    ? error.message
                                                    : "AI music generation failed."
                                                );
                                              } finally {
                                                setBgmGenerating(false);
                                              }
                                            }}
                                          >
                                            {bgmGenerating
                                              ? "Generating AI Music..."
                                              : "Generate AI Music 🎵"}
                                          </button>
                                          </div>
                                          )}

                                          {bgmError && (
                                            <div
                                              className="emptyState errorState"
                                              style={{
                                                marginBottom: "14px",
                                              }}
                                            >
                                              {bgmError}
                                            </div>
                                          )}

                                          {bgmResult && (
                                            <div
                                              className="emptyState"
                                              style={{
                                                marginBottom: "14px",
                                              }}
                                            >
                                              <strong>
                                                AI MUSIC READY ✓
                                              </strong>
                                              <div
                                                style={{
                                                  marginTop: "6px",
                                                }}
                                              >
                                                {
                                                  bgmResult.bgm
                                                    .durationSeconds
                                                }
                                                s ·{" "}
                                                {
                                                  bgmResult.bgm
                                                    .model
                                                }
                                              </div>
                                            </div>
                                          )}

                                          {visualsResolveResult &&
                                            visualsResolveResult.failedCount === 0 &&
                                            bgmResult &&
                                            !videoRenderResult && (
                                          <div
                                            className="draftActions"
                                            style={{ marginTop: "22px" }}
                                          >
                                            <button
                                            className="primaryButton"
                                            disabled={
                                              videoRendering ||
                                              !visualsResolveResult ||
                                              visualsResolveResult.failedCount > 0 ||
                                              !bgmResult
                                            }
                                            onClick={async () => {
                                              setVideoRendering(true);
                                              setVideoRenderError("");
                                              setVideoRenderResult(null);

                                              try {
                                                const response =
                                                  await fetch(
                                                    "/api/youtube/ai-studio/render-video",
                                                    {
                                                      method: "POST",
                                                      headers: {
                                                        "Content-Type":
                                                          "application/json",
                                                      },
                                                      body: JSON.stringify({
                                                        jobId:
                                                          voiceoverResult.jobId,
                                                      }),
                                                    }
                                                  );

                                                const data =
                                                  await response.json();

                                                if (!response.ok) {
                                                  throw new Error(
                                                    data.error ||
                                                      "Video rendering failed."
                                                  );
                                                }

                                                setVideoRenderResult(data);

                                                if (!approvedProjectId) {
                                                  throw new Error(
                                                    "Approved project ID is missing."
                                                  );
                                                }

                                                const {
                                                  error: persistenceError,
                                                } = await supabase
                                                  .from("youtube_ai_projects")
                                                  .update({
                                                    render_result: data,
                                                    updated_at:
                                                      new Date().toISOString(),
                                                  })
                                                  .eq(
                                                    "id",
                                                    approvedProjectId
                                                  );

                                                if (persistenceError) {
                                                  throw new Error(
                                                    `Video rendered but could not be saved: ${persistenceError.message}`
                                                  );
                                                }
                                              } catch (error) {
                                                setVideoRenderError(
                                                  error instanceof Error
                                                    ? error.message
                                                    : "Video rendering failed."
                                                );
                                              } finally {
                                                setVideoRendering(false);
                                              }
                                            }}
                                          >
                                            {videoRendering
                                              ? "Rendering video..."
                                              : "Render Final Video 🎬"}
                                          </button>
                                          </div>
                                          )}

                                          {videoRenderError && (
                                            <div
                                              className="emptyState errorState"
                                              style={{
                                                marginTop: "14px",
                                              }}
                                            >
                                              {videoRenderError}
                                            </div>
                                          )}

                                          {videoRenderResult && (
                                            <div
                                              className="emptyState"
                                              style={{
                                                marginTop: "14px",
                                              }}
                                            >
                                              <strong>
                                                VIDEO READY ✓
                                              </strong>
                                              <div
                                                style={{
                                                  marginTop: "6px",
                                                }}
                                              >
                                                {
                                                  videoRenderResult.sceneCount
                                                }{" "}
                                                scenes rendered ·{" "}
                                                {
                                                  videoRenderResult.fileName
                                                }
                                              </div>

                                              <video
                                                key={
                                                  videoRenderResult.jobId
                                                }
                                                controls
                                                preload="metadata"
                                                style={{
                                                  width: "100%",
                                                  marginTop: "16px",
                                                  borderRadius: "12px",
                                                  background: "#000",
                                                }}
                                                src={`/api/youtube/ai-studio/video-file?jobId=${encodeURIComponent(
                                                  videoRenderResult.jobId
                                                )}`}
                                              >
                                                Your browser does not support
                                                video playback.
                                              </video>
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      <p
                                        style={{
                                          marginTop: "14px",
                                          opacity: 0.7,
                                        }}
                                      >
                                        Selected: {voiceName} ·{" "}
                                        {voiceRate >= 0
                                          ? "+"
                                          : ""}
                                        {voiceRate}% speed ·{" "}
                                        {voicePitch >= 0
                                          ? "+"
                                          : ""}
                                        {voicePitch}Hz pitch
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        ) : (
                          <p
                            style={{
                              marginTop: "12px",
                              opacity: 0.7,
                            }}
                          >
                            Approval is manual. Nothing is published
                            automatically.
                          </p>
                        )}
                      </div>
                    )}
                </div>
              </>
            ) : (
              <div className="youtubeComingSoon">
                <span className="cardEyebrow">
                  NO TREND SELECTED
                </span>

                <h3>Choose a trend first.</h3>

                <p>
                  Open Trend Scout, analyze a candidate, then use
                  “Use in AI Studio” to bring its signals here.
                </p>

                <button
                  className="primaryButton"
                  onClick={() => setActiveTab("trends")}
                >
                  Open Trend Scout →
                </button>
              </div>
            )}
          </section>
        )}

        {activeTab === "comments" && activePlatform === "youtube" && (
          <section className="contentSection">
            <div className="pageIntro">
              <span className="cardEyebrow">YOUTUBE COMMENTS</span>
              <h2>Audience conversations</h2>
              <p>
                Review comments from your YouTube channel, identify questions
                and high-value conversations, and prepare AI-assisted replies.
              </p>
            </div>

            <div className="youtubeComingSoon">
              <span className="cardEyebrow">COMMENT INTELLIGENCE</span>
              <h3>Connect comment data next.</h3>
              <p>
                Latest comments, unanswered questions, sentiment, spam signals,
                high-engagement conversations and AI reply drafts will appear
                here using authenticated YouTube data.
              </p>
            </div>
          </section>
        )}

        {activeTab === "comments" && activePlatform === "linkedin" && (
          <section className="contentSection">
            <div className="pageIntro">
              <span className="cardEyebrow">
                AI DRAFTS
              </span>

              <h2>Comments awaiting review</h2>

              <p>
                AI prepares the response. You decide
                whether it should be used.
              </p>
            </div>

            <div className="draftList">
              {drafts
                .filter(
                  (draft) =>
                    !skippedDrafts.includes(
                      draft.author
                    )
                )
                .map((draft) => (
                  <article
                    className="draftCard"
                    key={draft.author}
                  >
                    <div className="draftHeader">
                      <div>
                        <strong>{draft.author}</strong>

                        <div className="draftTags">
                          <span>{draft.reaction}</span>
                          <span>{draft.pattern}</span>
                        </div>
                      </div>
                    </div>

                    {editingDraft === draft.author ? (
                      <textarea
                        id={`edit-${draft.author}`}
                        defaultValue={draft.comment}
                        className="draftTextarea"
                      />
                    ) : (
                      <div className="commentBox">
                        {draft.comment}
                      </div>
                    )}

                    <div className="draftActions">
                      {editingDraft === draft.author ? (
                        <button
                          className="primaryButton"
                          onClick={() => {
                            const textarea =
                              document.getElementById(
                                `edit-${draft.author}`
                              ) as HTMLTextAreaElement;

                            if (textarea) {
                              draft.comment =
                                textarea.value;
                            }

                            setEditingDraft(null);
                          }}
                        >
                          Save
                        </button>
                      ) : (
                        <>
                          <button
                            className="secondaryButton"
                            onClick={() =>
                              copyText(
                                draft.comment,
                                draft.author
                              )
                            }
                          >
                            {copied === draft.author
                              ? "Copied"
                              : "Copy comment"}
                          </button>

                          <button
                            className="secondaryButton"
                            onClick={() =>
                              setEditingDraft(
                                draft.author
                              )
                            }
                          >
                            Edit
                          </button>

                          <button
                            className="dangerButton"
                            onClick={() =>
                              setSkippedDrafts([
                                ...skippedDrafts,
                                draft.author,
                              ])
                            }
                          >
                            Skip
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                ))}
            </div>
          </section>
        )}

        {activeTab === "networking" && (
          <section className="contentSection">
            <div className="pageIntro">
              <span className="cardEyebrow">
                NETWORKING
              </span>

              <h2>Daily networking opportunities</h2>

              <p>
                Suggested people and connection notes.
                You remain in control of every request.
              </p>
            </div>

            <div className="networkList">
              {networkingOpportunities.map(
                (opportunity) => (
                  <article
                    className="networkCard"
                    key={opportunity.title}
                  >
                    <div className="networkTop">
                      <div className="networkAvatar">
                        {opportunity.title
                          .charAt(0)
                          .toUpperCase()}
                      </div>

                      <div>
                        <strong>
                          {opportunity.title}
                        </strong>

                        <span>
                          {opportunity.degree}
                        </span>
                      </div>
                    </div>

                    <p className="networkReason">
                      {opportunity.reason}
                    </p>

                    <div className="commentBox">
                      {opportunity.note}
                    </div>

                    <div className="draftActions">
                      <button
                        className="secondaryButton"
                        onClick={() =>
                          copyText(
                            opportunity.note,
                            opportunity.title
                          )
                        }
                      >
                        {copied ===
                        opportunity.title
                          ? "Copied"
                          : "Copy note"}
                      </button>

                      <button
                        className="primaryButton"
                        onClick={() =>
                          openLinkedIn(
                            "https://www.linkedin.com/"
                          )
                        }
                      >
                        Open LinkedIn
                      </button>
                    </div>
                  </article>
                )
              )}
            </div>
          </section>
        )}

        {activeTab === "messages" && (
          <section className="comingSoon">
            <div className="comingSoonIcon">✉</div>

            <span className="cardEyebrow">
              MESSAGES
            </span>

            <h2>Personalized messaging is coming.</h2>

            <p>
              The workspace will prepare personalized
              messages while keeping sending under your
              control.
            </p>
          </section>
        )}

        {activeTab === "settings" && (
          <section className="contentSection">
            <div className="pageIntro">
              <span className="cardEyebrow">
                SETTINGS
              </span>

              <h2>Workspace settings</h2>

              <p>
                Control automation behavior and approval
                requirements.
              </p>
            </div>

            <div className="settingsCard">
              <div className="settingItem">
                <div>
                  <strong>Human approval</strong>
                  <span>
                    Every publishing action requires your
                    approval.
                  </span>
                </div>

                <div className="settingStatus enabled">
                  Always required
                </div>
              </div>

              <div className="settingItem">
                <div>
                  <strong>AI comment drafting</strong>
                  <span>
                    Generate contextual comment drafts
                    for review.
                  </span>
                </div>

                <div className="settingStatus enabled">
                  Enabled
                </div>
              </div>

              <div className="settingItem">
                <div>
                  <strong>Daily discovery</strong>
                  <span>
                    Discover relevant conversations every
                    day.
                  </span>
                </div>

                <div className="settingStatus enabled">
                  Active
                </div>
              </div>

              <div className="settingItem">
                <div>
                  <strong>Automatic publishing</strong>
                  <span>
                    Posts and comments are never published
                    automatically.
                  </span>
                </div>

                <div className="settingStatus disabled">
                  Disabled
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {showLogoutConfirm && (
        <div className="logoutOverlay">
          <div className="logoutModal">
            <h3>Log out?</h3>

            <p>
              You&apos;ll need to sign in again to access
              your Automation Hub workspace.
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
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
