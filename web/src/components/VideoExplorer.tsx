"use client";

import {
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { planLibraryItemOpen } from "@/lib/video-explorer-open";
import { clearSeen, filterUnseen, loadSeen, markSeen } from "@/lib/seen-feed";
import VideoExplorerHome from "./VideoExplorerHome";
import VideoExplorerLibrary from "./VideoExplorerLibrary";
import ShortsFeed from "./ShortsFeed";
import VoiceSearchButton from "./VoiceSearchButton";


/** Minimal YouTube IFrame Player API shapes (only what Brahma calls). */
type YouTubePlayer = {
  playVideo: () => void;
  pauseVideo?: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime?: () => number;
  getPlayerState?: () => number;
  isMuted?: () => boolean;
  mute?: () => void;
  unMute?: () => void;
  getVolume?: () => number;
  setVolume?: (volume: number) => void;
  getPlaybackRate?: () => number;
  setPlaybackRate?: (rate: number) => void;
  getAvailablePlaybackRates?: () => number[];
  getAvailableQualityLevels?: () => string[];
  getPlaybackQuality?: () => string;
  setPlaybackQuality?: (quality: string) => void;
  getOption?: (module: string, option: string) => unknown;
  setOption?: (module: string, option: string, value: unknown) => void;
  loadModule?: (module: string) => void;
  unloadModule?: (module: string) => void;
  destroy?: () => void;
};

type YouTubePlayerEvent = {
  target: YouTubePlayer;
  data: number;
};

type YouTubePlayerApi = {
  Player: new (
    element: HTMLElement,
    options: Record<string, unknown>
  ) => YouTubePlayer;
  PlayerState: {
    PLAYING: number;
    ENDED: number;
    [key: string]: number;
  };
};

type ExplorerVideo = {
  type: "video";
  id: string;
  title: string;
  description: string;
  channelTitle: string;
  channelId: string;
  channelThumbnail?: string;
  publishedAt: string | null;
  thumbnail: string;
  duration: string | null;
  views: number;
  likes: number;
  comments: number;
};

type ExplorerStudioProject = {
  id: string;
  source_video_id: string;
  source_video_title?: string | null;
  published_video_id?: string | null;
  render_result?: {
    publishedVideoId?: string;
  } | null;
};

type ExplorerChannel = {
  type: "channel";
  id: string;
  title: string;
  description: string;
  customUrl: string;
  thumbnail: string;
  banner: string;
  subscribers: number | null;
  videoCount: number;
  views: number;
  uploadsPlaylistId: string;
};

type ExplorerPlaylist = {
  type: "playlist";
  id: string;
  title: string;
  description: string;
  channelTitle: string;
  channelId: string;
  publishedAt: string | null;
  thumbnail: string;
  itemCount: number;
};

type ExplorerResult =
  | ExplorerVideo
  | ExplorerChannel
  | ExplorerPlaylist;

type ChannelPage = {
  channel: ExplorerChannel;
  videos: ExplorerVideo[];
  playlists: ExplorerPlaylist[];
};

type PlaylistPage = {
  playlist: ExplorerPlaylist;
  videos: ExplorerVideo[];
};

type ResultFilter =
  | "all"
  | "video"
  | "shorts"
  | "channel"
  | "playlist";

const SAVED_KEY =
  "brahma-video-explorer-saved";

const HISTORY_KEY =
  "brahma-video-explorer-history";

const SAVED_PLAYLISTS_KEY =
  "brahma-video-explorer-saved-playlists-v1";

const SAVED_NAMES_KEY =
  "brahma-video-explorer-custom-names-v1";

const PLAYLIST_ORDER_KEY =
  "brahma-playlist-video-order-v1";

const PLAYLIST_TITLES_KEY =
  "brahma-playlist-video-titles-v1";

const EXPLORER_STATE_KEY =
  "brahma-video-explorer-session-v1";

const PLAYBACK_PROGRESS_KEY =
  "brahma-video-playback-progress-v2";
const NOTES_KEY = "brahma-video-notes-v1";
const SEARCH_HISTORY_KEY = "brahma-explorer-search-history-v1";
const FAVOURITE_CHANNELS_KEY = "brahma-favourite-channels-v1";
const AUTOPLAY_NEXT_KEY = "brahma-explorer-autoplay-next-v1";
type VideoNote = { at: number; text: string; title?: string; channelTitle?: string; thumbnail?: string };
type FavouriteChannel = { id: string; title: string; thumbnail: string };
function formatTimestamp(total: number) {
  const t = Math.max(0, Math.floor(total));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h > 0 ? `${h}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}` : `${m}:${String(sec).padStart(2,"0")}`;
}

function readPlaybackProgress(
  videoId: string
) {
  try {
    const raw =
      window.localStorage.getItem(
        PLAYBACK_PROGRESS_KEY
      );

    const saved = raw
      ? JSON.parse(raw)
      : {};

    const seconds =
      Number(saved?.[videoId] ?? 0);

    return Number.isFinite(seconds) &&
      seconds > 0
      ? seconds
      : 0;
  } catch {
    return 0;
  }
}

function savePlaybackProgress(
  videoId: string,
  seconds: number
) {
  if (
    !Number.isFinite(seconds) ||
    seconds <= 0
  ) {
    return;
  }

  try {
    const raw =
      window.localStorage.getItem(
        PLAYBACK_PROGRESS_KEY
      );

    const saved = raw
      ? JSON.parse(raw)
      : {};

    saved[videoId] =
      Math.max(0, seconds);

    window.localStorage.setItem(
      PLAYBACK_PROGRESS_KEY,
      JSON.stringify(saved)
    );
  } catch {
    // Playback recovery is optional.
  }
}

function clearPlaybackProgress(
  videoId: string
) {
  try {
    const raw =
      window.localStorage.getItem(
        PLAYBACK_PROGRESS_KEY
      );

    if (!raw) {
      return;
    }

    const saved = JSON.parse(raw);

    delete saved[videoId];

    if (
      Object.keys(saved).length === 0
    ) {
      window.localStorage.removeItem(
        PLAYBACK_PROGRESS_KEY
      );
      return;
    }

    window.localStorage.setItem(
      PLAYBACK_PROGRESS_KEY,
      JSON.stringify(saved)
    );
  } catch {
    window.localStorage.removeItem(
      PLAYBACK_PROGRESS_KEY
    );
  }
}

function loadYouTubePlayerApi() {
  const playerWindow =
    window as typeof window & {
      YT?: YouTubePlayerApi;
    };

  if (playerWindow.YT?.Player) {
    return Promise.resolve(
      playerWindow.YT
    );
  }

  if (
    !document.querySelector(
      'script[data-brahma-youtube-player="true"]'
    )
  ) {
    const script =
      document.createElement("script");

    script.src =
      "https://www.youtube.com/iframe_api";

    script.async = true;

    script.dataset.brahmaYoutubePlayer =
      "true";

    document.head.appendChild(script);
  }

  return new Promise<YouTubePlayerApi>(
    (resolve, reject) => {
      let attempts = 0;

      const timer =
        window.setInterval(() => {
          attempts += 1;

          if (
            playerWindow.YT?.Player
          ) {
            window.clearInterval(timer);

            resolve(playerWindow.YT);
            return;
          }

          if (attempts >= 300) {
            window.clearInterval(timer);

            reject(
              new Error(
                "YouTube player could not be loaded."
              )
            );
          }
        }, 50);
    }
  );
}

function readStoredPlaylists(
  key: string
) {
  try {
    const raw =
      window.localStorage.getItem(
        key
      );

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);

    return Array.isArray(parsed)
      ? parsed.filter(
          (item) =>
            item &&
            item.type ===
              "playlist" &&
            typeof item.id ===
              "string"
        )
      : [];
  } catch {
    return [];
  }
}

function identifyYouTubeInput(
  rawValue: string
):
  | {
      type:
        | "video"
        | "channel"
        | "playlist";
      id: string;
    }
  | null {
  const input = rawValue.trim();

  if (/^[A-Za-z0-9_-]{11}$/.test(input)) {
    return {
      type: "video",
      id: input,
    };
  }

  try {
    const url = new URL(input);

    const playlistId =
      url.searchParams.get("list");

    if (playlistId) {
      return {
        type: "playlist",
        id: playlistId,
      };
    }

    if (
      url.hostname === "youtu.be" ||
      url.hostname.endsWith(".youtu.be")
    ) {
      const id =
        url.pathname
          .split("/")
          .filter(Boolean)[0];

      if (
        /^[A-Za-z0-9_-]{11}$/.test(
          id ?? ""
        )
      ) {
        return {
          type: "video",
          id,
        };
      }
    }

    const watchId =
      url.searchParams.get("v");

    if (
      watchId &&
      /^[A-Za-z0-9_-]{11}$/.test(
        watchId
      )
    ) {
      return {
        type: "video",
        id: watchId,
      };
    }

    const parts =
      url.pathname
        .split("/")
        .filter(Boolean);

    const channelIndex =
      parts.indexOf("channel");

    if (
      channelIndex >= 0 &&
      parts[channelIndex + 1]
    ) {
      return {
        type: "channel",
        id: parts[channelIndex + 1],
      };
    }

    const markerIndex =
      parts.findIndex((part) =>
        ["shorts", "embed", "live"].includes(
          part
        )
      );

    const pathId =
      markerIndex >= 0
        ? parts[markerIndex + 1]
        : null;

    if (
      /^[A-Za-z0-9_-]{11}$/.test(
        pathId ?? ""
      )
    ) {
      return {
        type: "video",
        id: pathId!,
      };
    }

    return null;
  } catch {
    return null;
  }
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function readStoredVideos(key: string) {
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(key) ??
        "[]"
    );

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === "string"
      )
      .map(
        (item) =>
          ({
            ...item,
            type: "video",
            channelId:
              item.channelId ?? "",
          }) as ExplorerVideo
      );
  } catch {
    return [];
  }
}

function uniqueVideos(
  videos: ExplorerVideo[],
  limit = 40
) {
  return videos
    .filter(
      (video, index, all) =>
        video.id &&
        all.findIndex(
          (candidate) =>
            candidate.id === video.id
        ) === index
    )
    .slice(0, limit);
}

