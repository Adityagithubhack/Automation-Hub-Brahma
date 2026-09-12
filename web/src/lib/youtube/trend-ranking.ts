export type RawYouTubeVideo = {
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
};

export type RankedYouTubeVideo = RawYouTubeVideo & {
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
};

export function calculateTrendRanking(
  videos: RawYouTubeVideo[]
): RankedYouTubeVideo[] {
  if (!videos.length) {
    return [];
  }

  const now = Date.now();

  const prepared = videos.map((video) => {
    const publishedTime = new Date(
      video.publishedAt
    ).getTime();

    const ageHours = Math.max(
      1,
      (now - publishedTime) / 3_600_000
    );

    const viewsPerHour =
      video.views / ageHours;

    const engagementRate =
      video.views > 0
        ? ((video.likes + video.comments) /
            video.views) *
          100
        : 0;

    const commentRate =
      video.views > 0
        ? (video.comments / video.views) *
          100
        : 0;

    return {
      ...video,
      ageHours,
      viewsPerHour,
      engagementRate,
      commentRate,
    };
  });

  const maxVelocity = Math.max(
    ...prepared.map(
      (video) => video.viewsPerHour
    ),
    1
  );

  const maxVelocityLog = Math.log10(
    maxVelocity + 1
  );

  const scored = prepared.map((video) => {
    const velocityScore =
      maxVelocityLog > 0
        ? Math.log10(
            video.viewsPerHour + 1
          ) / maxVelocityLog
        : 0;

    const engagementScore = Math.min(
      video.engagementRate / 8,
      1
    );

    const freshnessScore = Math.max(
      0,
      1 - video.ageHours / 96
    );

    const discussionScore = Math.min(
      video.commentRate / 1,
      1
    );

    const trendScore = Math.round(
      100 *
        (velocityScore * 0.45 +
          engagementScore * 0.3 +
          freshnessScore * 0.15 +
          discussionScore * 0.1)
    );

    let momentum:
      RankedYouTubeVideo["momentum"];

    if (velocityScore >= 0.85) {
      momentum = "Very high";
    } else if (velocityScore >= 0.65) {
      momentum = "High";
    } else if (velocityScore >= 0.4) {
      momentum = "Medium";
    } else {
      momentum = "Low";
    }

    let freshness:
      RankedYouTubeVideo["freshness"];

    if (video.ageHours <= 24) {
      freshness = "Fresh";
    } else if (video.ageHours <= 72) {
      freshness = "Recent";
    } else {
      freshness = "Aging";
    }

    let opportunity:
      RankedYouTubeVideo["opportunity"];

    if (trendScore >= 85) {
      opportunity = "Exceptional";
    } else if (trendScore >= 70) {
      opportunity = "Strong";
    } else if (trendScore >= 50) {
      opportunity = "Moderate";
    } else {
      opportunity = "Low";
    }

    return {
      ...video,
      trendScore,
      momentum,
      freshness,
      opportunity,
      topFivePercent: false,
      rank: 0,
    };
  });

  const ranked = scored.sort(
    (a, b) =>
      b.trendScore - a.trendScore ||
      b.viewsPerHour - a.viewsPerHour ||
      b.views - a.views
  );

  const topFiveCount = Math.max(
    1,
    Math.ceil(ranked.length * 0.05)
  );

  return ranked.map((video, index) => ({
    ...video,
    rank: index + 1,
    topFivePercent:
      index < topFiveCount,
  }));
}
