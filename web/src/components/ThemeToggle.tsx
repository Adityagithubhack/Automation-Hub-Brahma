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
}: {
  compact?: boolean;
  floating?: boolean;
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

  if (floating) {
    const next: BrahmaTheme = theme === "dark" ? "light" : "dark";
    return (
      <button
        type="button"
        className="brahmaThemeFloating"
        aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        onClick={() => choose(next)}
      >
        <span aria-hidden="true">{theme === "dark" ? "\u2600" : "\u263e"}</span>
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
        <span aria-hidden="true">\u2600</span> Light
      </button>
      <button
        type="button"
        aria-pressed={theme === "dark"}
        className={theme === "dark" ? "brahmaThemeOption active" : "brahmaThemeOption"}
        onClick={() => choose("dark")}
      >
        <span aria-hidden="true">\u263e</span> Dark
      </button>
    </div>
  );
}
