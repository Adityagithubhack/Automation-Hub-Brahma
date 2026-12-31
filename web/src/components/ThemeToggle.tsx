"use client";

import { useEffect, useState } from "react";

import {
  BrahmaTheme,
  readBrahmaTheme,
  setBrahmaTheme,
} from "@/lib/workspace-preferences";
import "./theme-toggle.css";

export default function ThemeToggle({
  compact = false,
  floating = false,
  header = false,
}: {
  compact?: boolean;
  floating?: boolean;
  header?: boolean;
}) {
  const [theme, setTheme] = useState<BrahmaTheme>("dark");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from browser storage after mount
    setTheme(readBrahmaTheme());
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<BrahmaTheme>).detail;
      if (detail === "light" || detail === "dark") setTheme(detail);
    };
    window.addEventListener("brahma-theme-change", onChange);
    return () => window.removeEventListener("brahma-theme-change", onChange);
  }, []);

  function choose(next: BrahmaTheme) {
    setTheme(next);
    setBrahmaTheme(next);
  }

  if (floating || header) {
    const next: BrahmaTheme = theme === "dark" ? "light" : "dark";
    return (
      <button
        type="button"
        className={header ? "brahmaThemeHeader" : "brahmaThemeFloating"}
        aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        onClick={() => choose(next)}
      >
        <span aria-hidden="true" style={{ display: "grid", placeItems: "center" }}>{theme === "dark" ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg> : <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>}</span>
      </button>
    );
  }

  return (
    <div
      className="brahmaThemeToggle"
      role="group"
      aria-label="Appearance theme"
      style={compact ? { width: "100%" } : undefined}
    >
      <button
        type="button"
        aria-pressed={theme === "light"}
        className={theme === "light" ? "brahmaThemeOption active" : "brahmaThemeOption"}
        onClick={() => choose("light")}
      >
        <span aria-hidden="true" style={{ display: "inline-grid", placeItems: "center", verticalAlign: "-3px", marginRight: 6 }}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg></span> Light
      </button>
      <button
        type="button"
        aria-pressed={theme === "dark"}
        className={theme === "dark" ? "brahmaThemeOption active" : "brahmaThemeOption"}
        onClick={() => choose("dark")}
      >
        <span aria-hidden="true" style={{ display: "inline-grid", placeItems: "center", verticalAlign: "-3px", marginRight: 6 }}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg></span> Dark
      </button>
    </div>
  );
}
