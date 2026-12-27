"use client";

import { useEffect, useState } from "react";

type Channel = {
  platform_user_id: string;
  platform_username: string;
  is_active: boolean;
  thumbnail: string | null;
};

export default function YouTubeChannelMenu() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/youtube/channels", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();

        if (!response.ok) {
          throw Error(data.error);
        }

        setChannels(data.channels || []);
      })
      .catch((loadError) => {
        if (!controller.signal.aborted) {
          setError(loadError.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  async function change(
    channelId: string,
    method: "PATCH" | "DELETE"
  ) {
    if (busy) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/youtube/channels", {
        method,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ channelId }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw Error(data.error);
      }

      // A full navigation clears the previous channel's in-memory data and
      // deliberately opens the new channel at the top of Overview instead of
      // letting browser scroll restoration keep the old channel's position.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional full navigation so stale in-memory/session state is cleared
      window.location.assign(
        "/?tab=overview&channel_switched=1"
      );
    } catch (changeError) {
      setError(
        changeError instanceof Error
          ? changeError.message
          : "Channel update failed"
      );
      setBusy(false);
    }
  }

  return (
    <div className="channelMenuSection">
      <div className="channelMenuHeader">
        <span>YOUTUBE CHANNELS</span>
        <strong>Switch workspace</strong>
      </div>

      {loading && (
        <p className="channelMenuHint">Loading channels…</p>
      )}

      {error && (
        <p className="channelMenuError" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && !channels.length && (
        <p className="channelMenuHint">No channel connected.</p>
      )}

      <div className="channelMenuList">
        {channels.map((channel) => (
          <div
            key={channel.platform_user_id}
            className={`channelMenuCard ${
              channel.is_active ? "isActive" : ""
            }`}
          >
            <div className="channelMenuCardMain">
              <button
                type="button"
                className="channelSelectButton"
                disabled={busy || channel.is_active}
                onClick={() =>
                  void change(channel.platform_user_id, "PATCH")
                }
              >
                <span className="channelMenuAvatar">
                  <span aria-hidden="true">
                    {channel.platform_username
                      .trim()
                      .charAt(0)
                      .toUpperCase() || "Y"}
                  </span>

                  {channel.thumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable
                    <img
                      src={channel.thumbnail}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                </span>

                <span className="channelMenuCopy">
                  <strong>
                    {channel.platform_username || "YouTube channel"}
                  </strong>
                  <small>
                    {channel.is_active
                      ? "Active workspace"
                      : "Click to switch"}
                  </small>
                </span>

                {channel.is_active ? (
                  <span className="channelActivePill">
                    <span aria-hidden="true" /> Active
                  </span>
                ) : (
                  <span className="channelSwitchArrow" aria-hidden="true">
                    →
                  </span>
                )}
              </button>

              <button
                type="button"
                className="channelDisconnectIcon"
                disabled={busy}
                aria-label={`Disconnect ${channel.platform_username}`}
                title={`Disconnect ${channel.platform_username}`}
                aria-expanded={confirm === channel.platform_user_id}
                aria-controls={`disconnect-${channel.platform_user_id}`}
                onClick={() =>
                  setConfirm((current) =>
                    current === channel.platform_user_id
                      ? null
                      : channel.platform_user_id
                  )
                }
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>

            {confirm === channel.platform_user_id && (
              <div
                id={`disconnect-${channel.platform_user_id}`}
                className="channelConfirm"
                role="alertdialog"
                aria-label={`Disconnect ${channel.platform_username}`}
              >
                <strong>Disconnect this channel?</strong>
                <p>
                  Saved projects stay safe. Analytics and publishing pause
                  until you connect it again.
                </p>
                <div className="channelConfirmActions">
                  <button
                    type="button"
                    className="channelConfirmCancel"
                    disabled={busy}
                    onClick={() => setConfirm(null)}
                  >
                    Keep channel
                  </button>
                  <button
                    type="button"
                    className="channelConfirmDanger"
                    disabled={busy}
                    onClick={() =>
                      void change(channel.platform_user_id, "DELETE")
                    }
                  >
                    {busy ? "Disconnecting…" : "Disconnect"}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <a
        className="channelAddModern"
        href="/api/connect/youtube"
      >
        <span className="channelAddIcon" aria-hidden="true">＋</span>
        <span>
          <strong>Add YouTube channel</strong>
          <small>Connect another creator workspace</small>
        </span>
        <span className="channelSwitchArrow" aria-hidden="true">→</span>
      </a>
    </div>
  );
}

