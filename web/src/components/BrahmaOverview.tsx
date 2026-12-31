"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import styles from "./WorkspaceOverview.module.css";

export type WorkspaceTab =
  | "overview"
  | "providers"
  | "provider-controls"
  | "videos"
  | "trends"
  | "ai-studio"
  | "growth"
  | "comments"
  | "analytics"
  | "settings";

type Props = {
  onNavigate: (tab: WorkspaceTab) => void;
};

type Project = {
  id: string;
  source_type?: string | null;
  source_video_title?: string | null;
  generated_script?: { title?: string } | null;
  status?: string | null;
  published_video_id?: string | null;
  scene_plan?: unknown;
  voiceover_result?: unknown;
  render_result?: { publishedVideoId?: string } | null;
  updated_at?: string | null;
  media_available?: boolean;
  media_expires_at?: string | null;
};

type Provider = {
  provider: string;
  connected: boolean;
  isEnabled: boolean;
  status: string;
};

type Analytics = {
  channel?: { title?: string; subscribers?: number; videoCount?: number };
  analytics?: {
    views?: number;
    estimatedMinutesWatched?: number;
    netSubscribers?: number;
  };
  dataThrough?: string;
};

const REQUIRED_PROVIDERS = ["groq", "pollinations", "pexels"];

function formatNumber(value: number | null | undefined) {
  return new Intl.NumberFormat("en-IN", {
    notation: Math.abs(value ?? 0) >= 10000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value ?? 0);
}

function relativeTime(value?: string | null) {
  if (!value) return "Recently updated";
  const difference = Date.now() - new Date(value).getTime();
  const minutes = Math.max(1, Math.round(difference / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function projectTitle(project: Project) {
  return (
    project.generated_script?.title ||
    project.source_video_title ||
    "Untitled AI Studio project"
  );
}

function projectStage(project: Project) {
  if (project.published_video_id || project.render_result?.publishedVideoId) {
    return "Published";
  }
  if (project.render_result) return "Rendered";
  if (project.voiceover_result) return "Voice ready";
  if (project.scene_plan) return "Scenes ready";
  if (project.generated_script) return "Script ready";
  return "Concept ready";
}

async function readJson(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error ?? "Request failed.");
  return data;
}

export default function BrahmaOverview({ onNavigate }: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [guideDismissed, setGuideDismissed] = useState(true);
  useEffect(() => {
    try { setGuideDismissed(window.localStorage.getItem("brahma-getting-started-dismissed") === "1"); }
    catch { setGuideDismissed(false); }
  }, []);
  // Snapshot "now" once per mount for media-expiry checks (render purity).
  const [now] = useState(() => Date.now());

  function navigate(tab: WorkspaceTab) {
    onNavigate(tab);

    window.requestAnimationFrame(() => {
      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    });
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    const [projectResult, providerResult, analyticsResult] =
      await Promise.allSettled([
        readJson("/api/youtube/ai-studio/projects"),
        readJson("/api/ai-providers/summary?range=30d"),
        readJson("/api/youtube/analytics?range=28d&contentType=all"),
      ]);

    if (projectResult.status === "fulfilled") {
      setProjects(Array.isArray(projectResult.value.projects) ? projectResult.value.projects : []);
    }
    if (providerResult.status === "fulfilled") {
      setProviders(Array.isArray(providerResult.value.providers) ? providerResult.value.providers : []);
    }
    if (analyticsResult.status === "fulfilled") {
      setAnalytics(analyticsResult.value);
    }

    const failures = [projectResult, providerResult, analyticsResult].filter(
      (item) => item.status === "rejected"
    );
    if (failures.length === 3) {
      setError("Workspace summary could not be loaded. Your feature pages are still available.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    void load();
  }, [load]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        void load();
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
  }, [load]);

  const published = useMemo(
    () => projects.filter((project) => project.published_video_id || project.render_result?.publishedVideoId),
    [projects]
  );
  const inProgress = useMemo(
    () => projects.filter((project) => !project.published_video_id && !project.render_result?.publishedVideoId),
    [projects]
  );
  const focusProject = inProgress[0] ?? null;
  const readyProviders = REQUIRED_PROVIDERS.filter((name) =>
    providers.some((provider) => provider.provider === name && provider.connected && provider.isEnabled)
  );
  const missingProviders = REQUIRED_PROVIDERS.filter((name) => !readyProviders.includes(name));
  const expiringMedia = projects.filter((project) => {
    if (!project.media_available || !project.media_expires_at) return false;
    const remaining = new Date(project.media_expires_at).getTime() - now;
    return remaining > 0 && remaining <= 12 * 60 * 60 * 1000;
  });

  return (
    <section className={`contentSection mOverview ${styles.shell}`}>
      <div className={`${styles.hero} brahmaPageHero mOverviewHero`}>
        <div>
          <span className={styles.eyebrow}>BRAHMA COMMAND CENTER</span>
          <h1>{analytics?.channel?.title ? `${analytics.channel.title}, at a glance` : "Your workspace, at a glance"}</h1>
          <p>Your channel at a glance.</p>
        </div>
        <div className={`${styles.heroActions} mHeroActions`}>
          <span className={styles.statusPill}><i className={styles.dot} />{readyProviders.length}/3 core providers ready</span>
          <button type="button" className={styles.secondary} onClick={() => void load()} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>


      {!loading && !guideDismissed && projects.length === 0 && (
        <div className={styles.guide} aria-label="Getting started">
          <div className={styles.guideHeader}>
            <div>
              <h2>Getting started</h2>
              <p>Three steps to your first video.</p>
            </div>
            <button type="button" className={styles.guideClose} aria-label="Hide getting started guide" onClick={() => { setGuideDismissed(true); try { window.localStorage.setItem("brahma-getting-started-dismissed", "1"); } catch {} }}>✕</button>
          </div>
          <ol className={styles.guideSteps}>
            <li className={readyProviders.length === 3 ? styles.guideDone : ""}>
              <b>{readyProviders.length === 3 ? "✓" : "1"}</b>
              <div><strong>Connect AI providers</strong><span>{readyProviders.length === 3 ? "All 3 are ready." : `${readyProviders.length} of 3 ready. Brahma needs these to write, speak and find visuals.`}</span></div>
              <button type="button" className={styles.secondary} onClick={() => navigate("providers")}>{readyProviders.length === 3 ? "View" : "Connect"}</button>
            </li>
            <li>
              <b>2</b>
              <div><strong>Pick a video idea</strong><span>See what is trending for your channel, or start from your own idea.</span></div>
              <button type="button" className={styles.secondary} onClick={() => navigate("trends")}>See trends</button>
            </li>
            <li>
              <b>3</b>
              <div><strong>Create your first video</strong><span>Brahma writes the script, voice and visuals. You check everything before publishing.</span></div>
              <button type="button" className={styles.primary} onClick={() => navigate("ai-studio")}>Start creating</button>
            </li>
          </ol>
        </div>
      )}

      {error && <div className={`${styles.notice} mNotice`}><div><h3>Summary unavailable</h3><p>{error}</p></div></div>}

      {loading ? (
        <div className="mStatsLoading" role="status">Loading your channel…</div>
      ) : (
        <div className={`${styles.stats} mStats`}>
          <div className={`${styles.stat} mStat`}><span>28-day views</span><strong>{formatNumber(analytics?.analytics?.views)}</strong><small>Open Analytics for detail</small></div>
          <div className={`${styles.stat} mStat`}><span>Watch time</span><strong>{formatNumber((analytics?.analytics?.estimatedMinutesWatched ?? 0) / 60)}h</strong><small>Last 28 days</small></div>
          <div className={`${styles.stat} mStat`}><span>Net subscribers</span><strong>{(analytics?.analytics?.netSubscribers ?? 0) > 0 ? "+" : ""}{formatNumber(analytics?.analytics?.netSubscribers)}</strong><small>Last 28 days</small></div>
          <div className={`${styles.stat} mStat`}><span>Production pipeline</span><strong>{inProgress.length}</strong><small>{published.length} published projects</small></div>
        </div>
      )}

      {(missingProviders.length > 0 || expiringMedia.length > 0) && (
        <div className={`${styles.notice} mNotice`}>
          <div>
            <span className={styles.eyebrow}>ACTION REQUIRED</span>
            <h3>{missingProviders.length > 0 ? "Core setup needs attention" : "Project media expires soon"}</h3>
            <p>{missingProviders.length > 0 ? `Connect or enable ${missingProviders.join(", ")} to keep every Brahma workflow available.` : `${expiringMedia.length} project${expiringMedia.length === 1 ? " has" : "s have"} media expiring within 12 hours.`}</p>
          </div>
          <button type="button" className={styles.secondary} onClick={() => navigate(missingProviders.length ? "providers" : "ai-studio")}>Review →</button>
        </div>
      )}

      <div className={`${styles.grid} mHomeGrid`}>
        <div className={`${styles.panel} mPanel`}>
          <div className={`${styles.panelHeader} mPanelHeader`}>
            <div><span className={styles.eyebrow}>TODAY&apos;S FOCUS</span><h3>Continue where you left off</h3></div>
            <button type="button" className={styles.textButton} onClick={() => navigate("ai-studio")}>AI Studio →</button>
          </div>
          {focusProject ? (
            <div className={styles.focus}>
              <div className={styles.focusMeta}><span>{projectStage(focusProject)}</span><span>{(focusProject.source_type ?? "project").replace("reference", "YouTube reference")}</span><span>{relativeTime(focusProject.updated_at)}</span></div>
              <h3>{projectTitle(focusProject)}</h3>
              <p>Pick up where you left off.</p>
              <a className={styles.primary} href={`/youtube/ai-studio/${focusProject.id}`}>Continue project →</a>
            </div>
          ) : (
            <div className={styles.empty}>No unfinished production. Open AI Studio when you are ready to create.</div>
          )}

          <div className={styles.workflow}>
            <div className={styles.workflowHeading}>
              <span className={styles.eyebrow}>HOW BRAHMA WORKS</span>
              <strong>One connected creator workflow</strong>
            </div>
            <div className={`${styles.workflowSteps} mWorkflowSteps`}>
              <div><b>1</b><span><strong>Discover</strong><small>Trends finds demand; Growth checks channel fit.</small></span></div>
              <div><b>2</b><span><strong>Create</strong><small>AI Studio turns the chosen idea into a complete video.</small></span></div>
              <div><b>3</b><span><strong>Publish</strong><small>You review everything before it reaches YouTube.</small></span></div>
              <div><b>4</b><span><strong>Learn</strong><small>Analytics feeds real performance back into Growth.</small></span></div>
            </div>
          </div>
        </div>

        <div className={`${styles.panel} mPanel`}>
          <div className={`${styles.panelHeader} mPanelHeader`}><div><span className={styles.eyebrow}>RECENT ACTIVITY</span><h3>Latest projects</h3></div></div>
          <div className={`${styles.list} mRowList`}>
            {projects.slice(0, 4).map((project) => (
              <a className={`${styles.listItem} mRowItem`} href={`/youtube/ai-studio/${project.id}`} key={project.id} style={{ textDecoration: "none", color: "inherit" }}>
                <div><strong>{projectTitle(project)}</strong><span>{relativeTime(project.updated_at)}</span></div>
                <span className={styles.badge}>{projectStage(project)}</span>
              </a>
            ))}
            {!projects.length && !loading && <div className={styles.empty}>Your latest AI Studio work will appear here.</div>}
          </div>
        </div>
      </div>

      <div className={`${styles.sectionHeading} mSectionHeading mToolsHeading`}>
        <div>
          <span className={styles.eyebrow}>YOUR BRAHMA WORKSPACE</span>
          <h2>Every tool has one clear job</h2>
          <p>Jump to a tool.</p>
        </div>
      </div>

      <div className={`${styles.quickGrid} mQuickGrid`}>
        <div className={`${styles.actionCard} mActionCard`}><span className={styles.cardIcon}>▶</span><span className={styles.eyebrow}>MANAGE</span><h3>Your published videos</h3><p>Views and performance.</p><button type="button" className={styles.textButton} onClick={() => navigate("videos")}>Open Videos →</button></div>
        <div className={`${styles.actionCard} mActionCard`}><span className={styles.cardIcon}>↗</span><span className={styles.eyebrow}>DISCOVER</span><h3>What is trending now</h3><p>Topics rising now.</p><button type="button" className={styles.textButton} onClick={() => navigate("trends")}>Open Trends →</button></div>
        <div className={`${styles.actionCard} mActionCard`}><span className={styles.cardIcon}>↑</span><span className={styles.eyebrow}>DECIDE</span><h3>What your channel should make</h3><p>Best next video ideas.</p><button type="button" className={styles.textButton} onClick={() => navigate("growth")}>Open Growth →</button></div>
        <div className={`${styles.actionCard} mActionCard`}><span className={styles.cardIcon}>✦</span><span className={styles.eyebrow}>CREATE</span><h3>Produce the complete video</h3><p>Script to finished video.</p><button type="button" className={styles.textButton} onClick={() => navigate("ai-studio")}>Open AI Studio →</button></div>
        <div className={`${styles.actionCard} mActionCard`}><span className={styles.cardIcon}>⌕</span><span className={styles.eyebrow}>RESEARCH</span><h3>Explore YouTube deeply</h3><p>Search and save videos.</p><button type="button" className={styles.textButton} onClick={() => navigate("comments")}>Open Video Explorer →</button></div>
        <div className={`${styles.actionCard} mActionCard`}><span className={styles.cardIcon}>▥</span><span className={styles.eyebrow}>MEASURE</span><h3>Understand channel results</h3><p>Channel results.</p><button type="button" className={styles.textButton} onClick={() => navigate("analytics")}>Open Analytics →</button></div>
        <div className={`${styles.actionCard} mActionCard`}><span className={styles.cardIcon}>◈</span><span className={styles.eyebrow}>POWER</span><h3>Manage AI connections</h3><p>AI services connected.</p><button type="button" className={styles.textButton} onClick={() => navigate("providers")}>Open AI Providers →</button></div>
      </div>

      {analytics?.dataThrough && <p className={styles.muted}><strong>LIVE</strong> channel totals refresh every minute while this page is visible. <strong>PROCESSED</strong> watch-time, audience and revenue data is available through {new Date(`${analytics.dataThrough}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.</p>}
    </section>
  );
}

