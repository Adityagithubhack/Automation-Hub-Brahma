"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { clearSeen, filterUnseen, markSeen } from "@/lib/seen-feed";

type HomeVideo = {
  type: "video";
  id: string;
  title: string;
  description: string;
  channelTitle: string;
  channelId: string;
  publishedAt: string | null;
  thumbnail: string;
  duration: string | null;
  views: number;
  likes: number;
  comments: number;
};

type Props = {
  onPlay: (video: HomeVideo) => void;
  onPlayShorts?: (videos: HomeVideo[], index: number) => void;
  onOpenShortsFeed?: () => void;
  shortsFeedActive?: boolean;
};

const HOME_STATE_KEY =
  "brahma-video-explorer-home-state-v1";

const CATEGORIES = [
  { id: "", label: "All" },
  { id: "10", label: "Music" },
  { id: "20", label: "Gaming" },
  { id: "24", label: "Entertainment" },
  { id: "25", label: "News" },
  { id: "17", label: "Sports" },
  { id: "28", label: "Technology" },
  { id: "27", label: "Education" },
  { id: "23", label: "Comedy" },
  { id: "1", label: "Film" },
];

function durationSeconds(
  value: string | null
) {
  if (!value) {
    return 0;
  }

  const match =
    /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(
      value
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

function formatDuration(
  value: string | null
) {
  const total =
    durationSeconds(value);

  if (total <= 0) {
    return "";
  }

  const hours =
    Math.floor(total / 3600);

  const minutes =
    Math.floor(
      (total % 3600) / 60
    );

  const seconds =
    total % 60;

  if (hours > 0) {
    return (
      hours +
      ":" +
      String(minutes).padStart(2, "0") +
      ":" +
      String(seconds).padStart(2, "0")
    );
  }

  return (
    minutes +
    ":" +
    String(seconds).padStart(2, "0")
  );
}

function compactNumber(value: number) {
  return new Intl.NumberFormat(
    "en-IN",
    {
      notation: "compact",
      maximumFractionDigits: 1,
    }
  ).format(value);
}

function relativeDate(
  publishedAt: string | null
) {
  if (!publishedAt) {
    return "";
  }

  const difference =
    Date.now() -
    new Date(
      publishedAt
    ).getTime();

  const days =
    Math.max(
      0,
      Math.floor(
        difference / 86400000
      )
    );

  if (days === 0) {
    return "Today";
  }

  if (days === 1) {
    return "1 day ago";
  }

  if (days < 30) {
    return days + " days ago";
  }

  const months =
    Math.floor(days / 30);

  if (months < 12) {
    return (
      months +
      (months === 1
        ? " month ago"
        : " months ago")
    );
  }

  const years =
    Math.floor(months / 12);

  return (
    years +
    (years === 1
      ? " year ago"
      : " years ago")
  );
}

function uniqueVideos(
  videos: HomeVideo[]
) {
  const seen =
    new Set<string>();

  return videos.filter((video) => {
    if (
      !video.id ||
      seen.has(video.id)
    ) {
      return false;
    }

    seen.add(video.id);
    return true;
  });
}

export default function VideoExplorerHome({
  onPlay,
  onPlayShorts,
  onOpenShortsFeed,
  shortsFeedActive = false,
}: Props) {
  const [categoryId, setCategoryId] =
    useState("");

  const [videos, setVideos] =
    useState<HomeVideo[]>([]);

  const [nextPageToken, setNextPageToken] =
    useState<string | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [loadingMore, setLoadingMore] =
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

  const [
    homeRefreshKey,
    setHomeRefreshKey,
  ] = useState(0);

  const [
    homeLastUpdatedAt,
    setHomeLastUpdatedAt,
  ] = useState<number | null>(null);

  const [
    showAllShorts,
    setShowAllShorts,
  ] = useState(false);

  const [
    homeStateHydrated,
    setHomeStateHydrated,
  ] = useState(false);

  useEffect(() => {
    try {
      const raw =
        window.sessionStorage.getItem(
          HOME_STATE_KEY
        );

      if (raw) {
        const saved =
          JSON.parse(raw);

        if (
          typeof saved.categoryId ===
          "string"
        ) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
          setCategoryId(
            saved.categoryId
          );
        }

        if (
          Array.isArray(
            saved.videos
          )
        ) {
          setVideos(
            saved.videos
          );
        }

        setNextPageToken(
          typeof saved.nextPageToken ===
            "string"
            ? saved.nextPageToken
            : null
        );

        setShowAllShorts(
          saved.showAllShorts ===
            true
        );
      }
    } catch {
      window.sessionStorage.removeItem(
        HOME_STATE_KEY
      );
    } finally {
      setHomeStateHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!homeStateHydrated) {
      return;
    }

    const controller =
      new AbortController();

    async function loadHome() {
      try {
        setLoading(true);
        setError("");
        setReconnectRequired(false);
        setNeverConnected(false);

        // Persistent seed: reopening the site walks to a different
        // page of the chart instead of the same first page again.
        let persistentSeed = homeRefreshKey;
        try {
          const prev = Number(window.localStorage.getItem("brahma-home-seed-v1") ?? "0") || 0;
          persistentSeed = prev + 1;
          window.localStorage.setItem("brahma-home-seed-v1", String(persistentSeed));
        } catch { /* optional */ }
        const params =
          new URLSearchParams({
            home: "1",
            regionCode: "IN",
            seed: String(persistentSeed % 21),
          });

        if (categoryId) {
          params.set(
            "categoryId",
            categoryId
          );
        }

        const response =
          await fetch(
            "/api/youtube/explorer?" +
              params.toString(),
            {
              cache: "no-store",
              signal:
                controller.signal,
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
              "Home recommendations could not be loaded."
          );
        }

        setReconnectRequired(false);
        setNeverConnected(false);

        // Skip videos already shown on earlier visits; keep fetching
        // further pages until enough fresh videos are collected.
        let fresh: HomeVideo[] = filterUnseen(
          "videos",
          (Array.isArray(data.results) ? data.results : []) as HomeVideo[]
        );
        let token: string | null =
          typeof data.nextPageToken === "string" ? data.nextPageToken : null;
        // Show the first videos straight away; any top-up pages load
        // behind them instead of keeping Refresh waiting.
        if (fresh.length >= 12) {
          markSeen("videos", fresh.map((v) => v.id));
          setVideos(fresh);
          setNextPageToken(token);
          setLoading(false);
        }
        let attempts = 0;
        while (fresh.length < 30 && token && attempts < 2 && !controller.signal.aborted) {
          attempts += 1;
          const moreParams = new URLSearchParams({
            home: "1",
            regionCode: "IN",
            pageToken: token,
          });
          if (categoryId) moreParams.set("categoryId", categoryId);
          const moreResponse = await fetch(
            "/api/youtube/explorer?" + moreParams.toString(),
            { cache: "no-store", signal: controller.signal }
          );
          const moreData = await moreResponse.json();
          if (!moreResponse.ok) break;
          const moreFresh = filterUnseen(
            "videos",
            (Array.isArray(moreData.results) ? moreData.results : []) as HomeVideo[],
            new Set(fresh.map((v) => v.id))
          );
          fresh = [...fresh, ...moreFresh];
          token = typeof moreData.nextPageToken === "string" ? moreData.nextPageToken : null;
          if (moreFresh.length > 0) {
            markSeen("videos", moreFresh.map((v) => v.id));
            setVideos(fresh);
            setNextPageToken(token);
            setLoading(false);
          }
        }
        if (fresh.length < 24) {
          // Thin unseen pool: top up with earlier videos so Refresh
          // always shows a full page instead of only a few.
          const have = new Set(fresh.map((v) => v.id));
          const topUp = (Array.isArray(data.results) ? data.results : [])
            .filter((v: HomeVideo) => !have.has(v.id));
          fresh = [...fresh, ...topUp].slice(0, 30);
          if (fresh.length === 0) {
            clearSeen("videos");
            fresh = Array.isArray(data.results) ? data.results : [];
          }
        }
        try {
          window.localStorage.setItem(
            "brahma-home-fallback-v1",
            JSON.stringify(fresh.slice(0, 60))
          );
        } catch { /* optional */ }
        markSeen("videos", fresh.map((v) => v.id));
        setVideos(fresh);
        setNextPageToken(token);

        setHomeLastUpdatedAt(
          Date.now()
        );
      } catch (loadError) {
        if (
          loadError instanceof DOMException &&
          loadError.name ===
            "AbortError"
        ) {
          return;
        }

        const raw =
          loadError instanceof Error ? loadError.message : "";
        // Quota or network failure: repeat the last saved videos
        // instead of showing an empty page or a raw error.
        let restored = false;
        try {
          const saved = JSON.parse(
            window.localStorage.getItem("brahma-home-fallback-v1") ?? "[]"
          );
          if (Array.isArray(saved) && saved.length > 0) {
            setVideos(saved);
            restored = true;
          }
        } catch { /* optional */ }
        // No quota/error text is shown to the user at all.
        setError(
          /quota|daily limit/i.test(raw) || restored
            ? ""
            : raw || "Home recommendations could not be loaded. Please try again."
        );
      } finally {
        if (
          !controller.signal.aborted
        ) {
          setLoading(false);
        }
      }
    }

    void loadHome();

    return () => {
      controller.abort();
    };
  }, [
    categoryId,
    homeStateHydrated,
    homeRefreshKey,
  ]);

  useEffect(() => {
    if (!homeStateHydrated) {
      return;
    }

    const refreshHomeIfVisible = () => {
      if (
        document.visibilityState ===
        "visible"
      ) {
        setHomeRefreshKey(
          (current) => current + 1
        );
      }
    };

    const timer =
      window.setInterval(
        refreshHomeIfVisible,
         30 * 60 * 1000
      );

    return () => {
      window.clearInterval(timer);
    };
  }, [homeStateHydrated]);
    // explorer cleanup: applied

  useEffect(() => {
    if (!homeStateHydrated) {
      return;
    }

    window.sessionStorage.setItem(
      HOME_STATE_KEY,
      JSON.stringify({
        categoryId,
        videos:
          videos.slice(0, 150),
        nextPageToken,
        showAllShorts,
      })
    );
  }, [
    categoryId,
    videos,
    nextPageToken,
    showAllShorts,
    homeStateHydrated,
  ]);

  async function loadMore() {
    if (
      !nextPageToken ||
      loadingMore
    ) {
      return;
    }

    try {
      setLoadingMore(true);
      setError("");

      const params =
        new URLSearchParams({
          home: "1",
          regionCode: "IN",
          pageToken:
            nextPageToken,
        });

      if (categoryId) {
        params.set(
          "categoryId",
          categoryId
        );
      }

      const response =
        await fetch(
          "/api/youtube/explorer?" +
            params.toString(),
          {
            cache: "no-store",
          }
        );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "More videos could not be loaded."
        );
      }

      const incoming = filterUnseen(
        "videos",
        (Array.isArray(data.results) ? data.results : []) as HomeVideo[]
      );
      markSeen("videos", incoming.map((v: HomeVideo) => v.id));

      setVideos((current) =>
        uniqueVideos([
          ...current,
          ...incoming,
        ])
      );

      setNextPageToken(
        typeof data.nextPageToken ===
          "string"
          ? data.nextPageToken
          : null
      );
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "More videos could not be loaded."
      );
    } finally {
      setLoadingMore(false);
    }
  }

  // Unlimited scroll: load the next page automatically near the bottom.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadMoreRef = useRef(loadMore);
  loadMoreRef.current = loadMore;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !nextPageToken || loading) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMoreRef.current();
        }
      },
      { rootMargin: "900px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [nextPageToken, loading, videos.length]);

  const allShorts =
    useMemo(
      () =>
        videos.filter((video) => {
          const seconds =
            durationSeconds(
              video.duration
            );

          return (
            seconds > 0 &&
            seconds < 240
          );
        }),
      [videos]
    );

  const regularVideos =
    useMemo(() => {
      const longVideos =
        videos.filter((video) => {
          const seconds =
            durationSeconds(
              video.duration
            );

          return (
            seconds === 0 ||
            seconds >= 240
          );
        });

      return longVideos.length > 0
        ? longVideos
        : videos;
    }, [videos]);

  if (showAllShorts) {
    return (
      <section
        aria-label="All Shorts"
        style={{
          marginTop: "22px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent:
              "space-between",
            gap: "14px",
            flexWrap: "wrap",
            marginBottom: "20px",
          }}
        >
          <div>
            <span className="cardEyebrow">
              VIDEO EXPLORER
            </span>

            <h2
              style={{
                margin:
                  "7px 0 4px",
              }}
            >
              Shorts
            </h2>

            <p
              style={{
                margin: 0,
                opacity: 0.68,
              }}
            >
              Quick videos from your
              current Home feed.
            </p>
          </div>

          <button
            type="button"
            className="secondaryButton"
            onClick={() =>
              setShowAllShorts(false)
            }
          >
            ← Back to Home
          </button>
        </div>

        {allShorts.length === 0 ? (
          <div className="youtubeComingSoon">
            <h3>
              No Shorts available yet
            </h3>
            <p>
              Load another page to find
              more quick videos.
            </p>
          </div>
        ) : (
          <div
            className="veVideoGrid"
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fill, minmax(165px, 1fr))",
              gap: "22px 14px",
              alignItems: "start",
            }}
          >
            {allShorts.map(
              (video, index) => (
                <button
                  key={video.id}
                  type="button"
                  onClick={() =>
                    onPlayShorts ? onPlayShorts(allShorts, index) : onPlay(video)
                  }
                  style={{
                    minWidth: 0,
                    padding: 0,
                    border: 0,
                    textAlign:
                      "left",
                    background:
                      "transparent",
                    cursor:
                      "pointer",
                  }}
                >
                  <div
                    style={{
                      position:
                        "relative",
                      aspectRatio:
                        "9 / 16",
                      maxHeight:
                        "420px",
                      overflow:
                        "hidden",
                      borderRadius:
                        "14px",
                      background:
                        "#0f172a",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                    <img
                      src={video.thumbnail}
                      data-fallback={
                        video.thumbnail
                      }
                      onError={(event) => {
                        const fallback =
                          event.currentTarget
                            .dataset.fallback;

                        if (
                          fallback &&
                          event.currentTarget
                            .src !== fallback
                        ) {
                          event.currentTarget.src =
                            fallback;
                        }
                      }}
                      alt={video.title}
                      loading="lazy"
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit:
                          "cover",
                      }}
                    />

                    <span
                      style={{
                        position:
                          "absolute",
                        right: "8px",
                        bottom: "8px",
                        padding:
                          "4px 7px",
                        borderRadius:
                          "6px",
                        color:
                          "#ffffff",
                        background:
                          "rgba(0,0,0,0.80)",
                        fontSize:
                          "10px",
                        fontWeight:
                          900,
                      }}
                    >
                      SHORTS
                    </span>
                  </div>

                  <strong
                    style={{
                      display:
                        "-webkit-box",
                      marginTop:
                        "9px",
                      overflow:
                        "hidden",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient:
                        "vertical",
                      color:
                        "var(--text)",
                      fontSize:
                        "14px",
                      lineHeight:
                        1.35,
                    }}
                  >
                    {video.title}
                  </strong>

                  <span
                    style={{
                      display:
                        "block",
                      marginTop:
                        "5px",
                      color:
                        "#64748b",
                      fontSize:
                        "12px",
                    }}
                  >
                    {compactNumber(
                      video.views
                    )}{" "}
                    views
                  </span>
                </button>
              )
            )}
          </div>
        )}

        {nextPageToken && (
          <div
            style={{
              display: "flex",
              justifyContent:
                "center",
              marginTop: "28px",
            }}
          >
            <button
              type="button"
              className="secondaryButton"
              disabled={loadingMore}
              onClick={() =>
                void loadMore()
              }
            >
              {loadingMore
                ? "Loading Shorts..."
                : "Load more Shorts"}
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      className="veHome"
      aria-label="Video Explorer Home"
      style={{
        marginTop: "22px",
      }}
    >
      <div
        className="veCategoryRail"
        style={{
          display: "flex",
          gap: "9px",
          overflowX: "auto",
          paddingBottom: "10px",
          scrollbarWidth: "thin",
        }}
      >
        {CATEGORIES.map(
          (category) => {
            const active =
              categoryId ===
              category.id;

            return (
              <button
                key={
                  category.id ||
                  "all"
                }
                type="button"
                onClick={() => {
                  setHomeRefreshKey(0);
                  setCategoryId(category.id);
                }}
                style={{
                  flex: "0 0 auto",
                  padding:
                    "9px 14px",
                  borderRadius:
                    "10px",
                  border:
                    active
                      ? "1px solid transparent"
                      : "1px solid var(--border)",
                  color:
                    active
                      ? "#ffffff"
                      : "var(--text)",
                  background:
                    active
                      ? "linear-gradient(135deg, #2563eb, #7c3aed)"
                      : "var(--surface)",
                  fontWeight: 800,
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                {category.label}
              </button>
            );
          }
        )}
      </div>

      <div
        className="veHomeHeader"
        style={{
          display: "flex",
          justifyContent:
            "space-between",
          alignItems: "end",
          gap: "14px",
          marginTop: "12px",
          marginBottom: "16px",
          flexWrap: "wrap",
          minWidth: 0,
        }}
      >
        <div>
          <span className="cardEyebrow">
            VIDEO EXPLORER HOME
          </span>

          <h2
            style={{
              margin:
                "7px 0 4px",
            }}
          >
            Recommended for you
          </h2>

          <p
            style={{
              margin: 0,
              opacity: 0.68,
            }}
          >
            Popular videos from YouTube
            in India.
          </p>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          {homeLastUpdatedAt && (
            <span
              style={{
                fontSize: "12px",
                opacity: 0.58,
                whiteSpace: "normal",
              }}
            >
              Updated{" "}
              {new Date(
                homeLastUpdatedAt
              ).toLocaleTimeString(
                [],
                {
                  hour: "2-digit",
                  minute: "2-digit",
                }
              )}
            </span>
          )}

          <button
            type="button"
            className="secondaryButton veRefreshButton"
            disabled={loading}
            onClick={() =>
              setHomeRefreshKey(
                (current) =>
                  current + 1
              )
            }
            style={{
              minWidth: "108px",
              minHeight: "38px",
            }}
          >
            {loading
              ? "Refreshing..."
              : "↻ Refresh"}
          </button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Videos or Shorts"
        style={{
          display: "flex",
          gap: "8px",
          marginBottom: "16px",
          padding: "5px",
          borderRadius: "999px",
          border: "1px solid var(--border)",
          background: "var(--surface)",
          maxWidth: "340px",
          boxSizing: "border-box",
        }}
      >
        {(
          [
            ["videos", "Videos"],
            ["shorts", "Shorts"],
          ] as const
        ).map(([id, label]) => {
          const active =
            id === "shorts"
              ? shortsFeedActive
              : !shortsFeedActive;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? "active" : ""}
              onClick={() => {
                if (id === "shorts") {
                  if (onPlayShorts && allShorts.length > 0) {
                    onPlayShorts(allShorts, 0);
                  } else {
                    onOpenShortsFeed?.();
                  }
                }
              }}
              style={{
                flex: "1 1 0",
                minWidth: 0,
                minHeight: "40px",
                padding: "9px 14px",
                borderRadius: "999px",
                border: active
                  ? "1px solid transparent"
                  : "1px solid transparent",
                color: active ? "#ffffff" : "var(--text)",
                background: active
                  ? "linear-gradient(135deg, #2563eb, #7c3aed)"
                  : "transparent",
                fontWeight: 800,
                fontSize: "13px",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {active ? "✓ " : ""}
              {label}
            </button>
          );
        })}
      </div>

      {loading && (
        <div
          className="veVideoGrid"
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fill, minmax(250px, 1fr))",
            gap: "24px 16px",
          }}
        >
          {Array.from({
            length: 8,
          }).map((_, index) => (
            <div key={index}>
              <div
                style={{
                  aspectRatio:
                    "16 / 9",
                  borderRadius:
                    "14px",
                  background:
                    "var(--surface-raised)",
                }}
              />

              <div
                style={{
                  width: "82%",
                  height: "13px",
                  marginTop: "12px",
                  borderRadius:
                    "999px",
                  background:
                    "var(--surface-raised)",
                }}
              />
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div
          className="youtubeComingSoon"
          style={{
            marginTop: "14px",
          }}
        >
          <h3>
            {neverConnected
              ? "Connect your YouTube channel"
              : reconnectRequired
                ? "YouTube connection expired"
                : "Home feed unavailable"}
          </h3>

          <p>
            {neverConnected
              ? "Connect YouTube to see your Home feed here."
              : reconnectRequired
                ? "Reconnect YouTube to refresh your Home feed."
                : error}
          </p>

          {reconnectRequired && (
            <a
              href="/api/connect/youtube"
              className="primaryButton"
              style={{
                display: "inline-flex",
                marginTop: "10px",
                textDecoration: "none",
              }}
            >
              {neverConnected
                ? "Connect YouTube →"
                : "Reconnect YouTube →"}
            </a>
          )}
        </div>
      )}

      {!loading &&
        regularVideos.length > 0 && (
          <div
            className="veVideoGrid"
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fill, minmax(250px, 1fr))",
              gap: "26px 16px",
            }}
          >
            {regularVideos.map(
              (video) => (
                <button
                  key={video.id}
                  type="button"
                  onClick={() =>
                    onPlay(video)
                  }
                  style={{
                    minWidth: 0,
                    padding: 0,
                    border: 0,
                    textAlign:
                      "left",
                    background:
                      "transparent",
                    cursor:
                      "pointer",
                  }}
                >
                  <div
                    style={{
                      position:
                        "relative",
                      aspectRatio:
                        "16 / 9",
                      overflow:
                        "hidden",
                      borderRadius:
                        "14px",
                      background:
                        "#0f172a",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                    <img
                      src={
                        video.thumbnail
                      }
                      alt={
                        video.title
                      }
                      loading="lazy"
                      style={{
                        width:
                          "100%",
                        height:
                          "100%",
                        objectFit:
                          "cover",
                        transition:
                          "transform 180ms ease",
                      }}
                    />

                    {formatDuration(
                      video.duration
                    ) && (
                      <span
                        style={{
                          position:
                            "absolute",
                          right:
                            "8px",
                          bottom:
                            "8px",
                          padding:
                            "4px 6px",
                          borderRadius:
                            "6px",
                          color:
                            "#ffffff",
                          background:
                            "rgba(0,0,0,0.84)",
                          fontSize:
                            "11px",
                          fontWeight:
                            800,
                        }}
                      >
                        {formatDuration(
                          video.duration
                        )}
                      </span>
                    )}
                  </div>

                  <strong
                    style={{
                      display:
                        "-webkit-box",
                      marginTop:
                        "11px",
                      overflow:
                        "hidden",
                      WebkitLineClamp:
                        2,
                      WebkitBoxOrient:
                        "vertical",
                      color:
                        "var(--text)",
                      fontSize:
                        "15px",
                      lineHeight:
                        1.4,
                    }}
                  >
                    {video.title}
                  </strong>

                  <span
                    style={{
                      display:
                        "block",
                      marginTop:
                        "6px",
                      color:
                        "#64748b",
                      fontSize:
                        "12px",
                    }}
                  >
                    {
                      video.channelTitle
                    }
                  </span>

                  <span
                    style={{
                      display:
                        "block",
                      marginTop:
                        "3px",
                      color:
                        "#64748b",
                      fontSize:
                        "12px",
                    }}
                  >
                    {compactNumber(
                      video.views
                    )}{" "}
                    views
                    {relativeDate(
                      video.publishedAt
                    )
                      ? " · " +
                        relativeDate(
                          video.publishedAt
                        )
                      : ""}
                  </span>
                </button>
              )
            )}
          </div>
        )}

      {!loading &&
        !error &&
        videos.length === 0 && (
          <div className="youtubeComingSoon">
            <h3>
              No recommendations found
            </h3>
            <p>
              Try another Home category.
            </p>
          </div>
        )}

      {!loading && (
        <div
          ref={sentinelRef}
          style={{
            display: "flex",
            justifyContent: "center",
            marginTop: "30px",
            minHeight: "44px",
          }}
        >
          {nextPageToken ? (
            <button
              type="button"
              className="secondaryButton"
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {loadingMore ? "Loading more videos…" : "Load more videos"}
            </button>
          ) : (
            <span style={{ opacity: 0.6, fontSize: "13px" }}>
              You are all caught up. Tap Refresh for new videos.
            </span>
          )}
        </div>
      )}
    </section>
  );
}
