"use client";

import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type NavigatorWithInstall = Navigator & {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string; id?: string }>>;
};

// Set only when installation is actually confirmed: the app was opened as an
// installed app, the browser fired "appinstalled", the user accepted the
// install prompt, or Chrome reported Brahma in getInstalledRelatedApps().
// It is cleared again if the browser later offers installation
// (beforeinstallprompt), which only happens when the app is not installed,
// so uninstalling brings the banner back.
const INSTALLED_KEY = "brahma-installed-v1";
// Old permanent-dismiss keys. Dismissing must never hide the banner for good:
// it comes back on the next open until Brahma is really installed.
const OLD_DISMISS_KEYS = ["brahma-install-dismissed-v1", "brahma-install-dismissed-v2"];
// Dismissing hides the banner only for this tab session: refreshing or
// switching tabs does not bring it back, but the next fresh open does,
// until Brahma is actually installed.
const SESSION_DISMISS_KEY = "brahma-install-dismissed-session";

function isStandaloneApp() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    (window.navigator as NavigatorWithInstall).standalone === true ||
    document.referrer.startsWith("android-app://")
  );
}

export default function InstallApp() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<"ios" | "android" | "desktop">("desktop");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    try {
      OLD_DISMISS_KEYS.forEach((key) => localStorage.removeItem(key));
    } catch {}

    const ua = navigator.userAgent;
    const isIos =
      /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /android/i.test(ua);
    setPlatform(isIos ? "ios" : isAndroid ? "android" : "desktop");

    let installedConfirmed = false;
    try {
      installedConfirmed = localStorage.getItem(INSTALLED_KEY) === "1";
    } catch {}
    let dismissedThisSession = false;
    try {
      dismissedThisSession = sessionStorage.getItem(SESSION_DISMISS_KEY) === "1";
    } catch {}

    const markInstalled = () => {
      installedConfirmed = true;
      setVisible(false);
      setDeferred(null);
      try {
        localStorage.setItem(INSTALLED_KEY, "1");
      } catch {}
    };

    // Opened from the home-screen / installed app: never show the banner.
    if (isStandaloneApp()) {
      markInstalled();
      return;
    }

    let cancelled = false;
    let timer: number | undefined;
    const showSoon = () => {
      if (cancelled || installedConfirmed || dismissedThisSession) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!cancelled && !installedConfirmed && !dismissedThisSession && !isStandaloneApp()) setVisible(true);
      }, 600);
    };

    // Chrome only offers installation when the app is NOT installed, so this
    // event is proof the banner should show (and clears any stale flag left
    // behind by an uninstall).
    const onPrompt = (e: Event) => {
      e.preventDefault();
      installedConfirmed = false;
      try {
        localStorage.removeItem(INSTALLED_KEY);
      } catch {}
      setDeferred(e as BeforeInstallPromptEvent);
      showSoon();
    };
    const onInstalled = () => markInstalled();
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    // Show promptly on every fresh open. On Android Chrome,
    // getInstalledRelatedApps() can confirm Brahma is already
    // installed even in a normal browser tab; that check runs
    // alongside and hides the banner if it proves installation,
    // instead of delaying the banner for everyone (the old wait
    // meant a new person could tap through sign-up before the
    // banner ever appeared, and never see it).
    showSoon();
    const nav = navigator as NavigatorWithInstall;
    if (isAndroid && typeof nav.getInstalledRelatedApps === "function") {
      nav
        .getInstalledRelatedApps()
        .then((apps) => {
          if (cancelled) return;
          if (apps && apps.length > 0) {
            markInstalled();
            return;
          }
          if (apps && apps.length === 0) {
            // Chrome checked and Brahma is not installed on this device.
            installedConfirmed = false;
            try {
              localStorage.removeItem(INSTALLED_KEY);
            } catch {}
            showSoon();
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (!visible) return null;

  // Closing hides the banner for this tab session only (a refresh will not
  // bring it back). It returns on the next fresh open until Brahma is
  // actually installed.
  const dismiss = () => {
    setVisible(false);
    try {
      sessionStorage.setItem(SESSION_DISMISS_KEY, "1");
    } catch {}
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    setDeferred(null);
    if (choice?.outcome === "accepted") {
      setVisible(false);
      try {
        localStorage.setItem(INSTALLED_KEY, "1");
      } catch {}
    }
  };

  const helpText = deferred
    ? "Add it to your home screen for the full-screen app, no browser bar."
    : platform === "ios"
      ? "Tap Share, then “Add to Home Screen” for the full-screen app."
      : platform === "android"
        ? "Open the browser menu and tap “Install app” or “Add to Home screen”."
        : "Use the install icon in the address bar, or your browser menu’s “Install Brahma” option.";

  // Inside the app the banner sits above the mobile tab bar; on the
  // home, login and other public pages there is no tab bar, so it
  // sits at the bottom of the screen where a new person sees it.
  const inApp =
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/dashboard");

  return (
    <div
      role="dialog"
      aria-label="Install Brahma"
      className="brahmaInstallBanner"
      style={{
        position: "fixed",
        left: 12,
        right: 12,
        bottom: inApp
          ? "calc(92px + env(safe-area-inset-bottom))"
          : "calc(16px + env(safe-area-inset-bottom))",
        visibility: "visible",
        opacity: 1,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        gap: 12,
        maxWidth: 560,
        marginInline: "auto",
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
        <span style={{ opacity: 0.82 }}>{helpText}</span>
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
