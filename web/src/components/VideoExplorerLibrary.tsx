"use client";

import {
  useEffect,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";

type LibraryVideo = {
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

type LibraryPlaylist = {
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

type LibraryItem =
  | LibraryVideo
  | LibraryPlaylist;

type LibraryView =
  | "saved"
  | "history"
  | "notes"
  | "channels";

type FavouriteChannel = { id: string; title: string; thumbnail: string };

type NoteGroup = {
  video: LibraryVideo;
  notes: { at: number; text: string; index: number }[];
};

function formatNoteTime(total: number) {
  const t = Math.max(0, Math.floor(total));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

const SAVED_NAMES_KEY =
  "brahma-video-explorer-custom-names-v1";

const LIBRARY_STATE_KEY =
  "brahma-video-explorer-library-state-v1";

type LibraryFilter =
  | "all"
  | "video"
  | "shorts"
  | "playlist";

type Props = {
  view: LibraryView;
  savedVideos: LibraryVideo[];
  savedPlaylists: LibraryPlaylist[];
  history: LibraryVideo[];
  onNavigate: (
    view: "home" | LibraryView
  ) => void;
  onOpen: (item: LibraryItem) => void;
  onRemove: (
    item: LibraryItem,
    source: LibraryView
  ) => void;
  onClearHistory: () => void;
  onReorderSaved?: (items: LibraryItem[]) => void;
  noteGroups?: NoteGroup[];
  onOpenNote?: (video: LibraryVideo, at: number) => void;
  onDeleteNote?: (videoId: string, index: number) => void;
  favouriteChannels?: FavouriteChannel[];
  favouriteVideos?: LibraryVideo[];
  onToggleFavouriteChannel?: (channel: FavouriteChannel) => void;
  onOpenChannel?: (channelId: string) => void;
};

function durationSeconds(
  duration: string | null
) {
  if (!duration) return 0;

  const match =
    /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(
      duration
    );

  if (!match) return 0;

  return (
    Number(match[1] ?? 0) * 3600 +
    Number(match[2] ?? 0) * 60 +
    Number(match[3] ?? 0)
  );
}

function isShort(
  item: LibraryItem
) {
  return (
    item.type === "video" &&
    durationSeconds(item.duration) > 0 &&
    durationSeconds(item.duration) < 240
  );
}

function formatNumber(value: number) {
  return new Intl.NumberFormat(
    "en-IN",
    {
      notation: "compact",
      maximumFractionDigits: 1,
    }
  ).format(value);
}

export default function VideoExplorerLibrary({
  view,
  savedVideos,
  savedPlaylists,
  history,
  onNavigate,
  onOpen,
  onRemove,
  onClearHistory,
  onReorderSaved,
  noteGroups = [],
  onOpenNote,
  onDeleteNote,
  favouriteChannels = [],
  favouriteVideos = [],
  onToggleFavouriteChannel,
  onOpenChannel,
}: Props) {
  const [draggingSavedKey, setDraggingSavedKey] = useState<string | null>(null);
  function moveSavedItem(item: LibraryItem, direction: -1 | 1) {
    const list = [...items];
    const from = list.findIndex((entry) => itemKey(entry) === itemKey(item));
    const to = from + direction;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    onReorderSaved?.(list);
  }
  function reorderSavedItem(fromKey: string, toKey: string) {
    if (fromKey === toKey) return;
    const list = [...items];
    const from = list.findIndex((entry) => itemKey(entry) === fromKey);
    const to = list.findIndex((entry) => itemKey(entry) === toKey);
    if (from < 0 || to < 0) return;
    list.splice(to, 0, list.splice(from, 1)[0]);
    onReorderSaved?.(list);
  }
  const [search, setSearch] =
    useState("");

  const [filter, setFilter] =
    useState<LibraryFilter>("all");

  const [
    loadedLibraryView,
    setLoadedLibraryView,
  ] = useState<LibraryView | null>(
    null
  );

  const [
    customNames,
    setCustomNames,
  ] = useState<
    Record<string, string>
  >({});

  const [
    editingKey,
    setEditingKey,
  ] = useState<string | null>(
    null
  );

  const [
    editingName,
    setEditingName,
  ] = useState("");

  const [
    pendingRemoval,
    setPendingRemoval,
  ] =
    useState<LibraryItem | null>(
      null
    );

  const [
    confirmClearHistory,
    setConfirmClearHistory,
  ] = useState(false);

  useEffect(() => {
    try {
      const raw =
        window.localStorage.getItem(
          SAVED_NAMES_KEY
        );

      if (raw) {
        const parsed =
          JSON.parse(raw);

        if (
          parsed &&
          typeof parsed ===
            "object" &&
          !Array.isArray(parsed)
        ) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
          setCustomNames(parsed);
        }
      }
    } catch {
      window.localStorage.removeItem(
        SAVED_NAMES_KEY
      );
    }
  }, []);

  useEffect(() => {
    try {
      const raw =
        window.sessionStorage.getItem(
          LIBRARY_STATE_KEY
        );

      const saved =
        raw
          ? JSON.parse(raw)
          : {};

      const viewState =
        saved?.[view];

      const nextSearch =
        typeof viewState?.search ===
          "string"
          ? viewState.search
          : "";

      const nextFilter =
        viewState?.filter ===
          "video" ||
        viewState?.filter ===
          "shorts" ||
        viewState?.filter ===
          "playlist"
          ? viewState.filter
          : "all";

      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
      setSearch(nextSearch);

      setFilter(
        view === "history" &&
        nextFilter === "playlist"
          ? "all"
          : nextFilter
      );
    } catch {
      setSearch("");
      setFilter("all");
    } finally {
      setLoadedLibraryView(view);
    }
  }, [view]);

  useEffect(() => {
    if (
      loadedLibraryView !== view
    ) {
      return;
    }

    try {
      const raw =
        window.sessionStorage.getItem(
          LIBRARY_STATE_KEY
        );

      const saved =
        raw
          ? JSON.parse(raw)
          : {};

      window.sessionStorage.setItem(
        LIBRARY_STATE_KEY,
        JSON.stringify({
          ...saved,
          [view]: {
            search,
            filter,
          },
        })
      );
    } catch {
      // Library state is optional.
    }
  }, [
    view,
    search,
    filter,
    loadedLibraryView,
  ]);

  const items = useMemo(
    () =>
      view === "saved"
        ? [...savedVideos, ...savedPlaylists]
        : view === "history"
          ? history
          : [],
    [view, savedVideos, savedPlaylists, history]
  );

  const filteredItems =
    useMemo(() => {
      const normalized =
        search.trim().toLowerCase();

      return items.filter((item) => {
        if (
          filter === "video" &&
          (item.type !== "video" ||
            isShort(item))
        ) {
          return false;
        }

        if (
          filter === "shorts" &&
          !isShort(item)
        ) {
          return false;
        }

        if (
          filter === "playlist" &&
          item.type !== "playlist"
        ) {
          return false;
        }

        if (!normalized) {
          return true;
        }

        const itemKey =
          item.type + ":" + item.id;

        const searchable = [
          customNames[itemKey] ?? "",
          item.title,
          item.description,
          item.channelTitle,
        ]
          .join(" ")
          .toLowerCase();

        return searchable.includes(
          normalized
        );
      });
    }, [
      items,
      filter,
      search,
      customNames,
    ]);

  const canReorderSaved = view === "saved" && !search.trim() && filter === "all" && Boolean(onReorderSaved);

  const filteredNoteGroups = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return noteGroups;
    return noteGroups
      .map((group) => ({
        ...group,
        notes: group.notes.filter((note) =>
          [group.video.title, group.video.channelTitle, note.text].join(" ").toLowerCase().includes(normalized)
        ),
      }))
      .filter((group) => group.notes.length > 0);
  }, [noteGroups, search]);
  const filteredNoteCount = filteredNoteGroups.reduce((sum, group) => sum + group.notes.length, 0);
  const filteredChannels = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return favouriteChannels;
    return favouriteChannels.filter((c) => c.title.toLowerCase().includes(normalized));
  }, [favouriteChannels, search]);
  const filteredFavouriteVideos = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return favouriteVideos;
    return favouriteVideos.filter((v) => [v.title, v.channelTitle].join(" ").toLowerCase().includes(normalized));
  }, [favouriteVideos, search]);

  function itemKey(
    item: LibraryItem
  ) {
    return (
      item.type + ":" + item.id
    );
  }

  function persistCustomNames(
    next: Record<string, string>
  ) {
    setCustomNames(next);

    window.localStorage.setItem(
      SAVED_NAMES_KEY,
      JSON.stringify(next)
    );
  }

  function beginRename(
    item: LibraryItem
  ) {
    const key = itemKey(item);

    setEditingKey(key);

    setEditingName(
      customNames[key] ??
        item.title
    );
  }

  function cancelRename() {
    setEditingKey(null);
    setEditingName("");
  }

  function saveCustomName(
    item: LibraryItem
  ) {
    const key = itemKey(item);

    const value =
      editingName.trim().slice(
        0,
        80
      );

    const next = {
      ...customNames,
    };

    if (
      !value ||
      value === item.title
    ) {
      delete next[key];
    } else {
      next[key] = value;
    }

    persistCustomNames(next);
    cancelRename();
  }

  function removeItem(
    item: LibraryItem
  ) {
    if (view === "saved") {
      const key = itemKey(item);

      if (customNames[key]) {
        const next = {
          ...customNames,
        };

        delete next[key];

        persistCustomNames(next);
      }
    }

    onRemove(item, view);
  }

  return (
    <section className="contentSection">
      <div className="pageIntro brahmaPageHero veHero">
        <div
          style={{
            display: "flex",
            flexWrap: "nowrap",
            overflowX: "auto",
            scrollbarWidth: "none",
            WebkitOverflowScrolling: "touch",
            maxWidth: "100%",
            boxSizing: "border-box",
            gap: "10px",
            alignItems: "center",
            paddingBottom: "2px",
          }}
        >
          {(
            [
              ["home", "Home"],
              ["saved", "Saved"],
              ["history", "History"],
              ["notes", "Notes"],
              ["channels", "Channels"],
            ] as const
          ).map(([id, label]) => {
            const active =
              id === view;

            return (
              <button
                key={id}
                type="button"
                className={`secondaryButton explorerViewTab ${active ? "active" : ""}`}
                onClick={() =>
                  onNavigate(id)
                }
                style={{
                  flex: "0 0 auto",
                  padding: "12px 15px",
                  color: active
                    ? "#ffffff"
                    : undefined,
                  background: active
                    ? "linear-gradient(135deg, #2563eb, #7c3aed)"
                    : undefined,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {view === "history" &&
          history.length > 0 && (
            <button
              type="button"
              className="secondaryButton"
              onClick={() =>
                setConfirmClearHistory(
                  true
                )
              }
            >
              Clear history
            </button>
          )}

        <span className="cardEyebrow" style={{ display: "block", marginTop: "20px" }}>
          {view === "saved"
            ? "YOUR LIBRARY"
            : view === "notes"
              ? "YOUR NOTES"
              : view === "channels"
                ? "YOUR CHANNELS"
                : "WATCH ACTIVITY"}
        </span>

        <h2>
          {view === "saved"
            ? "Saved items"
            : view === "notes"
              ? "Video notes"
              : view === "channels"
                ? "Favourite channels"
                : "Watch history"}
        </h2>

        <p>
          {view === "saved"
            ? "Find and manage your saved videos, Shorts and playlists."
            : view === "notes"
              ? "Every timestamp note you saved, grouped by video. Tap a time to play from there."
              : view === "channels"
                ? "Channels you marked as favourite, with their latest videos."
                : "Videos you recently watched inside Brahma."}
        </p>

        <input
          type="search"
          value={search}
          onChange={(event) =>
            setSearch(
              event.target.value
            )
          }
          placeholder={
            view === "saved"
              ? "Search saved items"
              : view === "notes"
                ? "Search notes"
                : view === "channels"
                  ? "Search favourite channels"
                  : "Search watch history"
          }
          style={{
            width: "100%",
            marginTop: "20px",
            padding: "14px 16px",
            borderRadius: "13px",
            border:
              "1px solid rgba(148,163,184,0.28)",
            background: "var(--surface)",
            fontSize: "15px",
            outline: "none",
            boxSizing:
              "border-box",
            minWidth: 0,
          }}
        />
      </div>

      {view !== "notes" && view !== "channels" && (
      <div
        className="veLibraryChips"
        style={{
          display: "flex",
          gap: "8px",
          marginTop: "18px",
          overflowX: "auto",
          paddingBottom: "6px",
        }}
      >
        {(
          view === "saved"
            ? ([
                ["all", "All"],
                ["video", "Videos"],
                ["shorts", "Shorts"],
                [
                  "playlist",
                  "Playlists",
                ],
              ] as const)
            : ([
                ["all", "All"],
                ["video", "Videos"],
                ["shorts", "Shorts"],
              ] as const)
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() =>
              setFilter(id)
            }
            style={{
              flex: "0 0 auto",
              padding: "8px 13px",
              borderRadius: "9px",
              border:
                filter === id
                  ? "1px solid #0f172a"
                  : "1px solid rgba(148,163,184,0.20)",
              color:
                filter === id
                  ? "#ffffff"
                  : "#475569",
              background:
                filter === id
                  ? "#0f172a"
                  : "#ffffff",
              fontSize: "12px",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      <div
        style={{
          marginTop: "8px",
          marginBottom: "15px",
          color: "#64748b",
          fontSize: "12px",
          fontWeight: 700,
        }}
      >
        {view === "notes" ? (
          <>{filteredNoteCount} {filteredNoteCount === 1 ? "note" : "notes"}</>
        ) : view === "channels" ? (
          <>{filteredChannels.length} {filteredChannels.length === 1 ? "channel" : "channels"}</>
        ) : (
          <>{filteredItems.length}{" "}{filteredItems.length === 1 ? "item" : "items"}</>
        )}
      </div>

      {view === "channels" ? (
        filteredChannels.length === 0 ? (
          <div className="youtubeComingSoon">
            <h3>{search ? "No matching channels found." : "No favourite channels yet."}</h3>
            <p>{search ? "Try another channel name." : "Open a video or channel and tap Favourite channel. It will appear here with its latest videos."}</p>
          </div>
        ) : (
          <div style={{ display: "grid", gap: "18px", minWidth: 0 }}>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "12px", minWidth: 0 }}>
              {filteredChannels.map((channel) => (
                <article key={channel.id} style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap", minWidth: 0, overflow: "hidden", borderRadius: "16px", border: "1px solid rgba(148,163,184,0.18)", background: "var(--surface)", padding: "14px", boxSizing: "border-box" }}>
                  {channel.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN), CSS-sized
                    <img src={channel.thumbnail} alt="" loading="lazy" style={{ width: "52px", height: "52px", borderRadius: "50%", objectFit: "cover", flex: "0 0 auto" }} />
                  ) : (
                    <span aria-hidden="true" style={{ width: "52px", height: "52px", borderRadius: "50%", flex: "0 0 auto", display: "grid", placeItems: "center", background: "linear-gradient(135deg, #2563eb, #7c3aed)", color: "#ffffff", fontWeight: 900, fontSize: "20px" }}>{channel.title.trim().charAt(0).toUpperCase() || "★"}</span>
                  )}
                  <strong style={{ flex: "1 1 160px", minWidth: 0, color: "var(--text)", fontSize: "15px", lineHeight: 1.4, overflowWrap: "anywhere" }}>{channel.title}</strong>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", minWidth: 0 }}>
                    <button type="button" onClick={() => onOpenChannel?.(channel.id)} style={{ padding: "9px 14px", borderRadius: "999px", border: 0, background: "linear-gradient(135deg, #2563eb, #7c3aed)", color: "#ffffff", fontSize: "12.5px", fontWeight: 900, cursor: "pointer" }}>Open channel</button>
                    <button type="button" aria-label={`Remove ${channel.title} from favourites`} onClick={() => onToggleFavouriteChannel?.(channel)} style={{ padding: "9px 14px", borderRadius: "999px", border: "1px solid rgba(148,163,184,0.35)", background: "var(--surface)", color: "var(--text)", fontSize: "12.5px", fontWeight: 800, cursor: "pointer" }}>★ Remove</button>
                  </div>
                </article>
              ))}
            </div>
            {filteredFavouriteVideos.length > 0 && (
              <section style={{ minWidth: 0 }}>
                <h3 style={{ margin: "0 0 10px", fontSize: "16px", color: "var(--text)" }}>Latest from favourite channels</h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(230px, 100%), 1fr))", gap: "14px", minWidth: 0 }}>
                  {filteredFavouriteVideos.map((video) => (
                    <button key={video.id} type="button" onClick={() => onOpen(video)} style={{ minWidth: 0, textAlign: "left", padding: 0, border: "1px solid rgba(148,163,184,0.25)", borderRadius: "14px", overflow: "hidden", background: "var(--surface)", color: "var(--text)", cursor: "pointer" }}>
                      {video.thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN), CSS-sized
                        <img src={video.thumbnail} alt="" loading="lazy" style={{ width: "100%", aspectRatio: "16/9", objectFit: "cover", display: "block" }} />
                      ) : null}
                      <span style={{ display: "block", padding: "9px 10px", fontSize: "12.5px", fontWeight: 750, lineHeight: 1.35, overflowWrap: "anywhere" }}>{video.title}</span>
                      <span style={{ display: "block", padding: "0 10px 10px", fontSize: "11.5px", color: "var(--muted)", overflowWrap: "anywhere" }}>{video.channelTitle}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )
      ) : view === "notes" ? (
        filteredNoteGroups.length === 0 ? (
          <div className="youtubeComingSoon">
            <h3>{search ? "No matching notes found." : "No notes yet."}</h3>
            <p>{search ? "Try another word from a note, title or channel." : "Open a video and add a note at any moment. It will appear here."}</p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "14px", minWidth: 0 }}>
            {filteredNoteGroups.map((group) => (
              <article key={group.video.id} style={{ minWidth: 0, overflow: "hidden", borderRadius: "16px", border: "1px solid rgba(148,163,184,0.18)", background: "var(--surface)", padding: "14px", boxSizing: "border-box" }}>
                <div style={{ display: "flex", gap: "12px", alignItems: "center", minWidth: 0, flexWrap: "wrap" }}>
                  {group.video.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN), CSS-sized
                    <img src={group.video.thumbnail} alt="" loading="lazy" style={{ width: "112px", maxWidth: "38vw", aspectRatio: "16 / 9", objectFit: "cover", borderRadius: "10px", flex: "0 1 auto" }} />
                  ) : null}
                  <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                    <strong style={{ display: "block", color: "var(--text)", fontSize: "14.5px", lineHeight: 1.4, overflowWrap: "anywhere" }}>{group.video.title}</strong>
                    <small style={{ display: "block", marginTop: "4px", color: "var(--muted)", overflowWrap: "anywhere" }}>{group.video.channelTitle} · {group.notes.length} {group.notes.length === 1 ? "note" : "notes"}</small>
                  </div>
                </div>
                <div style={{ display: "grid", gap: "8px", marginTop: "12px", minWidth: 0 }}>
                  {group.notes.map((note) => (
                    <div key={`${note.index}-${note.at}`} style={{ display: "flex", gap: "10px", alignItems: "flex-start", minWidth: 0, flexWrap: "wrap", padding: "10px 12px", borderRadius: "12px", border: "1px solid rgba(148,163,184,0.16)", boxSizing: "border-box" }}>
                      <button type="button" onClick={() => onOpenNote?.(group.video, note.at)} aria-label={`Play from ${formatNoteTime(note.at)}`} style={{ flex: "0 0 auto", padding: "7px 12px", borderRadius: "999px", border: 0, background: "linear-gradient(135deg, #2563eb, #7c3aed)", color: "#ffffff", fontSize: "12.5px", fontWeight: 900, cursor: "pointer" }}>
                        ▶ {formatNoteTime(note.at)}
                      </button>
                      <span style={{ flex: "1 1 160px", minWidth: 0, color: "var(--text)", fontSize: "13.5px", lineHeight: 1.5, overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{note.text}</span>
                      <button type="button" aria-label="Delete note" onClick={() => onDeleteNote?.(group.video.id, note.index)} style={{ flex: "0 0 auto", padding: "7px 12px", borderRadius: "999px", border: "1px solid rgba(148,163,184,0.35)", background: "var(--surface)", color: "var(--text)", fontSize: "12.5px", fontWeight: 700, cursor: "pointer" }}>✕</button>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )
      ) : filteredItems.length === 0 ? (
        <div className="youtubeComingSoon">
          <h3>
            {search
              ? "No matching items found."
              : view === "saved"
                ? "Nothing saved yet."
                : "No watch history yet."}
          </h3>

          <p>
            {search
              ? "Try another title, channel or keyword."
              : "Open content in Video Explorer to build this library."}
          </p>
        </div>
      ) : (
        <div
          className="veVideoGrid"
          style={{
            display: "grid",
            gridTemplateColumns:
              view === "history"
                ? "minmax(0, 1fr)"
                : "repeat(auto-fill, minmax(230px, 1fr))",
            gap:
              view === "history"
                ? "12px"
                : "18px",
            alignItems: "start",
          }}
        >
          {filteredItems.map(
            (item, itemIndex) => (
              <article
                data-saved-item={itemKey(item)}
                key={
                  item.type +
                  "-" +
                  item.id
                }
                className={
                  view === "history"
                    ? "veLibraryCard libraryItemHistory"
                    : "veLibraryCard"
                }
                style={{
                  display:
                    view === "history"
                      ? "flex"
                      : "block",
                  alignItems:
                    view === "history"
                      ? "center"
                      : undefined,
                  minWidth: 0,
                  overflow: "hidden",
                  borderRadius:
                    "16px",
                  border:
                    "1px solid rgba(148,163,184,0.18)",
                  background:
                    "var(--surface)",
                  boxShadow:
                    "0 10px 28px rgba(15,23,42,0.05)",
                }}
              >
                <button
                  type="button"
                  className={
                    view === "history"
                      ? "libraryItemOpenHistory"
                      : undefined
                  }
                  onClick={() =>
                    onOpen(item)
                  }
                  style={{
                    display:
                      view === "history"
                        ? "flex"
                        : "block",
                    alignItems:
                      view === "history"
                        ? "center"
                        : undefined,
                    flex:
                      view === "history"
                        ? "1 1 auto"
                        : undefined,
                    minWidth: 0,
                    width: "100%",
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
                    className={
                      view === "history"
                        ? "libraryThumbHistory"
                        : isShort(item)
                          ? "veLibraryThumbShort"
                          : "veLibraryThumb"
                    }
                    style={{
                      position:
                        "relative",
                      flex:
                        view === "history"
                          ? "0 0 220px"
                          : undefined,
                      width:
                        view === "history"
                          ? "220px"
                          : "100%",
                      aspectRatio:
                        view === "history"
                          ? "16 / 9"
                          : isShort(item)
                            ? "9 / 16"
                            : "16 / 9",
                      maxHeight:
                        view === "saved" &&
                        isShort(item)
                          ? "390px"
                          : undefined,
                      overflow:
                        "hidden",
                      background:
                        "#0f172a",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                    <img
                      src={item.thumbnail}
                      data-fallback={
                        item.thumbnail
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
                        item.title
                      }
                      loading="lazy"
                      style={{
                        width: "100%",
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
                        left: "9px",
                        top: "9px",
                        padding:
                          "5px 8px",
                        borderRadius:
                          "7px",
                        color:
                          "#ffffff",
                        background:
                          item.type ===
                          "playlist"
                            ? "#7c3aed"
                            : isShort(
                                  item
                                )
                              ? "#dc2626"
                              : "rgba(0,0,0,0.78)",
                        fontSize:
                          "10px",
                        fontWeight:
                          900,
                      }}
                    >
                      {item.type ===
                      "playlist"
                        ? "PLAYLIST"
                        : isShort(
                              item
                            )
                          ? "SHORTS"
                          : "VIDEO"}
                    </span>
                  </div>

                  <div
                    style={{
                      flex:
                        view === "history"
                          ? "1 1 auto"
                          : undefined,
                      minWidth: 0,
                      padding:
                        view === "history"
                          ? "14px 16px"
                          : "13px 13px 8px",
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
                          1.4,
                      }}
                    >
                      {customNames[
                        itemKey(item)
                      ] ?? item.title}
                    </strong>

                    {customNames[
                      itemKey(item)
                    ] && (
                      <small
                        title={
                          item.title
                        }
                        style={{
                          display:
                            "-webkit-box",
                          marginTop:
                            "5px",
                          overflow:
                            "hidden",
                          WebkitLineClamp:
                            1,
                          WebkitBoxOrient:
                            "vertical",
                          color:
                            "#94a3b8",
                          fontSize:
                            "11px",
                        }}
                      >
                        Original:{" "}
                        {item.title}
                      </small>
                    )}

                    <small
                      style={{
                        display:
                          "block",
                        marginTop:
                          "7px",
                        color:
                          "#64748b",
                      }}
                    >
                      {
                        item.channelTitle
                      }
                      {" · "}
                      {item.type ===
                      "playlist"
                        ? item.itemCount +
                          " videos"
                        : formatNumber(
                            item.views
                          ) +
                          " views"}
                    </small>
                  </div>
                </button>

                {view === "saved" &&
                  editingKey ===
                    itemKey(item) && (
                    <div
                      style={{
                        padding:
                          "10px 13px",
                        borderTop:
                          "1px solid rgba(148,163,184,0.14)",
                        background:
                          "var(--surface-raised)",
                      }}
                    >
                      <label
                        style={{
                          display:
                            "block",
                          marginBottom:
                            "6px",
                          color:
                            "#475569",
                          fontSize:
                            "11px",
                          fontWeight:
                            900,
                        }}
                      >
                        CUSTOM LIBRARY NAME
                      </label>

                      <input
                        autoFocus
                        value={
                          editingName
                        }
                        maxLength={80}
                        onChange={(
                          event
                        ) =>
                          setEditingName(
                            event
                              .target
                              .value
                          )
                        }
                        onKeyDown={(
                          event
                        ) => {
                          if (
                            event.key ===
                            "Enter"
                          ) {
                            saveCustomName(
                              item
                            );
                          }

                          if (
                            event.key ===
                            "Escape"
                          ) {
                            cancelRename();
                          }
                        }}
                        placeholder="Enter a custom name"
                        style={{
                          width:
                            "100%",
                          padding:
                            "10px 11px",
                          borderRadius:
                            "9px",
                          border:
                            "1px solid rgba(148,163,184,0.30)",
                          boxSizing:
                            "border-box",
                          outline:
                            "none",
                        }}
                      />

                      <div
                        style={{
                          display:
                            "flex",
                          gap: "7px",
                          marginTop:
                            "8px",
                          flexWrap:
                            "wrap",
                        }}
                      >
                        <button
                          type="button"
                          className="primaryButton"
                          onClick={() =>
                            saveCustomName(
                              item
                            )
                          }
                          style={{
                            padding:
                              "7px 11px",
                          }}
                        >
                          Save name
                        </button>

                        <button
                          type="button"
                          className="secondaryButton"
                          onClick={
                            cancelRename
                          }
                          style={{
                            padding:
                              "7px 11px",
                          }}
                        >
                          Cancel
                        </button>

                        {customNames[
                          itemKey(item)
                        ] && (
                          <button
                            type="button"
                            className="secondaryButton"
                            onClick={() => {
                              const next = {
                                ...customNames,
                              };

                              delete next[
                                itemKey(
                                  item
                                )
                              ];

                              persistCustomNames(
                                next
                              );

                              cancelRename();
                            }}
                            style={{
                              padding:
                                "7px 11px",
                              color:
                                "#b91c1c",
                            }}
                          >
                            Reset name
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                <div
                  className={
                    view === "history"
                      ? "veLibraryActions libraryActionsHistory"
                      : "veLibraryActions"
                  }
                  style={{
                    display: "flex",
                    flexDirection:
                      view === "history"
                        ? "column"
                        : "row",
                    justifyContent:
                      view === "history"
                        ? "center"
                        : "space-between",
                    alignItems:
                      view === "history"
                        ? "stretch"
                        : "center",
                    flex:
                      view === "history"
                        ? "0 0 auto"
                        : undefined,
                    gap: "8px",
                    flexWrap: "wrap",
                    padding:
                      view === "history"
                        ? "12px"
                        : "6px 13px 13px",
                    borderLeft:
                      view === "history"
                        ? "1px solid rgba(148,163,184,0.14)"
                        : undefined,
                  }}
                >
                  <button
                    type="button"
                    className="secondaryButton"
                    onClick={() =>
                      onOpen(item)
                    }
                    style={{
                      padding:
                        "7px 11px",
                    }}
                  >
                    Open
                  </button>

                  {view === "saved" && (
                    <button
                      type="button"
                      className="secondaryButton"
                      onClick={() =>
                        beginRename(
                          item
                        )
                      }
                      style={{
                        padding:
                          "7px 11px",
                      }}
                    >
                      Rename
                    </button>
                  )}

                  {canReorderSaved && (
                    <>
                      <button type="button" className="secondaryButton" aria-label="Drag to reorder" title="Drag to reorder"
                        style={{ padding: "7px 11px", touchAction: "none", cursor: "grab" }}
                        onPointerDown={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); setDraggingSavedKey(itemKey(item)); }}
                        onPointerMove={(e) => {
                          if (draggingSavedKey !== itemKey(item)) return;
                          const target = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-saved-item]")?.getAttribute("data-saved-item");
                          if (target) reorderSavedItem(itemKey(item), target);
                        }}
                        onPointerUp={() => setDraggingSavedKey(null)}
                        onPointerCancel={() => setDraggingSavedKey(null)}
                      >⠿</button>
                      <button type="button" className="secondaryButton" aria-label="Move up" style={{ padding: "7px 11px" }} disabled={itemIndex === 0} onClick={() => moveSavedItem(item, -1)}>↑</button>
                      <button type="button" className="secondaryButton" aria-label="Move down" style={{ padding: "7px 11px" }} disabled={itemIndex === filteredItems.length - 1} onClick={() => moveSavedItem(item, 1)}>↓</button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setPendingRemoval(
                        item
                      )
                    }
                    style={{
                      padding:
                        "7px 11px",
                      borderRadius:
                        "9px",
                      border:
                        "1px solid rgba(220,38,38,0.18)",
                      color:
                        "#b91c1c",
                      background:
                        "rgba(254,242,242,0.82)",
                      fontSize:
                        "12px",
                      fontWeight:
                        800,
                      cursor:
                        "pointer",
                    }}
                  >
                    Remove
                  </button>
                </div>
              </article>
            )
          )}
        </div>
      )}
      {(pendingRemoval ||
        confirmClearHistory) &&
        createPortal((
        <div
          role="presentation"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 10000,
            display: "grid",
            placeItems: "center",
            padding:
              "max(20px, env(safe-area-inset-top)) 20px max(20px, env(safe-area-inset-bottom))",
            background:
              "rgba(15,23,42,0.62)",
            backdropFilter:
              "blur(7px)",
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="library-warning-title"
            style={{
              position: "relative",
              width: "100%",
              maxWidth: "420px",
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
                  "linear-gradient(135deg, rgba(254,242,242,0.96), rgba(255,247,237,0.96))",
                borderBottom:
                  "1px solid rgba(248,113,113,0.12)",
              }}
            >
              <div
                style={{
                  width: "42px",
                  height: "42px",
                  flex: "0 0 42px",
                  display: "grid",
                  placeItems: "center",
                  borderRadius: "13px",
                  color: "#b45309",
                  background:
                    "rgba(245,158,11,0.14)",
                  fontSize: "21px",
                  fontWeight: 900,
                }}
              >
                ⚠
              </div>

              <div
                style={{
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    display: "block",
                    color: "#b91c1c",
                    fontSize: "10px",
                    fontWeight: 900,
                    letterSpacing:
                      "0.12em",
                  }}
                >
                  CONFIRM ACTION
                </span>

                <h3
                  id="library-warning-title"
                  style={{
                    margin: "3px 0 0",
                    color: "var(--text)",
                    fontSize: "18px",
                    lineHeight: 1.3,
                  }}
                >
                  {confirmClearHistory
                    ? "Clear watch history?"
                    : view === "saved"
                      ? "Remove saved item?"
                      : "Remove from history?"}
                </h3>
              </div>

              <button
                type="button"
                aria-label="Close warning"
                onClick={() => {
                  setPendingRemoval(
                    null
                  );

                  setConfirmClearHistory(
                    false
                  );
                }}
                style={{
                  width: "34px",
                  height: "34px",
                  flex: "0 0 34px",
                  display: "grid",
                  placeItems: "center",
                  marginLeft: "auto",
                  borderRadius: "10px",
                  border:
                    "1px solid rgba(148,163,184,0.20)",
                  color: "#64748b",
                  background:
                    "var(--surface-raised)",
                  fontSize: "16px",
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
              {pendingRemoval && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    padding: "10px",
                    borderRadius: "13px",
                    border:
                      "1px solid rgba(148,163,184,0.16)",
                    background:
                      "var(--surface)",
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                  <img
                    src={
                      pendingRemoval.thumbnail
                    }
                    alt=""
                    style={{
                      width: "96px",
                      flex: "0 0 96px",
                      aspectRatio: "16 / 9",
                      objectFit: "cover",
                      borderRadius: "9px",
                      background:
                        "#0f172a",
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
                        overflow:
                          "hidden",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient:
                          "vertical",
                        color: "var(--text)",
                        fontSize: "13px",
                        lineHeight: 1.4,
                      }}
                    >
                      {customNames[
                        itemKey(
                          pendingRemoval
                        )
                      ] ??
                        pendingRemoval.title}
                    </strong>

                    <small
                      style={{
                        display: "block",
                        marginTop: "5px",
                        color: "#64748b",
                      }}
                    >
                      {pendingRemoval.type ===
                      "playlist"
                        ? "Saved playlist"
                        : isShort(
                              pendingRemoval
                            )
                          ? "Saved Short"
                          : "Saved video"}
                    </small>
                  </div>
                </div>
              )}

              <p
                style={{
                  margin:
                    pendingRemoval
                      ? "16px 0 0"
                      : 0,
                  color: "#475569",
                  fontSize: "14px",
                  lineHeight: 1.6,
                }}
              >
                {confirmClearHistory
                  ? "Every video in your Brahma watch history will be removed."
                  : view === "saved"
                    ? "This item will be removed from your saved library."
                    : "This video will be removed from your watch history."}
              </p>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "7px",
                  marginTop: "10px",
                  color: "#94a3b8",
                  fontSize: "11px",
                }}
              >
                <span>ⓘ</span>
                <span>
                  Nothing will be deleted
                  from YouTube.
                </span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent:
                  "flex-end",
                gap: "9px",
                padding:
                  "14px 20px 18px",
                background:
                  "var(--surface-raised)",
                borderTop:
                  "1px solid rgba(148,163,184,0.12)",
              }}
            >
              <button
                type="button"
                className="secondaryButton"
                onClick={() => {
                  setPendingRemoval(
                    null
                  );

                  setConfirmClearHistory(
                    false
                  );
                }}
                style={{
                  minWidth: "86px",
                }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => {
                  if (
                    confirmClearHistory
                  ) {
                    onClearHistory();

                    setConfirmClearHistory(
                      false
                    );

                    return;
                  }

                  if (pendingRemoval) {
                    removeItem(
                      pendingRemoval
                    );

                    setPendingRemoval(
                      null
                    );
                  }
                }}
                style={{
                  minWidth: "96px",
                  padding:
                    "10px 15px",
                  borderRadius: "10px",
                  border:
                    "1px solid #b91c1c",
                  color: "#ffffff",
                  background:
                    "linear-gradient(135deg, #dc2626, #b91c1c)",
                  fontWeight: 900,
                  cursor: "pointer",
                  boxShadow:
                    "0 8px 20px rgba(220,38,38,0.18)",
                }}
              >
                {confirmClearHistory
                  ? "Clear all"
                  : "Remove"}
              </button>
            </div>
          </div>
        </div>
        ),
        document.body
        )}

    </section>
  );
}
