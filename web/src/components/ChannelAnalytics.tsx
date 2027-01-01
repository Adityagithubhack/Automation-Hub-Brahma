"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type AnalyticsSection =
  | "performance"
  | "content"
  | "reach"
  | "engagement"
  | "audience"
  | "revenue";

type RangeKey =
  | "7d"
  | "28d"
  | "90d"
  | "365d"
  | "lifetime"
  | "custom";

type ContentType = "all" | "video" | "shorts" | "live";
type ChartMetric = "views" | "watchTime" | "subscribers";

type Summary = {
  views: number;
  estimatedMinutesWatched: number;
  averageViewDuration: number;
  averageViewPercentage: number;
  likes: number;
  comments: number;
  shares: number;
  subscribersGained: number;
  subscribersLost: number;
  netSubscribers: number;
};

type AnalyticsPoint = {
  date: string;
  views: number;
  estimatedMinutesWatched: number;
  likes: number;
  comments: number;
  shares: number;
  subscribersGained: number;
  subscribersLost: number;
  netSubscribers: number;
};

type ContentItem = {
  id: string;
  title: string;
  thumbnail: string;
  publishedAt: string | null;
  duration: string | null;
  privacyStatus: string | null;
  liveBroadcastContent: string;
  views: number;
  estimatedMinutesWatched: number;
  averageViewDuration: number;
  averageViewPercentage: number;
  likes: number;
  comments: number;
  shares: number;
  subscribersGained: number;
  subscribersLost: number;
};

type Breakdown = {
  available: boolean;
  rows: Array<Record<string, string | number>>;
  error?: string;
};

type AnalyticsResponse = {
  channel: {
    id: string;
    title: string;
    thumbnail: string | null;
    subscribers: number;
    totalViews: number;
    videoCount: number;
  };
  range: {
    key: RangeKey;
    startDate: string;
    endDate: string;
  };
  contentType: ContentType;
  analytics: Summary;
  comparison: {
    startDate: string;
    endDate: string;
    analytics: Summary;
  } | null;
  timeSeries: AnalyticsPoint[];
  content: ContentItem[];
  breakdowns: Record<string, Breakdown>;
  revenue: {
    status:
      | "monetized"
      | "no_revenue"
      | "scope_required"
      | "unavailable";
    available: boolean;
    estimatedRevenue: number;
    estimatedAdRevenue: number;
    estimatedRedPartnerRevenue?: number;
    grossRevenue?: number;
    adImpressions?: number;
    monetizedPlaybacks: number;
    playbackBasedCpm: number;
    cpm?: number;
    error?: string;
  };
  reach: {
    impressionsAvailable: boolean;
    note: string;
  };
  dataThrough: string;
  reportingLagDays: number;
  fetchedAt: string;
};

const STATE_KEY = "brahma-channel-analytics-session-v1";

const SECTION_LABELS: Array<{
  id: AnalyticsSection;
  label: string;
  icon: string;
}> = [
  { id: "performance", label: "Performance", icon: "↗" },
  { id: "content", label: "Content", icon: "▶" },
  { id: "reach", label: "Reach", icon: "◎" },
  { id: "engagement", label: "Engagement", icon: "♡" },
  { id: "audience", label: "Audience", icon: "◉" },
  { id: "revenue", label: "Revenue", icon: "$" },
];

const RANGE_LABELS: Array<[RangeKey, string]> = [
  ["7d", "7D"],
  ["28d", "28D"],
  ["90d", "90D"],
  ["365d", "365D"],
  ["lifetime", "Lifetime"],
  ["custom", "Custom"],
];

