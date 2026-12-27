/**
 * Opening a saved/history library item.
 *
 * Regression guard: a saved playlist must open as a playlist page
 * immediately. The previous handler switched to the explorer "home"
 * view first and only set the playlist page after an async fetch, so
 * the home feed rendered (and stayed, if the fetch failed) instead of
 * the playlist the user clicked. Planning the open up front gives the
 * component an optimistic playlist page built from the saved item;
 * the fetch then only refreshes its videos.
 */

export type LibraryOpenItem = {
  type: string;
  id: string;
};

export type PlaylistPageLike<P, V> = {
  playlist: P;
  videos: V[];
};

export function planLibraryItemOpen<P extends LibraryOpenItem, V>(
  item: P,
  currentPlaylistPage: PlaylistPageLike<{ id: string }, V> | null
): {
  libraryView: "home";
  playlistPage: PlaylistPageLike<P, V> | PlaylistPageLike<{ id: string }, V> | null;
  shouldFetchPlaylist: boolean;
} {
  if (item.type === "playlist") {
    return {
      libraryView: "home",
      playlistPage: {
        playlist: item,
        videos:
          currentPlaylistPage?.playlist.id === item.id
            ? currentPlaylistPage.videos
            : [],
      },
      shouldFetchPlaylist: true,
    };
  }

  return {
    libraryView: "home",
    playlistPage: currentPlaylistPage,
    shouldFetchPlaylist: false,
  };
}
