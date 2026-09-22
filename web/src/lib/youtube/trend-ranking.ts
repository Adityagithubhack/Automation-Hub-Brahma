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

  // Present only for worldwide multi-region aggregation.
  regionCount?: number;
  regions?: string[];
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

export type ClusteredYouTubeVideo = RankedYouTubeVideo & {
  clusterId: string;
  clusterSize: number;
  clusterShare: number;
  clusterKeywords: string[];
  saturationScore: number;
  saturation: "Low" | "Medium" | "High";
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

const CLUSTER_STOP_WORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "your",
  "you", "are", "was", "were", "will", "have", "has", "had",
  "how", "what", "why", "when", "where", "who", "which",
  "into", "about", "after", "before", "over", "under", "more",
  "best", "new", "latest", "video", "videos", "youtube",
  "short", "shorts", "official", "full", "2025", "2026",
  "a", "an", "to", "of", "in", "on", "at", "is", "it",
  "be", "as", "by", "or", "if", "we", "our", "i", "my"
]);

function normalizeTopicTokens(value: string): string[] {
  return [
    ...new Set(
      value
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .map((token) => token.trim())
        .filter(
          (token) =>
            token.length >= 3 &&
            !CLUSTER_STOP_WORDS.has(token)
        )
    ),
  ];
}

function jaccardSimilarity(
  left: Set<string>,
  right: Set<string>
) {
  if (!left.size || !right.size) {
    return 0;
  }

  let intersection = 0;

  for (const token of left) {
    if (right.has(token)) {
      intersection += 1;
    }
  }

  const union =
    left.size + right.size - intersection;

  return union > 0
    ? intersection / union
    : 0;
}

function overlapSimilarity(
  left: Set<string>,
  right: Set<string>
) {
  if (!left.size || !right.size) {
    return 0;
  }

  let intersection = 0;

  for (const token of left) {
    if (right.has(token)) {
      intersection += 1;
    }
  }

  return (
    intersection /
    Math.min(left.size, right.size)
  );
}

export function calculateTopicClustering(
  videos: RankedYouTubeVideo[]
): ClusteredYouTubeVideo[] {
  if (!videos.length) {
    return [];
  }

  const prepared = videos.map((video) => {
    const titleTokens = normalizeTopicTokens(
      video.title
    );

    const descriptionTokens =
      normalizeTopicTokens(
        video.description
      ).slice(0, 30);

    const combinedTokens = [
      ...new Set([
        ...titleTokens,
        ...descriptionTokens,
      ]),
    ];

    return {
      video,
      titleTokens: new Set(titleTokens),
      tokens: new Set(combinedTokens),
    };
  });

  type Cluster = {
    members: number[];
    tokens: Set<string>;
    titleTokens: Set<string>;
  };

  const clusters: Cluster[] = [];

  prepared.forEach((candidate, index) => {
    let bestClusterIndex = -1;
    let bestScore = 0;

    clusters.forEach((cluster, clusterIndex) => {
      const topicJaccard =
        jaccardSimilarity(
          candidate.tokens,
          cluster.tokens
        );

      const titleJaccard =
        jaccardSimilarity(
          candidate.titleTokens,
          cluster.titleTokens
        );

      const topicOverlap =
        overlapSimilarity(
          candidate.tokens,
          cluster.tokens
        );

      const titleOverlap =
        overlapSimilarity(
          candidate.titleTokens,
          cluster.titleTokens
        );

      const lexicalScore =
        titleJaccard * 0.7 +
        topicJaccard * 0.3;

      const overlapScore =
        titleOverlap * 0.8 +
        topicOverlap * 0.2;

      const score = Math.max(
        lexicalScore,
        overlapScore
      );

      if (score > bestScore) {
        bestScore = score;
        bestClusterIndex = clusterIndex;
      }
    });

    if (
      bestClusterIndex >= 0 &&
      bestScore >= 0.38
    ) {
      const cluster =
        clusters[bestClusterIndex];

      cluster.members.push(index);

      candidate.tokens.forEach((token) =>
        cluster.tokens.add(token)
      );

      candidate.titleTokens.forEach(
        (token) =>
          cluster.titleTokens.add(token)
      );
    } else {
      clusters.push({
        members: [index],
        tokens: new Set(candidate.tokens),
        titleTokens: new Set(
          candidate.titleTokens
        ),
      });
    }
  });

  const result = new Map<
    string,
    ClusteredYouTubeVideo
  >();

  clusters.forEach((cluster, clusterIndex) => {
    const clusterSize =
      cluster.members.length;

    const clusterShare =
      clusterSize / videos.length;

    const densityScore = Math.min(
      100,
      Math.round(
        clusterShare * 500
      )
    );

    let saturation:
      ClusteredYouTubeVideo["saturation"];

    if (
      clusterSize >= 5 ||
      clusterShare >= 0.16
    ) {
      saturation = "High";
    } else if (
      clusterSize >= 2 ||
      clusterShare >= 0.06
    ) {
      saturation = "Medium";
    } else {
      saturation = "Low";
    }

    const keywordFrequency =
      new Map<string, number>();

    cluster.members.forEach(
      (memberIndex) => {
        prepared[
          memberIndex
        ].tokens.forEach((token) => {
          keywordFrequency.set(
            token,
            (keywordFrequency.get(token) ??
              0) + 1
          );
        });
      }
    );

    const clusterKeywords = [
      ...keywordFrequency.entries(),
    ]
      .sort(
        (a, b) =>
          b[1] - a[1] ||
          a[0].localeCompare(b[0])
      )
      .slice(0, 5)
      .map(([token]) => token);

    cluster.members.forEach(
      (memberIndex) => {
        const video =
          videos[memberIndex];

        result.set(video.id, {
          ...video,
          clusterId: `cluster-${clusterIndex + 1}`,
          clusterSize,
          clusterShare:
            Math.round(
              clusterShare * 1000
            ) / 10,
          clusterKeywords,
          saturationScore:
            densityScore,
          saturation,
        });
      }
    );
  });

  return videos.map(
    (video) =>
      result.get(video.id) ?? {
        ...video,
        clusterId: "cluster-unknown",
        clusterSize: 1,
        clusterShare:
          Math.round(
            (1 / videos.length) * 1000
          ) / 10,
        clusterKeywords: [],
        saturationScore: 0,
        saturation: "Low",
      }
  );
}