function formatNumber(value: number, maximumFractionDigits = 1) {
  return new Intl.NumberFormat("en", {
    notation: Math.abs(value) >= 10_000 ? "compact" : "standard",
    maximumFractionDigits,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatDuration(seconds: number) {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remaining = safe % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(
        remaining
      ).padStart(2, "0")}`
    : `${minutes}:${String(remaining).padStart(2, "0")}`;
}

function formatWatchTime(minutes: number) {
  if (minutes < 60) {
    return `${formatNumber(minutes, minutes < 10 ? 1 : 0)} min`;
  }

  return `${formatNumber(minutes / 60, 1)} hrs`;
}

function friendlyBreakdownLabel(value: string) {
  const labels: Record<string, string> = {
    SUBSCRIBER: "Subscriber feed",
    YT_CHANNEL: "Channel pages",
    NO_LINK_OTHER: "Direct or unknown",
    YT_SEARCH: "YouTube Search",
    RELATED_VIDEO: "Suggested videos",
    HASHTAGS: "Hashtag pages",
    MOBILE: "Mobile",
    DESKTOP: "Desktop",
    TV: "TV",
    TABLET: "Tablet",
    GAME_CONSOLE: "Game console",
    SUBSCRIBED: "Subscribed",
    UNSUBSCRIBED: "Not subscribed",
  };

  return (
    labels[value] ??
    value
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function percentageChange(current: number, previous: number) {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }

  return ((current - previous) / Math.abs(previous)) * 100;
}

function csvCell(value: unknown) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function TrendBadge({ current, previous }: { current: number; previous?: number }) {
  if (typeof previous !== "number") {
    return <span className="ca-muted">No comparison</span>;
  }

  const change = percentageChange(current, previous);

  if (change === null) {
    return <span className="ca-trend positive">New activity</span>;
  }

  return (
    <span className={`ca-trend ${change >= 0 ? "positive" : "negative"}`}>
      {change >= 0 ? "↑" : "↓"} {Math.abs(change).toFixed(1)}%
    </span>
  );
}

function MetricCard({
  label,
  value,
  previous,
  detail,
}: {
  label: string;
  value: string;
  previous?: number;
  detail?: string;
}) {
  return (
    <article className="ca-metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
      <div>
        {typeof previous === "number" ? (
          <TrendBadge current={Number(value.replace(/[^0-9.-]/g, ""))} previous={previous} />
        ) : (
          <small>{detail ?? "Selected period"}</small>
        )}
      </div>
    </article>
  );
}

function LineChart({
  points,
  metric,
}: {
  points: AnalyticsPoint[];
  metric: ChartMetric;
}) {
  const values = points.map((point) =>
    metric === "watchTime"
      ? point.estimatedMinutesWatched / 60
      : metric === "subscribers"
        ? point.netSubscribers
        : point.views
  );
  const maximum = Math.max(...values.map((value) => Math.abs(value)), 1);
  const width = 900;
  const height = 250;
  const padding = 20;
  const coordinates = values.map((value, index) => {
    const x =
      padding +
      (index / Math.max(values.length - 1, 1)) * (width - padding * 2);
    const y =
      height -
      padding -
      ((value + (metric === "subscribers" ? maximum : 0)) /
        (metric === "subscribers" ? maximum * 2 : maximum)) *
        (height - padding * 2);
    return { x, y, value };
  });

  if (!points.length) {
    return <div className="ca-empty-small">No daily data in this period.</div>;
  }

  return (
    <div className="ca-chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Analytics trend">
        {[0, 1, 2, 3, 4].map((line) => (
          <line
            key={line}
            x1={padding}
            x2={width - padding}
            y1={padding + (line * (height - padding * 2)) / 4}
            y2={padding + (line * (height - padding * 2)) / 4}
            stroke="rgba(148,163,184,0.18)"
          />
        ))}
        <polyline
          fill="none"
          stroke="url(#analyticsLine)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={coordinates.map((point) => `${point.x},${point.y}`).join(" ")}
        />
        {coordinates.map((point, index) => (
          <circle
            key={points[index]?.date ?? index}
            cx={point.x}
            cy={point.y}
            r="4"
            fill="#ffffff"
            stroke="#4f46e5"
            strokeWidth="3"
          >
            <title>
              {points[index]?.date}: {formatNumber(point.value)}
              {metric === "watchTime" ? " hours" : ""}
            </title>
          </circle>
        ))}
        <text x={padding} y="14" fill="#64748b" fontSize="11">
          {formatNumber(metric === "subscribers" ? maximum : maximum)}
          {metric === "watchTime" ? " hrs" : ""}
        </text>
        <text x={padding} y={height - 4} fill="#64748b" fontSize="11">
          {metric === "subscribers" ? formatNumber(-maximum) : "0"}
        </text>
        <defs>
          <linearGradient id="analyticsLine" x1="0" x2="1">
            <stop offset="0" stopColor="#2563eb" />
            <stop offset="1" stopColor="#7c3aed" />
          </linearGradient>
        </defs>
      </svg>
      <div className="ca-axis">
        <span>{points[0]?.date}</span>
        <span>{points.at(-1)?.date}</span>
      </div>
    </div>
  );
}

function BreakdownPanel({
  title,
  breakdown,
  valueKey = "views",
}: {
  title: string;
  breakdown?: Breakdown;
  valueKey?: string;
}) {
  const rows = breakdown?.rows ?? [];
  const maximum = Math.max(
    ...rows.map((row) => Number(row[valueKey] ?? 0)),
    1
  );

  return (
    <article className="ca-panel">
      <div className="ca-panel-head">
        <h3>{title}</h3>
        <span>{rows.length ? `${rows.length} segments` : "Unavailable"}</span>
      </div>
      {!breakdown?.available || !rows.length ? (
        <div className="ca-empty-small">
          {breakdown?.error ?? "Not enough eligible data for this report."}
        </div>
      ) : (
        <div className="ca-bars">
          {rows.slice(0, 8).map((row) => {
            const value = Number(row[valueKey] ?? 0);
            return (
              <div className="ca-bar-row" key={String(row.key)}>
                <div>
                  <strong>{friendlyBreakdownLabel(String(row.key))}</strong>
                  <span>{formatNumber(value)}</span>
                </div>
                <div className="ca-bar-track">
                  <span style={{ width: `${Math.max(3, (value / maximum) * 100)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

export default function ChannelAnalytics() {
  const [section, setSection] =
    useState<AnalyticsSection>("performance");
  const [range, setRange] = useState<RangeKey>("28d");
  const [contentType, setContentType] = useState<ContentType>("all");
  const [chartMetric, setChartMetric] =
    useState<ChartMetric>("views");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reconnectRequired, setReconnectRequired] = useState(false);
  const [neverConnected, setNeverConnected] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [channelImageFailed, setChannelImageFailed] = useState(false);
  const analyticsRequestId = useRef(0);
  const analyticsAbortController = useRef<AbortController | null>(null);
  const maximumAnalyticsDate = useMemo(() => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday.toISOString().slice(0, 10);
  }, []);

  const customRangeError = useMemo(() => {
    if (range !== "custom") return "";
    if (!customStart || !customEnd) return "Select both start and end dates.";
    if (customStart > customEnd) return "Start date must be before end date.";

    if (customEnd > maximumAnalyticsDate) return "Future dates are not available.";
    return "";
  }, [range, customStart, customEnd, maximumAnalyticsDate]);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(STATE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        const sections = SECTION_LABELS.map((item) => item.id);
        const ranges = RANGE_LABELS.map(([id]) => id);

        // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
        if (sections.includes(saved.section)) setSection(saved.section);
        if (ranges.includes(saved.range)) setRange(saved.range);
        if (["all", "video", "shorts", "live"].includes(saved.contentType)) {
          setContentType(saved.contentType);
        }
        if (["views", "watchTime", "subscribers"].includes(saved.chartMetric)) {
          setChartMetric(saved.chartMetric);
        }
        if (typeof saved.customStart === "string") setCustomStart(saved.customStart);
        if (typeof saved.customEnd === "string") setCustomEnd(saved.customEnd);
        if (typeof saved.selectedVideoId === "string") {
          setSelectedVideoId(saved.selectedVideoId);
        }
      }
    } catch {
      window.sessionStorage.removeItem(STATE_KEY);
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.sessionStorage.setItem(
      STATE_KEY,
      JSON.stringify({
        section,
        range,
        contentType,
        chartMetric,
        customStart,
        customEnd,
        selectedVideoId,
      })
    );
  }, [
    section,
    range,
    contentType,
    chartMetric,
    customStart,
    customEnd,
    selectedVideoId,
    hydrated,
  ]);

  const loadAnalytics = useCallback(async () => {
    // refreshKey is an intentional reload trigger: bumping it recreates
    // this callback, which the effect below depends on.
    void refreshKey;
    if (!hydrated) return;
    if (customRangeError) {
      setLoading(false);
      return;
    }

    analyticsAbortController.current?.abort();
    const controller = new AbortController();
    analyticsAbortController.current = controller;
    const requestId = analyticsRequestId.current + 1;
    analyticsRequestId.current = requestId;

    try {

      setLoading(true);
      setError("");
      setReconnectRequired(false);

      const params = new URLSearchParams({ range, contentType });
      if (range === "custom") {
        params.set("startDate", customStart);
        params.set("endDate", customEnd);
      }

      const response = await fetch(`/api/youtube/analytics?${params.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const payload = await response.json();

      if (!response.ok) {
        setReconnectRequired(Boolean(payload?.reconnectRequired));
        setNeverConnected(Boolean(payload?.neverConnected));
        throw new Error(payload?.error ?? "Channel analytics could not be loaded.");
      }

      setData(payload);
      setSelectedVideoId((current) =>
        current && payload.content?.some((item: ContentItem) => item.id === current)
          ? current
          : null
      );
    } catch (loadError) {
      if (
        loadError instanceof DOMException &&
        loadError.name === "AbortError"
      ) {
        return;
      }

      setError(
        loadError instanceof Error
          ? loadError.message
          : "Channel analytics could not be loaded."
      );
    } finally {
      if (analyticsRequestId.current === requestId) {
        setLoading(false);
      }
    }
  }, [
    hydrated,
    range,
    contentType,
    customStart,
    customEnd,
    customRangeError,
    refreshKey,
  ]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    setChannelImageFailed(false);
  }, [data?.channel.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    void loadAnalytics();
    return () => {
      analyticsAbortController.current?.abort();
    };
  }, [loadAnalytics]);

  useEffect(() => {
    if (!hydrated) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        setRefreshKey((value) => value + 1);
      }
    };

    const timer = window.setInterval(
      refreshIfVisible,
      60_000
    );

    document.addEventListener(
      "visibilitychange",
      refreshIfVisible
    );

    return () => {
      window.clearInterval(timer);
      document.removeEventListener(
        "visibilitychange",
        refreshIfVisible
      );
    };
  }, [hydrated]);

  const selectedVideo = useMemo(
    () => data?.content.find((item) => item.id === selectedVideoId) ?? null,
    [data, selectedVideoId]
  );

  function exportCsv() {
    if (!data) return;

    let rows: unknown[][];

    if (section === "content") {
      rows = [
        [
          "Video ID",
          "Title",
          "Views",
          "Watch hours",
          "Average view duration",
          "Average viewed %",
          "Likes",
          "Comments",
          "Shares",
          "Subscribers gained",
        ],
        ...data.content.map((item) => [
          item.id,
          item.title,
          item.views,
          (item.estimatedMinutesWatched / 60).toFixed(2),
          item.averageViewDuration,
          item.averageViewPercentage.toFixed(2),
          item.likes,
          item.comments,
          item.shares,
          item.subscribersGained,
        ]),
      ];
    } else if (section === "revenue") {
      rows = [
        ["Metric", "Value (USD or count)"],
        ["Estimated revenue", data.revenue.estimatedRevenue],
        ["Estimated ad revenue", data.revenue.estimatedAdRevenue],
        ["Monetized playbacks", data.revenue.monetizedPlaybacks],
        ["Playback CPM", data.revenue.playbackBasedCpm],
        ["Ad impressions", data.revenue.adImpressions ?? 0],
      ];
    } else if (section === "performance") {
      rows = [
        ["Date", "Views", "Watch minutes", "Net subscribers"],
        ...data.timeSeries.map((point) => [
          point.date,
          point.views,
          point.estimatedMinutesWatched,
          point.netSubscribers,
        ]),
      ];
    } else if (section === "engagement") {
      rows = [
        ["Metric", "Value"],
        ["Interaction rate %", engagementRate.toFixed(2)],
        ["Likes", data.analytics.likes],
        ["Comments", data.analytics.comments],
        ["Shares", data.analytics.shares],
        ["Average view duration seconds", data.analytics.averageViewDuration],
        ["Average viewed %", data.analytics.averageViewPercentage],
      ];
    } else {
      const keys =
        section === "reach"
          ? ["trafficSources", "devices"]
          : ["countries", "subscribedStatus", "devices", "demographics"];
      rows = [["Report", "Segment", "Views", "Watch minutes", "Viewer %"]];
      keys.forEach((key) => {
        (data.breakdowns[key]?.rows ?? []).forEach((row) => {
          rows.push([
            key,
            friendlyBreakdownLabel(String(row.key)),
            row.views ?? "",
            row.estimatedMinutesWatched ?? "",
            row.viewerPercentage ?? "",
          ]);
        });
      });
    }
    const blob = new Blob(
      [rows.map((row) => row.map(csvCell).join(",")).join("\n")],
      { type: "text/csv;charset=utf-8" }
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `brahma-${section}-${data.range.startDate}-${data.range.endDate}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const previous = data?.comparison?.analytics;
  const totalEngagements = data
    ? data.analytics.likes + data.analytics.comments + data.analytics.shares
    : 0;
  const engagementRate = data?.analytics.views
    ? (totalEngagements / data.analytics.views) * 100
    : 0;
  const sectionCopy: Record<AnalyticsSection, [string, string]> = {
    performance: [
      "Performance, without the noise.",
      "Channel truth and period comparisons from real YouTube data.",
    ],
    content: [
      "Know exactly what earned attention.",
      "Rank videos by views, watch quality and subscriber contribution.",
    ],
    reach: [
      "See how viewers discover you.",
      "Traffic, devices and eligible distribution signals in one view.",
    ],
    engagement: [
      "Measure attention after the click.",
      "Watch quality and interactions, separated from simple reach.",
    ],
    audience: [
      "Understand the people returning.",
      "Subscriber movement and privacy-safe audience breakdowns.",
    ],
    revenue: [
      "Revenue, without invented numbers.",
      "Only monetary data YouTube has actually returned for your channel.",
    ],
  };

  return (
    <section className="ca-shell">
      <style>{`
        .ca-shell { --ink:#0f172a; --muted:#64748b; --line:rgba(148,163,184,.2); color:var(--ink); }
        .ca-hero { padding:30px 34px; border-radius:20px; color:white; background:var(--page-hero-background); box-shadow:0 20px 48px rgba(30,58,138,.20); }
        .ca-hero-top,.ca-toolbar,.ca-panel-head,.ca-video-head,.ca-revenue-head { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; }
        .ca-eyebrow { display:block; font-size:11px; font-weight:900; letter-spacing:.14em; opacity:.72; }
        .ca-hero h2 { margin:7px 0 5px; font-size:30px; letter-spacing:-.03em; }
        .ca-hero p { margin:0; opacity:.76; }
        .ca-channel { display:flex; align-items:center; gap:11px; padding:10px 13px; border:1px solid rgba(255,255,255,.18); border-radius:14px; background:rgba(255,255,255,.1); }
        .ca-channel img { width:36px; height:36px; border-radius:50%; object-fit:cover; }
        .ca-channel-fallback { display:grid; place-items:center; width:36px; height:36px; border-radius:50%; color:#312e81; background:white; font-size:14px; font-weight:900; }
        .ca-channel span { display:block; font-size:11px; opacity:.7; margin-top:2px; }
        .ca-tabs { display:flex; gap:8px; margin:18px 0 14px; overflow:auto; padding-bottom:3px; }
        .ca-tab,.ca-chip,.ca-button { border:1px solid var(--line); background:white; color:#334155; border-radius:12px; padding:10px 13px; font-weight:800; cursor:pointer; white-space:nowrap; }
        .ca-tab.active,.ca-chip.active { color:white; border-color:transparent; background:linear-gradient(135deg,#2563eb,#7c3aed); box-shadow:0 8px 20px rgba(37,99,235,.18); }
        .ca-toolbar { padding:14px; margin-bottom:16px; border:1px solid var(--line); border-radius:17px; background:rgba(255,255,255,.88); box-shadow:0 8px 28px rgba(15,23,42,.045); }
        .ca-toolbar-group { display:flex; gap:7px; align-items:center; flex-wrap:wrap; }
        .ca-chip { padding:8px 11px; font-size:12px; border-radius:10px; }
        .ca-select,.ca-date { min-height:38px; padding:8px 11px; border:1px solid var(--line); border-radius:10px; background:white; color:#334155; font-weight:700; }
        .ca-button { padding:9px 12px; }
        .ca-button:disabled { opacity:.5; cursor:not-allowed; }
        .ca-sync { color:var(--muted); font-size:12px; }.ca-sync strong { color:#475569; }.ca-range-error { width:100%; margin:0; color:#b91c1c; font-size:12px; font-weight:800; }
        .ca-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; }
        .ca-metric-card,.ca-panel { border:1px solid var(--line); background:white; border-radius:18px; padding:17px; box-shadow:0 10px 30px rgba(15,23,42,.045); }
        .ca-metric-card>span { color:var(--muted); font-size:12px; font-weight:800; }
        .ca-metric-card>strong { display:block; margin:8px 0; font-size:26px; letter-spacing:-.03em; }
        .ca-metric-card small,.ca-muted { color:var(--muted); font-size:11px; }
        .ca-trend { display:inline-flex; padding:4px 7px; border-radius:999px; font-size:11px; font-weight:900; }
        .ca-trend.positive { color:#047857; background:#ecfdf5; }.ca-trend.negative { color:#b91c1c; background:#fef2f2; }
        .ca-panel { margin-top:14px; }.ca-panel h3 { margin:0; font-size:16px; }.ca-panel-head>span { color:var(--muted); font-size:12px; }
        .ca-chart-controls { display:flex; gap:7px; margin-top:15px; }.ca-chart-wrap { margin-top:8px; }.ca-chart-wrap svg { width:100%; height:auto; min-height:220px; }.ca-axis { display:flex; justify-content:space-between; color:var(--muted); font-size:11px; }
        .ca-two { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
        .ca-bars { display:grid; gap:13px; margin-top:16px; }.ca-bar-row>div:first-child { display:flex; justify-content:space-between; gap:12px; font-size:12px; }.ca-bar-row strong { text-transform:capitalize; }.ca-bar-row span { color:var(--muted); }.ca-bar-track { height:7px; margin-top:6px; border-radius:999px; overflow:hidden; background:#eef2ff; }.ca-bar-track span { display:block; height:100%; border-radius:inherit; background:linear-gradient(90deg,#2563eb,#7c3aed); }
        .ca-content-list { display:grid; gap:9px; margin-top:14px; }.ca-content-columns,.ca-content-row { display:grid; grid-template-columns:64px minmax(200px,1fr) repeat(4,minmax(75px,.32fr)); align-items:center; gap:12px; }.ca-content-columns { padding:0 10px; color:var(--muted); font-size:10px; font-weight:900; letter-spacing:.05em; text-transform:uppercase; }.ca-content-columns span:nth-child(n+3){text-align:right}.ca-content-row { width:100%; padding:9px; text-align:left; border:1px solid transparent; border-radius:13px; background:#f8fafc; cursor:pointer; }.ca-content-row:hover,.ca-content-row.active { border-color:rgba(37,99,235,.25); background:#eff6ff; }.ca-content-row img { width:64px; aspect-ratio:16/9; border-radius:8px; object-fit:cover; }.ca-content-row strong { display:block; font-size:13px; line-height:1.35; }.ca-content-row span { display:block; margin-top:4px; color:var(--muted); font-size:11px; }.ca-content-row b { font-size:12px; text-align:right; }
        .ca-video-detail { margin-top:12px; padding:16px; border:1px solid rgba(37,99,235,.16); border-radius:16px; background:linear-gradient(135deg,#eff6ff,#faf5ff); }.ca-video-detail h3 { margin:0 0 4px; }.ca-detail-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-top:13px; }.ca-detail-grid div { padding:11px; border-radius:12px; background:rgba(255,255,255,.8); }.ca-detail-grid span { display:block; color:var(--muted); font-size:11px; }.ca-detail-grid strong { display:block; margin-top:4px; }
        .ca-revenue { padding:22px; border-radius:20px; color:white; background:radial-gradient(circle at 85% 15%,rgba(96,165,250,.26),transparent 24%),linear-gradient(135deg,#0f172a,#1e3a5f 55%,#334155); }.ca-revenue.active { background:radial-gradient(circle at 85% 15%,rgba(52,211,153,.35),transparent 24%),linear-gradient(135deg,#052e2b,#065f46 55%,#0f766e); }.ca-revenue h3 { margin:0; }.ca-revenue-value { display:block; margin:17px 0 4px; font-size:40px; letter-spacing:-.04em; }.ca-revenue p { margin:0; opacity:.78; }.ca-revenue .ca-grid { margin-top:18px; }.ca-revenue .ca-metric-card { color:#0f172a; box-shadow:none; }
        .ca-status { display:inline-flex; align-items:center; gap:7px; padding:7px 10px; border-radius:999px; background:rgba(255,255,255,.12); font-size:12px; font-weight:900; }.ca-status-dot { width:7px; height:7px; border-radius:50%; background:#94a3b8; }.ca-revenue.active .ca-status-dot { background:#34d399; }
        .ca-note { margin-top:14px; padding:12px 14px; border:1px solid rgba(59,130,246,.16); border-radius:13px; color:#475569; background:#eff6ff; font-size:12px; line-height:1.5; }
        .ca-empty,.ca-error { padding:38px; text-align:center; border:1px solid var(--line); border-radius:20px; background:white; }.ca-empty-small { padding:28px 12px; color:var(--muted); text-align:center; font-size:13px; }.ca-error { color:#991b1b; }.ca-skeleton { min-height:360px; border-radius:20px; background:linear-gradient(110deg,#eef2f7 8%,#f8fafc 18%,#eef2f7 33%); background-size:200% 100%; animation:caShimmer 1.4s linear infinite; } @keyframes caShimmer { to { background-position-x:-200%; } }
        @media(max-width:1050px){.ca-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ca-content-columns{display:none}.ca-content-row{grid-template-columns:60px 1fr repeat(2,minmax(70px,.3fr))}.ca-content-row b:nth-last-child(-n+2){display:none}.ca-detail-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
        @media(max-width:720px){.ca-hero{padding:20px}.ca-hero h2{font-size:25px}.ca-two{grid-template-columns:1fr}.ca-grid{grid-template-columns:1fr 1fr}.ca-content-row{grid-template-columns:58px 1fr}.ca-content-row b{display:none}.ca-detail-grid{grid-template-columns:1fr 1fr}.ca-toolbar{align-items:stretch}.ca-toolbar-group{width:100%}.ca-select{flex:1}.ca-metric-card>strong{font-size:22px}.ca-tabs{scroll-snap-type:x mandatory}.ca-tab{scroll-snap-align:start}.ca-chart-wrap svg{min-width:680px}.ca-chart-wrap{overflow:auto}}
      `}</style>

      <div className="ca-hero brahmaPageHero">
        <div className="ca-hero-top">
          <div>
            <span className="ca-eyebrow">BRAHMA CHANNEL ANALYTICS</span>
            <h2>{sectionCopy[section][0]}</h2>
            <p>{sectionCopy[section][1]}</p>
          </div>
          {data?.channel && (
            <div className="ca-channel">
              {data.channel.thumbnail && !channelImageFailed ? (
                // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable
                <img
                  src={data.channel.thumbnail}
                  alt=""
                  onError={() => setChannelImageFailed(true)}
                />
              ) : (
                <span className="ca-channel-fallback" aria-hidden="true">
                  {data.channel.title.trim().charAt(0).toUpperCase() || "Y"}
                </span>
              )}
              <div>
                <strong>{data.channel.title}</strong>
                <span>{formatNumber(data.channel.subscribers)} subscribers</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <nav className="ca-tabs" aria-label="Analytics sections">
        {SECTION_LABELS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`ca-tab ${section === item.id ? "active" : ""}`}
            onClick={() => setSection(item.id)}
          >
            {item.icon} {item.label}
          </button>
        ))}
      </nav>

      <div className="ca-toolbar">
        <div className="ca-toolbar-group">
          {RANGE_LABELS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`ca-chip ${range === id ? "active" : ""}`}
              onClick={() => setRange(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="ca-toolbar-group">
          {range === "custom" && (
            <>
              <input className="ca-date" type="date" max={maximumAnalyticsDate} value={customStart} onChange={(event) => setCustomStart(event.target.value)} />
              <input className="ca-date" type="date" max={maximumAnalyticsDate} value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} />
            </>
          )}
          <select className="ca-select" value={contentType} onChange={(event) => setContentType(event.target.value as ContentType)}>
            <option value="all">All content</option>
            <option value="video">Videos</option>
            <option value="shorts">Shorts</option>
            <option value="live">Live</option>
          </select>
          <button className="ca-button" type="button" disabled={!data} onClick={exportCsv}>Export CSV</button>
          <button className="ca-button" type="button" disabled={loading || Boolean(customRangeError)} onClick={() => setRefreshKey((value) => value + 1)}>
            {loading ? "Refreshing…" : "Refresh ↻"}
          </button>
        </div>
        {customRangeError && <p className="ca-range-error">{customRangeError}</p>}
        {data && (
          <span className="ca-sync">
            <strong>LIVE</strong> channel totals · Updated{" "}
            {new Date(data.fetchedAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
            {" · "}<strong>PROCESSED</strong> analytics through {data.dataThrough}
            {data.reportingLagDays > 0
              ? ` · YouTube reporting lag ${data.reportingLagDays} day${data.reportingLagDays === 1 ? "" : "s"}`
              : ""}
          </span>
        )}
      </div>

      {loading && !data && <div className="ca-skeleton" />}

      {!loading && error && !data && (
        <div className="ca-error">
          <h3>Analytics could not be loaded</h3>
          <p>{error}</p>
          {reconnectRequired ? (
            <a className="ca-tab active" href="/api/connect/youtube">{neverConnected ? "Connect YouTube" : "Reconnect YouTube"}</a>
          ) : (
            <button className="ca-button" type="button" onClick={() => setRefreshKey((value) => value + 1)}>Try again</button>
          )}
        </div>
      )}

      {data && section === "performance" && (
        <>
          <div className="ca-grid">
            <MetricCard label="Views" value={formatNumber(data.analytics.views, 0)} detail="Selected period" />
            <MetricCard label="Watch time" value={formatWatchTime(data.analytics.estimatedMinutesWatched)} detail="Estimated time watched" />
            <MetricCard label="Net subscribers" value={formatNumber(data.analytics.netSubscribers, 0)} detail={`${formatNumber(data.analytics.subscribersGained, 0)} gained · ${formatNumber(data.analytics.subscribersLost, 0)} lost`} />
            <MetricCard label="Average viewed" value={`${data.analytics.averageViewPercentage.toFixed(1)}%`} detail={formatDuration(data.analytics.averageViewDuration)} />
          </div>
          <article className="ca-panel">
            <div className="ca-panel-head"><h3>Channel trend</h3><span>Compared with the previous equal period</span></div>
            <div className="ca-chart-controls">
              {(["views", "watchTime", "subscribers"] as ChartMetric[]).map((metric) => (
                <button key={metric} className={`ca-chip ${chartMetric === metric ? "active" : ""}`} type="button" onClick={() => setChartMetric(metric)}>
                  {metric === "watchTime" ? "Watch time" : metric === "subscribers" ? "Subscribers" : "Views"}
                </button>
              ))}
            </div>
            <LineChart points={data.timeSeries} metric={chartMetric} />
          </article>
          {previous && (
            <div className="ca-grid" style={{ marginTop: 14 }}>
              <article className="ca-metric-card"><span>Views vs previous</span><strong>{formatNumber(data.analytics.views)}</strong><TrendBadge current={data.analytics.views} previous={previous.views} /></article>
              <article className="ca-metric-card"><span>Watch time vs previous</span><strong>{formatWatchTime(data.analytics.estimatedMinutesWatched)}</strong><TrendBadge current={data.analytics.estimatedMinutesWatched} previous={previous.estimatedMinutesWatched} /></article>
              <article className="ca-metric-card"><span>Subscribers vs previous</span><strong>{formatNumber(data.analytics.netSubscribers)}</strong><TrendBadge current={data.analytics.netSubscribers} previous={previous.netSubscribers} /></article>
              <article className="ca-metric-card"><span>Engagements vs previous</span><strong>{formatNumber(totalEngagements)}</strong><TrendBadge current={totalEngagements} previous={previous.likes + previous.comments + previous.shares} /></article>
            </div>
          )}
        </>
      )}

      {data && section === "content" && (
        <article className="ca-panel">
          <div className="ca-panel-head"><div><h3>Content performance</h3><span>Ranked by views in the selected period</span></div><span>{data.content.length} videos</span></div>
          <div className="ca-content-list">
            <div className="ca-content-columns" aria-hidden="true">
              <span />
              <span>Video</span>
              <span>Views</span>
              <span>Watch time</span>
              <span>Avg viewed</span>
              <span>Subscribers</span>
            </div>
            {data.content.map((item, index) => (
              <button key={item.id} type="button" className={`ca-content-row ${selectedVideoId === item.id ? "active" : ""}`} onClick={() => setSelectedVideoId(item.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable */}
                <img src={item.thumbnail} alt="" />
                <div><strong>#{index + 1} · {item.title}</strong><span>{item.publishedAt ? new Date(item.publishedAt).toLocaleDateString() : "Published video"}</span></div>
                <b>{formatNumber(item.views)} views</b>
                <b>{formatWatchTime(item.estimatedMinutesWatched)}</b>
                <b>{item.averageViewPercentage.toFixed(1)}% viewed</b>
                <b>+{formatNumber(item.subscribersGained)}</b>
              </button>
            ))}
          </div>
          {!data.content.length && <div className="ca-empty-small">No matching content in this period.</div>}
          {selectedVideo && (
            <div className="ca-video-detail">
              <div className="ca-video-head"><div><span className="ca-eyebrow">VIDEO DRILL-DOWN</span><h3>{selectedVideo.title}</h3></div><a className="ca-button" href={`https://www.youtube.com/watch?v=${selectedVideo.id}`} target="_blank" rel="noreferrer">Open on YouTube ↗</a></div>
              <div className="ca-detail-grid">
                <div><span>Views</span><strong>{formatNumber(selectedVideo.views)}</strong></div>
                <div><span>Watch time</span><strong>{formatWatchTime(selectedVideo.estimatedMinutesWatched)}</strong></div>
                <div><span>Average viewed</span><strong>{selectedVideo.averageViewPercentage.toFixed(1)}%</strong></div>
                <div><span>Engagements</span><strong>{formatNumber(selectedVideo.likes + selectedVideo.comments + selectedVideo.shares)}</strong></div>
                <div><span>Subscribers gained</span><strong>+{formatNumber(selectedVideo.subscribersGained)}</strong></div>
              </div>
            </div>
          )}
        </article>
      )}

      {data && section === "reach" && (
        <>
          <div className="ca-grid">
            <MetricCard label="Views reached" value={formatNumber(data.analytics.views)} detail="Validated views" />
            <MetricCard label="Shares" value={formatNumber(data.analytics.shares)} detail="Organic distribution signal" />
            <MetricCard label="Videos contributing" value={formatNumber(data.content.length)} detail="In selected period" />
            <MetricCard label="Impressions CTR" value="—" detail="Requires YouTube reach report" />
          </div>
          <div className="ca-two">
            <BreakdownPanel title="Traffic sources" breakdown={data.breakdowns.trafficSources} />
            <BreakdownPanel title="Device reach" breakdown={data.breakdowns.devices} />
          </div>
          <div className="ca-note">
            <strong>Thumbnail reach:</strong> {data.reach.note}
          </div>
        </>
      )}

      {data && section === "engagement" && (
        <>
          <div className="ca-grid">
            <MetricCard label="Engagement rate" value={`${engagementRate.toFixed(2)}%`} detail="Likes + comments + shares / views" />
            <MetricCard label="Likes" value={formatNumber(data.analytics.likes)} detail="Selected period" />
            <MetricCard label="Comments" value={formatNumber(data.analytics.comments)} detail="Audience conversation" />
            <MetricCard label="Shares" value={formatNumber(data.analytics.shares)} detail="Distribution signal" />
          </div>
          <article className="ca-panel">
            <div className="ca-panel-head"><h3>Retention quality</h3><span>Channel aggregate</span></div>
            <div className="ca-grid" style={{ marginTop: 14 }}>
              <MetricCard label="Average view duration" value={formatDuration(data.analytics.averageViewDuration)} detail="Average seconds watched" />
              <MetricCard label="Average percentage viewed" value={`${data.analytics.averageViewPercentage.toFixed(1)}%`} detail="Across selected content" />
              <MetricCard label="Watch time" value={formatWatchTime(data.analytics.estimatedMinutesWatched)} detail="Estimated" />
              <MetricCard label="Engagements" value={formatNumber(totalEngagements)} detail="Total interactions" />
            </div>
          </article>
        </>
      )}

      {data && section === "audience" && (
        <>
          <div className="ca-grid">
            <MetricCard label="Subscribers gained" value={data.analytics.subscribersGained ? `+${formatNumber(data.analytics.subscribersGained)}` : "0"} detail="Selected period" />
            <MetricCard label="Subscribers lost" value={data.analytics.subscribersLost ? `-${formatNumber(data.analytics.subscribersLost)}` : "0"} detail="Selected period" />
            <MetricCard label="Net subscribers" value={formatNumber(data.analytics.netSubscribers)} detail="Growth after losses" />
            <MetricCard label="Current subscribers" value={formatNumber(data.channel.subscribers)} detail="Channel total" />
          </div>
          <div className="ca-two">
            <BreakdownPanel title="Top countries · eligible views" breakdown={data.breakdowns.countries} />
            <BreakdownPanel title="Subscribed vs not subscribed · views" breakdown={data.breakdowns.subscribedStatus} />
            <BreakdownPanel title="Devices" breakdown={data.breakdowns.devices} />
            <BreakdownPanel title="Age and gender" breakdown={data.breakdowns.demographics} valueKey="viewerPercentage" />
          </div>
          <div className="ca-note">
            Audience breakdowns use privacy thresholds. Segment totals can be lower than total channel views and are not missing views.
          </div>
        </>
      )}

      {data && section === "revenue" && (
        <div className={`ca-revenue ${data.revenue.status === "monetized" ? "active" : ""}`}>
          <div className="ca-revenue-head">
            <div><span className="ca-eyebrow">YOUTUBE REVENUE</span><h3>Estimated earnings</h3></div>
            <span className="ca-status"><span className="ca-status-dot" />{data.revenue.status === "monetized" ? "Revenue active" : data.revenue.status === "no_revenue" ? "$0 recorded for this period" : data.revenue.status === "scope_required" ? "Revenue access required" : "Revenue temporarily unavailable"}</span>
          </div>
          <strong className="ca-revenue-value">
            {data.revenue.available
              ? formatCurrency(data.revenue.estimatedRevenue)
              : "—"}
          </strong>
          <p>
            {data.revenue.status === "scope_required"
              ? "Reconnect YouTube once with revenue permission to show eligible monetary reports. Brahma will never guess earnings."
              : data.revenue.status === "unavailable"
                ? "YouTube revenue reporting is temporarily unavailable. Existing channel analytics remain unaffected."
              : data.revenue.status === "no_revenue"
                ? "YouTube returned $0 for this period. Monetization eligibility is not exposed as a reliable channel flag, so Brahma does not guess it."
                : "Estimated YouTube revenue for the selected period. Finalized earnings can differ."}
          </p>
          {data.revenue.status === "scope_required" && <a className="ca-tab" style={{ display: "inline-flex", marginTop: 16 }} href="/api/connect/youtube">Connect revenue access →</a>}
          <div className="ca-grid">
            <MetricCard label="Ad revenue" value={data.revenue.available ? formatCurrency(data.revenue.estimatedAdRevenue) : "—"} detail="Estimated" />
            <MetricCard label="Monetized playbacks" value={data.revenue.available ? formatNumber(data.revenue.monetizedPlaybacks) : "—"} detail="Eligible playbacks" />
            <MetricCard label="Playback CPM" value={data.revenue.available ? formatCurrency(data.revenue.playbackBasedCpm) : "—"} detail="Estimated" />
            <MetricCard label="Ad impressions" value={data.revenue.available ? formatNumber(data.revenue.adImpressions ?? 0) : "—"} detail="Reported by YouTube" />
          </div>
        </div>
      )}
    </section>
  );
}

