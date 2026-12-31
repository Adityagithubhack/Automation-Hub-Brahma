"use client";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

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
        setVideos([]);
        setNextPageToken(null);

        const params =
          new URLSearchParams({
            home: "1",
            regionCode: "IN",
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

          throw new Error(
            data?.error ??
              "Home recommendations could not be loaded."
          );
        }

        setReconnectRequired(false);

        setVideos(
          Array.isArray(data.results)
            ? data.results
            : []
        );

        setNextPageToken(
          typeof data.nextPageToken ===
            "string"
            ? data.nextPageToken
            : null
        );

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

        setError(
          loadError instanceof Error
            ? loadError.message
            : "Home recommendations could not be loaded."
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
         5 * 60 * 1000
      );

    // explorer live visibility: applied
    document.addEventListener(
      "visibilitychange",
      refreshHomeIfVisible
    );

    return () => {
      window.clearInterval(timer);
      document.removeEventListener(
        "visibilitychange",
        refreshHomeIfVisible
      );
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

      const incoming =
        Array.isArray(data.results)
          ? data.results
          : [];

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

  const shorts =
    allShorts.slice(0, 8);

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
                onClick={() =>
                  setCategoryId(
                    category.id
                  )
                }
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
            className="secondaryButton"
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
            {reconnectRequired
              ? "YouTube connection expired"
              : "Home feed unavailable"}
          </h3>

          <p>
            {reconnectRequired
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
              Reconnect YouTube →
            </a>
          )}
        </div>
      )}

      {!loading &&
        shorts.length > 0 && (
          <section
            style={{
              marginBottom: "32px",
              padding:
                "20px 0 24px",
              borderTop:
                "1px solid rgba(148,163,184,0.16)",
              borderBottom:
                "1px solid rgba(148,163,184,0.16)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems:
                  "center",
                gap: "9px",
                marginBottom:
                  "14px",
              }}
            >
              <span
                style={{
                  color: "#dc2626",
                  fontSize: "22px",
                }}
              >
                ▶
              </span>

              <h3
                style={{
                  margin: 0,
                  fontSize: "20px",
                }}
              >
                Shorts
              </h3>

              <button
                type="button"
                className="secondaryButton"
                onClick={() =>
                  setShowAllShorts(true)
                }
                style={{
                  marginLeft: "auto",
                  padding: "8px 12px",
                  borderRadius: "9px",
                }}
              >
                See more →
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridAutoFlow:
                  "column",
                gridAutoColumns:
                  "minmax(160px, 205px)",
                gap: "14px",
                overflowX: "auto",
                paddingBottom:
                  "8px",
              }}
            >
              {shorts.map(
                (video, index) => (
                  <button
                    key={
                      video.id
                    }
                    type="button"
                    onClick={() =>
                      onPlayShorts ? onPlayShorts(allShorts, index) : onPlay(video)
                    }
                    style={{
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
                        }}
                      />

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
                            "rgba(0,0,0,0.82)",
                          fontSize:
                            "11px",
                          fontWeight:
                            800,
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
                          "10px",
                        overflow:
                          "hidden",
                        WebkitLineClamp:
                          2,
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
          </section>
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

      {nextPageToken &&
        !loading && (
          <div
            style={{
              display: "flex",
              justifyContent:
                "center",
              marginTop: "30px",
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
                ? "Loading more..."
                : "Load more videos"}
            </button>
          </div>
        )}
    </section>
  );
}
