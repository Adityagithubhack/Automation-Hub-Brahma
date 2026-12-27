import assert from "node:assert/strict";
import test from "node:test";

import { planLibraryItemOpen } from "../src/lib/video-explorer-open.ts";

const savedPlaylist = {
  type: "playlist",
  id: "PLsaved123",
  title: "Saved playlist",
};

test("opening a saved playlist yields its playlist page immediately, not home", () => {
  const plan = planLibraryItemOpen(savedPlaylist, null);

  assert.equal(plan.libraryView, "home");
  assert.equal(plan.shouldFetchPlaylist, true);
  // Non-null playlistPage is what suppresses the Video Explorer home
  // feed and renders the playlist the user clicked.
  assert.deepEqual(plan.playlistPage, {
    playlist: savedPlaylist,
    videos: [],
  });
});

test("reopening the same playlist keeps already-loaded videos while refreshing", () => {
  const videos = [{ id: "video-1" }];
  const plan = planLibraryItemOpen(savedPlaylist, {
    playlist: { id: "PLsaved123" },
    videos,
  });

  assert.deepEqual(plan.playlistPage?.videos, videos);
});

test("opening a different playlist does not leak the previous videos", () => {
  const plan = planLibraryItemOpen(savedPlaylist, {
    playlist: { id: "PLother" },
    videos: [{ id: "video-1" }],
  });

  assert.deepEqual(plan.playlistPage?.videos, []);
});

test("opening a saved video does not fetch a playlist or clear the current one", () => {
  const current = {
    playlist: { id: "PLsaved123" },
    videos: [{ id: "video-1" }],
  };
  const plan = planLibraryItemOpen(
    { type: "video", id: "video-1" },
    current
  );

  assert.equal(plan.shouldFetchPlaylist, false);
  assert.equal(plan.playlistPage, current);
});
