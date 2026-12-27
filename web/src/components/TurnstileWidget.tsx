"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
      "timeout-callback"?: () => void;
      theme?: "auto" | "light" | "dark";
      size?: "normal" | "compact" | "flexible";
    }
  ) => string;
  remove: (widgetId: string) => void;
  reset: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type Props = {
  onToken: (token: string) => void;
};

export default function TurnstileWidget({ onToken }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    onToken("");
    setMessage("");
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        return;
      } catch {
        widgetIdRef.current = null;
      }
    }
    setAttempt((value) => value + 1);
  }, [onToken]);

  useEffect(() => {
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!siteKey || !containerRef.current) return;

    let cancelled = false;
    let script = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
    );

    const fail = (text: string) => {
      if (cancelled) return;
      onToken("");
      setMessage(text);
    };

    const renderWidget = () => {
      if (
        cancelled ||
        !containerRef.current ||
        !window.turnstile ||
        widgetIdRef.current
      ) return;

      try {
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: "auto",
          size: "flexible",
          callback: (token) => {
            setMessage("");
            onToken(token);
          },
          "expired-callback": () =>
            fail("Security verification expired. Please verify again."),
          "timeout-callback": () =>
            fail("Security verification timed out. Please try again."),
          "error-callback": () =>
            fail(
              "Security verification could not be completed. Check your connection, then try again."
            ),
        });
      } catch {
        fail("Security verification could not load. Please try again.");
      }
    };

    const onScriptError = () =>
      fail(
        "Security verification could not load. Check your connection or ad blocker, then try again."
      );

    const loadTimer = window.setTimeout(() => {
      if (!window.turnstile) onScriptError();
    }, 10000);

    if (window.turnstile) {
      window.clearTimeout(loadTimer);
      renderWidget();
    } else {
      if (!script) {
        script = document.createElement("script");
        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", renderWidget);
      script.addEventListener("error", onScriptError);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(loadTimer);
      script?.removeEventListener("load", renderWidget);
      script?.removeEventListener("error", onScriptError);
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [onToken, attempt]);

  if (!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
    return (
      <p role="alert" className="loginError">
        Security verification is not available right now. Please try again later.
      </p>
    );
  }

  return (
    <div>
      <div ref={containerRef} aria-label="Security verification" />
      {message ? (
        <div role="alert" className="loginError">
          <p>{message}</p>
          <button type="button" onClick={retry}>
            Try verification again
          </button>
        </div>
      ) : null}
    </div>
  );
}
