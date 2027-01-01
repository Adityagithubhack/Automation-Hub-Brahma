"use client";

import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "brahma-install-dismissed-v2";

export default function InstallApp() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    try {
      if (localStorage.getItem(DISMISS_KEY)) return;
    } catch {}
    const isIos =
      /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isMobile = isIos || /android/i.test(navigator.userAgent);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    let timer: number | undefined;
    if (isMobile) {
      timer = window.setTimeout(() => {
        setShowIosHelp(true);
        setVisible(true);
      }, 1200);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    dismiss();
  };

  return (
    <div
      role="dialog"
      aria-label="Install Brahma"
      style={{
        position: "fixed",
        left: 12,
        right: 12,
        bottom: "calc(92px + env(safe-area-inset-bottom))",
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 14px",
        borderRadius: 18,
        background: "#111a30",
        color: "#f4f7ff",
        border: "1px solid rgba(129,140,248,.45)",
        boxShadow: "0 18px 44px rgba(0,0,0,.45)",
        fontSize: 14,
        lineHeight: 1.35,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png?v=4" alt="" width={40} height={40} style={{ borderRadius: 10, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong style={{ display: "block", fontSize: 15 }}>Install Brahma</strong>
        <span style={{ opacity: 0.82 }}>
          {showIosHelp && !deferred
            ? "Tap Share, then “Add to Home Screen” for the full-screen app. On Android, tap Install or use the browser menu."
            : "Add it to your home screen for the full-screen app, no browser bar."}
        </span>
      </div>
      {deferred && (
        <button
          onClick={install}
          style={{
            flexShrink: 0,
            border: 0,
            borderRadius: 999,
            padding: "9px 16px",
            fontWeight: 700,
            color: "#fff",
            background: "linear-gradient(135deg,#2563eb,#7c3aed)",
            cursor: "pointer",
          }}
        >
          Install
        </button>
      )}
      <button
        onClick={dismiss}
        aria-label="Dismiss install banner"
        style={{
          flexShrink: 0,
          border: 0,
          background: "transparent",
          color: "inherit",
          fontSize: 18,
          cursor: "pointer",
          padding: 4,
        }}
      >
        ✕
      </button>
    </div>
  );
}
