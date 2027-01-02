"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import VoiceSearchButton from "./VoiceSearchButton";

export type ShortsFeedVideo = {
  id: string;
  title: string;
  channelTitle: string;
  channelId?: string;
  channelThumbnail?: string;
  thumbnail: string;
};

type Props = {
  videos: ShortsFeedVideo[];
  initialIndex: number;
  onClose: () => void;
  onWatch: (video: ShortsFeedVideo) => void;
  onSearch: (query: string) => Promise<ShortsFeedVideo[]>;
  onLoadMore?: () => Promise<ShortsFeedVideo[]>;
  onSave: (video: ShortsFeedVideo) => void;
  savedIds: Set<string>;
};

export default function ShortsFeed({ videos: initialVideos, initialIndex, onClose, onWatch, onSearch, onLoadMore, onSave, savedIds }: Props) {
  const [videos, setVideos] = useState(initialVideos);
  const [active, setActive] = useState(Math.min(Math.max(initialIndex, 0), Math.max(initialVideos.length - 1, 0)));
  const [searchOpen, setSearchOpen] = useState(false);
  const [feedPrompt, setFeedPrompt] = useState(() => {
    try { return window.localStorage.getItem("brahma-shorts-feed-prompt-v1") ?? ""; } catch { return ""; }
  });
  const [promptDraft, setPromptDraft] = useState("");
  const [promptOpen, setPromptOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("");
  const [toast, setToast] = useState("");
  const [pillVisible, setPillVisible] = useState(true);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [labelsVisible, setLabelsVisible] = useState(true);
  const [started, setStarted] = useState(false);
  const labelTimer = useRef<number | null>(null);
  function showLabels() {
    setLabelsVisible(true);
    if (labelTimer.current) window.clearTimeout(labelTimer.current);
    labelTimer.current = window.setTimeout(() => setLabelsVisible(false), 2000);
  }
  useEffect(() => { showLabels(); }, [active]);
  const actualMutedRef = useRef(true);
  const activeSinceRef = useRef(Date.now());

  // "My feed" pill: show briefly, then get out of the way.
  useEffect(() => {
    if (!feedPrompt) return;
    setPillVisible(true);
    const timer = window.setTimeout(() => setPillVisible(false), 2000);
    return () => window.clearTimeout(timer);
  }, [feedPrompt]);

  // Short confirmation toast: one second only.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 1000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTimer = useRef<number | null>(null);
  const watchedRef = useRef<string>("");
  const frameRefs = useRef<Map<number, HTMLIFrameElement>>(new Map());
  const [muted, setMuted] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [autoScroll, setAutoScroll] = useState(() => {
    try { return window.localStorage.getItem("brahma-shorts-autoscroll") !== "off"; } catch { return true; }
  });
  const autoScrollRef = useRef(autoScroll);
  autoScrollRef.current = autoScroll;
  const activeRef = useRef(active);
  activeRef.current = active;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const playingRef = useRef<Set<number>>(new Set());
  const [quality, setQuality] = useState("large");
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const loadMoreBusy = useRef(false);
  const progressAnchorRef = useRef<{ currentTime: number; duration: number; at: number } | null>(null);
  const exhaustedRef = useRef(false);

  // Unlimited scroll: fetch more Shorts before the user reaches the end.
  useEffect(() => {
    if (!onLoadMore || exhaustedRef.current || loadMoreBusy.current) return;
    if (active < videos.length - 3) return;
    loadMoreBusy.current = true;
    setLoadingMore(true);
    onLoadMore()
      .then((more) => {
        if (more.length === 0) {
          exhaustedRef.current = true;
          return;
        }
        setVideos((current) => {
          const seen = new Set(current.map((v) => v.id));
          return [...current, ...more.filter((v) => !seen.has(v.id))];
        });
      })
      .catch(() => { /* keep scrolling what we have; next swipe retries */ })
      .finally(() => {
        loadMoreBusy.current = false;
        setLoadingMore(false);
      });
  }, [active, videos.length, onLoadMore]);

  function command(index: number, func: string, args: unknown[] = []) {
    const frame = frameRefs.current.get(index);
    frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args, id: index, channel: "widget" }), "*");
  }

  // The listening handshake is what makes the player stream
  // infoDelivery updates (currentTime / duration / muted). Without
  // id + channel:"widget" it stays silent and the progress line
  // never moves.
  function listen(index: number) {
    const frame = frameRefs.current.get(index);
    frame?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: index, channel: "widget" }), "*");
  }

  // Adaptive quality: slow connection starts light so the Short plays
  // immediately, then quality steps up automatically as the network allows.
  useEffect(() => {
    type NetInfo = { effectiveType?: string; downlink?: number; saveData?: boolean; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
    const connection = (navigator as Navigator & { connection?: NetInfo }).connection;
    function pick() {
      const type = connection?.effectiveType ?? "";
      const downlink = connection?.downlink ?? 10;
      if (connection?.saveData || type === "slow-2g" || type === "2g" || downlink < 0.7) setQuality("small");
      else if (type === "3g" || downlink < 1.8) setQuality("medium");
      else if (downlink < 5) setQuality("large");
      else setQuality("large");
    }
    pick();
    connection?.addEventListener?.("change", pick);
    return () => connection?.removeEventListener?.("change", pick);
  }, []);

  // When a Short ends: auto-scroll ON moves to the next one by itself,
  // OFF loops the same Short. No click needed either way.
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (typeof event.data !== "string") return;
      let data: { event?: string; info?: number | { playerState?: number; currentTime?: number; duration?: number; muted?: boolean; volume?: number } };
      try { data = JSON.parse(event.data); } catch { return; }
      let endedIndex = -1;
      frameRefs.current.forEach((frame, index) => {
        if (frame.contentWindow === event.source) endedIndex = index;
      });
      if (endedIndex < 0) return;
      const infoObj = typeof data.info === "object" && data.info !== null ? data.info : null;
      // Track the player's REAL mute state. The UI state alone lied:
      // iPhone can keep the player muted after a programmatic unMute,
      // so the button said "Mute" while no sound came out.
      if (endedIndex === activeRef.current && infoObj && typeof infoObj.currentTime === "number" && typeof infoObj.duration === "number" && infoObj.duration > 0) {
        progressAnchorRef.current = { currentTime: infoObj.currentTime, duration: infoObj.duration, at: Date.now() };
        setProgress(Math.min(1, Math.max(0, infoObj.currentTime / infoObj.duration)));
      }
      if (endedIndex === activeRef.current && infoObj && typeof infoObj.muted === "boolean") {
        actualMutedRef.current = infoObj.muted;
        if (!infoObj.muted) setSoundBlocked(false);
      }
      let state = typeof data.info === "number" ? data.info : infoObj?.playerState;
      // Fallback end detection from progress updates, in case the
      // ended state event is missed.
      if (
        state === undefined &&
        infoObj &&
        typeof infoObj.currentTime === "number" &&
        typeof infoObj.duration === "number" &&
        infoObj.duration > 1 &&
        infoObj.currentTime >= infoObj.duration - 0.35 &&
        playingRef.current.has(endedIndex)
      ) {
        state = 0;
      }
      if (data.event === "onReady" || state === 5 || state === -1) {
        // Player is ready but not playing: start it muted (the only
        // autoplay phones allow without a tap), sound comes after.
        if (endedIndex === activeRef.current && !pausedRef.current) {
          command(endedIndex, "mute");
          command(endedIndex, "playVideo");
        }
        return;
      }
      // infoDelivery carries playerState too; ignoring it meant the
      // playing state (and the unmute that hangs off it) was missed
      // whenever onStateChange did not arrive.
      if (data.event !== "onStateChange" && data.event !== "infoDelivery") return;
      if (state === 1) {
        playingRef.current.add(endedIndex);
        if (endedIndex === activeRef.current) {
          setStarted(true);
          // Started light so it plays at once; step quality up now
          // that playback is running and the network can carry it.
          window.setTimeout(() => command(endedIndex, "setPlaybackQuality", [qualityRef.current]), 7000);
        }
        // Now that it is actually playing, turn the sound on.
        // Unmuting before playback starts makes iPhone block autoplay
        // and wait for a click - that was the bug.
        if (endedIndex === activeRef.current && !mutedRef.current) {
          command(endedIndex, "unMute");
          command(endedIndex, "setVolume", [100]);
        }
        return;
      }
      if (state === 2) {
        playingRef.current.delete(endedIndex);
        // Paused by the browser before it ever played: retry muted play.
        if (endedIndex === activeRef.current && !pausedRef.current) {
          command(endedIndex, "mute");
          command(endedIndex, "playVideo");
        }
        return;
      }
      if (state !== 0) return;
      playingRef.current.delete(endedIndex);
      if (endedIndex !== activeRef.current) return;
      if (autoScrollRef.current) {
        goToRef.current(activeRef.current + 1);
      } else {
        command(endedIndex, "seekTo", [0, true]);
        command(endedIndex, "playVideo");
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warm the connection so the first/next Short starts faster.
  useEffect(() => {
    ["https://www.youtube-nocookie.com", "https://i.ytimg.com"].forEach((href) => {
      if (document.querySelector(`link[rel="preconnect"][href="${href}"]`)) return;
      const link = document.createElement("link");
      link.rel = "preconnect";
      link.href = href;
      document.head.appendChild(link);
    });
  }, []);

  // Preloaded neighbours stay paused+muted; the active Short plays with sound.
  useEffect(() => {
    const timers: number[] = [];
    [0, 300, 700, 1300, 2200, 3500].forEach((delay) => {
      timers.push(window.setTimeout(() => {
        frameRefs.current.forEach((frame, index) => {
          listen(index);
          if (index === active) {
            if (paused) {
              command(index, "pauseVideo");
            } else if (playingRef.current.has(index)) {
              command(index, muted ? "mute" : "unMute");
              if (!muted) command(index, "setVolume", [100]);
              command(index, "playVideo");
            } else {
              // Start muted so autoplay is allowed; the state-change
              // handler unmutes as soon as playback really begins.
              command(index, "mute");
              command(index, "playVideo");
            }
          } else if (index === active + 1 && delay < 1800 && playingRef.current.has(active)) {
            // Preload the next Shorts muted at low quality so a swipe
            // starts instantly instead of buffering with a spinner.
            command(index, "mute");
            command(index, "setPlaybackQuality", ["small"]);
            command(index, "playVideo");
          } else {
            command(index, "pauseVideo");
            command(index, "mute");
            if (index === active + 1 && delay === 2200) command(index, "seekTo", [0, true]);
          }
        });
      }, delay));
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [active, muted, paused, videos, started]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = active * el.clientHeight;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prevOverflow; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setPaused(false); setProgress(0); setStarted(false); actualMutedRef.current = true; setSoundBlocked(false); progressAnchorRef.current = null;
    activeSinceRef.current = Date.now();
    // Silence every other Short right away, and restart the one
    // scrolled to from the beginning: it was preloaded playing
    // muted, so without this it was already part-way through and
    // its sound never came on.
    frameRefs.current.forEach((frame, index) => {
      if (index !== active) {
        command(index, "pauseVideo");
        command(index, "mute");
      }
    });
    if (playingRef.current.has(active)) {
      command(active, "seekTo", [0, true]);
      if (!mutedRef.current) {
        command(active, "unMute");
        command(active, "setVolume", [100]);
      }
      command(active, "playVideo");
    }
    // Safety: never leave the frame hidden if the playing event is missed.
    const timer = window.setTimeout(() => setStarted(true), 3500);
    return () => window.clearTimeout(timer);
  }, [active]);

  // If the Short is playing but the player is STILL really muted
  // (iPhone refused the programmatic unmute), keep retrying and
  // surface a tap-for-sound button - a real tap always unmutes.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const playing = playingRef.current.has(activeRef.current);
      if (playing && !mutedRef.current && !pausedRef.current) {
        const frame = frameRefs.current.get(activeRef.current);
        listen(activeRef.current);
        if (actualMutedRef.current || Date.now() - activeSinceRef.current < 4000) {
          command(activeRef.current, "unMute");
          command(activeRef.current, "setVolume", [100]);
          if (actualMutedRef.current && Date.now() - activeSinceRef.current >= 2500) setSoundBlocked(true);
        } else {
          setSoundBlocked(false);
        }
      } else if (mutedRef.current) {
        setSoundBlocked(false);
      }
    }, 900);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      listen(activeRef.current);
      const anchor = progressAnchorRef.current;
      if (!anchor || pausedRef.current || !playingRef.current.has(activeRef.current)) return;
      const elapsed = (Date.now() - anchor.at) / 1000;
      setProgress(Math.min(1, Math.max(0, (anchor.currentTime + elapsed) / anchor.duration)));
    }, 250);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const video = videos[active];
    if (video && watchedRef.current !== video.id) {
      watchedRef.current = video.id;
      onWatch(video);
    }
  }, [active, videos, onWatch]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowDown") goTo(active + 1);
      if (event.key === "ArrowUp") goTo(active - 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const goToRef = useRef<(index: number) => void>(() => {});
  function goTo(index: number) {
    const el = scrollRef.current;
    if (!el) return;
    const next = Math.min(Math.max(index, 0), videos.length - 1);
    el.scrollTo({ top: next * el.clientHeight, behavior: "smooth" });
  }
  goToRef.current = goTo;

  function handleScroll() {
    const el = scrollRef.current;
    if (!el || el.clientHeight === 0 || scrollTimer.current) return;
    scrollTimer.current = window.requestAnimationFrame(() => {
      scrollTimer.current = null;
      const index = Math.round(el.scrollTop / el.clientHeight);
      setActive((current) => {
        const next = Math.min(Math.max(index, 0), videos.length - 1);
        return next === current ? current : next;
      });
    });
  }

  function replaceVideos(found: ShortsFeedVideo[]) {
    playingRef.current.clear();
    progressAnchorRef.current = null;
    watchedRef.current = "";
    actualMutedRef.current = true;
    setProgress(0);
    setPaused(false);
    setStarted(false);
    setSoundBlocked(false);
    exhaustedRef.current = false;
    setVideos(found);
    setActive(0);
    requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; });
  }

  async function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    await runSearch(query);
  }

  async function runSearch(raw: string) {
    const value = raw.trim();
    if (!value || searching) return;
    setSearching(true);
    setMessage("");
    try {
      const found = await onSearch(value);
      if (found.length === 0) {
        setMessage("No Shorts found for that search.");
        return;
      }
      replaceVideos(found);
      setSearchOpen(false);
    } catch {
      setMessage("Shorts search failed. Try again.");
    } finally {
      setSearching(false);
    }
  }

  async function applyFeedPrompt(event: React.FormEvent) {
    event.preventDefault();
    await applyFeedPromptText(promptDraft);
  }

  async function applyFeedPromptText(raw: string) {
    const value = raw.trim();
    if (!value || searching) return;
    setSearching(true);
    setMessage("");
    try {
      const found = await onSearch(value);
      if (found.length === 0) {
        setMessage("No Shorts found for that type. Try different words.");
        return;
      }
      try { window.localStorage.setItem("brahma-shorts-feed-prompt-v1", value); } catch { /* optional */ }
      setFeedPrompt(value);
      replaceVideos(found);
      setPromptOpen(false);
    } catch {
      setMessage("Could not build your feed. Try again.");
    } finally {
      setSearching(false);
    }
  }

  async function clearFeedPrompt() {
    try { window.localStorage.removeItem("brahma-shorts-feed-prompt-v1"); } catch { /* optional */ }
    setFeedPrompt("");
    setPromptDraft("");
    setPromptOpen(false);
    setMessage("");
    // Trending Shorts start right now, not next time. The line
    // confirming it shows for one second only.
    setToast("Custom feed cleared. Trending Shorts are on.");
    if (searching) return;
    setSearching(true);
    try {
      const found = await onSearch("trending");
      if (found.length > 0) replaceVideos(found);
    } catch {
      setMessage("Trending Shorts could not load. Swipe to keep watching.");
    } finally {
      setSearching(false);
    }
  }

  async function share(video: ShortsFeedVideo) {
    const url = `https://www.youtube.com/shorts/${video.id}`;
    try {
      if (navigator.share) await navigator.share({ title: video.title, url });
      else await navigator.clipboard.writeText(url);
    } catch { /* user cancelled */ }
  }

  return createPortal(
    <div className="shortsFeedOverlay" role="dialog" aria-label="Shorts feed">
      <div className={`shortsFeedTop${labelsVisible || searchOpen || promptOpen ? " labelsOn" : ""}`}>
        <button type="button" className="shortsFeedIconButton" onClick={onClose} aria-label="Close Shorts">✕<span className="shortsFeedTopLabel">Close</span></button>
        <strong>Shorts</strong>
        <span style={{ display: "flex", gap: "8px" }}>
          <button type="button" className="shortsFeedIconButton" onClick={() => { setPromptDraft(feedPrompt); setPromptOpen((v) => !v); setSearchOpen(false); }} aria-label="Make your feed">✦<span className="shortsFeedTopLabel">Make your feed</span></button>
          <button type="button" className="shortsFeedIconButton" onClick={() => { setSearchOpen((v) => !v); setPromptOpen(false); }} aria-label="Search Shorts">⌕<span className="shortsFeedTopLabel">Search</span></button>
        </span>
      </div>
      {searchOpen && (
        <form className="shortsFeedSearch" onSubmit={submitSearch}>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Shorts" aria-label="Search Shorts" autoFocus />
          <VoiceSearchButton size={40} label="Search Shorts by voice" onMessage={setMessage} onResult={(text) => { setQuery(text); void runSearch(text); }} />
          <button type="submit" disabled={searching || !query.trim()}>{searching ? "Searching…" : "Search"}</button>
        </form>
      )}
      {promptOpen && (
        <form className="shortsFeedPromptPanel" onSubmit={applyFeedPrompt}>
          <strong>My Shorts feed</strong>
          <span>Write or speak the type of Shorts you want. Your feed will change to match, and it stays saved for you.</span>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", minWidth: 0 }}>
            <input value={promptDraft} onChange={(e) => setPromptDraft(e.target.value)} placeholder="e.g. funny cricket moments, cooking hacks" aria-label="Type of Shorts you want" autoFocus style={{ flex: "1 1 auto", minWidth: 0 }} />
            <VoiceSearchButton size={40} label="Speak the type of Shorts you want" onMessage={setMessage} onResult={(text) => { setPromptDraft(text); void applyFeedPromptText(text); }} />
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button type="submit" disabled={searching || !promptDraft.trim()}>{searching ? "Building your feed…" : "Apply to my feed"}</button>
            {feedPrompt && <button type="button" className="shortsFeedPromptClear" onClick={clearFeedPrompt}>Clear my feed</button>}
          </div>
        </form>
      )}
      {feedPrompt && !promptOpen && pillVisible && (
        <button type="button" className="shortsFeedPromptPill" onClick={() => { setPromptDraft(feedPrompt); setPromptOpen(true); }}>
          ✦ My feed: {feedPrompt}
        </button>
      )}
      {message && <div className="shortsFeedMessage">{message}</div>}
      {toast && <div className="shortsFeedMessage" role="status">{toast}</div>}
      {soundBlocked && !muted && (
        <button
          type="button"
          className="shortsFeedPromptPill"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 112px)", zIndex: 5, padding: "10px 16px", fontSize: "14px" }}
          onClick={() => {
            // A real tap is the one thing iPhone always honours for sound.
            setMuted(false);
            command(active, "unMute");
            command(active, "setVolume", [100]);
            command(active, "playVideo");
            window.setTimeout(() => { command(active, "unMute"); command(active, "setVolume", [100]); }, 350);
            setSoundBlocked(false);
          }}
        >
          🔊 Tap for sound
        </button>
      )}
      <div className="shortsFeedScroll" ref={scrollRef} onScroll={handleScroll}>
        {videos.map((video, index) => (
          <section key={`${video.id}-${index}`} className="shortsFeedItem">
            <div className="shortsFeedStage">
              {index >= active - 1 && index <= active + 1 && (
                <iframe
                  ref={(el) => { if (el) frameRefs.current.set(index, el); else frameRefs.current.delete(index); }}
                  className="shortsFeedFrame"
                  style={{ opacity: index === active && !started ? 0 : 1 }}
                  src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&mute=1&playsinline=1&rel=0&enablejsapi=1&controls=0&modestbranding=1&vq=small&cc_load_policy=0&iv_load_policy=3&origin=${typeof window !== "undefined" ? encodeURIComponent(window.location.origin) : ""}`}
                  title={video.title}
                  onLoad={() => {
                    listen(index);
                    if (index === activeRef.current && !pausedRef.current) {
                      command(index, "mute");
                      command(index, "playVideo");
                    }
                  }}
                  allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              )}
              {index === active && (
                <button
                  type="button"
                  className="shortsFeedTapLayer"
                  aria-label={paused ? "Play Short" : "Pause Short"}
                  onClick={() => {
                    showLabels();
                    if (!started) {
                      setPaused(false);
                      command(active, "playVideo");
                      if (!muted) { command(active, "unMute"); command(active, "setVolume", [100]); }
                      return;
                    }
                    const next = !paused;
                    setPaused(next);
                    if (next) {
                      command(active, "pauseVideo");
                    } else {
                      command(active, "playVideo");
                      if (!muted) { command(active, "unMute"); command(active, "setVolume", [100]); }
                    }
                  }}
                >
                  {paused && <span className="shortsFeedPausedIcon">▶</span>}
                </button>
              )}
              <div className="shortsFeedMeta">
                <div className="shortsFeedChannelRow">
                  {video.channelThumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- YouTube channel logo
                    <img className="shortsFeedChannelLogo" src={video.channelThumbnail} alt="" loading="lazy" decoding="async" />
                  ) : (
                    <span className="shortsFeedChannelLogo shortsFeedChannelInitial" aria-hidden="true">{(video.channelTitle || "Y").trim().charAt(0).toUpperCase()}</span>
                  )}
                  <strong>{video.channelTitle}</strong>
                  <a
                    className="shortsFeedSubscribe"
                    href={video.channelId ? `https://www.youtube.com/channel/${video.channelId}?sub_confirmation=1` : `https://www.youtube.com/shorts/${video.id}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Subscribe to ${video.channelTitle} on YouTube`}
                  >Subscribe</a>
                </div>
                <span>{video.title}</span>
              </div>
              {index === active && (
                <div className="shortsFeedProgress" aria-hidden="true"><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>
              )}
              <div className="shortsFeedActions">
                <button
                  type="button"
                  aria-pressed={autoScroll}
                  aria-label={autoScroll ? "Auto-scroll on. Tap to loop this Short instead" : "Auto-scroll off. Tap to auto-scroll to the next Short"}
                  style={autoScroll ? { background: "linear-gradient(135deg,#2563eb,#7c3aed)", outline: "2px solid rgba(255,255,255,.85)" } : undefined}
                  onClick={() => setAutoScroll((v) => {
                    try { window.localStorage.setItem("brahma-shorts-autoscroll", v ? "off" : "on"); } catch { /* optional */ }
                    return !v;
                  })}
                >{autoScroll ? "⇣" : "↺"}<small>{autoScroll ? "Auto ✓" : "Loop"}</small></button>
                <button type="button" onClick={() => {
                  if (soundBlocked && !muted) {
                    command(active, "unMute");
                    command(active, "setVolume", [100]);
                    command(active, "playVideo");
                    setSoundBlocked(false);
                  } else {
                    setMuted((v) => !v);
                  }
                }} aria-label={muted || soundBlocked ? "Unmute Short" : "Mute Short"}>{muted || soundBlocked ? "🔇" : "🔊"}<small>{muted || soundBlocked ? "Unmute" : "Mute"}</small></button>
                <button type="button" onClick={() => onSave(video)} aria-label="Save Short">{savedIds.has(video.id) ? "★" : "☆"}<small>{savedIds.has(video.id) ? "Saved" : "Save"}</small></button>
                <button type="button" onClick={() => void share(video)} aria-label="Share Short">↗<small>Share</small></button>
                <a href={`https://www.youtube.com/shorts/${video.id}`} target="_blank" rel="noreferrer" aria-label="Open on YouTube">▶<small>YouTube</small></a>
              </div>
            </div>
          </section>
        ))}
      </div>
      <div className="shortsFeedCounter">{loadingMore ? "Loading more Shorts…" : ""}</div>
    </div>,
    document.body
  );
}
