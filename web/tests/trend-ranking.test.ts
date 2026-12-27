import assert from "node:assert/strict";
import test from "node:test";

import {
  calculateTopicClustering,
  calculateTrendRanking,
  type RawYouTubeVideo,
} from "../src/lib/youtube/trend-ranking.ts";

function video(
  overrides: Partial<RawYouTubeVideo>
): RawYouTubeVideo {
  return {
    id: "v1",
    title: "AI tools tutorial",
    description: "Learn AI tools",
    channelId: "c1",
    channelTitle: "Channel",
    categoryId: "28",
    publishedAt: new Date(
      Date.now() - 2 * 3_600_000
    ).toISOString(),
    thumbnail: null,
    views: 10_000,
    likes: 500,
    comments: 50,
    ...overrides,
  };
}

test("empty input ranks to empty output", () => {
  assert.deepEqual(calculateTrendRanking([]), []);
});

test("faster, fresher, more engaging video ranks first", () => {
  const ranked = calculateTrendRanking([
    video({
      id: "slow",
      views: 100,
      likes: 1,
      comments: 0,
      publishedAt: new Date(
        Date.now() - 90 * 3_600_000
      ).toISOString(),
    }),
    video({ id: "hot" }),
  ]);

  assert.equal(ranked[0].id, "hot");
  assert.equal(ranked[0].rank, 1);
  assert.ok(
    ranked[0].trendScore > ranked[1].trendScore
  );
  assert.ok(ranked[0].viewsPerHour > 0);
  assert.ok(ranked[0].engagementRate > 0);
});

test("zero views does not divide by zero", () => {
  const [ranked] = calculateTrendRanking([
    video({ views: 0, likes: 0, comments: 0 }),
  ]);

  assert.equal(ranked.engagementRate, 0);
  assert.equal(ranked.commentRate, 0);
  assert.ok(Number.isFinite(ranked.trendScore));
});

test("clustering annotates every ranked video", () => {
  const ranked = calculateTrendRanking([
    video({ id: "a", title: "AI video tools guide" }),
    video({
      id: "b",
      title: "AI video tools review",
    }),
    video({
      id: "c",
      title: "Cooking pasta at home",
    }),
  ]);

  const clustered = calculateTopicClustering(ranked);

  assert.equal(clustered.length, 3);
  for (const item of clustered) {
    assert.ok(item.clusterId.length > 0);
    assert.ok(item.clusterSize >= 1);
    assert.ok(
      ["Low", "Medium", "High"].includes(
        item.saturation
      )
    );
  }
});
