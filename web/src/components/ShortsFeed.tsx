"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ShortsFeedVideo = {
  id: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
};

type Props = {
  videos: ShortsFeedVideo[];
  initialIndex: number;
  onClose: () => void;
  onWatch: (video: ShortsFeedVideo) => void;
  onSearch: (query: string) => Promise<ShortsFeedVideo[]>;
  onSave: (video: ShortsFeedVideo) => void;
  savedIds: Set<string>;
};

export default function ShortsFeed({ videos: initialVideos, initialIndex, onClose, onWatch, onSearch, onSave, savedIds }: Props) {
  const [videos, setVideos] = useState(initialVideos);
  const [active, setActive] = useState(Math.min(Math.max(initialIndex, 0), Math.max(initialVideos.length - 1, 0)));
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollTimer = useRef<number | null>(null);
  const watchedRef = useRef<string>("");

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = active * el.clientHeight;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prevOverflow; };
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

  function goTo(index: number) {
    const el = scrollRef.current;
    if (!el) return;
    const next = Math.min(Math.max(index, 0), videos.length - 1);
    el.scrollTo({ top: next * el.clientHeight, behavior: "smooth" });
  }

  function handleScroll() {
    const el = scrollRef.current;
    if (!el || el.clientHeight === 0) return;
    if (scrollTimer.current) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => {
      const index = Math.round(el.scrollTop / el.clientHeight);
      setActive(Math.min(Math.max(index, 0), videos.length - 1));
    }, 80);
  }

  async function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const value = query.trim();
    if (!value || searching) return;
    setSearching(true);
    setMessage("");
    try {
      const found = await onSearch(value);
      if (found.length === 0) {
        setMessage("No Shorts found for that search.");
        return;
      }
      setVideos(found);
      setActive(0);
      setSearchOpen(false);
      requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; });
    } catch {
      setMessage("Shorts search failed. Try again.");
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
      <div className="shortsFeedTop">
        <button type="button" className="shortsFeedIconButton" onClick={onClose} aria-label="Close Shorts">✕</button>
        <strong>Shorts</strong>
        <button type="button" className="shortsFeedIconButton" onClick={() => setSearchOpen((v) => !v)} aria-label="Search Shorts">⌕</button>
      </div>
      {searchOpen && (
        <form className="shortsFeedSearch" onSubmit={submitSearch}>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Shorts" aria-label="Search Shorts" autoFocus />
          <button type="submit" disabled={searching || !query.trim()}>{searching ? "Searching…" : "Search"}</button>
        </form>
      )}
      {message && <div className="shortsFeedMessage">{message}</div>}
      <div className="shortsFeedScroll" ref={scrollRef} onScroll={handleScroll}>
        {videos.map((video, index) => (
          <section key={`${video.id}-${index}`} className="shortsFeedItem">
            {index === active ? (
              <iframe
                className="shortsFeedFrame"
                src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&rel=0&loop=1&playlist=${video.id}`}
                title={video.title}
                allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- YouTube CDN thumbnail
              <img className="shortsFeedThumb" src={video.thumbnail} alt="" />
            )}
            <div className="shortsFeedMeta">
              <strong>{video.channelTitle}</strong>
              <span>{video.title}</span>
            </div>
            <div className="shortsFeedActions">
              <button type="button" onClick={() => onSave(video)} aria-label="Save Short">{savedIds.has(video.id) ? "★" : "☆"}<small>Save</small></button>
              <button type="button" onClick={() => void share(video)} aria-label="Share Short">↗<small>Share</small></button>
              <a href={`https://www.youtube.com/shorts/${video.id}`} target="_blank" rel="noreferrer" aria-label="Open on YouTube">▶<small>YouTube</small></a>
            </div>
          </section>
        ))}
      </div>
      <div className="shortsFeedCounter">{active + 1} / {videos.length}</div>
    </div>,
    document.body
  );
}