function getDurationSeconds(
  duration: string | null
) {
  if (!duration) {
    return 0;
  }

  const match =
    /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(
      duration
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

function isShortVideo(
  result: ExplorerResult
) {
  return (
    result.type === "video" &&
    getDurationSeconds(
      result.duration
    ) > 0 &&
    getDurationSeconds(
      result.duration
    ) < 240
  );
}

function resultTypeLabel(
  result: ExplorerResult
) {
  if (result.type === "channel") {
    return "CHANNEL";
  }

  if (result.type === "playlist") {
    return "PLAYLIST";
  }

  if (isShortVideo(result)) {
    return "SHORTS";
  }

  return "VIDEO";
}

export default function VideoExplorer({
  active = true,
  onOpenPlayer,
}: {
  /** False when another Brahma tab is showing: the player then
   *  shrinks to a miniplayer instead of unmounting, so playback
   *  continues while moving around Brahma. */
  active?: boolean;
  onOpenPlayer?: () => void;
} = {}) {
  const [query, setQuery] =
    useState("");
  const [voiceMessage, setVoiceMessage] = useState("");

  const [results, setResults] =
    useState<ExplorerResult[]>([]);

  const [
    selectedVideo,
    setSelectedVideo,
  ] =
    useState<ExplorerVideo | null>(
      null
    );

  const [channelPage, setChannelPage] =
    useState<ChannelPage | null>(null);

  const [
    playlistPage,
    setPlaylistPage,
  ] =
    useState<PlaylistPage | null>(
      null
    );

  const [savedVideos, setSavedVideos] =
    useState<ExplorerVideo[]>([]);

  const [history, setHistory] =
    useState<ExplorerVideo[]>([]);

  const [
    savedPlaylists,
    setSavedPlaylists,
  ] =
    useState<ExplorerPlaylist[]>([]);

  const [playlistVideoOrder, setPlaylistVideoOrder] =
    useState<Record<string, string[]>>({});
  const [playlistVideoTitles, setPlaylistVideoTitles] =
    useState<Record<string, string>>({});
  const [editingPlaylistVideoId, setEditingPlaylistVideoId] =
    useState<string | null>(null);
  const [editingPlaylistTitle, setEditingPlaylistTitle] =
    useState("");
  const [draggingPlaylistVideoId, setDraggingPlaylistVideoId] =
    useState<string | null>(null);
  const [videoNotes, setVideoNotes] = useState<Record<string, VideoNote[]>>({});
  const [noteDraft, setNoteDraft] = useState("");
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [favouriteChannels, setFavouriteChannels] = useState<FavouriteChannel[]>([]);
  const [favouriteVideos, setFavouriteVideos] = useState<ExplorerVideo[]>([]);
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [playQueue, setPlayQueue] = useState<{ label: string; videos: ExplorerVideo[]; index: number } | null>(null);
  const [shortsFeed, setShortsFeed] = useState<{ videos: ExplorerVideo[]; index: number } | null>(null);
  const shortsPagingRef = useRef<{ query: string; scope: string; token: string | null; seen: Set<string>; variant: number }>({ query: "trending", scope: "trending", token: null, seen: new Set(), variant: 0 });
  const shortsCacheRef = useRef<Map<string, ExplorerVideo>>(new Map());
  const playQueueRef = useRef<typeof playQueue>(null);
  const autoplayNextRef = useRef(true);
  const playVideoRef = useRef<(video: ExplorerVideo, queue?: { label: string; videos: ExplorerVideo[]; index: number } | null) => void>(() => {});
  const relatedRef = useRef<(video: ExplorerVideo) => Promise<void>>(async () => {});
  const orderedPlaylistVideosRef = useRef<ExplorerVideo[]>([]);

  const [
    pendingSaveItem,
    setPendingSaveItem,
  ] = useState<
    | ExplorerVideo
    | ExplorerPlaylist
    | null
  >(null);

  const [
    saveNameMode,
    setSaveNameMode,
  ] = useState<
    "original" | "custom"
  >("original");

  const [
    customSaveName,
    setCustomSaveName,
  ] = useState("");

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [
    reconnectRequired,
    setReconnectRequired,
  ] = useState(false);

  const [
    neverConnected,
    setNeverConnected,
  ] = useState(false);

  const [copied, setCopied] =
    useState(false);

  const [
    copyActionsOpen,
    setCopyActionsOpen,
  ] = useState(false);

  const [
    explorerStudioProjects,
    setExplorerStudioProjects,
  ] = useState<ExplorerStudioProject[]>([]);

  const [
    explorerStudioCreatingId,
    setExplorerStudioCreatingId,
  ] = useState<string | null>(null);

  const [
    explorerStudioError,
    setExplorerStudioError,
  ] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadSourceStatuses() {
      try {
        const response = await fetch(
          "/api/youtube/ai-studio/projects?mode=source-status",
          {
            cache: "no-store",
          }
        );

        const data =
          await response.json();

        if (!response.ok) {
          throw new Error(
            data?.error ??
              "Could not load AI Studio status."
          );
        }

        if (!cancelled) {
          setExplorerStudioProjects(
            Array.isArray(data?.projects)
              ? data.projects
              : []
          );
        }
      } catch (error) {
        if (!cancelled) {
          console.warn(
            "Explorer AI Studio status unavailable:",
            error
          );
        }
      }
    }

    void loadSourceStatuses();

    return () => {
      cancelled = true;
    };
  }, []);

  const [
    resultFilter,
    setResultFilter,
  ] =
    useState<ResultFilter>("all");

  const [
    fullResultsView,
    setFullResultsView,
  ] =
    useState<ResultFilter | null>(
      null
    );

  const [
    previewResults,
    setPreviewResults,
  ] = useState<ExplorerResult[]>([]);

  const [
    previewNextPageToken,
    setPreviewNextPageToken,
  ] = useState<string | null>(null);

  const [
    nextPageToken,
    setNextPageToken,
  ] =
    useState<string | null>(null);

  const [
    lastSearchQuery,
    setLastSearchQuery,
  ] = useState("");

  const [
    loadingMore,
    setLoadingMore,
  ] = useState(false);

  const loadMoreSentinelRef =
    useRef<HTMLDivElement | null>(
      null
    );

  const loadingMoreRef =
    useRef(false);

  const [
    explorerStateHydrated,
    setExplorerStateHydrated,
  ] = useState(false);

  const [
    filtersOpen,
    setFiltersOpen,
  ] = useState(false);

  const [
    filterUploadDate,
    setFilterUploadDate,
  ] = useState<
    "any" |
    "hour" |
    "today" |
    "week" |
    "month" |
    "year"
  >("any");

  const [
    filterOrder,
    setFilterOrder,
  ] = useState<
    "relevance" |
    "date" |
    "viewCount" |
    "rating" |
    "title"
  >("relevance");

  const [
    filterDuration,
    setFilterDuration,
  ] = useState<
    "any" |
    "short" |
    "medium" |
    "long"
  >("any");

  const [
    filterEvent,
    setFilterEvent,
  ] = useState<
    "any" |
    "live" |
    "upcoming" |
    "completed"
  >("any");

  const [
    filterDefinition,
    setFilterDefinition,
  ] = useState<
    "any" |
    "high" |
    "standard"
  >("any");

  const [
    filterCaption,
    setFilterCaption,
  ] = useState<
    "any" |
    "closedCaption" |
    "none"
  >("any");

  const [
    filterLicense,
    setFilterLicense,
  ] = useState<
    "any" |
    "creativeCommon" |
    "youtube"
  >("any");

  const [
    filterDimension,
    setFilterDimension,
  ] = useState<
    "any" |
    "2d" |
    "3d"
  >("any");

  const [
    filterVideoType,
    setFilterVideoType,
  ] = useState<
    "any" |
    "movie" |
    "episode"
  >("any");

  const [
    filterEmbeddable,
    setFilterEmbeddable,
  ] = useState(false);

  const [
    filterSyndicated,
    setFilterSyndicated,
  ] = useState(false);

  const [
    filterPaidPromotion,
    setFilterPaidPromotion,
  ] = useState(false);

  const [
    filterSafeSearch,
    setFilterSafeSearch,
  ] = useState<
    "none" |
    "moderate" |
    "strict"
  >("moderate");

  const [
    filterRegion,
    setFilterRegion,
  ] = useState("IN");

  const [
    filterLanguage,
    setFilterLanguage,
  ] = useState("");

  const [
    activeFilterQuery,
    setActiveFilterQuery,
  ] = useState("");

  const [
    libraryView,
    setLibraryView,
  ] =
    useState<
      "home" | "saved" | "history" | "notes" | "channels"
    >("home");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    setSavedVideos(
      readStoredVideos(SAVED_KEY)
    );

    setHistory(
      readStoredVideos(HISTORY_KEY)
    );

    setSavedPlaylists(
      readStoredPlaylists(
        SAVED_PLAYLISTS_KEY
      )
    );

    try {
      const orderRaw = window.localStorage.getItem(PLAYLIST_ORDER_KEY);
      const orderParsed = orderRaw ? JSON.parse(orderRaw) : null;
      if (orderParsed && typeof orderParsed === "object" && !Array.isArray(orderParsed)) {
        setPlaylistVideoOrder(orderParsed);
      }
      const titlesRaw = window.localStorage.getItem(PLAYLIST_TITLES_KEY);
      const titlesParsed = titlesRaw ? JSON.parse(titlesRaw) : null;
      if (titlesParsed && typeof titlesParsed === "object" && !Array.isArray(titlesParsed)) {
        setPlaylistVideoTitles(titlesParsed);
      }
    } catch {
      // Custom playlist order/titles are optional.
    }
    try {
      const notes = JSON.parse(window.localStorage.getItem(NOTES_KEY) ?? "{}");
      if (notes && typeof notes === "object") setVideoNotes(notes);
      const searches = JSON.parse(window.localStorage.getItem(SEARCH_HISTORY_KEY) ?? "[]");
      if (Array.isArray(searches)) setSearchHistory(searches.filter((x) => typeof x === "string"));
      const favs = JSON.parse(window.localStorage.getItem(FAVOURITE_CHANNELS_KEY) ?? "[]");
      if (Array.isArray(favs)) setFavouriteChannels(favs.filter((x) => x && x.id && x.title));
      const auto = window.localStorage.getItem(AUTOPLAY_NEXT_KEY);
      if (auto !== null) { setAutoplayNext(auto === "1"); autoplayNextRef.current = auto === "1"; }
    } catch { /* optional */ }

    try {
      const raw =
        window.sessionStorage.getItem(
          EXPLORER_STATE_KEY
        );

      if (raw) {
        const saved = JSON.parse(raw);

        if (
          typeof saved.query ===
          "string"
        ) {
          setQuery(saved.query);
        }

        if (
          typeof saved.lastSearchQuery ===
          "string"
        ) {
          setLastSearchQuery(
            saved.lastSearchQuery
          );
        }

        if (
          Array.isArray(saved.results)
        ) {
          setResults(saved.results);
        }

        if (
          Array.isArray(
            saved.previewResults
          )
        ) {
          setPreviewResults(
            saved.previewResults
          );
        }

        setNextPageToken(
          typeof saved.nextPageToken ===
            "string"
            ? saved.nextPageToken
            : null
        );

        setPreviewNextPageToken(
          typeof saved.previewNextPageToken ===
            "string"
            ? saved.previewNextPageToken
            : null
        );

        const validFilters:
          ResultFilter[] = [
            "all",
            "video",
            "shorts",
            "channel",
            "playlist",
          ];

        if (
          validFilters.includes(
            saved.resultFilter
          )
        ) {
          setResultFilter(
            saved.resultFilter
          );
        }

        if (
          saved.fullResultsView ===
            null ||
          validFilters.includes(
            saved.fullResultsView
          )
        ) {
          setFullResultsView(
            saved.fullResultsView
          );
        }

        if (
          saved.selectedVideo &&
          saved.selectedVideo.type ===
            "video"
        ) {
          setSelectedVideo(
            saved.selectedVideo
          );
        }

        if (
          saved.channelPage &&
          saved.channelPage.channel
        ) {
          setChannelPage(
            saved.channelPage
          );
        }

        if (
          saved.playlistPage &&
          saved.playlistPage.playlist
        ) {
          setPlaylistPage(
            saved.playlistPage
          );
        }

        if (
          typeof saved.activeFilterQuery ===
          "string"
        ) {
          setActiveFilterQuery(
            saved.activeFilterQuery
          );
        }

        if (
          saved.libraryView ===
            "home" ||
          saved.libraryView ===
            "saved" ||
          saved.libraryView ===
            "history" ||
          saved.libraryView ===
            "notes" ||
          saved.libraryView ===
            "channels"
        ) {
          setLibraryView(
            saved.libraryView
          );
        }
      }
    } catch {
      window.sessionStorage.removeItem(
        EXPLORER_STATE_KEY
      );
    } finally {
      setExplorerStateHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!explorerStateHydrated) {
      return;
    }

    const state = {
      query,
      lastSearchQuery,
      results: results.slice(0, 300),
      previewResults:
        previewResults.slice(0, 24),
      nextPageToken,
      previewNextPageToken,
      resultFilter,
      fullResultsView,
      selectedVideo,
      channelPage,
      playlistPage,
      activeFilterQuery,
      libraryView,
    };

    window.sessionStorage.setItem(
      EXPLORER_STATE_KEY,
      JSON.stringify(state)
    );
  }, [
    query,
    lastSearchQuery,
    results,
    previewResults,
    nextPageToken,
    previewNextPageToken,
    resultFilter,
    fullResultsView,
    selectedVideo,
    channelPage,
    playlistPage,
    activeFilterQuery,
    libraryView,
    explorerStateHydrated,
  ]);

  const playerHostRef =
    useRef<HTMLDivElement | null>(
      null
    );

  // BRAHMA_PLAYER_TOOLS_V1
  const youtubePlayerRef =
    useRef<YouTubePlayer | null>(null);
  const playerViewportRef =
    useRef<HTMLDivElement | null>(null);
  const sleepTimerRef =
    useRef<number | null>(null);
  const playerLockPromptTimerRef =
    useRef<number | null>(null);
  const playerChromeTimerRef =
    useRef<number | null>(null);
  const playerLoopRef = useRef(false);
  const selectedVideoRef = useRef<ExplorerVideo | null>(null);
  useEffect(() => { selectedVideoRef.current = selectedVideo; }, [selectedVideo]);
  // Latest videos from favourite channels (newest first).
  useEffect(() => {
    if (favouriteChannels.length === 0) { setFavouriteVideos([]); return; }
    let cancelled = false;
    void (async () => {
      const all: ExplorerVideo[] = [];
      for (const channel of favouriteChannels.slice(0, 8)) {
        try {
          const response = await fetch(`/api/youtube/explorer?channelId=${encodeURIComponent(channel.id)}`, { cache: "no-store" });
          const data = await response.json();
          if (response.ok && Array.isArray(data.videos)) all.push(...data.videos.slice(0, 4));
        } catch { /* favourite feed is optional */ }
      }
      all.sort((a, b) => String(b.publishedAt ?? "").localeCompare(String(a.publishedAt ?? "")));
      if (!cancelled) setFavouriteVideos(all.slice(0, 12));
    })();
    return () => { cancelled = true; };
  }, [favouriteChannels]);

  const [playerIsPlaying, setPlayerIsPlaying] =
    useState(false);

  // Media Session: lock-screen / notification title + play-pause
  // where the browser supports it. Honest limit: iOS Safari pauses
  // embedded YouTube playback when the tab/app goes to background;
  // no web API can override that. Inside Brahma, the miniplayer
  // keeps playback going across tabs.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    if (!selectedVideo) {
      session.metadata = null;
      session.playbackState = "none";
      return;
    }
    try {
      session.metadata = new MediaMetadata({
        title: selectedVideo.title,
        artist: selectedVideo.channelTitle,
        album: "Brahma Video Explorer",
        artwork: selectedVideo.thumbnail
          ? [{ src: selectedVideo.thumbnail, sizes: "480x360", type: "image/jpeg" }]
          : [],
      });
      session.playbackState = playerIsPlaying ? "playing" : "paused";
      session.setActionHandler("play", () => youtubePlayerRef.current?.playVideo());
      session.setActionHandler("pause", () => youtubePlayerRef.current?.pauseVideo?.());
      session.setActionHandler("seekbackward", (details) => {
        const player = youtubePlayerRef.current;
        const now = Number(player?.getCurrentTime?.() ?? 0);
        player?.seekTo(Math.max(0, now - (details.seekOffset || 10)), true);
      });
      session.setActionHandler("seekforward", (details) => {
        const player = youtubePlayerRef.current;
        const now = Number(player?.getCurrentTime?.() ?? 0);
        player?.seekTo(now + (details.seekOffset || 10), true);
      });
      session.setActionHandler("stop", () => youtubePlayerRef.current?.pauseVideo?.());
    } catch { /* Media Session unsupported in this browser */ }
    return () => {
      try {
        session.setActionHandler("play", null);
        session.setActionHandler("pause", null);
        session.setActionHandler("seekbackward", null);
        session.setActionHandler("seekforward", null);
        session.setActionHandler("stop", null);
      } catch { /* ignore */ }
    };
  }, [selectedVideo, playerIsPlaying]);
  const [playerMuted, setPlayerMuted] =
    useState(false);
  // The user's own mute choice. Browsers (especially iOS Safari)
  // force autoplay to start muted; that forced mute must not stick
  // when the user never asked for it, so onReady/onPlaying unmute
  // unless this ref says the user muted deliberately.
  const playerMutedByUserRef = useRef(false);
  const [playerVolume, setPlayerVolume] =
    useState(100);
  // iOS ignores YouTube iframe setVolume; device buttons own volume there.
  const [isIOSDevice, setIsIOSDevice] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    setIsIOSDevice(
      /iPhone|iPad|iPod/.test(ua) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    );
  }, []);
  const [playerRate, setPlayerRate] =
    useState(1);
  const [playerLoop, setPlayerLoop] =
    useState(false);
  // BRAHMA_PLAYER_LOCK_V1
  // BRAHMA_PLAYER_LOCK_POLISH_V1
  const [playerControlsLocked, setPlayerControlsLocked] =
    useState(false);
  const [playerLockPromptVisible, setPlayerLockPromptVisible] =
    useState(false);
  const [playerTheater, setPlayerTheater] =
    useState(false);
  const [playerPseudoFullscreen, setPlayerPseudoFullscreen] =
    useState(false);
  const [playerNativeFullscreen, setPlayerNativeFullscreen] =
    useState(false);
  const [miniPos, setMiniPos] = useState<{x:number;y:number;w:number}|null>(null);
  const miniDragRef = useRef<{id:number;sx:number;sy:number;x:number;y:number;w:number;moved:boolean}|null>(null);
  const miniPinchRef = useRef<{d:number;w:number}|null>(null);
  const miniPointersRef = useRef(new Map<number,{x:number;y:number}>());
  const miniSectionRef = useRef<HTMLElement|null>(null);
  const [miniBarVisible, setMiniBarVisible] = useState(true);
  const miniBarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showMiniBar = () => {
    setMiniBarVisible(true);
    if (miniBarTimerRef.current) clearTimeout(miniBarTimerRef.current);
    miniBarTimerRef.current = setTimeout(() => setMiniBarVisible(false), 1000);
  };
  useEffect(() => {
    if (!active) showMiniBar();
    return () => { if (miniBarTimerRef.current) clearTimeout(miniBarTimerRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  const clampMini = (x:number,y:number,w:number) => {
    const cw = Math.max(180, Math.min(w, window.innerWidth - 16, 560));
    const h = cw * 9 / 16 + 16 + 54;
    return { w: cw, x: Math.max(8, Math.min(x, window.innerWidth - cw - 8)), y: Math.max(8, Math.min(y, window.innerHeight - h - 8)) };
  };
  // Drag the miniplayer by holding the video/frame itself — no move
  // or resize buttons. A tap (no drag) on the video toggles playback;
  // two fingers pinch to resize.
  const miniPointerDown = (e: React.PointerEvent) => {
    showMiniBar();
    miniPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const el = miniSectionRef.current; if (!el) return;
    if (miniPointersRef.current.size === 2) {
      miniDragRef.current = null;
      const pts = [...miniPointersRef.current.values()];
      miniPinchRef.current = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), w: el.getBoundingClientRect().width };
      return;
    }
    if ((e.target as HTMLElement).closest("button")) return;
    const r = el.getBoundingClientRect();
    miniDragRef.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: r.left, y: r.top, w: r.width, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const miniPointerMove = (e: React.PointerEvent) => {
    if (!miniPointersRef.current.has(e.pointerId)) return;
    miniPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const el = miniSectionRef.current; if (!el) return;
    if (miniPointersRef.current.size === 2 && miniPinchRef.current) {
      const pts = [...miniPointersRef.current.values()];
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const r = el.getBoundingClientRect();
      setMiniPos(clampMini(r.left, r.top, miniPinchRef.current.w * d / Math.max(1, miniPinchRef.current.d)));
      return;
    }
    const drag = miniDragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
    drag.moved = true;
    setMiniPos(clampMini(drag.x + e.clientX - drag.sx, drag.y + e.clientY - drag.sy, drag.w));
  };
  const miniPointerEnd = (e: React.PointerEvent) => {
    const wasPinch = miniPointersRef.current.size >= 2;
    miniPointersRef.current.delete(e.pointerId);
    if (miniPointersRef.current.size < 2) miniPinchRef.current = null;
    const drag = miniDragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    miniDragRef.current = null;
    if (wasPinch) return;
    if (!drag.moved) { toggleExplorerPlayback(); return; }
    setMiniPos((cur) => {
      if (!cur) return cur;
      const h = cur.w * 9 / 16 + 16 + 54;
      const left = 12, right = window.innerWidth - cur.w - 12;
      const top = 12, bottom = window.innerHeight - h - 96;
      return { ...cur, x: Math.abs(cur.x - left) < Math.abs(cur.x - right) ? left : right,
        y: Math.abs(cur.y - top) < 90 ? top : Math.abs(cur.y - bottom) < 90 ? Math.max(8, bottom) : cur.y };
    });
  };
  useEffect(() => {
    const onChange = () => {
      const active = Boolean(document.fullscreenElement);
      setPlayerNativeFullscreen(active);
      if (!active) {
        try { screen.orientation?.unlock?.(); } catch { /* not supported */ }
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  useEffect(() => {
    document.body.classList.toggle("vePseudoActive", playerPseudoFullscreen);
    // A transformed/animated ancestor makes position:fixed anchor to
    // that panel instead of the viewport (page stayed visible behind
    // the player). Neutralise transforms on every ancestor while
    // pseudo-fullscreen is active so fixed truly covers the screen.
    const ancestors: HTMLElement[] = [];
    if (playerPseudoFullscreen) {
      let node = playerViewportRef.current?.parentElement ?? null;
      while (node && node !== document.body) {
        node.classList.add("veFsAncestor");
        ancestors.push(node);
        node = node.parentElement;
      }
      window.scrollTo(0, 0);
    }
    return () => {
      document.body.classList.remove("vePseudoActive");
      ancestors.forEach((node) => node.classList.remove("veFsAncestor"));
    };
  }, [playerPseudoFullscreen]);
  const [playerToolsOpen, setPlayerToolsOpen] =
    useState(false);
  // Fullscreen/theater chrome (Settings, Lock, Exit, Close) shows
  // for 1s, then fades; tapping the video brings it back for 1s.
  const [playerChromeVisible, setPlayerChromeVisible] =
    useState(true);
  const playerImmersive =
    playerPseudoFullscreen || playerNativeFullscreen || playerTheater;
  useEffect(() => {
    if (playerChromeTimerRef.current !== null) {
      window.clearTimeout(playerChromeTimerRef.current);
      playerChromeTimerRef.current = null;
    }
    if (!playerImmersive || playerToolsOpen || playerControlsLocked) {
      setPlayerChromeVisible(true);
      return;
    }
    setPlayerChromeVisible(true);
    playerChromeTimerRef.current = window.setTimeout(() => {
      setPlayerChromeVisible(false);
      playerChromeTimerRef.current = null;
    }, 1000);
    return () => {
      if (playerChromeTimerRef.current !== null) {
        window.clearTimeout(playerChromeTimerRef.current);
        playerChromeTimerRef.current = null;
      }
    };
  }, [playerImmersive, playerToolsOpen, playerControlsLocked]);
  const [playerSleepMinutes, setPlayerSleepMinutes] =
    useState(0);
  const [availablePlaybackRates, setAvailablePlaybackRates] =
    useState<number[]>([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
  const [playerQuality, setPlayerQuality] = useState("auto");
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);

  const discardPlaybackRef =
    useRef<string | null>(null);

  useEffect(() => {
    if (
      !selectedVideo ||
      !playerHostRef.current
    ) {
      return;
    }

    const videoId =
      selectedVideo.id;

    if (sleepTimerRef.current !== null) {
      window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    setPlayerSleepMinutes(0);
    setPlayerQuality("auto");
    setAvailableQualities([]);
    setPlayerToolsOpen(false);
    playerMutedByUserRef.current = false;
    setPlayerMuted(false);
    setPlayerControlsLocked(false);
    setPlayerLockPromptVisible(false);

    if (playerLockPromptTimerRef.current !== null) {
      window.clearTimeout(playerLockPromptTimerRef.current);
      playerLockPromptTimerRef.current = null;
    }

    let cancelled = false;
    let player: YouTubePlayer | null = null;
    let playerMount: HTMLDivElement | null = null;
    let progressTimer:
      number | null = null;

    const saveCurrentPosition = () => {
      if (
        !player ||
        discardPlaybackRef.current ===
          videoId
      ) {
        return;
      }

      try {
        const seconds =
          Number(
            player.getCurrentTime?.()
          );

        savePlaybackProgress(
          videoId,
          seconds
        );
      } catch {
        // Player may already be destroyed.
      }
    };

    void loadYouTubePlayerApi()
      .then((YT) => {
        if (
          cancelled ||
          !playerHostRef.current
        ) {
          return;
        }

        const hostElement = playerHostRef.current;
        if (!hostElement) return;

        playerMount = document.createElement("div");
        playerMount.style.width = "100%";
        playerMount.style.height = "100%";
        hostElement.replaceChildren(playerMount);

        player = new YT.Player(
          playerMount,
          {
            width: "100%",
            height: "100%",
            videoId,
            host:
              "https://www.youtube-nocookie.com",
            playerVars: {
              autoplay: 1,
              mute: 0,
              rel: 0,
              playsinline: 1,
            },
            events: {
              onReady: (event: YouTubePlayerEvent) => {
                youtubePlayerRef.current = event.target;
                // Undo any browser-forced autoplay mute: a fresh
                // video starts with sound unless the user muted it.
                if (!playerMutedByUserRef.current) {
                  try {
                    event.target.unMute?.();
                    if (Number(event.target.getVolume?.() ?? 100) <= 0) {
                      event.target.setVolume?.(100);
                      setPlayerVolume(100);
                    }
                  } catch { /* player transitioning */ }
                }
                setPlayerMuted(Boolean(event.target.isMuted?.()));
                setPlayerVolume(Number(event.target.getVolume?.() ?? 100));
                setPlayerRate(Number(event.target.getPlaybackRate?.() ?? 1));

                const rates = event.target.getAvailablePlaybackRates?.();
                if (Array.isArray(rates) && rates.length > 0) {
                  setAvailablePlaybackRates(
                    rates.filter((rate: unknown) =>
                      typeof rate === "number"
                    )
                  );
                }

                refreshPlayerOptions(event.target);
                const savedSeconds =
                  readPlaybackProgress(
                    videoId
                  );

                if (savedSeconds > 1) {
                  event.target.seekTo(
                    savedSeconds,
                    true
                  );
                }

                event.target.playVideo();

                progressTimer =
                  window.setInterval(
                    saveCurrentPosition,
                    1500
                  );
              },

              onStateChange: (
                event: YouTubePlayerEvent
              ) => {
                setPlayerIsPlaying(
                  event.data === YT.PlayerState.PLAYING
                );
                if (event.data === YT.PlayerState.PLAYING) {
                  // Some browsers apply the forced mute only once
                  // playback actually starts; clear it here too.
                  if (!playerMutedByUserRef.current && event.target.isMuted?.()) {
                    try {
                      event.target.unMute?.();
                      if (Number(event.target.getVolume?.() ?? 100) <= 0) {
                        event.target.setVolume?.(100);
                      }
                      setPlayerMuted(false);
                    } catch { /* player transitioning */ }
                  }
                  refreshPlayerOptions(event.target);
                }

                if (
                  event.data ===
                  YT.PlayerState.ENDED
                ) {
                  clearPlaybackProgress(videoId);

                  if (playerLoopRef.current) {
                    event.target.seekTo(0, true);
                    event.target.playVideo();
                  } else if (playQueueRef.current && playQueueRef.current.index + 1 < playQueueRef.current.videos.length) {
                    const q = playQueueRef.current;
                    const nextIndex = q.index + 1;
                    playVideoRef.current(q.videos[nextIndex], { ...q, index: nextIndex });
                  } else if (autoplayNextRef.current) {
                    void relatedRef.current(selectedVideoRef.current as ExplorerVideo);
                  }
                }
              },
              onPlaybackRateChange: (event: YouTubePlayerEvent) => {
                setPlayerRate(Number(event.data ?? 1));
              },
              onPlaybackQualityChange: () => {
                refreshPlayerOptions(youtubePlayerRef.current);
              },
              onApiChange: () => {
                refreshPlayerOptions(youtubePlayerRef.current);
              },
            },
          }
        );
      })
      .catch((error) => {
        console.error(
          "YouTube player setup failed:",
          error
        );
      });

    window.addEventListener(
      "pagehide",
      saveCurrentPosition
    );

    // If the browser still forced a mute at autoplay, the first
    // tap anywhere (a real user gesture) clears it.
    const unmuteOnGesture = () => {
      const target = youtubePlayerRef.current;
      if (!target || playerMutedByUserRef.current) return;
      try {
        if (target.isMuted?.()) {
          target.unMute?.();
          setPlayerMuted(false);
        }
      } catch { /* player transitioning */ }
    };
    window.addEventListener("pointerdown", unmuteOnGesture);

    return () => {
      cancelled = true;
      youtubePlayerRef.current = null;

      if (sleepTimerRef.current !== null) {
        window.clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = null;
      }

      if (playerLockPromptTimerRef.current !== null) {
        window.clearTimeout(playerLockPromptTimerRef.current);
        playerLockPromptTimerRef.current = null;
      }

      window.removeEventListener(
        "pagehide",
        saveCurrentPosition
      );
      window.removeEventListener("pointerdown", unmuteOnGesture);

      if (progressTimer !== null) {
        window.clearInterval(
          progressTimer
        );
      }

      if (
        discardPlaybackRef.current ===
        videoId
      ) {
        clearPlaybackProgress(videoId);
        discardPlaybackRef.current =
          null;
      } else {
        saveCurrentPosition();
      }

      try {
        player?.destroy?.();
      } catch {
        // Player was already removed.
      } finally {
        playerMount?.remove();
        playerMount = null;
      }
    };
  }, [selectedVideo]);

  const selectedIsSaved =
    useMemo(
      () =>
        Boolean(
          selectedVideo &&
            savedVideos.some(
              (video) =>
                video.id ===
                selectedVideo.id
            )
        ),
      [savedVideos, selectedVideo]
    );

  const selectedPlaylistIsSaved =
    useMemo(
      () =>
        Boolean(
          playlistPage &&
            savedPlaylists.some(
              (playlist) =>
                playlist.id ===
                playlistPage.playlist.id
            )
        ),
      [
        playlistPage,
        savedPlaylists,
      ]
    );

  const filteredResults =
    useMemo(
      () => {
        if (resultFilter === "all") {
          return results;
        }

        if (
          resultFilter === "shorts"
        ) {
          return results.filter(
            isShortVideo
          );
        }

        if (
          resultFilter === "video"
        ) {
          return results.filter(
            (result) =>
              result.type === "video" &&
              !isShortVideo(result)
          );
        }

        if (
          resultFilter === "channel"
        ) {
          return results.filter(
            (result) =>
              result.type === "channel"
          );
        }

        if (
          resultFilter === "playlist"
        ) {
          return results.filter(
            (result) =>
              result.type === "playlist"
          );
        }

        return results;
      },
      [resultFilter, results]
    );



  function persistSaved(
    videos: ExplorerVideo[]
  ) {
    const next =
      uniqueVideos(videos);

    setSavedVideos(next);

    window.localStorage.setItem(
      SAVED_KEY,
      JSON.stringify(next)
    );
  }

  function persistSavedPlaylists(
    playlists: ExplorerPlaylist[]
  ) {
    const seen =
      new Set<string>();

    const next =
      playlists.filter(
        (playlist) => {
          if (
            !playlist.id ||
            seen.has(playlist.id)
          ) {
            return false;
          }

          seen.add(playlist.id);
          return true;
        }
      );

    setSavedPlaylists(next);

    window.localStorage.setItem(
      SAVED_PLAYLISTS_KEY,
      JSON.stringify(next)
    );
  }

  function openSaveDialog(
    item:
      | ExplorerVideo
      | ExplorerPlaylist
  ) {
    setPendingSaveItem(item);
    setSaveNameMode("original");
    setCustomSaveName(
      item.title
    );
  }

  function closeSaveDialog() {
    setPendingSaveItem(null);
    setSaveNameMode("original");
    setCustomSaveName("");
  }

  function persistSavedName(
    item:
      | ExplorerVideo
      | ExplorerPlaylist,
    customName: string
  ) {
    try {
      const raw =
        window.localStorage.getItem(
          SAVED_NAMES_KEY
        );

      const current =
        raw
          ? JSON.parse(raw)
          : {};

      const names =
        current &&
        typeof current ===
          "object" &&
        !Array.isArray(current)
          ? current
          : {};

      const key =
        item.type +
        ":" +
        item.id;

      const nextName =
        customName
          .trim()
          .slice(0, 80);

      if (
        nextName &&
        nextName !== item.title
      ) {
        names[key] = nextName;
      } else {
        delete names[key];
      }

      window.localStorage.setItem(
        SAVED_NAMES_KEY,
        JSON.stringify(names)
      );
    } catch {
      // Saving the item still succeeds.
    }
  }

  function confirmSaveItem() {
    if (!pendingSaveItem) {
      return;
    }

    const chosenName =
      saveNameMode === "custom"
        ? customSaveName.trim()
        : "";

    if (
      saveNameMode === "custom" &&
      !chosenName
    ) {
      return;
    }

    if (
      pendingSaveItem.type ===
      "playlist"
    ) {
      persistSavedPlaylists([
        pendingSaveItem,
        ...savedPlaylists,
      ]);
    } else {
      persistSaved([
        pendingSaveItem,
        ...savedVideos,
      ]);
    }

    persistSavedName(
      pendingSaveItem,
      chosenName
    );

    closeSaveDialog();
  }

  function togglePlaylistSaved() {
    if (!playlistPage) {
      return;
    }

    if (selectedPlaylistIsSaved) {
      setLibraryView("saved");
      return;
    }

    openSaveDialog(
      playlistPage.playlist
    );
  }

  function toggleExplorerPlayback() {
    const player = youtubePlayerRef.current;
    if (!player) return;

    try {
      if (Number(player.getPlayerState?.()) === 1) {
        player.pauseVideo?.();
      } else {
        if (!playerMutedByUserRef.current && player.isMuted?.()) {
          player.unMute?.();
          setPlayerMuted(false);
        }
        player.playVideo?.();
      }
    } catch {
      // The embedded player may be transitioning.
    }
  }

  function toggleExplorerMute() {
    const player = youtubePlayerRef.current;
    if (!player) return;

    try {
      if (player.isMuted?.()) {
        player.unMute?.();
        if (playerVolume <= 0) {
          player.setVolume?.(50);
          setPlayerVolume(50);
        }
        playerMutedByUserRef.current = false;
        setPlayerMuted(false);
      } else {
        player.mute?.();
        playerMutedByUserRef.current = true;
        setPlayerMuted(true);
      }
    } catch {
      // The embedded player may be transitioning.
    }
  }

  function updateExplorerVolume(volume: number) {
    const safeVolume = Math.max(0, Math.min(100, volume));
    setPlayerVolume(safeVolume);

    try {
      youtubePlayerRef.current?.setVolume?.(safeVolume);
      if (safeVolume > 0) {
        youtubePlayerRef.current?.unMute?.();
        playerMutedByUserRef.current = false;
        setPlayerMuted(false);
      } else {
        playerMutedByUserRef.current = true;
        setPlayerMuted(true);
      }
    } catch {
      // The embedded player may be transitioning.
    }
  }

  function updateExplorerPlaybackRate(rate: number) {
    try {
      youtubePlayerRef.current?.setPlaybackRate?.(rate);
      setPlayerRate(rate);
      // Read back the rate YouTube actually applied (it rounds
      // unsupported rates down, max 2x) so the highlighted button
      // always shows the real speed, never a faked one.
      window.setTimeout(() => {
        try {
          const actual = Number(youtubePlayerRef.current?.getPlaybackRate?.());
          if (Number.isFinite(actual) && actual > 0) setPlayerRate(actual);
        } catch { /* player transitioning */ }
      }, 400);
    } catch {
      // Unsupported rates are ignored by YouTube.
    }
  }

  function refreshPlayerOptions(player?: YouTubePlayer | null) {
    const target = player ?? youtubePlayerRef.current;
    if (!target) return;
    try {
      const levels = target.getAvailableQualityLevels?.();
      if (Array.isArray(levels)) {
        setAvailableQualities(levels.filter((q) => typeof q === "string" && q !== "auto"));
      }
    } catch { /* module not loaded yet */ }
  }

  function updateExplorerQuality(quality: string) {
    setPlayerQuality(quality);
    try {
      // YouTube may keep Auto when the network cannot sustain a level.
      youtubePlayerRef.current?.setPlaybackQuality?.(quality);
    } catch { /* ignored by player */ }
  }

  function toggleExplorerLoop() {
    setPlayerLoop((current) => {
      const next = !current;
      playerLoopRef.current = next;
      return next;
    });
  }

  function showExplorerUnlockPrompt() {
    if (playerLockPromptTimerRef.current !== null) {
      window.clearTimeout(playerLockPromptTimerRef.current);
    }

    setPlayerLockPromptVisible(true);
    playerLockPromptTimerRef.current = window.setTimeout(() => {
      setPlayerLockPromptVisible(false);
      playerLockPromptTimerRef.current = null;
    }, 1000);
  }

  function showPlayerChrome() {
    if (playerChromeTimerRef.current !== null) {
      window.clearTimeout(playerChromeTimerRef.current);
    }
    setPlayerChromeVisible(true);
    playerChromeTimerRef.current = window.setTimeout(() => {
      setPlayerChromeVisible(false);
      playerChromeTimerRef.current = null;
    }, 1000);
  }

  function lockExplorerControls() {
    setPlayerToolsOpen(false);
    setPlayerControlsLocked(true);
    showExplorerUnlockPrompt();
  }

  function unlockExplorerControls() {
    if (playerLockPromptTimerRef.current !== null) {
      window.clearTimeout(playerLockPromptTimerRef.current);
      playerLockPromptTimerRef.current = null;
    }

    setPlayerLockPromptVisible(false);
    setPlayerControlsLocked(false);
  }

  function updateExplorerSleepTimer(minutes: number) {
    if (sleepTimerRef.current !== null) {
      window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }

    setPlayerSleepMinutes(minutes);

    if (minutes <= 0) return;

    sleepTimerRef.current = window.setTimeout(() => {
      try {
        youtubePlayerRef.current?.pauseVideo?.();
      } finally {
        sleepTimerRef.current = null;
        setPlayerSleepMinutes(0);
      }
    }, minutes * 60_000);
  }


  async function openExplorerFullscreen() {
    const viewport = playerViewportRef.current;
    if (!viewport) return;

    if (playerPseudoFullscreen) {
      setPlayerPseudoFullscreen(false);
      return;
    }

    // Normal videos go landscape, Shorts stay portrait.
    const short = selectedVideo ? isShortVideo(selectedVideo) : false;
    const lockOrientation = async () => {
      try {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (value: string) => Promise<void>;
        };
        await orientation?.lock?.(short ? "portrait" : "landscape");
      } catch { /* iOS Safari has no orientation lock; pseudo mode rotates */ }
    };

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      const section = viewport.closest(".vePlayerSection") as HTMLElement | null;
      const target = (section ?? viewport) as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (target.requestFullscreen) {
        await target.requestFullscreen();
        await lockOrientation();
      } else if (target.webkitRequestFullscreen) {
        await target.webkitRequestFullscreen();
        await lockOrientation();
      } else {
        // iPhone Safari: no element fullscreen. Pseudo-fullscreen
        // covers the whole viewport; CSS rotates normal videos to
        // landscape and fills portrait for Shorts.
        setPlayerPseudoFullscreen(true);
      }
    } catch {
      setPlayerPseudoFullscreen(true);
    }
  }

  async function exitExplorerFullscreen() {
    setPlayerPseudoFullscreen(false);
    try { screen.orientation?.unlock?.(); } catch { /* ignore */ }
    if (document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch { /* ignore */ }
    }
  }

  // Opening Shorts must silence the main player: a music video left
  // playing behind the feed meant two audios at once.
  useEffect(() => {
    if (shortsFeed) {
      try { youtubePlayerRef.current?.pauseVideo?.(); } catch { /* player transitioning */ }
    }
  }, [shortsFeed]);

  function openShortsFeed(videos: ExplorerVideo[], index: number) {
    const shorts = videos.filter((v) => isShortVideo(v));
    const all = shorts.length > 0 ? shorts : videos;
    if (all.length === 0) return;
    const clicked = all.find((v) => v.id === videos[index]?.id) ?? all[0];
    let savedPrompt = "";
    try { savedPrompt = window.localStorage.getItem("brahma-shorts-feed-prompt-v1") ?? ""; } catch { /* optional */ }
    const scope = savedPrompt || "trending";
    // The Short the user tapped always opens; the rest skip ones
    // already shown in this feed on earlier visits.
    const rest = filterUnseen("shorts", all.filter((v) => v.id !== clicked.id), undefined, scope);
    const list = [clicked, ...rest];
    shortsPagingRef.current = { query: scope, scope, token: null, seen: new Set([...loadSeen("shorts", scope), ...list.map((v) => v.id)]), variant: 0 };
    list.forEach((v) => shortsCacheRef.current.set(v.id, v));
    markSeen("shorts", list.map((v) => v.id), scope);
    setShortsFeed({ videos: list, index: 0 });
  }

  async function fetchShortsPage(raw: string, token: string | null): Promise<{ videos: ExplorerVideo[]; next: string | null }> {
    const params = new URLSearchParams({ q: `${raw} #shorts`, resultType: "video", videoDuration: "short" });
    if (token) params.set("pageToken", token);
    const data = await loadEndpoint(`/api/youtube/explorer?${params.toString()}`);
    const found = Array.isArray(data.results) ? (data.results as ExplorerResult[]) : [];
    return {
      videos: found.filter((r): r is ExplorerVideo => r.type === "video" && isShortVideo(r)),
      next: typeof data.nextPageToken === "string" ? data.nextPageToken : null,
    };
  }

  // Query variations for a custom feed, so fresh Shorts keep coming
  // in the same type instead of repeating the same first page.
  function shortsQueryVariant(scope: string, variant: number): string {
    if (scope === "trending") {
      const topics = ["trending", "funny", "music", "cricket", "movies", "comedy", "dance", "food", "travel", "gaming", "viral", "new"];
      return topics[variant % topics.length];
    }
    const suffixes = ["", "viral", "new", "best", "latest", "funny", "popular", "2026"];
    const suffix = suffixes[variant % suffixes.length];
    return suffix ? `${scope} ${suffix}` : scope;
  }


  // Shorts already on this device (watched, saved, in results, or
  // cached from an earlier visit). When YouTube's daily search limit
  // is reached, Shorts search/feed quietly repeats these instead of
  // showing "no details found" / an error.
  function cachedShorts(scope: string): ExplorerVideo[] {
    const pool = new Map<string, ExplorerVideo>();
    const add = (v: ExplorerVideo) => { if (isShortVideo(v)) pool.set(v.id, v); };
    shortsCacheRef.current.forEach(add);
    savedVideos.forEach(add);
    history.forEach(add);
    results.forEach((r) => { if (r.type === "video") add(r); });
    try {
      const stored = JSON.parse(window.localStorage.getItem("brahma-shorts-cache-v1") ?? "[]") as ExplorerVideo[];
      if (Array.isArray(stored)) stored.forEach(add);
    } catch { /* optional */ }
    const all = [...pool.values()];
    const words = scope.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && w !== "shorts" && w !== "trending");
    if (words.length === 0) return all;
    const scored = all.map((v) => {
      const text = `${v.title} ${v.channelTitle ?? ""}`.toLowerCase();
      return { v, score: words.filter((w) => text.includes(w)).length };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    // Matching Shorts first; if none match, repeat known Shorts so
    // search always opens a working feed, never an empty error.
    return scored.length > 0 ? scored.map((x) => x.v) : all;
  }

  function rememberShorts(list: ExplorerVideo[]) {
    list.forEach((v) => shortsCacheRef.current.set(v.id, v));
    try {
      const merged = new Map<string, ExplorerVideo>();
      const stored = JSON.parse(window.localStorage.getItem("brahma-shorts-cache-v1") ?? "[]") as ExplorerVideo[];
      if (Array.isArray(stored)) stored.forEach((v) => merged.set(v.id, v));
      shortsCacheRef.current.forEach((v) => merged.set(v.id, v));
      window.localStorage.setItem("brahma-shorts-cache-v1", JSON.stringify([...merged.values()].slice(-120)));
    } catch { /* optional */ }
  }

  async function searchShortsFeed(raw: string): Promise<ExplorerVideo[]> {
    const scope = raw.trim() || "trending";
    // Collect only Shorts never shown in this feed before, walking
    // further pages / query variations until enough fresh ones exist.
    let fresh: ExplorerVideo[] = [];
    let token: string | null = null;
    let variant = 0;
    // Open the feed as soon as a handful of fresh Shorts exist.
    // Waiting for a full page meant up to 8 sequential API calls
    // before anything played - the slow start on a new/custom
    // feed. loadMoreShorts keeps filling the feed in the
    // background while the first Short is already playing.
    try {
    for (let attempt = 0; attempt < 8 && fresh.length < 5; attempt += 1) {
      const page = await fetchShortsPage(shortsQueryVariant(scope, variant), token);
      token = page.next;
      const unseen = filterUnseen("shorts", page.videos, new Set(fresh.map((v) => v.id)), scope);
      fresh = [...fresh, ...unseen];
      if (!token) { variant += 1; }
    }
    if (fresh.length === 0) {
      // This feed is truly exhausted: only now may Shorts repeat.
      clearSeen("shorts", scope);
      const page = await fetchShortsPage(shortsQueryVariant(scope, 0), null);
      fresh = page.videos;
      token = page.next;
      variant = 0;
    }
    } catch {
      // Daily YouTube limit or network issue: repeat Shorts already
      // on this device (matching ones first), no error shown.
      if (fresh.length === 0) fresh = cachedShorts(scope);
    }
    if (fresh.length === 0) fresh = cachedShorts(scope);
    shortsPagingRef.current = { query: scope, scope, token, seen: new Set([...loadSeen("shorts", scope), ...fresh.map((v) => v.id)]), variant };
    rememberShorts(fresh);
    markSeen("shorts", fresh.map((v) => v.id), scope);
    return fresh;
  }

  // Unlimited Shorts: keep fetching fresh pages for this feed,
  // skipping everything already shown (this visit and earlier ones).
  async function loadMoreShorts(): Promise<ExplorerVideo[]> {
    const paging = shortsPagingRef.current;
    try {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const page = await fetchShortsPage(shortsQueryVariant(paging.scope, paging.variant), paging.token);
      paging.token = page.next;
      const fresh = filterUnseen("shorts", page.videos, paging.seen, paging.scope);
      if (fresh.length > 0) {
        fresh.forEach((v) => { paging.seen.add(v.id); shortsCacheRef.current.set(v.id, v); });
        markSeen("shorts", fresh.map((v) => v.id), paging.scope);
        return fresh;
      }
      if (!paging.token) paging.variant += 1;
    }
    // Truly exhausted for this feed: reset its memory and repeat.
    clearSeen("shorts", paging.scope);
    paging.seen = new Set();
    paging.variant = 0;
    paging.token = null;
    const page = await fetchShortsPage(shortsQueryVariant(paging.scope, 0), null);
    paging.token = page.next;
    page.videos.forEach((v) => { paging.seen.add(v.id); shortsCacheRef.current.set(v.id, v); });
    markSeen("shorts", page.videos.map((v) => v.id), paging.scope);
    return page.videos;
    } catch {
      const repeat = cachedShorts(paging.scope).filter((v) => !paging.seen.has(v.id));
      const list = repeat.length > 0 ? repeat : cachedShorts(paging.scope);
      list.forEach((v) => paging.seen.add(v.id));
      return list;
    }
  }

  async function openTrendingShorts() {
    try {
      setError("");
      let savedPrompt = "";
      try { savedPrompt = window.localStorage.getItem("brahma-shorts-feed-prompt-v1") ?? ""; } catch { /* optional */ }
      const found = await searchShortsFeed(savedPrompt || "trending");
      if (found.length === 0) { setError("No Shorts found right now."); return; }
      setShortsFeed({ videos: found, index: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Shorts could not be loaded.");
    }
  }

  function playVideo(
    video: ExplorerVideo,
    queue?: { label: string; videos: ExplorerVideo[]; index: number } | null
  ) {
    if (isShortVideo(video)) {
      const pool = queue?.videos?.length ? queue.videos : (results.filter((r): r is ExplorerVideo => r.type === "video") as ExplorerVideo[]);
      const poolIndex = pool.findIndex((v) => v.id === video.id);
      openShortsFeed(poolIndex >= 0 ? pool : [video], Math.max(poolIndex, 0));
      return;
    }
    // Keep the previous video's saved position so it resumes later.
    const nextQueue = queue === undefined
      ? (playlistPage ? { label: playlistPage.playlist.title, videos: orderedPlaylistVideosRef.current, index: orderedPlaylistVideosRef.current.findIndex((v) => v.id === video.id) } : null)
      : queue;
    const validQueue = nextQueue && nextQueue.index >= 0 && nextQueue.videos.length > 1 ? nextQueue : null;
    playQueueRef.current = validQueue;
    setPlayQueue(validQueue);
    setSelectedVideo(video);

    const nextHistory =
      uniqueVideos(
        [video, ...history],
        40
      );

    setHistory(nextHistory);

    window.localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(nextHistory)
    );

    window.setTimeout(() => {
      const player =
        document.getElementById(
          "brahma-video-player"
        );

      if (!player) {
        return;
      }

      const top =
        player.getBoundingClientRect()
          .top +
        window.scrollY -
        16;

      window.scrollTo({
        top: Math.max(0, top),
        behavior: "smooth",
      });
    }, 120);
  }

  async function loadEndpoint(
    endpoint: string
  ) {
    const response = await fetch(
      endpoint,
      {
        cache: "no-store",
      }
    );

    const data =
      await response.json();

    if (!response.ok) {
      setReconnectRequired(
        Boolean(
          data?.reconnectRequired
        )
      );
      setNeverConnected(
        Boolean(data?.neverConnected)
      );

      throw new Error(
        data?.error ??
          "YouTube request failed."
      );
    }

    setReconnectRequired(false);
    setNeverConnected(false);

    return data;
  }

  async function searchVideos(
    rawValue: string
  ) {
    const value =
      rawValue.trim();

    if (!value || loading) {
      return;
    }

    try {
      setLoading(true);
      setError("");
      setCopied(false);
      setSelectedVideo(null);
      setChannelPage(null);
      setPlaylistPage(null);
      setResultFilter("all");
      setFullResultsView(null);
      setNextPageToken(null);
      setLastSearchQuery(value);
      setSearchHistory((prev) => {
        const next = [value, ...prev.filter((x) => x.toLowerCase() !== value.toLowerCase())].slice(0, 12);
        try { window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next)); } catch { /* optional */ }
        return next;
      });

      const identified =
        identifyYouTubeInput(value);

      let endpoint =
        `/api/youtube/explorer?q=${encodeURIComponent(
          value
        )}`;

      if (identified?.type === "video") {
        endpoint =
          `/api/youtube/explorer?videoId=${encodeURIComponent(
            identified.id
          )}`;
      }

      if (
        identified?.type === "channel"
      ) {
        await openChannel(
          identified.id,
          false
        );
        return;
      }

      if (
        identified?.type ===
        "playlist"
      ) {
        await openPlaylist(
          identified.id,
          false
        );
        return;
      }

      const data =
        await loadEndpoint(endpoint);

      const nextResults =
        Array.isArray(data.results)
          ? (data.results as ExplorerResult[])
          : [];

      const initialNextPageToken =
        typeof data.nextPageToken ===
          "string"
          ? data.nextPageToken
          : null;

      setResults(nextResults);
      setPreviewResults(nextResults);
      setNextPageToken(
        initialNextPageToken
      );
      setPreviewNextPageToken(
        initialNextPageToken
      );

      if (
        identified?.type === "video" &&
        Array.isArray(data.videos) &&
        data.videos[0]
      ) {
        playVideo(
          data.videos[0]
        );
      }

      if (
        nextResults.length === 0
      ) {
        setError(
          "No YouTube results were found."
        );
      }
    } catch (searchError) {
      setError(
        searchError instanceof Error
          ? searchError.message
          : "YouTube search failed."
      );
    } finally {
      setLoading(false);
    }
  }

  async function openChannel(
    channelId: string,
    manageLoading = true
  ) {
    try {
      if (manageLoading) {
        setLoading(true);
      }

      setError("");
      setSelectedVideo(null);
      setPlaylistPage(null);

      const data =
        await loadEndpoint(
          `/api/youtube/explorer?channelId=${encodeURIComponent(
            channelId
          )}`
        );

      setChannelPage({
        channel:
          data.channel as ExplorerChannel,
        videos:
          Array.isArray(data.videos)
            ? data.videos
            : [],
        playlists:
          Array.isArray(
            data.playlists
          )
            ? data.playlists
            : [],
      });

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    } catch (channelError) {
      setError(
        channelError instanceof Error
          ? channelError.message
          : "Channel could not be opened."
      );
    } finally {
      if (manageLoading) {
        setLoading(false);
      }
    }
  }

  async function openPlaylist(
    playlistId: string,
    manageLoading = true,
    optimisticPlaylist?: ExplorerPlaylist
  ) {
    try {
      if (manageLoading) {
        setLoading(true);
      }

      setError("");
      setSelectedVideo(null);

      const data =
        await loadEndpoint(
          `/api/youtube/explorer?playlistId=${encodeURIComponent(
            playlistId
          )}`
        );

      setPlaylistPage({
        playlist:
          data.playlist as ExplorerPlaylist,
        videos:
          Array.isArray(data.videos)
            ? data.videos
            : [],
      });

      if (!optimisticPlaylist) {
        window.scrollTo({
          top: 0,
          behavior: "smooth",
        });
      }
    } catch (playlistError) {
      // With an optimistic (saved) playlist already on screen, a failed
      // refresh must not bounce the user back to the explorer home:
      // keep the playlist page and surface the error on it.
      setError(
        playlistError instanceof Error
          ? playlistError.message
          : "Playlist could not be opened."
      );
    } finally {
      if (manageLoading) {
        setLoading(false);
      }
    }
  }

  function getPublishedAfter() {
    if (filterUploadDate === "any") {
      return "";
    }

    const now = new Date();

    if (filterUploadDate === "hour") {
      now.setHours(
        now.getHours() - 1
      );
    }

    if (filterUploadDate === "today") {
      now.setDate(
        now.getDate() - 1
      );
    }

    if (filterUploadDate === "week") {
      now.setDate(
        now.getDate() - 7
      );
    }

    if (filterUploadDate === "month") {
      now.setMonth(
        now.getMonth() - 1
      );
    }

    if (filterUploadDate === "year") {
      now.setFullYear(
        now.getFullYear() - 1
      );
    }

    return now.toISOString();
  }

  function filtersRequireVideo() {
    return (
      filterDuration !== "any" ||
      filterEvent !== "any" ||
      filterDefinition !== "any" ||
      filterCaption !== "any" ||
      filterLicense !== "any" ||
      filterDimension !== "any" ||
      filterVideoType !== "any" ||
      filterEmbeddable ||
      filterSyndicated ||
      filterPaidPromotion
    );
  }

  function buildFilterQuery() {
    const params =
      new URLSearchParams();

    if (
      filterOrder !== "relevance"
    ) {
      params.set(
        "order",
        filterOrder
      );
    }

    const publishedAfter =
      getPublishedAfter();

    if (publishedAfter) {
      params.set(
        "publishedAfter",
        publishedAfter
      );
    }

    params.set(
      "safeSearch",
      filterSafeSearch
    );

    if (
      /^[A-Za-z]{2}$/.test(
        filterRegion.trim()
      )
    ) {
      params.set(
        "regionCode",
        filterRegion
          .trim()
          .toUpperCase()
      );
    }

    if (
      /^[A-Za-z-]{2,12}$/.test(
        filterLanguage.trim()
      )
    ) {
      params.set(
        "relevanceLanguage",
        filterLanguage.trim()
      );
    }

    if (
      filterDuration !== "any"
    ) {
      params.set(
        "videoDuration",
        filterDuration
      );
    }

    if (filterEvent !== "any") {
      params.set(
        "eventType",
        filterEvent
      );
    }

    if (
      filterDefinition !== "any"
    ) {
      params.set(
        "videoDefinition",
        filterDefinition
      );
    }

    if (
      filterCaption !== "any"
    ) {
      params.set(
        "videoCaption",
        filterCaption
      );
    }

    if (
      filterLicense !== "any"
    ) {
      params.set(
        "videoLicense",
        filterLicense
      );
    }

    if (
      filterDimension !== "any"
    ) {
      params.set(
        "videoDimension",
        filterDimension
      );
    }

    if (
      filterVideoType !== "any"
    ) {
      params.set(
        "videoType",
        filterVideoType
      );
    }

    if (filterEmbeddable) {
      params.set(
        "videoEmbeddable",
        "true"
      );
    }

    if (filterSyndicated) {
      params.set(
        "videoSyndicated",
        "true"
      );
    }

    if (filterPaidPromotion) {
      params.set(
        "videoPaidProductPlacement",
        "true"
      );
    }

    return params.toString();
  }

  function resetFilterControls() {
    setResultFilter("all");
    setFilterUploadDate("any");
    setFilterOrder("relevance");
    setFilterDuration("any");
    setFilterEvent("any");
    setFilterDefinition("any");
    setFilterCaption("any");
    setFilterLicense("any");
    setFilterDimension("any");
    setFilterVideoType("any");
    setFilterEmbeddable(false);
    setFilterSyndicated(false);
    setFilterPaidPromotion(false);
    setFilterSafeSearch("moderate");
    setFilterRegion("IN");
    setFilterLanguage("");
  }

  async function openFullResults(
    view: ResultFilter,
    forcedFilterQuery?: string
  ) {
    if (!lastSearchQuery) {
      return;
    }

    try {
      setLoading(true);
      setError("");
      setSelectedVideo(null);

      const finalView =
        view === "shorts"
          ? "shorts"
          : filtersRequireVideo()
            ? "video"
            : view;

      const apiResultType =
        finalView === "shorts"
          ? "video"
          : finalView;

      const typeParameter =
        apiResultType === "all"
          ? ""
          : `&resultType=${encodeURIComponent(
              apiResultType
            )}`;

      const filterParams =
        new URLSearchParams(
          forcedFilterQuery !== undefined
            ? forcedFilterQuery
            : buildFilterQuery()
        );

      if (finalView === "shorts") {
        filterParams.set(
          "videoDuration",
          "short"
        );
      }

      const filterQuery =
        filterParams.toString();

      const data =
        await loadEndpoint(
          `/api/youtube/explorer?q=${encodeURIComponent(
            lastSearchQuery
          )}${typeParameter}${
            filterQuery
              ? `&${filterQuery}`
              : ""
          }`
        );

      const dedicatedResults =
        Array.isArray(data.results)
          ? (data.results as ExplorerResult[])
          : [];

      setResults(dedicatedResults);
      setResultFilter(finalView);
      setFullResultsView(finalView);
      setActiveFilterQuery(
        filterQuery
      );
      setFiltersOpen(false);

      setNextPageToken(
        typeof data.nextPageToken ===
          "string"
          ? data.nextPageToken
          : null
      );

      const url =
        new URL(window.location.href);

      url.searchParams.set(
        "explorerView",
        view
      );

      window.history.pushState(
        {},
        "",
        url.toString()
      );

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    } catch (fullResultsError) {
      setError(
        fullResultsError instanceof Error
          ? fullResultsError.message
          : "Full results could not be opened."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const sentinel =
      loadMoreSentinelRef.current;

    if (
      !sentinel ||
      !nextPageToken ||
      !lastSearchQuery ||
      !fullResultsView ||
      channelPage ||
      playlistPage
    ) {
      return;
    }

    const observer =
      new IntersectionObserver(
        async ([entry]) => {
          if (
            !entry?.isIntersecting ||
            loadingMoreRef.current
          ) {
            return;
          }

          loadingMoreRef.current = true;
          setLoadingMore(true);

          try {
            const data =
              await loadEndpoint(
                `/api/youtube/explorer?q=${encodeURIComponent(
                  lastSearchQuery
                )}&pageToken=${encodeURIComponent(
                  nextPageToken
                )}${
                  fullResultsView &&
                  fullResultsView !== "all"
                    ? `&resultType=${encodeURIComponent(
                        fullResultsView ===
                          "shorts"
                          ? "video"
                          : fullResultsView
                      )}`
                    : ""
                }${
                  activeFilterQuery
                    ? `&${activeFilterQuery}`
                    : ""
                }`
              );

            const incoming =
              Array.isArray(data.results)
                ? (data.results as ExplorerResult[])
                : [];

            setResults((current) => {
              const seen =
                new Set(
                  current.map(
                    (item) =>
                      `${item.type}:${item.id}`
                  )
                );

              return [
                ...current,
                ...incoming.filter(
                  (item) => {
                    const key =
                      `${item.type}:${item.id}`;

                    if (seen.has(key)) {
                      return false;
                    }

                    seen.add(key);
                    return true;
                  }
                ),
              ];
            });

            setNextPageToken(
              typeof data.nextPageToken ===
                "string"
                ? data.nextPageToken
                : null
            );
          } catch (loadMoreError) {
            setError(
              loadMoreError instanceof Error
                ? loadMoreError.message
                : "More YouTube results could not be loaded."
            );
          } finally {
            loadingMoreRef.current =
              false;
            setLoadingMore(false);
          }
        },
        {
          rootMargin: "500px 0px",
          threshold: 0.01,
        }
      );

    observer.observe(sentinel);

    return () => {
      observer.disconnect();
    };
  }, [
    nextPageToken,
    lastSearchQuery,
    channelPage,
    playlistPage,
    fullResultsView,
    activeFilterQuery,
  ]);

  function openHome() {
    setLibraryView("home");
    setQuery("");
    setLastSearchQuery("");
    setResults([]);
    setPreviewResults([]);
    setNextPageToken(null);
    setPreviewNextPageToken(null);
    setResultFilter("all");
    setFullResultsView(null);
    setChannelPage(null);
    setPlaylistPage(null);
    setSelectedVideo(null);
    setError("");
    setCopied(false);
  }

  // Clearing the search goes straight back to the normal feed:
  // results, filters and any open channel/playlist page close, and
  // the home feed shows again. A video that is playing keeps
  // playing above the feed instead of being stopped.
  function clearSearch() {
    setQuery("");
    setVoiceMessage("");
    setLastSearchQuery("");
    setResults([]);
    setPreviewResults([]);
    setNextPageToken(null);
    setPreviewNextPageToken(null);
    setResultFilter("all");
    setFullResultsView(null);
    setActiveFilterQuery("");
    setChannelPage(null);
    setPlaylistPage(null);
    setError("");
    setCopied(false);
    setLibraryView("home");
  }

  function submitSearch(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    void searchVideos(query);
  }

  function toggleSaved() {
    if (!selectedVideo) {
      return;
    }

    if (selectedIsSaved) {
      setLibraryView("saved");
      return;
    }

    openSaveDialog(
      selectedVideo
    );
  }

  async function copyVideoLink() {
    if (!selectedVideo) {
      return;
    }

    const url = `https://www.youtube.com/watch?v=${selectedVideo.id}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: selectedVideo.title, text: selectedVideo.title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(url);

    setCopied(true);

    window.setTimeout(
      () =>
        setCopied(false),
      1600
    );
  }

  function findExplorerStudioProject(
    videoId: string
  ) {
    const matches =
      explorerStudioProjects.filter(
        (project) =>
          project.source_video_id ===
          videoId
      );

    return (
      matches.find(
        (project) =>
          Boolean(
            project.published_video_id ||
              project.render_result
                ?.publishedVideoId
          )
      ) ??
      matches[0] ??
      null
    );
  }

  function getExplorerPublishedVideoId(
    videoId: string
  ) {
    const project =
      findExplorerStudioProject(
        videoId
      );

    return (
      project?.published_video_id ??
      project?.render_result
        ?.publishedVideoId ??
      null
    );
  }

  async function openOrCreateExplorerProject(
    video: ExplorerVideo
  ) {
    const existingProject =
      findExplorerStudioProject(
        video.id
      );

    const publishedVideoId =
      getExplorerPublishedVideoId(
        video.id
      );

    if (publishedVideoId) {
      window.open(
        "https://youtu.be/" +
          publishedVideoId,
        "_blank",
        "noopener,noreferrer"
      );

      setCopyActionsOpen(false);
      return;
    }

    if (existingProject) {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional full navigation so stale in-memory/session state is cleared
      window.location.assign(
        "/youtube/ai-studio/" +
          existingProject.id
      );
      return;
    }

    setExplorerStudioCreatingId(
      video.id
    );
    setExplorerStudioError("");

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
          .split(/s+/)
          .map((word) =>
            word.replace(
              /[^p{L}p{N}]/gu,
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
                  video.publishedAt ??
                  null,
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

      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional full navigation so stale in-memory/session state is cleared
      window.location.assign(
        "/youtube/ai-studio/" +
          projectData.projectId
      );
    } catch (error) {
      setExplorerStudioError(
        error instanceof Error
          ? error.message
          : "Could not create AI Studio project."
      );
    } finally {
      setExplorerStudioCreatingId(
        null
      );
    }
  }

  function openResult(
    result: ExplorerResult
  ) {
    if (result.type === "video") {
      playVideo(result);
      return;
    }

    if (
      result.type === "channel"
    ) {
      void openChannel(result.id);
      return;
    }

    void openPlaylist(result.id);
  }

  const libraryVideos =
    (libraryView as string) === "saved"
      ? savedVideos
      : history;

  const playlistCustomOrder = playlistPage
    ? playlistVideoOrder[playlistPage.playlist.id] ?? []
    : [];
  const orderedPlaylistVideos = playlistPage
    ? [...playlistPage.videos].sort((a, b) => {
        const ai = playlistCustomOrder.indexOf(a.id);
        const bi = playlistCustomOrder.indexOf(b.id);
        if (ai === -1 && bi === -1) return 0;
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      })
    : [];
  const activeVideoCollection = playlistPage
    ? orderedPlaylistVideos
    : channelPage?.videos ?? [];
  orderedPlaylistVideosRef.current = orderedPlaylistVideos;
  playVideoRef.current = playVideo;
  relatedRef.current = async (video: ExplorerVideo) => {
    if (!video) return;
    try {
      const q = `${video.channelTitle} ${video.title}`.slice(0, 90);
      const data = await loadEndpoint(`/api/youtube/explorer?q=${encodeURIComponent(q)}`);
      const candidates: ExplorerVideo[] = (Array.isArray(data.results) ? data.results : []).filter(
        (r: ExplorerResult): r is ExplorerVideo => r.type === "video" && r.id !== video.id
      );
      const next = candidates.find((c) => !history.some((h) => h.id === c.id)) ?? candidates[0];
      if (next) playVideo(next, null);
    } catch { /* autoplay next is optional */ }
  };
  function toggleFavouriteChannel(channel: FavouriteChannel) {
    const exists = favouriteChannels.some((c) => c.id === channel.id);
    const next = exists ? favouriteChannels.filter((c) => c.id !== channel.id) : [channel, ...favouriteChannels].slice(0, 20);
    setFavouriteChannels(next);
    try { window.localStorage.setItem(FAVOURITE_CHANNELS_KEY, JSON.stringify(next)); } catch { /* optional */ }
  }
  function addVideoNote() {
    if (!selectedVideo || !noteDraft.trim()) return;
    const at = Math.max(0, Math.floor(Number(youtubePlayerRef.current?.getCurrentTime?.() ?? 0)));
    const next = { ...videoNotes, [selectedVideo.id]: [...(videoNotes[selectedVideo.id] ?? []), { at, text: noteDraft.trim().slice(0, 300), title: selectedVideo.title, channelTitle: selectedVideo.channelTitle, thumbnail: selectedVideo.thumbnail }].sort((a, b) => a.at - b.at) };
    setVideoNotes(next); setNoteDraft("");
    try { window.localStorage.setItem(NOTES_KEY, JSON.stringify(next)); } catch { /* optional */ }
  }
  function deleteVideoNote(index: number) {
    if (!selectedVideo) return;
    const list = [...(videoNotes[selectedVideo.id] ?? [])]; list.splice(index, 1);
    const next = { ...videoNotes, [selectedVideo.id]: list };
    setVideoNotes(next);
    try { window.localStorage.setItem(NOTES_KEY, JSON.stringify(next)); } catch { /* optional */ }
  }
  function deleteNoteForVideo(videoId: string, index: number) {
    const list = [...(videoNotes[videoId] ?? [])]; list.splice(index, 1);
    const next = { ...videoNotes, [videoId]: list };
    if (list.length === 0) delete next[videoId];
    setVideoNotes(next);
    try { window.localStorage.setItem(NOTES_KEY, JSON.stringify(next)); } catch { /* optional */ }
  }
  function openNoteAt(video: ExplorerVideo, at: number) {
    setLibraryView("home");
    if (selectedVideo?.id === video.id && youtubePlayerRef.current) {
      youtubePlayerRef.current.seekTo(Math.max(0, at), true);
      youtubePlayerRef.current.playVideo();
      return;
    }
    if (at > 1) savePlaybackProgress(video.id, at); else clearPlaybackProgress(video.id);
    playVideo(video, null);
  }
  const noteGroups = Object.entries(videoNotes)
    .filter(([, notes]) => Array.isArray(notes) && notes.length > 0)
    .map(([videoId, notes]) => {
      const known = [...savedVideos, ...history, ...results.filter((r): r is ExplorerVideo => r.type === "video"), ...(selectedVideo ? [selectedVideo] : [])].find((v) => v.id === videoId);
      const first = notes[0];
      const video: ExplorerVideo = known ?? {
        type: "video", id: videoId,
        title: first?.title || "Video note",
        description: "", channelTitle: first?.channelTitle || "YouTube", channelId: "",
        publishedAt: null,
        thumbnail: first?.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        duration: null, views: 0, likes: 0, comments: 0,
      };
      return { video, notes: notes.map((note, index) => ({ ...note, index })).sort((a, b) => a.at - b.at) };
    });

  function persistPlaylistOrder(ids: string[]) {
    if (!playlistPage) return;
    const next = { ...playlistVideoOrder, [playlistPage.playlist.id]: ids };
    setPlaylistVideoOrder(next);
    try { window.localStorage.setItem(PLAYLIST_ORDER_KEY, JSON.stringify(next)); } catch { /* optional */ }
  }
  function movePlaylistVideo(videoId: string, direction: -1 | 1) {
    const ids = orderedPlaylistVideos.map((v) => v.id);
    const from = ids.indexOf(videoId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    persistPlaylistOrder(ids);
  }
  function reorderPlaylistVideo(fromId: string, toId: string) {
    if (fromId === toId) return;
    const ids = orderedPlaylistVideos.map((v) => v.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    persistPlaylistOrder(ids);
  }
  function savePlaylistVideoTitle(video: ExplorerVideo) {
    if (!playlistPage) return;
    const key = playlistPage.playlist.id + ":" + video.id;
    const value = editingPlaylistTitle.trim().slice(0, 120);
    const next = { ...playlistVideoTitles };
    if (!value || value === video.title) delete next[key];
    else next[key] = value;
    setPlaylistVideoTitles(next);
    try { window.localStorage.setItem(PLAYLIST_TITLES_KEY, JSON.stringify(next)); } catch { /* optional */ }
    setEditingPlaylistVideoId(null);
    setEditingPlaylistTitle("");
  }

  // Another Brahma tab is showing and nothing is playing (or the
  // library view is open, where the player is not mounted): render
  // nothing but stay mounted so Explorer state survives tab switches.
  if (!active && !selectedVideo) {
    return null;
  }

  // While another tab (or Back) is showing, fall through to the main
  // render so the player stays mounted as a miniplayer even if the
  // Saved/History library was open.
  if (active && libraryView !== "home") {
    return (
      <VideoExplorerLibrary
        view={libraryView}
        savedVideos={savedVideos}
        savedPlaylists={
          savedPlaylists
        }
        history={history}
        noteGroups={noteGroups}
        onOpenNote={(video, at) => openNoteAt(video as ExplorerVideo, at)}
        onDeleteNote={deleteNoteForVideo}
        favouriteChannels={favouriteChannels}
        favouriteVideos={favouriteVideos}
        onToggleFavouriteChannel={toggleFavouriteChannel}
        onOpenChannel={(channelId) => { setLibraryView("home"); void openChannel(channelId); }}
        onNavigate={(view) => {
          if (view === "home") {
            openHome();
            return;
          }

          setLibraryView(view);
        }}
        onOpen={(item) => {
          const plan =
            planLibraryItemOpen(
              item,
              playlistPage
            );

          setLibraryView(
            plan.libraryView
          );

          if (
            plan.shouldFetchPlaylist &&
            item.type === "playlist"
          ) {
            // Open the saved playlist immediately (optimistic page),
            // then refresh its videos. Switching to "home" first and
            // waiting on the fetch rendered the home feed instead.
            setSelectedVideo(null);
            setChannelPage(null);
            setPlaylistPage(
              plan.playlistPage as PlaylistPage
            );

            window.requestAnimationFrame(
              () => {
                document
                  .getElementById(
                    "brahma-playlist-page"
                  )
                  ?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
              }
            );

            void openPlaylist(
              item.id,
              true,
              item
            );
            return;
          }

          openResult(item);
        }}
        onRemove={(
          item,
          sourceView
        ) => {
          if (
            sourceView ===
            "history"
          ) {
            const next =
              history.filter(
                (video) =>
                  video.id !==
                  item.id
              );

            setHistory(next);

            window.localStorage.setItem(
              HISTORY_KEY,
              JSON.stringify(next)
            );

            return;
          }

          if (
            item.type ===
            "playlist"
          ) {
            persistSavedPlaylists(
              savedPlaylists.filter(
                (playlist) =>
                  playlist.id !==
                  item.id
              )
            );

            return;
          }

          persistSaved(
            savedVideos.filter(
              (video) =>
                video.id !==
                item.id
            )
          );
        }}
        onReorderSaved={(items) => {
          persistSaved(items.filter((item) => item.type === "video") as ExplorerVideo[]);
          persistSavedPlaylists(items.filter((item) => item.type === "playlist") as ExplorerPlaylist[]);
        }}
        onClearHistory={() => {
          setHistory([]);

          window.localStorage.removeItem(
            HISTORY_KEY
          );
        }}
      />
    );
  }

  const qualityLabels: Record<string, string> = {
    highres: "2160p", hd2160: "2160p", hd1440: "1440p", hd1080: "1080p",
    hd720: "720p", large: "480p", medium: "360p", small: "240p", tiny: "144p",
  };

  function renderPlayerSettingsControls(dark: boolean) {
    const chip = (active: boolean) => ({
      padding: "7px 11px", borderRadius: "999px", cursor: "pointer",
      fontSize: "12px", fontWeight: active ? 900 : 800,
      border: active
        ? dark ? "2px solid #ffffff" : "2px solid #6d28d9"
        : dark ? "1px solid rgba(255,255,255,0.3)" : "1px solid rgba(148,163,184,0.35)",
      background: active
        ? "linear-gradient(135deg, #7c3aed, #4f46e5)"
        : dark ? "rgba(255,255,255,0.08)" : "var(--surface)",
      color: active || dark ? "#ffffff" : "var(--text)",
      boxShadow: active ? "0 0 0 2px rgba(124,58,237,0.45), 0 4px 14px rgba(79,70,229,0.45)" : "none",
      transform: active ? "scale(1.07)" : "scale(1)",
      transition: "transform 140ms ease, box-shadow 140ms ease, background 140ms ease",
    } as const);
    const labelStyle = { display: "grid", gap: "7px", marginTop: "12px", fontSize: "12px", fontWeight: 800 } as const;
    return (
      <>
        <div style={labelStyle}>
          <span>Playback speed</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {availablePlaybackRates.map((rate) => (
              <button type="button" key={rate} aria-pressed={playerRate === rate}
                onClick={() => updateExplorerPlaybackRate(rate)} style={chip(playerRate === rate)}>
                {playerRate === rate ? "✓ " : ""}{rate === 1 ? "Normal" : `${rate}×`}
              </button>
            ))}
          </div>
          <span style={{ fontSize: "11px", fontWeight: 600, opacity: 0.75 }}>
            YouTube&apos;s embedded player supports up to {Math.max(...availablePlaybackRates)}× speed.
          </span>
        </div>
        <div style={labelStyle}>
          <span>Quality</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {["auto", ...availableQualities].map((quality) => (
              <button type="button" key={quality} aria-pressed={playerQuality === quality}
                onClick={() => updateExplorerQuality(quality)} style={chip(playerQuality === quality)}>
                {playerQuality === quality ? "✓ " : ""}{quality === "auto" ? "Auto" : qualityLabels[quality] ?? quality}
              </button>
            ))}
          </div>
          {availableQualities.length === 0 && (
            <span style={{ fontSize: "11px", fontWeight: 600, opacity: 0.75 }}>
              Quality levels appear once the video starts playing.
            </span>
          )}
        </div>
      </>
    );
  }


  return (
    <section ref={miniSectionRef} className={active ? "contentSection" : "contentSection veMiniMode"}
      style={!active ? { ...(miniPos ? { left: miniPos.x, top: miniPos.y, right: "auto", bottom: "auto", width: miniPos.w } : {}), touchAction: "none", cursor: "grab" } : undefined}
      onPointerDown={!active ? miniPointerDown : undefined}
      onPointerMove={!active ? miniPointerMove : undefined}
      onPointerUp={!active ? miniPointerEnd : undefined}
      onPointerCancel={!active ? miniPointerEnd : undefined}>
      {pendingSaveItem &&
        createPortal((
        <div
          role="presentation"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10000,
            display: "grid",
            placeItems: "center",
            padding: "20px",
            background:
              "rgba(15,23,42,0.62)",
            backdropFilter:
              "blur(7px)",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-library-title"
            style={{
              width: "100%",
              maxWidth: "460px",
              overflow: "hidden",
              borderRadius: "20px",
              border:
                "1px solid rgba(255,255,255,0.20)",
              background: "var(--surface)",
              boxShadow:
                "0 30px 90px rgba(15,23,42,0.38)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "18px 20px",
                background:
                  "linear-gradient(135deg, rgba(239,246,255,0.98), rgba(245,243,255,0.98))",
                borderBottom:
                  "1px solid rgba(99,102,241,0.12)",
              }}
            >
              <div
                style={{
                  width: "42px",
                  height: "42px",
                  display: "grid",
                  placeItems: "center",
                  flex: "0 0 42px",
                  borderRadius: "13px",
                  color: "#2563eb",
                  background:
                    "rgba(37,99,235,0.12)",
                  fontSize: "21px",
                  fontWeight: 900,
                }}
              >
                ＋
              </div>

              <div>
                <span
                  style={{
                    display: "block",
                    color: "#4f46e5",
                    fontSize: "10px",
                    fontWeight: 900,
                    letterSpacing:
                      "0.12em",
                  }}
                >
                  SAVE TO LIBRARY
                </span>

                <h3
                  id="save-library-title"
                  style={{
                    margin: "3px 0 0",
                    color: "var(--text)",
                    fontSize: "18px",
                  }}
                >
                  Choose its library name
                </h3>
              </div>

              <button
                type="button"
                aria-label="Close save dialog"
                onClick={
                  closeSaveDialog
                }
                style={{
                  width: "34px",
                  height: "34px",
                  display: "grid",
                  placeItems: "center",
                  marginLeft: "auto",
                  borderRadius: "10px",
                  border:
                    "1px solid rgba(148,163,184,0.20)",
                  color: "#64748b",
                  background:
                    "var(--surface-raised)",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            <div
              style={{
                padding: "20px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "10px",
                  borderRadius: "13px",
                  border:
                    "1px solid rgba(148,163,184,0.16)",
                  background: "var(--surface)",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                <img
                  src={
                    pendingSaveItem.thumbnail
                  }
                  alt=""
                  style={{
                    width: "104px",
                    flex: "0 0 104px",
                    aspectRatio: "16 / 9",
                    objectFit: "cover",
                    borderRadius: "9px",
                    background: "#0f172a",
                  }}
                />

                <div
                  style={{
                    minWidth: 0,
                  }}
                >
                  <strong
                    style={{
                      display:
                        "-webkit-box",
                      overflow: "hidden",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient:
                        "vertical",
                      color: "var(--text)",
                      fontSize: "13px",
                      lineHeight: 1.4,
                    }}
                  >
                    {
                      pendingSaveItem.title
                    }
                  </strong>

                  <small
                    style={{
                      display: "block",
                      marginTop: "5px",
                      color: "#64748b",
                    }}
                  >
                    {
                      pendingSaveItem.channelTitle
                    }
                  </small>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(2, minmax(0, 1fr))",
                  gap: "9px",
                  marginTop: "16px",
                }}
              >
                <button
                  type="button"
                  onClick={() =>
                    setSaveNameMode(
                      "original"
                    )
                  }
                  style={{
                    padding: "12px",
                    borderRadius: "11px",
                    border:
                      saveNameMode ===
                      "original"
                        ? "1px solid #2563eb"
                        : "1px solid rgba(148,163,184,0.22)",
                    color:
                      saveNameMode ===
                      "original"
                        ? "#1d4ed8"
                        : "#475569",
                    background:
                      saveNameMode ===
                      "original"
                        ? "rgba(37,99,235,0.08)"
                        : "var(--surface)",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  Keep original title
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setSaveNameMode(
                      "custom"
                    )
                  }
                  style={{
                    padding: "12px",
                    borderRadius: "11px",
                    border:
                      saveNameMode ===
                      "custom"
                        ? "1px solid #7c3aed"
                        : "1px solid rgba(148,163,184,0.22)",
                    color:
                      saveNameMode ===
                      "custom"
                        ? "#6d28d9"
                        : "#475569",
                    background:
                      saveNameMode ===
                      "custom"
                        ? "rgba(124,58,237,0.08)"
                        : "var(--surface)",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  Use custom name
                </button>
              </div>

              {saveNameMode ===
                "custom" && (
                <div
                  style={{
                    marginTop: "14px",
                  }}
                >
                  <label
                    style={{
                      display: "block",
                      marginBottom: "6px",
                      color: "#475569",
                      fontSize: "11px",
                      fontWeight: 900,
                    }}
                  >
                    CUSTOM NAME
                  </label>

                  <input
                    autoFocus
                    value={
                      customSaveName
                    }
                    maxLength={80}
                    onChange={(event) =>
                      setCustomSaveName(
                        event.target.value
                      )
                    }
                    onKeyDown={(event) => {
                      if (
                        event.key ===
                        "Enter"
                      ) {
                        confirmSaveItem();
                      }
                    }}
                    placeholder="Enter an easy-to-find name"
                    style={{
                      width: "100%",
                      padding: "12px",
                      borderRadius: "10px",
                      border:
                        "1px solid rgba(124,58,237,0.30)",
                      boxSizing:
                        "border-box",
                      outline: "none",
                    }}
                  />
                </div>
              )}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent:
                  "flex-end",
                gap: "9px",
                padding:
                  "14px 20px 18px",
                borderTop:
                  "1px solid rgba(148,163,184,0.12)",
                background:
                  "var(--surface-raised)",
              }}
            >
              <button
                type="button"
                className="secondaryButton"
                onClick={
                  closeSaveDialog
                }
              >
                Cancel
              </button>

              <button
                type="button"
                className="primaryButton"
                disabled={
                  saveNameMode ===
                    "custom" &&
                  !customSaveName.trim()
                }
                onClick={
                  confirmSaveItem
                }
              >
                Save item
              </button>
            </div>
          </div>
        </div>
        ),
        document.body
        )}

      {shortsFeed && (
        <ShortsFeed
          videos={shortsFeed.videos}
          initialIndex={shortsFeed.index}
          onClose={() => setShortsFeed(null)}
          onWatch={(video) => {
            markSeen("shorts", [video.id], shortsPagingRef.current.scope);
            const full = shortsCacheRef.current.get(video.id) ?? shortsFeed.videos.find((v) => v.id === video.id);
            if (!full) return;
            setHistory((prev) => {
              const next = uniqueVideos([full, ...prev], 40);
              try { window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* optional */ }
              return next;
            });
          }}
          onSearch={searchShortsFeed}
          onLoadMore={loadMoreShorts}
          onSave={(video) => {
            const full = shortsCacheRef.current.get(video.id) ?? shortsFeed.videos.find((v) => v.id === video.id);
            if (full) openSaveDialog(full);
          }}
          savedIds={new Set(savedVideos.map((v) => v.id))}
        />
      )}

      {!fullResultsView && (
      <>
      <div className="explorerTabsStrip" role="tablist" aria-label="Explorer sections"
          >
          {(
            [
              ["home", "Home"],
              ["saved", "Saved"],
              ["history", "History"],
              ["notes", "Notes"],
              ["channels", "Channels"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`secondaryButton explorerViewTab ${(libraryView as string) === id ? "active" : ""}`} aria-selected={(libraryView as string) === id}
              onClick={() => {
                if (id === "home") {
                  openHome();
                  return;
                }
                setLibraryView(id);
              }}
              style={{
                flex: "0 0 auto",
                padding: "12px 15px",
                color:
                  (libraryView as string) === id
                    ? "#ffffff"
                    : undefined,
                background:
                  (libraryView as string) === id
                    ? "linear-gradient(135deg, #2563eb, #7c3aed)"
                    : undefined,
              }}
            >
              {label}
            </button>
          ))}
          </div>
      <div
        className="pageIntro brahmaPageHero veHero"
      >
        <h2>
          What do you want to watch?
        </h2>

        <p>
          Type it, tap the mic and speak, or paste a YouTube link.
        </p>

        <form
          className="veSearchForm"
          onSubmit={submitSearch}
          role="search"
          style={{
            display: "flex",
            gap: "10px",
            marginTop: "18px",
            alignItems: "center",
            minWidth: 0,
          }}
        >
          <div
            className="veSearchBar"
            style={{
              flex: "1 1 auto",
              minWidth: 0,
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "4px 4px 4px 18px",
              borderRadius: "999px",
              border: "1px solid rgba(148,163,184,0.4)",
              background: "var(--surface)",
            }}
          >
            <input
              className="veSearchInput"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              aria-label="Search videos, channels and playlists"
              enterKeyHint="search"
              onFocus={() => setSearchOpen(true)}
              onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
              style={{
                flex: "1 1 auto",
                minWidth: 0,
                padding: "10px 4px",
                border: 0,
                background: "transparent",
                color: "var(--text)",
                fontSize: "16px",
                outline: "none",
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                title="Clear search and go back to the feed"
                onClick={clearSearch}
                style={{
                  flex: "0 0 auto",
                  width: "38px",
                  height: "38px",
                  borderRadius: "999px",
                  border: 0,
                  background: "transparent",
                  color: "var(--muted)",
                  fontSize: "17px",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            )}
            <VoiceSearchButton
              size={42}
              onTranscript={setQuery}
              onMessage={setVoiceMessage}
              onResult={(text) => {
                setQuery(text);
                void searchVideos(text);
              }}
            />
            <button
              type="submit"
              className="primaryButton veSearchSubmit"
              aria-label="Search"
              title="Search"
              disabled={loading || !query.trim()}
            >
              {loading ? (
                <span className="veSearchSpinner" aria-hidden="true" />
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.8-3.8" />
                </svg>
              )}
            </button>
          </div>
        </form>
        {voiceMessage && (
          <p role="status" style={{ margin: "10px 4px 0", fontSize: "13.5px", fontWeight: 700, color: "var(--muted)" }}>
            {voiceMessage}
          </p>
        )}
        {searchHistory.length > 0 && (() => {
          const typed = query.trim().toLowerCase();
          const matching = searchOpen && typed
            ? searchHistory.filter((term) => term.toLowerCase().includes(typed) && term.toLowerCase() !== typed)
            : searchHistory;
          const visible = searchOpen ? matching : matching.slice(0, 3);
          if (!visible.length) return null;
          return (
            <div className="veSearchHistory" role="list" aria-label="Previous searches">
              {visible.map((term) => (
                <div key={term} className="veSearchHistoryRow" role="listitem">
                  <button
                    type="button"
                    className="veSearchHistoryTerm"
                    title={term}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => { setSearchOpen(false); setQuery(term); void searchVideos(term); }}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 12a9 9 0 1 0 3-6.7" />
                      <path d="M3 4v5h5" />
                      <path d="M12 7v5l3 2" />
                    </svg>
                    <span>{term}</span>
                  </button>
                  <button
                    type="button"
                    className="veSearchHistoryRemove"
                    aria-label={`Remove ${term} from previous searches`}
                    title="Remove"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setSearchHistory((prev) => {
                        const next = prev.filter((x) => x !== term);
                        try {
                          if (next.length) window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
                          else window.localStorage.removeItem(SEARCH_HISTORY_KEY);
                        } catch { /* optional */ }
                        return next;
                      });
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
              {searchOpen && searchHistory.length > 3 && (
                <button
                  type="button"
                  className="veSearchHistoryClear"
                  aria-label="Clear all previous searches"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { setSearchHistory([]); try { window.localStorage.removeItem(SEARCH_HISTORY_KEY); } catch {} }}
                >
                  🗑 Clear all
                </button>
              )}
            </div>
          );
        })()}

        {error && !/quota|daily limit/i.test(error) && (
          <div
            className="commentBox"
            style={{
              marginTop: "14px",
              color: "#b91c1c",
            }}
          >
            <strong
              style={{
                display: "block",
                marginBottom: "6px",
              }}
            >
              {neverConnected
                ? "Connect your YouTube channel"
                : reconnectRequired
                  ? "YouTube connection expired"
                  : "Video Explorer error"}
            </strong>

            <span>
              {neverConnected
                ? "Connect YouTube to start searching and watching videos."
                : reconnectRequired
                  ? "Reconnect YouTube to continue searching and watching videos."
                  : error}
            </span>

            {reconnectRequired && (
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
                  {neverConnected
                    ? "Connect YouTube →"
                    : "Reconnect YouTube →"}
                </a>
              </div>
            )}
          </div>
        )}
      </div>
      </>
      )}

      {favouriteVideos.length > 0 && !channelPage && !playlistPage && (
        <section style={{ marginTop: "18px", minWidth: 0 }}>
          <h3 style={{ margin: "0 0 10px", fontSize: "16px", color: "var(--text)" }}>Latest from favourite channels</h3>
          <div style={{ display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "6px", maxWidth: "100%" }}>
            {favouriteVideos.map((video) => (
              <button key={video.id} type="button" onClick={() => playVideo(video, null)} style={{ flex: "0 0 200px", maxWidth: "70vw", textAlign: "left", padding: 0, border: "1px solid rgba(148,163,184,0.25)", borderRadius: "14px", overflow: "hidden", background: "var(--surface)", color: "var(--text)", cursor: "pointer" }}>
                {video.thumbnail ? <img src={video.thumbnail} alt="" style={{ width: "100%", aspectRatio: "16/9", objectFit: "cover", display: "block" }} /> : null}
                <span style={{ display: "block", padding: "9px 10px", fontSize: "12.5px", fontWeight: 750, lineHeight: 1.35, overflow: "hidden" }}>{video.title}</span>
                <span style={{ display: "block", padding: "0 10px 10px", fontSize: "11.5px", color: "var(--muted)" }}>{video.channelTitle}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {selectedVideo && (
        <section
          id="brahma-video-player"
          className="vePlayerSection"
          style={{
            marginTop: "22px",
            padding: "16px",
            borderRadius: "20px",
            border:
              "1px solid rgba(15,23,42,0.10)",
            background: "var(--surface)",
            boxShadow:
              "0 18px 50px rgba(15,23,42,0.08)",
            position: "relative",
          }}
        >
          {!playerControlsLocked && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "10px" }}>
          <button
            type="button"
            className="veClosePlayer"
            aria-label="Close video player"
            title="Close player"
            onClick={() => {
              discardPlaybackRef.current =
                selectedVideo.id;

              clearPlaybackProgress(
                selectedVideo.id
              );

              updateExplorerSleepTimer(0);
              setPlayerToolsOpen(false);
              setPlayerTheater(false);
              setPlayerPseudoFullscreen(false);
              unlockExplorerControls();
              setSelectedVideo(null);
              setCopied(false);

              window.setTimeout(() => {
                document
                  .querySelector(
                    '[data-video-results="true"]'
                  )
                  ?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
              }, 60);
            }}
            style={{
              /* In its own row above the video: never overlaps the
                 video or YouTube's CC / settings icons. */
              position: "static",
              opacity: playerTheater && !playerChromeVisible && !playerToolsOpen ? 0 : 1,
              pointerEvents: playerTheater && !playerChromeVisible && !playerToolsOpen ? "none" : "auto",
              transition: "opacity 300ms ease",
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              padding: "9px 12px",
              border:
                "1px solid rgba(255,255,255,0.25)",
              borderRadius: "999px",
              color: "#ffffff",
              background:
                "rgba(15,23,42,0.82)",
              backdropFilter: "blur(12px)",
              boxShadow:
                "0 8px 24px rgba(0,0,0,0.24)",
              fontSize: "12px",
              fontWeight: 900,
              cursor: "pointer",
            }}
          >
            ✕ Close player
          </button>
          </div>
          )}

          <div
            ref={playerViewportRef}
            className={playerPseudoFullscreen ? `veViewport vePseudoFullscreen ${isShortVideo(selectedVideo) ? "vePseudoShorts" : "vePseudoLandscape"}` : "veViewport"}
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: playerTheater ? undefined : "16 / 9",
              height: playerTheater ? "min(78vh, 820px)" : undefined,
              overflow: "hidden",
              borderRadius: "15px",
              background: "#020617",
              transition: "height 180ms ease",
            }}
          >
            <div
              key={selectedVideo.id}
              ref={playerHostRef}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
              }}
            />
            {!active && (
              <div aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 5, cursor: "grab", touchAction: "none" }} />
            )}

            {/* Exit lives in the top-left chrome row, never top-right:
                YouTube's own volume / captions / settings icons sit
                top-right inside the iframe and must stay clickable. */}
            {playerImmersive && !playerControlsLocked && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(12px + env(safe-area-inset-top))",
                  left: "calc(12px + env(safe-area-inset-left))",
                  zIndex: 70,
                  display: "flex",
                  gap: "8px",
                  opacity: playerChromeVisible || playerToolsOpen ? 1 : 0,
                  pointerEvents: playerChromeVisible || playerToolsOpen ? "auto" : "none",
                  transition: "opacity 300ms ease",
                }}
              >
                <button
                  type="button"
                  aria-label="Player settings"
                  aria-expanded={playerToolsOpen}
                  onClick={() => setPlayerToolsOpen((current) => !current)}
                  style={{
                    display: "inline-flex", alignItems: "center", minHeight: "40px",
                    padding: "8px 14px", borderRadius: "999px",
                    border: "1px solid rgba(255,255,255,0.35)", color: "#ffffff",
                    background: "rgba(15,23,42,0.88)", fontSize: "13px",
                    fontWeight: 700, whiteSpace: "nowrap", cursor: "pointer",
                  }}
                >
                  ⚙ Settings
                </button>
                <button
                  type="button"
                  className="veLockOverlay"
                  aria-label="Lock player controls"
                  title="Lock player controls"
                  onClick={lockExplorerControls}
                  style={{
                    display: "inline-flex", alignItems: "center", minHeight: "40px",
                    padding: "8px 14px", borderRadius: "999px",
                    border: "1px solid rgba(255,255,255,0.35)", color: "#ffffff",
                    background: "rgba(15,23,42,0.88)", fontSize: "13px",
                    fontWeight: 700, whiteSpace: "nowrap", cursor: "pointer",
                  }}
                >
                  🔒 Lock
                </button>
                {(playerPseudoFullscreen || playerNativeFullscreen) && (
                  <button
                    type="button"
                    aria-label="Exit fullscreen"
                    title="Exit fullscreen"
                    onClick={() => void exitExplorerFullscreen()}
                    style={{
                      display: "inline-flex", alignItems: "center", minHeight: "40px",
                      padding: "8px 14px", borderRadius: "999px",
                      border: "1px solid rgba(255,255,255,0.35)", color: "#ffffff",
                      background: "rgba(15,23,42,0.88)", fontSize: "13px",
                      fontWeight: 700, whiteSpace: "nowrap", cursor: "pointer",
                    }}
                  >
                    ✕ Exit
                  </button>
                )}
              </div>
            )}

            {playerImmersive && playerToolsOpen && !playerControlsLocked && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(60px + env(safe-area-inset-top))",
                  left: "calc(12px + env(safe-area-inset-left))",
                  zIndex: 80,
                  width: "min(290px, calc(100vw - 24px))",
                  maxHeight: "calc(100% - 84px)",
                  overflowY: "auto",
                  padding: "13px",
                  borderRadius: "14px",
                  border: "1px solid rgba(255,255,255,0.2)",
                  color: "#ffffff",
                  background: "rgba(15,23,42,0.94)",
                  boxShadow: "0 18px 48px rgba(0,0,0,0.4)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                  <span style={{ fontSize: "13px", fontWeight: 900 }}>Player settings</span>
                  <button type="button" aria-label="Close player settings" onClick={() => setPlayerToolsOpen(false)} style={{ width: "32px", height: "32px", borderRadius: "999px", border: "1px solid rgba(255,255,255,0.3)", background: "transparent", color: "#ffffff", fontWeight: 900, cursor: "pointer", lineHeight: 1 }}>✕</button>
                </div>
                {renderPlayerSettingsControls(true)}
                <label style={{ display: "grid", gap: "6px", marginTop: "12px", fontSize: "12px", fontWeight: 800 }}>
                  Sleep timer
                  <select value={playerSleepMinutes} onChange={(event) => updateExplorerSleepTimer(Number(event.target.value))} style={{ padding: "9px 10px", borderRadius: "9px", border: "1px solid rgba(255,255,255,0.3)", background: "#1e293b", color: "#ffffff" }}>
                    <option value={0}>Off</option>
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={45}>45 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </label>
                <button type="button" onClick={lockExplorerControls} style={{ width: "100%", marginTop: "12px", padding: "10px 11px", border: "1px solid rgba(255,255,255,0.3)", borderRadius: "9px", color: "#ffffff", background: "rgba(255,255,255,0.08)", textAlign: "left", fontWeight: 850, cursor: "pointer" }}>
                  🔒 Lock player controls
                </button>
              </div>
            )}

            {playerImmersive && !playerControlsLocked && !playerChromeVisible && !playerToolsOpen && (
              <div
                role="button"
                tabIndex={0}
                aria-label="Show player controls"
                onClick={showPlayerChrome}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    showPlayerChrome();
                  }
                }}
                /* Middle band only: the top strip (YouTube volume /
                   captions / settings) and bottom strip (progress bar /
                   fullscreen) must reach the iframe, not this layer. */
                style={{ position: "absolute", top: "76px", bottom: "76px", left: 0, right: 0, zIndex: 55, background: "transparent", cursor: "default" }}
              />
            )}

            {playerControlsLocked && (
              <div
                role="button"
                tabIndex={0}
                aria-label="Locked player. Tap to show unlock control."
                onClick={showExplorerUnlockPrompt}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    showExplorerUnlockPrompt();
                  }
                }}
                style={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 2147483002,
                  display: "grid",
                  placeItems: "center",
                  background: "transparent",
                  cursor: "default",
                }}
              >
                <button
                  type="button"
                  aria-hidden={!playerLockPromptVisible}
                  tabIndex={playerLockPromptVisible ? 0 : -1}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (playerLockPromptVisible) unlockExplorerControls();
                    else showExplorerUnlockPrompt();
                  }}
                  style={{
                    padding: "11px 16px",
                    border: "1px solid rgba(255,255,255,0.3)",
                    borderRadius: "999px",
                    color: "#ffffff",
                    background: "rgba(15,23,42,0.86)",
                    boxShadow: "0 12px 32px rgba(0,0,0,0.28)",
                    fontWeight: 900,
                    cursor: "pointer",
                    opacity: playerLockPromptVisible ? 1 : 0,
                    transform: playerLockPromptVisible ? "scale(1)" : "scale(0.96)",
                    transition: "opacity 300ms ease, transform 300ms ease",
                    pointerEvents: playerLockPromptVisible ? "auto" : "none",
                  }}
                >
                  🔒 Locked — tap to unlock
                </button>
              </div>
            )}
          </div>

          {!active && (
            <div className="veMiniBar" aria-hidden={!miniBarVisible} style={{ maxHeight: miniBarVisible ? 54 : 0, paddingTop: miniBarVisible ? 8 : 0, overflow: "hidden", opacity: miniBarVisible ? 1 : 0, visibility: miniBarVisible ? "visible" : "hidden", pointerEvents: miniBarVisible ? "auto" : "none", transition: "opacity 300ms ease, max-height 300ms ease, padding-top 300ms ease, visibility 300ms" }}>
              <button
                type="button" tabIndex={miniBarVisible ? 0 : -1}
                aria-label={playerIsPlaying ? "Pause video" : "Play video"}
                onClick={toggleExplorerPlayback}
                className="veMiniBarButton"
              >
                {playerIsPlaying ? "⏸" : "▶"}
              </button>
              <button
                type="button" tabIndex={miniBarVisible ? 0 : -1}
                className="veMiniBarTitle"
                title={selectedVideo.title}
                onClick={() => onOpenPlayer?.()}
              >
                {selectedVideo.title}
              </button>
              <button
                type="button" tabIndex={miniBarVisible ? 0 : -1}
                aria-label="Open player"
                title="Open player"
                onClick={() => onOpenPlayer?.()}
                className="veMiniBarButton"
              >
                ⛶
              </button>
              <button
                type="button" tabIndex={miniBarVisible ? 0 : -1}
                aria-label="Close miniplayer"
                title="Close miniplayer"
                onClick={() => {
                  discardPlaybackRef.current = selectedVideo.id;
                  clearPlaybackProgress(selectedVideo.id);
                  updateExplorerSleepTimer(0);
                  setPlayerToolsOpen(false);
                  setPlayerTheater(false);
                  setPlayerPseudoFullscreen(false);
                  unlockExplorerControls();
                  setSelectedVideo(null);
                  setCopied(false);
                }}
                className="veMiniBarButton"
              >
                ✕
              </button>
            </div>
          )}

          <div
            className="vePlayerTools"
            aria-label="Player tools"
            style={{
              alignItems: "center",
              gap: "8px",
              marginTop: "12px",
              padding: "0",
              border: "none",
              background: "transparent",
              flexWrap: "wrap",
              position: "relative",
              overflow: "visible",
              display: playerControlsLocked ? "none" : "flex",
              pointerEvents: playerControlsLocked ? "none" : "auto",
              transition: "opacity 160ms ease",
            }}
          >

              <button
                type="button"
                className="secondaryButton"
                onClick={toggleExplorerMute}
                aria-label={playerMuted ? "Unmute video" : "Mute video"}
                style={{ padding: "8px 14px", borderRadius: "999px" }}
              >
                {playerMuted ? "🔇 Unmute" : "🔊 Mute"}
              </button>

              {!isIOSDevice && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", minHeight: "42px", padding: "0 8px", borderRadius: "999px", background: "var(--surface)" }}>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={playerMuted ? 0 : playerVolume}
                onChange={(event) =>
                  updateExplorerVolume(Number(event.target.value))
                }
                onInput={(event) =>
                  updateExplorerVolume(
                    Number((event.target as HTMLInputElement).value)
                  )
                }
                aria-label="Player volume"
                title={`Volume ${playerMuted ? 0 : playerVolume}%`}
                style={{ width: "clamp(82px, 11vw, 130px)", accentColor: "#dc2626", minHeight: "32px", touchAction: "pan-x" }}
              />
              <span aria-hidden="true" style={{ fontSize: "12px", fontWeight: 700, color: "var(--muted)", minWidth: "36px" }}>
                {playerMuted ? 0 : playerVolume}%
              </span>
                </div>
              )}

              <button type="button" className="secondaryButton" onClick={() => void copyVideoLink()} style={{ padding: "8px 14px", borderRadius: "999px" }}>
                {copied ? "✓ Copied" : "↗ Share"}
              </button>

              <button
                type="button"
                className="secondaryButton"
                onClick={toggleExplorerLoop}
                aria-pressed={playerLoop}
                style={{
                  padding: "8px 14px",
                  borderRadius: "999px",
                  color: playerLoop ? "#1d4ed8" : undefined,
                  background: playerLoop ? "rgba(37,99,235,0.09)" : undefined,
                }}
              >
                ↻ Loop{playerLoop ? " ✓" : ""}
              </button>

              <button
                type="button"
                className="secondaryButton"
                onClick={() => setPlayerTheater((current) => !current)}
                aria-pressed={playerTheater}
                style={{ padding: "8px 14px", borderRadius: "999px" }}
              >
                ▰ {playerTheater ? "Default view" : "Theater"}
              </button>

              <button
                type="button"
                className="secondaryButton"
                onClick={() => void openExplorerFullscreen()}
                style={{ padding: "8px 14px", borderRadius: "999px" }}
              >
                ⛶ {playerPseudoFullscreen ? "Exit fullscreen" : "Fullscreen"}
              </button>


              <div className="veSettingsWrap" style={{ position: "relative" }}>
                <button
                  type="button"
                  className="secondaryButton"
                  onClick={() => setPlayerToolsOpen((current) => !current)}
                  aria-expanded={playerToolsOpen}
                  style={{ padding: "8px 14px", borderRadius: "999px" }}
                >
                  ⚙ Settings
                </button>

                {playerToolsOpen && !playerImmersive && (
                  <div
                    className="veSettingsPanel"
                    style={{
                      position: "absolute",
                      right: 0,
                      bottom: "calc(100% + 8px)",
                      zIndex: 40,
                      width: "min(290px, 80vw)",
                      padding: "13px",
                      border: "1px solid rgba(15,23,42,0.13)",
                      borderRadius: "14px",
                      color: "var(--text)",
                      background: "var(--surface-raised)",
                      boxShadow: "0 18px 48px rgba(15,23,42,0.2)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                      <span style={{ fontSize: "13px", fontWeight: 900 }}>Player settings</span>
                      <button type="button" aria-label="Close player settings" onClick={() => setPlayerToolsOpen(false)} style={{ width: "32px", height: "32px", borderRadius: "999px", border: "1px solid rgba(148,163,184,0.3)", background: "var(--surface)", color: "var(--text)", fontWeight: 900, cursor: "pointer", lineHeight: 1 }}>✕</button>
                    </div>

                    {renderPlayerSettingsControls(false)}

                    <label style={{ display: "grid", gap: "6px", marginTop: "12px", fontSize: "12px", fontWeight: 800 }}>
                      Sleep timer
                      <select
                        value={playerSleepMinutes}
                        onChange={(event) =>
                          updateExplorerSleepTimer(Number(event.target.value))
                        }
                        style={{ padding: "9px 10px", borderRadius: "9px", border: "1px solid rgba(148,163,184,0.3)", background: "var(--surface)" }}
                      >
                        <option value={0}>Off</option>
                        <option value={15}>15 minutes</option>
                        <option value={30}>30 minutes</option>
                        <option value={45}>45 minutes</option>
                        <option value={60}>60 minutes</option>
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={lockExplorerControls}
                      style={{
                        width: "100%",
                        marginTop: "12px",
                        padding: "10px 11px",
                        border: "1px solid rgba(148,163,184,0.28)",
                        borderRadius: "9px",
                        color: "var(--text)",
                        background: "var(--surface)",
                        textAlign: "left",
                        fontWeight: 850,
                        cursor: "pointer",
                      }}
                    >
                      🔒 Lock player controls
                    </button>

                  </div>
                )}
              </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent:
                "space-between",
              gap: "18px",
              marginTop: "15px",
              padding: "2px 2px 0",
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
                className="cardEyebrow"
                style={{
                  display: "block",
                  marginBottom: "6px",
                  color:
                    "var(--muted)",
                }}
              >
                NOW PLAYING
              </span>

              <h3
                title={
                  selectedVideo.title
                }
                style={{
                  display:
                    "-webkit-box",
                  margin: 0,
                  overflow: "hidden",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient:
                    "vertical",
                  color: "var(--text)",
                  fontSize:
                    "clamp(17px, 2vw, 22px)",
                  lineHeight: 1.35,
                  letterSpacing:
                    "-0.01em",
                }}
              >
                {selectedVideo.title}
              </h3>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "7px",
                  marginTop: "8px",
                  flexWrap: "wrap",
                  color: "#64748b",
                  fontSize: "13px",
                }}
              >
                <button
                  type="button"
                  onClick={() =>
                    void openChannel(
                      selectedVideo.channelId
                    )
                  }
                  disabled={
                    !selectedVideo.channelId
                  }
                  style={{
                    padding: 0,
                    border: 0,
                    color: "#2563eb",
                    background:
                      "transparent",
                    fontSize: "13px",
                    fontWeight: 800,
                    cursor:
                      selectedVideo.channelId
                        ? "pointer"
                        : "default",
                  }}
                >
                  {
                    selectedVideo.channelTitle
                  }
                </button>

                <span
                  aria-hidden="true"
                  style={{
                    opacity: 0.45,
                  }}
                >
                  •
                </span>

                <span>
                  {formatNumber(
                    selectedVideo.views
                  )}{" "}
                  views
                </span>

                <span
                  style={{
                    padding:
                      "4px 7px",
                    borderRadius:
                      "999px",
                    color: "#475569",
                    background:
                      "rgba(148,163,184,0.12)",
                    fontSize: "10px",
                    fontWeight: 900,
                    letterSpacing:
                      "0.06em",
                  }}
                >
                  {isShortVideo(
                    selectedVideo
                  )
                    ? "SHORTS"
                    : "VIDEO"}
                </span>
              </div>
            </div>

            <div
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
                onClick={toggleSaved}
                style={{
                  minHeight: "40px",
                  padding: "9px 13px",
                  borderRadius: "10px",
                  whiteSpace: "nowrap",
                }}
              >
                {selectedIsSaved
                  ? "Saved ✓"
                  : "＋ Save"}
              </button>

              <div
                style={{
                  position: "relative",
                }}
              >
                <button
                  type="button"
                  className="secondaryButton"
                  onClick={() => {
                    setCopyActionsOpen(
                      (current) =>
                        !current
                    );
                    setExplorerStudioError(
                      ""
                    );
                  }}
                  aria-expanded={
                    copyActionsOpen
                  }
                  style={{
                    minHeight: "40px",
                    padding: "9px 13px",
                    borderRadius: "10px",
                    whiteSpace: "nowrap",
                  }}
                >
                  {copied
                    ? "Copied ✓"
                    : "Copy / use ▾"}
                </button>

                {copyActionsOpen && (
                  <div
                    className="veCopyMenu"
                    style={{
                      position: "absolute",
                      left: 0,
                      bottom: "calc(100% + 8px)",
                      zIndex: 30,
                      width: "min(250px, calc(100vw - 32px))",
                      padding: "8px",
                      borderRadius: "14px",
                      border:
                        "1px solid rgba(15,23,42,0.12)",
                      background: "var(--surface)",
                      boxShadow:
                        "0 18px 45px rgba(15,23,42,0.18)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void copyVideoLink();
                        setCopyActionsOpen(
                          false
                        );
                      }}
                      style={{
                        width: "100%",
                        padding: "11px 12px",
                        border:
                          "1px solid rgba(148,163,184,0.18)",
                        borderRadius: "10px",
                        textAlign: "left",
                        background:
                          "var(--surface-raised)",
                        cursor: "pointer",
                        fontWeight: 750,
                      }}
                    >
                      Copy video link
                    </button>

                    <button
                      type="button"
                      disabled={
                        explorerStudioCreatingId ===
                        selectedVideo.id
                      }
                      onClick={() =>
                        void openOrCreateExplorerProject(
                          selectedVideo
                        )
                      }
                      style={{
                        width: "100%",
                        marginTop: "4px",
                        padding: "11px 12px",
                        border:
                          getExplorerPublishedVideoId(
                            selectedVideo.id
                          )
                            ? "1px solid rgba(5,150,105,0.18)"
                            : findExplorerStudioProject(
                                  selectedVideo.id
                                )
                              ? "1px solid rgba(37,99,235,0.18)"
                              : "1px solid rgba(124,58,237,0.18)",
                        borderRadius: "10px",
                        textAlign: "left",
                        color:
                          getExplorerPublishedVideoId(
                            selectedVideo.id
                          )
                            ? "#047857"
                            : findExplorerStudioProject(
                                  selectedVideo.id
                                )
                              ? "#1d4ed8"
                              : "#5b21b6",
                        background:
                          getExplorerPublishedVideoId(
                            selectedVideo.id
                          )
                            ? "rgba(5,150,105,0.075)"
                            : findExplorerStudioProject(
                                  selectedVideo.id
                                )
                              ? "rgba(37,99,235,0.075)"
                              : "rgba(124,58,237,0.075)",
                        cursor:
                          explorerStudioCreatingId ===
                          selectedVideo.id
                            ? "wait"
                            : "pointer",
                        fontWeight: 850,
                      }}
                    >
                      {explorerStudioCreatingId ===
                      selectedVideo.id
                        ? "Creating AI Studio project..."
                        : getExplorerPublishedVideoId(
                              selectedVideo.id
                            )
                          ? "Published ✓ · Open Video ↗"
                          : findExplorerStudioProject(
                                selectedVideo.id
                              )
                            ? "In AI Studio ✓ · Open →"
                            : "Create in AI Studio ✦"}
                    </button>

                    {explorerStudioError && (
                      <div
                        role="alert"
                        style={{
                          marginTop: "8px",
                          padding: "8px 10px",
                          borderRadius: "9px",
                          color: "#b91c1c",
                          background:
                            "rgba(239,68,68,0.08)",
                          fontSize: "11px",
                          lineHeight: 1.45,
                        }}
                      >
                        {explorerStudioError}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <a
                className="primaryButton"
                href={
                  "https://www.youtube.com/watch?v=" +
                  selectedVideo.id
                }
                target="_blank"
                rel="noreferrer"
                style={{
                  minHeight: "40px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent:
                    "center",
                  boxSizing:
                    "border-box",
                  padding: "9px 14px",
                  borderRadius: "10px",
                  textDecoration: "none",
                  whiteSpace: "nowrap",
                  background:
                    "linear-gradient(135deg, #dc2626, #b91c1c)",
                  boxShadow:
                    "0 8px 20px rgba(220,38,38,0.18)",
                }}
              >
                Watch on YouTube ↗
              </a>
            </div>
          </div>
          <div style={{ marginTop: "14px", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", minWidth: 0 }}>
            <button type="button" style={{ padding: "7px 12px", borderRadius: "999px", border: "1px solid rgba(148,163,184,0.35)", background: "var(--surface)", color: "var(--text)", fontSize: "12.5px", fontWeight: 700, cursor: "pointer", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => { const next = !autoplayNext; setAutoplayNext(next); autoplayNextRef.current = next; try { window.localStorage.setItem(AUTOPLAY_NEXT_KEY, next ? "1" : "0"); } catch {} }}>{autoplayNext ? "Autoplay next: On" : "Autoplay next: Off"}</button>
            {selectedVideo.channelId ? <button type="button" style={{ padding: "7px 12px", borderRadius: "999px", border: "1px solid rgba(148,163,184,0.35)", background: "var(--surface)", color: "var(--text)", fontSize: "12.5px", fontWeight: 700, cursor: "pointer", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => toggleFavouriteChannel({ id: selectedVideo.channelId, title: selectedVideo.channelTitle, thumbnail: "" })}>{favouriteChannels.some((c) => c.id === selectedVideo.channelId) ? "★ Favourite channel" : "☆ Favourite channel"}</button> : null}
            {playQueue ? <span style={{ fontSize: "12.5px", fontWeight: 750, color: "var(--muted)", minWidth: 0, overflowWrap: "anywhere" }}>Up next in playlist: {playQueue.index + 1} of {playQueue.videos.length}{playQueue.videos[playQueue.index + 1] ? ` · Next: ${playQueue.videos[playQueue.index + 1].title}` : " · Last video"}</span> : null}
          </div>
          <div style={{ marginTop: "14px", minWidth: 0 }}>
            <h4 style={{ margin: "0 0 8px", fontSize: "14px", color: "var(--text)" }}>Notes at this moment</h4>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <input value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addVideoNote(); } }} placeholder="Write a note for this timestamp" aria-label="Video note" style={{ flex: "1 1 220px", minWidth: 0, padding: "11px 12px", borderRadius: "11px", border: "1px solid rgba(148,163,184,0.35)", background: "var(--surface)", color: "var(--text)", fontSize: "14px" }} />
              <button type="button" className="secondaryButton" onClick={addVideoNote} disabled={!noteDraft.trim()} style={{ padding: "11px 14px", borderRadius: "11px" }}>Add note</button>
            </div>
            {(videoNotes[selectedVideo.id] ?? []).map((note, index) => (
              <div key={index} style={{ display: "flex", gap: "8px", alignItems: "flex-start", marginTop: "8px", minWidth: 0 }}>
                <button type="button" style={{ padding: "7px 12px", borderRadius: "999px", border: "1px solid rgba(148,163,184,0.35)", background: "var(--surface)", color: "var(--text)", fontSize: "12.5px", fontWeight: 700, cursor: "pointer", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => { youtubePlayerRef.current?.seekTo(note.at, true); youtubePlayerRef.current?.playVideo(); }}>{formatTimestamp(note.at)}</button>
                <span style={{ flex: "1 1 auto", minWidth: 0, fontSize: "13.5px", color: "var(--text)", overflowWrap: "anywhere", paddingTop: "6px" }}>{note.text}</span>
                <button type="button" aria-label="Delete note" style={{ padding: "7px 12px", borderRadius: "999px", border: "1px solid rgba(148,163,184,0.35)", background: "var(--surface)", color: "var(--text)", fontSize: "12.5px", fontWeight: 700, cursor: "pointer", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => deleteVideoNote(index)}>✕</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {!lastSearchQuery &&
        results.length === 0 &&
        previewResults.length === 0 &&
        !channelPage &&
        !playlistPage &&
        !fullResultsView && (
          <VideoExplorerHome
            onPlay={playVideo}
            onPlayShorts={openShortsFeed}
            onOpenShortsFeed={() => void openTrendingShorts()}
            shortsFeedActive={Boolean(shortsFeed)}
          />
        )}

      {playlistPage && (
        <section
          id="brahma-playlist-page"
          style={{
            marginTop: "24px",
            scrollMarginTop: "16px",
          }}
        >
          <button
            type="button"
            className="secondaryButton"
            onClick={() =>
              setPlaylistPage(null)
            }
          >
            ←{" "}
            {channelPage
              ? "Back to channel"
              : "Back to results"}
          </button>

          <div
            className="mobileStackGrid"
            style={{
              display: "grid",
              gridTemplateColumns:
                "minmax(220px, 340px) 1fr",
              gap: "22px",
              marginTop: "16px",
              padding: "20px",
              borderRadius: "20px",
              background:
                "linear-gradient(135deg, #0f172a, #312e81)",
              color: "#ffffff",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
            <img
              src={
                playlistPage.playlist
                  .thumbnail
              }
              alt=""
              style={{
                width: "100%",
                aspectRatio: "16 / 9",
                objectFit: "cover",
                borderRadius: "14px",
              }}
            />

            <div>
              <span
                className="cardEyebrow"
                style={{
                  color:
                    "rgba(255,255,255,0.70)",
                }}
              >
                PLAYLIST
              </span>

              <h2>
                {
                  playlistPage.playlist
                    .title
                }
              </h2>

              <p
                style={{
                  color:
                    "rgba(255,255,255,0.72)",
                }}
              >
                {
                  playlistPage.playlist
                    .channelTitle
                }{" "}
                ·{" "}
                {
                  playlistPage.videos
                    .length
                }{" "}
                available videos
              </p>

              {loading &&
                playlistPage.videos
                  .length === 0 && (
                  <p
                    style={{
                      color:
                        "rgba(255,255,255,0.72)",
                    }}
                  >
                    Loading playlist
                    videos…
                  </p>
                )}
            </div>
          </div>
        </section>
      )}

      {channelPage &&
        !playlistPage && (
          <section
            style={{
              marginTop: "24px",
            }}
          >
            <button
              type="button"
              className="secondaryButton"
              onClick={() => {
                setChannelPage(null);
                setSelectedVideo(null);
              }}
            >
              ← Back to results
            </button>

            <div
              style={{
                marginTop: "16px",
                overflow: "hidden",
                borderRadius: "22px",
                border:
                  "1px solid rgba(148,163,184,0.18)",
                background: "var(--surface)",
              }}
            >
              <div
                style={{
                  height: "180px",
                  background:
                    channelPage.channel
                      .banner
                      ? `url("${channelPage.channel.banner}") center / cover`
                      : "linear-gradient(135deg, #2563eb, #7c3aed)",
                }}
              />

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "18px",
                  padding:
                    "0 24px 24px",
                  flexWrap: "wrap",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                <img
                  src={
                    channelPage.channel
                      .thumbnail
                  }
                  alt=""
                  style={{
                    width: "112px",
                    height: "112px",
                    marginTop: "-42px",
                    objectFit: "cover",
                    borderRadius: "999px",
                    border:
                      "5px solid #ffffff",
                    background: "var(--surface)",
                  }}
                />

                <div
                  style={{
                    flex: "1 1 350px",
                    paddingTop: "17px",
                  }}
                >
                  <h2
                    style={{
                      margin: 0,
                    }}
                  >
                    {
                      channelPage.channel
                        .title
                    }
                  </h2>

                  <p
                    style={{
                      margin:
                        "7px 0 0",
                      opacity: 0.65,
                    }}
                  >
                    {channelPage.channel
                      .subscribers ===
                    null
                      ? "Subscribers hidden"
                      : `${formatNumber(
                          channelPage
                            .channel
                            .subscribers
                        )} subscribers`}
                    {" · "}
                    {formatNumber(
                      channelPage.channel
                        .videoCount
                    )}{" "}
                    videos
                  </p>
                </div>

                <div
                  style={{
                    display: "flex",
                    gap: "9px",
                    flexWrap: "wrap",
                  }}
                >
                  <a
                    href={`https://www.youtube.com/channel/${channelPage.channel.id}?sub_confirmation=1`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: "11px 17px",
                      borderRadius: "11px",
                      color: "#ffffff",
                      background:
                        "linear-gradient(135deg, #ef4444, #dc2626)",
                      boxShadow:
                        "0 8px 22px rgba(220,38,38,0.22)",
                      fontSize: "13px",
                      fontWeight: 900,
                      textDecoration: "none",
                    }}
                  >
                    ▶ Subscribe
                  </a>
                  <button type="button" className="secondaryButton" onClick={() => toggleFavouriteChannel({ id: channelPage.channel.id, title: channelPage.channel.title, thumbnail: channelPage.channel.thumbnail })} style={{ padding: "11px 15px", borderRadius: "11px", fontWeight: 850 }}>
                    {favouriteChannels.some((c) => c.id === channelPage.channel.id) ? "★ Favourite" : "☆ Favourite"}
                  </button>

                  <a
                    className="secondaryButton"
                    href={`https://www.youtube.com/channel/${channelPage.channel.id}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      textDecoration: "none",
                    }}
                  >
                    Open channel ↗
                  </a>
                </div>
              </div>
            </div>

            {channelPage.playlists
              .length > 0 && (
              <div
                style={{
                  marginTop: "26px",
                }}
              >
                <div className="sectionHeading">
                  <div>
                    <span className="cardEyebrow">
                      CHANNEL PLAYLISTS
                    </span>
                    <h2>
                      Browse playlists
                    </h2>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fit, minmax(230px, 1fr))",
                    gap: "14px",
                    marginTop: "14px",
                  }}
                >
                  {channelPage.playlists.map(
                    (playlist) => (
                      <button
                        key={playlist.id}
                        type="button"
                        onClick={() =>
                          void openPlaylist(
                            playlist.id
                          )
                        }
                        style={{
                          padding: 0,
                          overflow:
                            "hidden",
                          textAlign:
                            "left",
                          borderRadius:
                            "16px",
                          border:
                            "1px solid rgba(148,163,184,0.20)",
                          background:
                            "var(--surface)",
                          cursor:
                            "pointer",
                        }}
                      >
                        <div
                          style={{
                            position:
                              "relative",
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                          <img
                            src={
                              playlist.thumbnail
                            }
                            alt=""
                            style={{
                              display:
                                "block",
                              width:
                                "100%",
                              aspectRatio:
                                "16 / 9",
                              objectFit:
                                "cover",
                            }}
                          />

                          <span
                            style={{
                              position:
                                "absolute",
                              right:
                                "9px",
                              bottom:
                                "9px",
                              padding:
                                "5px 8px",
                              borderRadius:
                                "7px",
                              color:
                                "#ffffff",
                              background:
                                "rgba(0,0,0,0.78)",
                              fontSize:
                                "12px",
                              fontWeight:
                                800,
                            }}
                          >
                            ▶{" "}
                            {
                              playlist.itemCount
                            }
                          </span>
                        </div>

                        <div
                          style={{
                            padding:
                              "13px",
                          }}
                        >
                          <strong>
                            {
                              playlist.title
                            }
                          </strong>
                        </div>
                      </button>
                    )
                  )}
                </div>
              </div>
            )}
          </section>
        )}

      {!channelPage &&
        !playlistPage &&
        results.length > 0 && (
          <section
            data-video-results="true"
            style={{
              marginTop: "28px",
              scrollMarginTop: "20px",
            }}
          >
            <div className="sectionHeading">
              <div>
                {fullResultsView && (
                  <button
                    type="button"
                    className="secondaryButton"
                    onClick={() => {
                      setFullResultsView(null);
                      setResults(
                        previewResults
                      );
                      setNextPageToken(
                        previewNextPageToken
                      );

                      const url =
                        new URL(
                          window.location.href
                        );

                      url.searchParams.delete(
                        "explorerView"
                      );

                      window.history.pushState(
                        {},
                        "",
                        url.toString()
                      );

                      window.scrollTo({
                        top: 0,
                        behavior: "smooth",
                      });
                    }}
                    style={{
                      marginBottom: "14px",
                    }}
                  >
                    ← Back to search overview
                  </button>
                )}

                <span className="cardEyebrow">
                  {fullResultsView
                    ? "FULL YOUTUBE RESULTS"
                    : "SEARCH RESULTS"}
                </span>

                <h2>
                  {fullResultsView === "video"
                    ? "All videos"
                    : fullResultsView === "shorts"
                      ? "All Shorts"
                    : fullResultsView === "channel"
                      ? "All channels"
                      : fullResultsView === "playlist"
                        ? "All playlists"
                        : fullResultsView === "all"
                          ? "All search results"
                          : "Explore YouTube"}
                </h2>

                {fullResultsView && (
                  <p
                    style={{
                      marginTop: "6px",
                      marginBottom: 0,
                      opacity: 0.66,
                    }}
                  >
                    Keep scrolling to load more results.
                  </p>
                )}
              </div>
            </div>

            <div
              style={{
                display:
                  fullResultsView
                    ? "none"
                    : "flex",
                gap: "7px",
                padding: "5px",
                marginTop: "14px",
                width: "fit-content",
                maxWidth: "100%",
                overflowX: "auto",
                borderRadius: "13px",
                background:
                  "rgba(148,163,184,0.10)",
              }}
            >
              {(
                [
                  ["all", "All"],
                  ["video", "Videos"],
                  ["shorts", "Shorts"],
                  ["channel", "Channels"],
                  [
                    "playlist",
                    "Playlists",
                  ],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setResultFilter(id);

                    if (id === "shorts") {
                      setFilterDuration(
                        "short"
                      );
                      setFilterVideoType(
                        "any"
                      );
                    } else {
                      setFilterDuration(
                        "any"
                      );
                      setFilterVideoType(
                        "any"
                      );
                    }

                    if (fullResultsView) {
                      void openFullResults(
                        id,
                        id === "shorts"
                          ? "videoDuration=short"
                          : ""
                      );
                    }
                  }}
                  style={{
                    padding:
                      "8px 12px",
                    whiteSpace:
                      "nowrap",
                    border: 0,
                    borderRadius:
                      "9px",
                    cursor:
                      "pointer",
                    fontWeight:
                      800,
                    color:
                      resultFilter ===
                      id
                        ? "#ffffff"
                        : "#475569",
                    background:
                      resultFilter ===
                      id
                        ? "linear-gradient(135deg, #2563eb, #7c3aed)"
                        : "transparent",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                marginTop: "12px",
              }}
            >
              <button
                type="button"
                className="secondaryButton"
                onClick={() =>
                  setFiltersOpen(
                    (current) => !current
                  )
                }
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  borderColor:
                    activeFilterQuery
                      ? "#2563eb"
                      : undefined,
                  color:
                    activeFilterQuery
                      ? "#2563eb"
                      : undefined,
                }}
              >
                ☰ Filters
                {activeFilterQuery
                  ? " · Active"
                  : ""}
              </button>
            </div>

            {filtersOpen && (
              <div
                className="videoExplorerFilters"
                style={{
                  marginTop: "12px",
                  padding: "15px",
                  borderRadius: "16px",
                  border:
                    "1px solid rgba(37,99,235,0.16)",
                  background: "var(--surface)",
                  boxShadow:
                    "0 14px 36px rgba(15,23,42,0.07)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent:
                      "space-between",
                    gap: "12px",
                    marginBottom: "13px",
                  }}
                >
                  <div>
                    <span className="cardEyebrow">
                      SEARCH FILTERS
                    </span>

                    <strong
                      style={{
                        display: "block",
                        marginTop: "3px",
                        fontSize: "16px",
                      }}
                    >
                      Refine results
                    </strong>
                  </div>

                  <button
                    type="button"
                    aria-label="Close filters"
                    onClick={() =>
                      setFiltersOpen(false)
                    }
                    style={{
                      width: "32px",
                      height: "32px",
                      border:
                        "1px solid rgba(148,163,184,0.22)",
                      borderRadius: "999px",
                      background: "var(--surface)",
                      cursor: "pointer",
                      fontWeight: 900,
                    }}
                  >
                    ✕
                  </button>
                </div>

                <div
                  className="videoFilterColumns"
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(5, minmax(135px, 1fr))",
                    gap: "10px",
                    overflowX: "auto",
                  }}
                >
                  <div className="videoFilterGroup">
                    <strong>Type</strong>

                    {[
                      {
                        label: "All",
                        active:
                          resultFilter === "all",
                        action: () => {
                          setResultFilter("all");
                          setFilterDuration("any");
                          setFilterVideoType("any");
                        },
                      },
                      {
                        label: "Videos",
                        active:
                          resultFilter === "video" &&
                          filterDuration !== "short" &&
                          filterVideoType !== "movie",
                        action: () => {
                          setResultFilter("video");
                          setFilterDuration("any");
                          setFilterVideoType("any");
                        },
                      },
                      {
                        label: "Shorts",
                        active:
                          resultFilter === "shorts",
                        action: () => {
                          setResultFilter("shorts");
                          setFilterDuration("short");
                          setFilterVideoType("any");
                        },
                      },
                      {
                        label: "Channels",
                        active:
                          resultFilter === "channel",
                        action: () => {
                          setResultFilter("channel");
                          setFilterDuration("any");
                          setFilterVideoType("any");
                        },
                      },
                      {
                        label: "Playlists",
                        active:
                          resultFilter === "playlist",
                        action: () => {
                          setResultFilter("playlist");
                          setFilterDuration("any");
                          setFilterVideoType("any");
                        },
                      },
                      {
                        label: "Movies",
                        active:
                          resultFilter === "video" &&
                          filterVideoType === "movie",
                        action: () => {
                          setResultFilter("video");
                          setFilterDuration("any");
                          setFilterVideoType("movie");
                        },
                      },
                    ].map((option) => (
                      <button
                        key={option.label}
                        type="button"
                        onClick={option.action}
                        className={
                          option.active
                            ? "videoFilterOption active"
                            : "videoFilterOption"
                        }
                      >
                        <span>{option.label}</span>
                        {option.active && (
                          <span>✓</span>
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="videoFilterGroup">
                    <strong>Duration</strong>

                    {[
                      ["any", "Any"],
                      ["short", "Under 4 minutes"],
                      ["medium", "4–20 minutes"],
                      ["long", "Over 20 minutes"],
                    ].map(([id, label]) => {
                      const active =
                        filterDuration === id;

                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setFilterDuration(
                              id as typeof filterDuration
                            );

                            if (id === "short") {
                              setResultFilter(
                                "shorts"
                              );
                            } else if (
                              id !== "any"
                            ) {
                              setResultFilter(
                                "video"
                              );
                            }
                          }}
                          className={
                            active
                              ? "videoFilterOption active"
                              : "videoFilterOption"
                          }
                        >
                          <span>{label}</span>
                          {active && (
                            <span>✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="videoFilterGroup">
                    <strong>Upload date</strong>

                    {[
                      ["any", "Any time"],
                      ["hour", "Last hour"],
                      ["today", "Today"],
                      ["week", "This week"],
                      ["month", "This month"],
                      ["year", "This year"],
                    ].map(([id, label]) => {
                      const active =
                        filterUploadDate === id;

                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            setFilterUploadDate(
                              id as typeof filterUploadDate
                            )
                          }
                          className={
                            active
                              ? "videoFilterOption active"
                              : "videoFilterOption"
                          }
                        >
                          <span>{label}</span>
                          {active && (
                            <span>✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="videoFilterGroup">
                    <strong>Prioritise</strong>

                    {[
                      ["relevance", "Relevance"],
                      ["viewCount", "Popularity"],
                      ["date", "Newest"],
                      ["rating", "Rating"],
                    ].map(([id, label]) => {
                      const active =
                        filterOrder === id;

                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            setFilterOrder(
                              id as typeof filterOrder
                            )
                          }
                          className={
                            active
                              ? "videoFilterOption active"
                              : "videoFilterOption"
                          }
                        >
                          <span>{label}</span>
                          {active && (
                            <span>✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="videoFilterGroup">
                    <strong>Features</strong>

                    {[
                      {
                        label: "Live",
                        active:
                          filterEvent === "live",
                        action: () => {
                          setResultFilter("video");
                          setFilterEvent(
                            filterEvent === "live"
                              ? "any"
                              : "live"
                          );
                        },
                      },
                      {
                        label: "HD",
                        active:
                          filterDefinition === "high",
                        action: () => {
                          setResultFilter("video");
                          setFilterDefinition(
                            filterDefinition === "high"
                              ? "any"
                              : "high"
                          );
                        },
                      },
                      {
                        label: "Subtitles/CC",
                        active:
                          filterCaption ===
                          "closedCaption",
                        action: () => {
                          setResultFilter("video");
                          setFilterCaption(
                            filterCaption ===
                              "closedCaption"
                              ? "any"
                              : "closedCaption"
                          );
                        },
                      },
                      {
                        label: "Creative Commons",
                        active:
                          filterLicense ===
                          "creativeCommon",
                        action: () => {
                          setResultFilter("video");
                          setFilterLicense(
                            filterLicense ===
                              "creativeCommon"
                              ? "any"
                              : "creativeCommon"
                          );
                        },
                      },
                      {
                        label: "3D",
                        active:
                          filterDimension === "3d",
                        action: () => {
                          setResultFilter("video");
                          setFilterDimension(
                            filterDimension === "3d"
                              ? "any"
                              : "3d"
                          );
                        },
                      },
                      {
                        label: "Embeddable",
                        active:
                          filterEmbeddable,
                        action: () => {
                          setResultFilter("video");
                          setFilterEmbeddable(
                            !filterEmbeddable
                          );
                        },
                      },
                    ].map((option) => (
                      <button
                        key={option.label}
                        type="button"
                        onClick={option.action}
                        className={
                          option.active
                            ? "videoFilterOption active"
                            : "videoFilterOption"
                        }
                      >
                        <span>{option.label}</span>
                        {option.active && (
                          <span>✓</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent:
                      "space-between",
                    gap: "10px",
                    marginTop: "13px",
                    paddingTop: "12px",
                    borderTop:
                      "1px solid rgba(148,163,184,0.15)",
                    flexWrap: "wrap",
                  }}
                >
                  <small
                    style={{
                      color:
                        "var(--muted)",
                    }}
                  >
                    Filters use official YouTube search options.
                  </small>

                  <div
                    style={{
                      display: "flex",
                      gap: "8px",
                    }}
                  >
                    <button
                      type="button"
                      className="secondaryButton"
                      onClick={() => {
                        resetFilterControls();
                        setActiveFilterQuery("");

                        void openFullResults(
                          "all",
                          ""
                        );
                      }}
                    >
                      Clear
                    </button>

                    <button
                      type="button"
                      className="primaryButton"
                      onClick={() =>
                        void openFullResults(
                          filtersRequireVideo()
                            ? "video"
                            : resultFilter
                        )
                      }
                    >
                      Apply filters →
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "15px",
                marginTop: "16px",
              }}
            >
              {filteredResults
                .slice(
                  0,
                  fullResultsView
                    ? filteredResults.length
                    : 24
                )
                .map(
                (result) => (
                  <button
                    key={`${result.type}-${result.id}`}
                    type="button"
                    onClick={() =>
                      openResult(result)
                    }
                    style={{
                      padding: 0,
                      overflow:
                        "hidden",
                      textAlign:
                        "left",
                      borderRadius:
                        "16px",
                      border:
                        "1px solid rgba(148,163,184,0.20)",
                      background:
                        "var(--surface)",
                      cursor:
                        "pointer",
                      boxShadow:
                        "0 10px 28px rgba(15,23,42,0.06)",
                    }}
                  >
                    <div
                      style={{
                        minHeight:
                          "150px",
                        display:
                          "grid",
                        placeItems:
                          "center",
                        position:
                          "relative",
                        background:
                          result.type ===
                          "channel"
                            ? "linear-gradient(135deg, rgba(37,99,235,0.12), rgba(124,58,237,0.12))"
                            : "#0f172a",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                      <img
                        src={
                          result.thumbnail
                        }
                        alt=""
                        loading="lazy"
                        style={{
                          display:
                            "block",
                          width:
                            result.type ===
                            "channel"
                              ? "112px"
                              : "100%",
                          height:
                            result.type ===
                            "channel"
                              ? "112px"
                              : "100%",
                          aspectRatio:
                            result.type ===
                            "channel"
                              ? "1"
                              : "16 / 9",
                          objectFit:
                            "cover",
                          borderRadius:
                            result.type ===
                            "channel"
                              ? "999px"
                              : 0,
                        }}
                      />

                      <span
                        style={{
                          position:
                            "absolute",
                          left: "9px",
                          top: "9px",
                          padding:
                            "5px 8px",
                          borderRadius:
                            "7px",
                          color:
                            "#ffffff",
                          background:
                            result.type ===
                            "channel"
                              ? "#2563eb"
                              : result.type ===
                                  "playlist"
                                ? "#7c3aed"
                                : isShortVideo(
                                      result
                                    )
                                  ? "linear-gradient(135deg, #ef4444, #dc2626)"
                                  : "rgba(0,0,0,0.74)",
                          fontSize:
                            "10px",
                          fontWeight:
                            900,
                          letterSpacing:
                            "0.08em",
                        }}
                      >
                        {resultTypeLabel(
                          result
                        )}
                      </span>
                    </div>

                    <div
                      style={{
                        padding:
                          "14px",
                      }}
                    >
                      <strong
                        style={{
                          display:
                            "block",
                          lineHeight:
                            1.4,
                        }}
                      >
                        {result.title}
                      </strong>

                      <div
                        style={{
                          marginTop:
                            "7px",
                          fontSize:
                            "12px",
                          opacity:
                            0.65,
                        }}
                      >
                        {result.type ===
                        "channel"
                          ? `${
                              result.subscribers ===
                              null
                                ? "Subscribers hidden"
                                : `${formatNumber(
                                    result.subscribers
                                  )} subscribers`
                            } · ${formatNumber(
                              result.videoCount
                            )} videos`
                          : result.type ===
                              "playlist"
                            ? `${result.channelTitle} · ${result.itemCount} videos`
                            : `${result.channelTitle} · ${formatNumber(
                                result.views
                              )} views`}
                      </div>
                    </div>
                  </button>
                )
              )}
            </div>

            {fullResultsView ? (
              <div
                ref={loadMoreSentinelRef}
                style={{
                  minHeight: "82px",
                  display: "grid",
                  placeItems: "center",
                  marginTop: "16px",
                }}
              >
                {loadingMore ? (
                  <div
                    className="commentBox"
                    style={{
                      width: "100%",
                      textAlign: "center",
                    }}
                  >
                    Loading more YouTube results...
                  </div>
                ) : nextPageToken ? (
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: 800,
                      opacity: 0.58,
                    }}
                  >
                    Scroll for more results ↓
                  </span>
                ) : (
                  <span
                    style={{
                      fontSize: "13px",
                      opacity: 0.55,
                    }}
                  >
                    You&apos;ve reached the end of the available results.
                  </span>
                )}
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  marginTop: "22px",
                }}
              >
                <button
                  type="button"
                  className="primaryButton"
                  onClick={() => {
                    void openFullResults(
                      resultFilter
                    );
                  }}
                  style={{
                    minWidth: "190px",
                    background:
                      "linear-gradient(135deg, #2563eb, #7c3aed)",
                    boxShadow:
                      "0 10px 28px rgba(37,99,235,0.20)",
                  }}
                >
                  {resultFilter === "video"
                    ? "See all videos →"
                    : resultFilter === "shorts"
                      ? "See all Shorts →"
                    : resultFilter === "channel"
                      ? "See all channels →"
                      : resultFilter === "playlist"
                        ? "See all playlists →"
                        : "See all results →"}
                </button>
              </div>
            )}
          </section>
        )}

      {(channelPage ||
        playlistPage) &&
        activeVideoCollection.length >
          0 && (
          <section
            style={{
              marginTop: "28px",
            }}
          >
            <div className="sectionHeading">
              <div>
                <span className="cardEyebrow">
                  {playlistPage
                    ? "PLAYLIST VIDEOS"
                    : "RECENT UPLOADS"}
                </span>
                <h2>
                  {playlistPage
                    ? "Videos in this playlist"
                    : "Latest from this channel"}
                </h2>

                {playlistPage && (
                  <button
                    type="button"
                    className="secondaryButton"
                    onClick={
                      togglePlaylistSaved
                    }
                    style={{
                      marginTop: "8px",
                    }}
                  >
                    {selectedPlaylistIsSaved
                      ? "Playlist saved ✓"
                      : "Save playlist"}
                  </button>
                )}
                {playlistPage && !selectedPlaylistIsSaved && (
                  <p style={{ marginTop: "6px", fontSize: "12px", opacity: 0.7 }}>
                    Save this playlist to reorder its videos and give them your own titles.
                  </p>
                )}
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "15px",
                marginTop: "14px",
              }}
            >
              {activeVideoCollection.map(
                (video, videoIndex) => {
                  const customTitle = playlistPage
                    ? playlistVideoTitles[playlistPage.playlist.id + ":" + video.id]
                    : undefined;
                  const canArrange = Boolean(playlistPage && selectedPlaylistIsSaved);
                  return (
                  <article
                    key={video.id + "-" + videoIndex}
                    data-playlist-video={video.id}
                    style={{
                      overflow: "hidden",
                      borderRadius: "16px",
                      border: "1px solid rgba(148,163,184,0.20)",
                      background: "var(--surface)",
                      opacity: draggingPlaylistVideoId === video.id ? 0.55 : 1,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => playVideo(video)}
                      style={{ display: "block", width: "100%", padding: 0, border: 0, textAlign: "left", background: "transparent", cursor: "pointer" }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                      <img src={video.thumbnail} alt="" loading="lazy" style={{ display: "block", width: "100%", aspectRatio: "16 / 9", objectFit: "cover" }} />
                      <div style={{ padding: "13px" }}>
                        <strong style={{ lineHeight: 1.4 }}>{customTitle ?? video.title}</strong>
                        {customTitle && (
                          <div style={{ marginTop: "4px", fontSize: "11px", opacity: 0.6 }}>Original: {video.title}</div>
                        )}
                        <div style={{ marginTop: "7px", fontSize: "12px", opacity: 0.65 }}>
                          {formatNumber(video.views)} views
                        </div>
                      </div>
                    </button>
                    {canArrange && editingPlaylistVideoId === video.id && (
                      <div style={{ padding: "0 13px 13px" }}>
                        <input
                          autoFocus
                          value={editingPlaylistTitle}
                          maxLength={120}
                          onChange={(e) => setEditingPlaylistTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") savePlaylistVideoTitle(video);
                            if (e.key === "Escape") setEditingPlaylistVideoId(null);
                          }}
                          placeholder="Enter a custom title"
                          style={{ width: "100%", boxSizing: "border-box", padding: "10px 11px", borderRadius: "9px", border: "1px solid rgba(148,163,184,0.30)" }}
                        />
                        <div style={{ display: "flex", gap: "7px", marginTop: "8px", flexWrap: "wrap" }}>
                          <button type="button" className="primaryButton" style={{ padding: "7px 11px" }} onClick={() => savePlaylistVideoTitle(video)}>Save title</button>
                          <button type="button" className="secondaryButton" style={{ padding: "7px 11px" }} onClick={() => setEditingPlaylistVideoId(null)}>Cancel</button>
                          {customTitle && (
                            <button type="button" className="secondaryButton" style={{ padding: "7px 11px" }} onClick={() => { setEditingPlaylistTitle(""); }}>Reset title</button>
                          )}
                        </div>
                      </div>
                    )}
                    {canArrange && (
                      <div style={{ display: "flex", gap: "7px", flexWrap: "wrap", padding: "0 13px 13px" }}>
                        <button
                          type="button" className="secondaryButton" aria-label="Drag to reorder" title="Drag to reorder"
                          style={{ padding: "7px 11px", touchAction: "none", cursor: "grab" }}
                          onPointerDown={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); setDraggingPlaylistVideoId(video.id); }}
                          onPointerMove={(e) => {
                            if (draggingPlaylistVideoId !== video.id) return;
                            const target = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-playlist-video]")?.getAttribute("data-playlist-video");
                            if (target && target !== video.id) reorderPlaylistVideo(video.id, target);
                          }}
                          onPointerUp={() => setDraggingPlaylistVideoId(null)}
                          onPointerCancel={() => setDraggingPlaylistVideoId(null)}
                        >⠿ Drag</button>
                        <button type="button" className="secondaryButton" aria-label="Move up" style={{ padding: "7px 11px" }} disabled={videoIndex === 0} onClick={() => movePlaylistVideo(video.id, -1)}>↑ Up</button>
                        <button type="button" className="secondaryButton" aria-label="Move down" style={{ padding: "7px 11px" }} disabled={videoIndex === activeVideoCollection.length - 1} onClick={() => movePlaylistVideo(video.id, 1)}>↓ Down</button>
                        <button type="button" className="secondaryButton" style={{ padding: "7px 11px" }} onClick={() => { setEditingPlaylistVideoId(video.id); setEditingPlaylistTitle(customTitle ?? video.title); }}>Rename</button>
                      </div>
                    )}
                  </article>
                  );
                }
              )}
            </div>
          </section>
        )}

      <section
        style={{
          marginTop: "32px",
          display: "none",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent:
              "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div>
            <span className="cardEyebrow">
              YOUR LIBRARY
            </span>
            <h2
              style={{
                marginBottom: 0,
              }}
            >
              Continue watching
            </h2>
          </div>

          <div
            style={{
              display: "flex",
              padding: "4px",
              gap: "4px",
              borderRadius: "12px",
              background:
                "rgba(148,163,184,0.10)",
            }}
          >
            {(
              [
                ["saved", "Saved"],
                [
                  "history",
                  "History",
                ],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  setLibraryView(id)
                }
                style={{
                  padding:
                    "8px 13px",
                  border: 0,
                  borderRadius:
                    "9px",
                  cursor:
                    "pointer",
                  fontWeight:
                    800,
                  color:
                    (libraryView as string) ===
                    id
                      ? "#ffffff"
                      : "#475569",
                  background:
                    (libraryView as string) ===
                    id
                      ? "linear-gradient(135deg, #2563eb, #7c3aed)"
                      : "transparent",
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {libraryVideos.length === 0 ? (
          <div
            className="youtubeComingSoon"
            style={{
              marginTop: "14px",
            }}
          >
            <h3>
              {(libraryView as string) === "saved"
                ? "No saved videos yet."
                : "No watch history yet."}
            </h3>

            <p>
              Search and play videos to
              build your personal library.
            </p>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "13px",
              marginTop: "14px",
            }}
          >
            {libraryVideos.map(
              (video) => (
                <button
                  key={video.id}
                  type="button"
                  onClick={() =>
                    playVideo(video)
                  }
                  style={{
                    display: "flex",
                    gap: "12px",
                    padding: "10px",
                    borderRadius:
                      "14px",
                    border:
                      "1px solid rgba(148,163,184,0.18)",
                    background:
                      "var(--surface)",
                    cursor:
                      "pointer",
                    textAlign:
                      "left",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                  <img
                    src={
                      video.thumbnail
                    }
                    alt=""
                    style={{
                      width:
                        "112px",
                      aspectRatio:
                        "16 / 9",
                      objectFit:
                        "cover",
                      borderRadius:
                        "9px",
                    }}
                  />

                  <span
                    style={{
                      minWidth: 0,
                    }}
                  >
                    <strong
                      style={{
                        display:
                          "-webkit-box",
                        overflow:
                          "hidden",
                        WebkitLineClamp:
                          2,
                        WebkitBoxOrient:
                          "vertical",
                        lineHeight:
                          1.35,
                      }}
                    >
                      {video.title}
                    </strong>

                    <small
                      style={{
                        display:
                          "block",
                        marginTop:
                          "6px",
                        opacity:
                          0.62,
                      }}
                    >
                      {
                        video.channelTitle
                      }
                    </small>
                  </span>
                </button>
              )
            )}
          </div>
        )}
      </section>
    </section>
  );
}

