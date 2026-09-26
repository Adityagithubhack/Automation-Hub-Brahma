"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

type Script = {
  title: string;
  hook: string;
  intro: string;
  sections: {
    heading: string;
    narration: string;
    visualNotes: string;
  }[];
  outro: string;
  callToAction: string;
};

type ScriptDiagnostics = {
  wordCount: number;
  estimatedMinutes: number;
  targetVideoMinutes: number;
  targetWordCount: number;
  minimumWordCount: number;
  maximumWordCount: number;
  durationTargetMet: boolean;
  expansionAttempts: number;
  shorteningAttempts: number;
};

type ScenePlan = {
  videoTitle: string;
  estimatedDurationSeconds: number;
  scenes: {
    sceneNumber: number;
    purpose: string;
    narration: string;
    durationSeconds: number;
    visualType:
      | "stock-video"
      | "generated-image"
      | "screen-recording"
      | "text-card";
    visualQuery: string;
    visualPrompt: string;
    caption: string;
    transition: string;
  }[];
};

type VoiceoverResult = {
  jobId: string;
  status: string;
  totalDurationSeconds: number;
  durationDiagnostics: {
    targetVideoMinutes: number;
    targetDurationSeconds: number;
    actualDurationSeconds: number;
    durationDifferenceSeconds: number;
    durationDifferencePercent: number;
    durationTargetMet: boolean;
    totalNarrationWords: number;
    effectiveWpm: number;
  };
  sceneCount: number;
  voice: {
    name: string;
    rate: number;
    pitch: number;
  };
  scenes: {
    sceneNumber: number;
    fileName: string;
    durationSeconds: number;
  }[];
};

type VisualsResolveResult = {
  jobId: string;
  status: string;
  sceneCount: number;
  resolvedCount: number;
  failedCount: number;
  failures: {
    sceneNumber: number;
    reason: string;
  }[];
};

type BgmResult = {
  jobId: string;
  status: string;
  bgm: {
    enabled: boolean;
    provider: string;
    model: string;
    fileName: string;
    relativePath: string;
    durationSeconds: number;
    prompt: string;
  };
};

type VideoRenderResult = {
  jobId: string;
  status: string;
  fileName: string;
  sceneCount: number;
  totalDurationSeconds: number;
};

type VoiceSettings = {
  voice?: string;
  rate?: number;
  pitch?: number;
};

type Project = {
  id: string;
  source_type: "growth" | "trends" | null;
  source_video_id: string;
  source_video_title: string;
  source_channel_title: string;
  status: string | null;
  recommended_angle: string | null;
  why_this_angle: string | null;
  target_video_minutes: number | null;
  generated_script: Script | null;
  scene_plan: ScenePlan | null;
  voice_settings: VoiceSettings | null;
  voiceover_result: VoiceoverResult | null;
  render_result: VideoRenderResult | null;
  
  predicted_opportunity_score: number | null;
  predicted_channel_fit: number | null;
  published_video_id: string | null;
  actual_views: number | null;
  actual_performance_ratio: number | null;
  learning_status:
    | "pending"
    | "published"
    | "measuring"
    | "learned"
    | null;
  learning_summary: string | null;
  measured_at: string | null;

  published_at: string | null;
  measurement_age_hours: number | null;

  views_24h: number | null;
  views_72h: number | null;
  views_7d: number | null;

  ratio_24h: number | null;
  ratio_72h: number | null;
  ratio_7d: number | null;

  measured_24h_at: string | null;
  measured_72h_at: string | null;
  measured_7d_at: string | null;

  recovery_views: number | null;
  recovery_age_hours: number | null;
  recovery_ratio: number | null;
  recovery_target: "24h" | "72h" | "7d" | null;
  recovered_at: string | null;

  updated_at: string;
};

export default function YouTubeAIStudioProjectPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [targetVideoMinutes, setTargetVideoMinutes] =
    useState(10);

  const [script, setScript] = useState<Script | null>(null);
  const [scriptGenerating, setScriptGenerating] =
    useState(false);
  const [scriptError, setScriptError] = useState("");
  const [scriptDiagnostics, setScriptDiagnostics] =
    useState<ScriptDiagnostics | null>(null);

  const [scenePlan, setScenePlan] =
    useState<ScenePlan | null>(null);
  const [scenePlanLoading, setScenePlanLoading] =
    useState(false);
  const [scenePlanError, setScenePlanError] =
    useState("");

  const [voiceName, setVoiceName] =
    useState("en-US-AndrewNeural");
  const [voiceRate, setVoiceRate] = useState(-5);
  const [voicePitch, setVoicePitch] = useState(-3);

  const [voicePreviewLoading, setVoicePreviewLoading] =
    useState(false);
  const [voicePreviewError, setVoicePreviewError] =
    useState("");

  const [voiceoverGenerating, setVoiceoverGenerating] =
    useState(false);
  const [voiceoverError, setVoiceoverError] =
    useState("");
  const [voiceoverResult, setVoiceoverResult] =
    useState<VoiceoverResult | null>(null);

  const [visualsResolving, setVisualsResolving] =
    useState(false);
  const [visualsResolveError, setVisualsResolveError] =
    useState("");
  const [visualsResolveResult, setVisualsResolveResult] =
    useState<VisualsResolveResult | null>(null);

  const [bgmGenerating, setBgmGenerating] =
    useState(false);
  const [bgmError, setBgmError] = useState("");
  const [bgmResult, setBgmResult] =
    useState<BgmResult | null>(null);

  const [videoRendering, setVideoRendering] =
    useState(false);


  const [publishedVideoInput, setPublishedVideoInput] =
    useState("");

  const [publishedVideoSaving, setPublishedVideoSaving] =
    useState(false);

  const [publishedVideoError, setPublishedVideoError] =
    useState("");


  const [learningSyncing, setLearningSyncing] =
    useState(false);

  const [learningSyncError, setLearningSyncError] =
    useState("");
  const [videoRenderError, setVideoRenderError] =
    useState("");
  const [videoRenderResult, setVideoRenderResult] =
    useState<VideoRenderResult | null>(null);

  useEffect(() => {
    async function loadProject() {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(
          `/api/youtube/ai-studio/projects?projectId=${encodeURIComponent(
            params.projectId
          )}`,
          { cache: "no-store" }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data?.error || "Failed to load project."
          );
        }

        const loadedProject = data.project as Project;

        setProject(loadedProject);
        setTargetVideoMinutes(
          loadedProject.target_video_minutes ?? 10
        );
        setScript(loadedProject.generated_script ?? null);
        setScenePlan(loadedProject.scene_plan ?? null);
        setVoiceoverResult(
          loadedProject.voiceover_result ?? null
        );

        setVideoRenderResult(
          loadedProject.render_result ?? null
        );

        if (loadedProject.voice_settings?.voice) {
          setVoiceName(
            loadedProject.voice_settings.voice
          );
        }

        if (
          typeof loadedProject.voice_settings?.rate ===
          "number"
        ) {
          setVoiceRate(
            loadedProject.voice_settings.rate
          );
        }

        if (
          typeof loadedProject.voice_settings?.pitch ===
          "number"
        ) {
          setVoicePitch(
            loadedProject.voice_settings.pitch
          );
        }
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message
            : "Failed to load project."
        );
      } finally {
        setLoading(false);
      }
    }

    if (params.projectId) {
      loadProject();
    }
  }, [params.projectId]);

  async function generateScript() {
    if (!project || scriptGenerating) {
      return;
    }

    try {
      setScriptGenerating(true);
      setScriptError("");
      setScriptDiagnostics(null);

      const response = await fetch(
        "/api/youtube/ai-studio/generate-script",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
            targetVideoMinutes,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error || "Full script generation failed."
        );
      }

      setScript(data.script);

      setScriptDiagnostics({
        wordCount: data.wordCount,
        estimatedMinutes: data.estimatedMinutes,
        targetVideoMinutes: data.targetVideoMinutes,
        targetWordCount: data.targetWordCount,
        minimumWordCount: data.minimumWordCount,
        maximumWordCount: data.maximumWordCount,
        durationTargetMet: data.durationTargetMet,
        expansionAttempts: data.expansionAttempts,
        shorteningAttempts: data.shorteningAttempts,
      });

      setProject((current) =>
        current
          ? {
              ...current,
              generated_script: data.script,
              target_video_minutes: targetVideoMinutes,
            }
          : current
      );
    } catch (error) {
      setScriptError(
        error instanceof Error
          ? error.message
          : "Full script generation failed."
      );
    } finally {
      setScriptGenerating(false);
    }
  }

  async function generateScenePlan() {
    if (!project || !script || scenePlanLoading) {
      return;
    }

    try {
      setScenePlanLoading(true);
      setScenePlanError("");

      const response = await fetch(
        "/api/youtube/ai-studio/scene-plan",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
            script,
            targetVideoMinutes,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Video plan generation failed."
        );
      }

      setScenePlan(data.scenePlan);

      setProject((current) =>
        current
          ? {
              ...current,
              scene_plan: data.scenePlan,
            }
          : current
      );
    } catch (error) {
      setScenePlanError(
        error instanceof Error
          ? error.message
          : "Video plan generation failed."
      );
    } finally {
      setScenePlanLoading(false);
    }
  }

  async function previewVoice() {
    if (voicePreviewLoading) {
      return;
    }

    try {
      setVoicePreviewLoading(true);
      setVoicePreviewError("");

      const response = await fetch(
        "/api/youtube/ai-studio/voice-preview",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            voice: voiceName,
            rate: voiceRate,
            pitch: voicePitch,
          }),
        }
      );

      if (!response.ok) {
        const data = await response.json();

        throw new Error(
          data?.error || "Voice preview failed."
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);

      audio.onended = () => {
        URL.revokeObjectURL(url);
      };

      await audio.play();
    } catch (error) {
      setVoicePreviewError(
        error instanceof Error
          ? error.message
          : "Voice preview failed."
      );
    } finally {
      setVoicePreviewLoading(false);
    }
  }

  async function generateVoiceover() {
    if (
      !project ||
      !scenePlan ||
      voiceoverGenerating
    ) {
      return;
    }

    try {
      setVoiceoverGenerating(true);
      setVoiceoverError("");
      setVoiceoverResult(null);

      // New narration creates a new media job.
      // Everything produced from the previous job is stale.
      setVisualsResolveResult(null);
      setVisualsResolveError("");
      setBgmResult(null);
      setBgmError("");
      setVideoRenderResult(null);
      setVideoRenderError("");

      const response = await fetch(
        "/api/youtube/ai-studio/generate-voiceover",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
            targetVideoMinutes,
            scenes: scenePlan.scenes.map((scene) => ({
              sceneNumber: scene.sceneNumber,
              narration: scene.narration,
              visualQuery: scene.visualQuery,
              visualPrompt: scene.visualPrompt,
              caption: scene.caption,
              transition: scene.transition,
            })),
            voice: voiceName,
            rate: voiceRate,
            pitch: voicePitch,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Voiceover generation failed."
        );
      }

      setVoiceoverResult(data);

      setProject((current) =>
        current
          ? {
              ...current,
              voice_settings: {
                voice: voiceName,
                rate: voiceRate,
                pitch: voicePitch,
              },
              voiceover_result: data,
            }
          : current
      );
    } catch (error) {
      setVoiceoverError(
        error instanceof Error
          ? error.message
          : "Voiceover generation failed."
      );
    } finally {
      setVoiceoverGenerating(false);
    }
  }

  async function resolveVisuals() {
    if (
      !voiceoverResult ||
      visualsResolving ||
      videoRendering
    ) {
      return;
    }

    try {
      setVisualsResolving(true);
      setVisualsResolveError("");
      setVisualsResolveResult(null);

      // New visuals invalidate everything downstream.
      setBgmResult(null);
      setBgmError("");
      setVideoRenderResult(null);
      setVideoRenderError("");

      const response = await fetch(
        "/api/youtube/ai-studio/resolve-visuals",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            jobId: voiceoverResult.jobId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error || "Visual resolution failed."
        );
      }

      setVisualsResolveResult(data);
    } catch (error) {
      setVisualsResolveError(
        error instanceof Error
          ? error.message
          : "Visual resolution failed."
      );
    } finally {
      setVisualsResolving(false);
    }
  }

  async function generateBgm() {
    if (
      !voiceoverResult ||
      !visualsResolveResult ||
      visualsResolveResult.failedCount > 0 ||
      bgmGenerating ||
      videoRendering
    ) {
      return;
    }

    try {
      setBgmGenerating(true);
      setBgmError("");
      setBgmResult(null);

      // New music invalidates the previous final render.
      setVideoRenderResult(null);
      setVideoRenderError("");

      const response = await fetch(
        "/api/youtube/ai-studio/generate-bgm",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            jobId: voiceoverResult.jobId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "AI music generation failed."
        );
      }

      setBgmResult(data);
    } catch (error) {
      setBgmError(
        error instanceof Error
          ? error.message
          : "AI music generation failed."
      );
    } finally {
      setBgmGenerating(false);
    }
  }

  async function linkPublishedVideo() {
    if (!project || !publishedVideoInput.trim()) {
      return;
    }

    setPublishedVideoSaving(true);
    setPublishedVideoError("");

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
            publishedVideo:
              publishedVideoInput.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to link published video."
        );
      }

      setProject((current) =>
        current
          ? {
              ...current,
              published_video_id:
                data.publishedVideoId,
              learning_status: "published",
              actual_views: null,
              actual_performance_ratio: null,
              learning_summary: null,
              measured_at: null,
            }
          : current
      );

      setPublishedVideoInput("");
    } catch (error) {
      setPublishedVideoError(
        error instanceof Error
          ? error.message
          : "Failed to link published video."
      );
    } finally {
      setPublishedVideoSaving(false);
    }
  }

  async function syncLearningMemory() {
    if (!project?.published_video_id) {
      return;
    }

    setLearningSyncing(true);
    setLearningSyncError("");

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/learning-sync",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to sync Learning Memory."
        );
      }

      setProject((current) =>
        current
          ? {
              ...current,
              actual_views:
                data.actualViews,
              actual_performance_ratio:
                data.actualPerformanceRatio,
              learning_summary:
                data.learningSummary,
              learning_status: "learned",
              measured_at:
                data.measuredAt,
            }
          : current
      );
    } catch (error) {
      setLearningSyncError(
        error instanceof Error
          ? error.message
          : "Failed to sync Learning Memory."
      );
    } finally {
      setLearningSyncing(false);
    }
  }

  async function renderVideo() {
    if (
      !project ||
      !voiceoverResult ||
      !visualsResolveResult ||
      visualsResolveResult.failedCount > 0 ||
      !bgmResult ||
      videoRendering
    ) {
      return;
    }

    try {
      setVideoRendering(true);
      setVideoRenderError("");
      setVideoRenderResult(null);

      const response = await fetch(
        "/api/youtube/ai-studio/render-video",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            jobId: voiceoverResult.jobId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error || "Video rendering failed."
        );
      }

      setVideoRenderResult(data);

      setProject((current) =>
        current
          ? {
              ...current,
              render_result: data,
            }
          : current
      );
    } catch (error) {
      setVideoRenderError(
        error instanceof Error
          ? error.message
          : "Video rendering failed."
      );
    } finally {
      setVideoRendering(false);
    }
  }

  return (
    <main
      style={{
        maxWidth: "1200px",
        margin: "0 auto",
        padding: "32px",
      }}
    >
      <button
        type="button"
        className="secondaryButton"
        onClick={() => {
          window.location.href =
            "/?platform=youtube&tab=ai-studio";
        }}
      >
        ← Back to AI Studio
      </button>

      {loading && (
        <div
          className="emptyState"
          style={{ marginTop: "24px" }}
        >
          Loading project...
        </div>
      )}

      {error && (
        <div
          className="emptyState errorState"
          style={{ marginTop: "24px" }}
        >
          {error}
        </div>
      )}

      {!loading && !error && project && (
        <section
          className="contentSection"
          style={{ marginTop: "24px" }}
        >
          <div className="pageIntro">
            <span className="cardEyebrow">
              YOUTUBE AI STUDIO ·{" "}
              {project.source_type === "growth"
                ? "GROWTH"
                : "TRENDS"}
            </span>

            <h1>{project.source_video_title}</h1>

            <p>
              {project.source_channel_title ||
                "Brahma AI Studio Project"}
            </p>
          </div>

          <div className="commentBox">
            <span className="cardEyebrow">
              PRODUCTION PROGRESS
            </span>

            <div
              className="draftTags"
              style={{ marginTop: "14px" }}
            >
              <span>Concept ✓</span>
              <span>Script {script ? "✓" : "○"}</span>
              <span>
                Scenes {scenePlan ? "✓" : "○"}
              </span>
              <span>
                Voice {voiceoverResult ? "✓" : "○"}
              </span>
              <span>
                Video {videoRenderResult ? "✓" : "○"}
              </span>
            </div>
          </div>

          <div
            className="commentBox"
            style={{ marginTop: "18px" }}
          >
            <span className="cardEyebrow">
              APPROVED CONCEPT
            </span>

            <h3 style={{ marginTop: "10px" }}>
              {project.recommended_angle ||
                "No recommended angle"}
            </h3>

            {project.why_this_angle && (
              <p>{project.why_this_angle}</p>
            )}
          </div>

          <div
            className="commentBox"
            style={{ marginTop: "18px" }}
          >
            <span className="cardEyebrow">
              VIDEO LENGTH
            </span>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: "10px",
                gap: "16px",
              }}
            >
              <strong>
                Target:{" "}
                {targetVideoMinutes === 0.5
                  ? "30 sec"
                  : `${targetVideoMinutes} min`}
              </strong>

              <span style={{ opacity: 0.7 }}>
                30 sec–30 min
              </span>
            </div>

            <input
              type="range"
              min="1"
              max="60"
              step="1"
              value={Math.round(targetVideoMinutes * 2)}
              onChange={(event) => {
                setTargetVideoMinutes(
                  Number(event.target.value) / 2
                );
                setScript(null);
                setScriptError("");
                setScriptDiagnostics(null);
                setScenePlan(null);
                setScenePlanError("");
              }}
              style={{
                width: "100%",
                marginTop: "14px",
              }}
            />

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: "6px",
                opacity: 0.65,
                fontSize: "12px",
              }}
            >
              <span>30 sec</span>
              <span>7.5 min</span>
              <span>15 min</span>
              <span>22.5 min</span>
              <span>30 min</span>
            </div>

            <p
              style={{
                marginTop: "10px",
                opacity: 0.7,
              }}
            >
              Choose the target video duration before
              generating the script. Brahma will build the
              script and video plan around this duration.
            </p>

            <div
              className="draftActions"
              style={{ marginTop: "14px" }}
            >
              <button
                className="primaryButton"
                disabled={scriptGenerating}
                onClick={generateScript}
              >
                {scriptGenerating
                  ? "Generating full script..."
                  : script
                    ? "Regenerate full script ✦"
                    : "Generate full script ✦"}
              </button>

              {script && (
                <button
                  className="secondaryButton"
                  onClick={() => {
                    setScript(null);
                    setScriptError("");
                    setScriptDiagnostics(null);
                  }}
                >
                  Clear script
                </button>
              )}
            </div>
          </div>

          {scriptError && (
            <div
              className="emptyState errorState"
              style={{ marginTop: "14px" }}
            >
              {scriptError}
            </div>
          )}

          {script && (
            <div
              className="commentBox"
              style={{ marginTop: "18px" }}
            >
              <span className="cardEyebrow">
                GENERATED SCRIPT
              </span>

              {scriptDiagnostics && (
                <div
                  className="emptyState"
                  style={{
                    marginTop: "12px",
                    textAlign: "left",
                  }}
                >
                  <strong>
                    {scriptDiagnostics.durationTargetMet
                      ? "DURATION TARGET MET"
                      : "OUT OF DURATION RANGE"}
                  </strong>

                  <div style={{ marginTop: "8px" }}>
                    Target:{" "}
                    {scriptDiagnostics.targetWordCount} words
                    {" · "}
                    Generated:{" "}
                    {scriptDiagnostics.wordCount} words
                    {" · "}
                    Allowed:{" "}
                    {scriptDiagnostics.minimumWordCount}–
                    {scriptDiagnostics.maximumWordCount}
                    {" · "}
                    Estimated:{" "}
                    {scriptDiagnostics.estimatedMinutes} min
                  </div>

                  <div style={{ marginTop: "6px" }}>
                    Expansion attempts:{" "}
                    {scriptDiagnostics.expansionAttempts}
                    {" · "}
                    Shortening attempts:{" "}
                    {scriptDiagnostics.shorteningAttempts}
                  </div>
                </div>
              )}

              <h3 style={{ marginTop: "18px" }}>
                {script.title}
              </h3>

              <div style={{ marginTop: "18px" }}>
                <strong>Opening hook</strong>
                <p>{script.hook}</p>
              </div>

              <div style={{ marginTop: "18px" }}>
                <strong>Intro</strong>
                <p>{script.intro}</p>
              </div>

              <div style={{ marginTop: "22px" }}>
                <strong>Main script</strong>

                {script.sections.map((section, index) => (
                  <div
                    key={`${section.heading}-${index}`}
                    style={{ marginTop: "18px" }}
                  >
                    <h4>{section.heading}</h4>
                    <p>{section.narration}</p>

                    {section.visualNotes && (
                      <p style={{ opacity: 0.7 }}>
                        <strong>Visual:</strong>{" "}
                        {section.visualNotes}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div style={{ marginTop: "22px" }}>
                <strong>Outro</strong>
                <p>{script.outro}</p>
              </div>

              <div style={{ marginTop: "18px" }}>
                <strong>Call to action</strong>
                <p>{script.callToAction}</p>
              </div>
            </div>
          )}

          {script && (
            <div
              className="commentBox"
              style={{ marginTop: "18px" }}
            >
              <span className="cardEyebrow">
                SCENE PRODUCTION
              </span>

              <h3 style={{ marginTop: "10px" }}>
                Build the video plan
              </h3>

              <p>
                Convert the approved script into timed scenes,
                narration, visual directions and captions.
              </p>

              <div
                className="draftActions"
                style={{ marginTop: "18px" }}
              >
                <button
                  className="primaryButton"
                  disabled={scenePlanLoading}
                  onClick={generateScenePlan}
                >
                  {scenePlanLoading
                    ? "Creating video plan..."
                    : scenePlan
                      ? "Regenerate video plan ✦"
                      : "Create video plan ✦"}
                </button>

                {scenePlan && (
                  <button
                    className="secondaryButton"
                    onClick={() => {
                      setScenePlan(null);
                      setScenePlanError("");
                    }}
                  >
                    Clear video plan
                  </button>
                )}
              </div>

              {scenePlanError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {scenePlanError}
                </div>
              )}
            </div>
          )}

          {scenePlan && (
            <div
              className="commentBox"
              style={{ marginTop: "18px" }}
            >
              <span className="cardEyebrow">
                VIDEO PRODUCTION PLAN
              </span>

              <h3 style={{ marginTop: "10px" }}>
                {scenePlan.videoTitle}
              </h3>

              <p>
                {scenePlan.scenes.length} scenes · ~
                {Math.ceil(
                  scenePlan.estimatedDurationSeconds / 60
                )}{" "}
                min estimated
              </p>

              {scenePlan.scenes.map((scene) => (
                <div
                  key={scene.sceneNumber}
                  className="commentBox"
                  style={{ marginTop: "16px" }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: "12px",
                      flexWrap: "wrap",
                    }}
                  >
                    <strong>
                      Scene {scene.sceneNumber}
                    </strong>

                    <span>
                      {scene.durationSeconds}s ·{" "}
                      {scene.visualType}
                    </span>
                  </div>

                  <p>
                    <strong>Purpose:</strong>{" "}
                    {scene.purpose}
                  </p>

                  <p style={{ whiteSpace: "pre-wrap" }}>
                    <strong>Narration:</strong>{" "}
                    {scene.narration}
                  </p>

                  <p>
                    <strong>Stock search:</strong>{" "}
                    {scene.visualQuery}
                  </p>

                  <p>
                    <strong>AI visual prompt:</strong>{" "}
                    {scene.visualPrompt}
                  </p>

                  <p>
                    <strong>Caption:</strong>{" "}
                    {scene.caption}
                  </p>

                  <p>
                    <strong>Transition:</strong>{" "}
                    {scene.transition}
                  </p>
                </div>
              ))}
            </div>
          )}

          {scenePlan && (
            <div
              className="commentBox"
              style={{ marginTop: "22px" }}
            >
              <span className="cardEyebrow">
                VOICE STUDIO
              </span>

              <h3 style={{ marginTop: "10px" }}>
                Narrator voice
              </h3>

              <p>
                Choose the voice Brahma will use for the
                generated video.
              </p>

              <div style={{ marginTop: "16px" }}>
                <label>
                  <span>Narrator voice</span>

                  <select
                    value={voiceName}
                    onChange={(event) => {
                      const nextVoice =
                        event.target.value;

                      setVoiceName(nextVoice);

                      if (
                        nextVoice ===
                        "en-US-AndrewNeural"
                      ) {
                        setVoiceRate(-5);
                        setVoicePitch(-3);
                      } else {
                        setVoiceRate(0);
                        setVoicePitch(0);
                      }

                      setVoiceoverResult(null);
                      setVoiceoverError("");
                    }}
                    style={{
                      display: "block",
                      width: "100%",
                      marginTop: "8px",
                    }}
                  >
                    <optgroup label="Professional US — Male">
                      <option value="en-US-AndrewNeural">
                        Andrew — Professional
                      </option>
                      <option value="en-US-ChristopherNeural">
                        Christopher — Documentary
                      </option>
                      <option value="en-US-BrianNeural">
                        Brian — Conversational
                      </option>
                      <option value="en-US-GuyNeural">
                        Guy — Energetic
                      </option>
                    </optgroup>

                    <optgroup label="Professional US — Female">
                      <option value="en-US-EmmaNeural">
                        Emma — Professional
                      </option>
                      <option value="en-US-AriaNeural">
                        Aria — Confident
                      </option>
                    </optgroup>

                    <optgroup label="British English">
                      <option value="en-GB-RyanNeural">
                        Ryan — British Male
                      </option>
                      <option value="en-GB-SoniaNeural">
                        Sonia — British Female
                      </option>
                    </optgroup>

                    <optgroup label="Indian English">
                      <option value="en-IN-PrabhatNeural">
                        Prabhat — Male
                      </option>
                      <option value="en-IN-NeerjaNeural">
                        Neerja — Female
                      </option>
                      <option value="en-IN-NeerjaExpressiveNeural">
                        Neerja Expressive — Female
                      </option>
                    </optgroup>

                    <optgroup label="Hindi">
                      <option value="hi-IN-MadhurNeural">
                        Madhur — Male
                      </option>
                      <option value="hi-IN-SwaraNeural">
                        Swara — Female
                      </option>
                    </optgroup>

                    <optgroup label="Young / Character">
                      <option value="en-US-AnaNeural">
                        Ana — Cute / Character
                      </option>
                    </optgroup>
                  </select>
                </label>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: "16px",
                  marginTop: "18px",
                }}
              >
                <label>
                  <span>
                    Speed:{" "}
                    {voiceRate > 0 ? "+" : ""}
                    {voiceRate}%
                  </span>

                  <input
                    type="range"
                    min="-30"
                    max="30"
                    step="5"
                    value={voiceRate}
                    onChange={(event) => {
                      setVoiceRate(
                        Number(event.target.value)
                      );
                      setVoiceoverResult(null);
                    }}
                  />
                </label>

                <label>
                  <span>
                    Pitch:{" "}
                    {voicePitch > 0 ? "+" : ""}
                    {voicePitch}Hz
                  </span>

                  <input
                    type="range"
                    min="-30"
                    max="30"
                    step="5"
                    value={voicePitch}
                    onChange={(event) => {
                      setVoicePitch(
                        Number(event.target.value)
                      );
                      setVoiceoverResult(null);
                    }}
                  />
                </label>
              </div>

              <div
                className="draftActions"
                style={{ marginTop: "18px" }}
              >
                <button
                  className="primaryButton"
                  disabled={voicePreviewLoading}
                  onClick={previewVoice}
                >
                  {voicePreviewLoading
                    ? "Generating preview..."
                    : "Preview voice ▶"}
                </button>

                <button
                  className="secondaryButton"
                  disabled={voiceoverGenerating}
                  onClick={generateVoiceover}
                >
                  {voiceoverGenerating
                    ? "Generating voiceover..."
                    : "Generate Voiceover 🎙️"}
                </button>
              </div>

              {voicePreviewError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {voicePreviewError}
                </div>
              )}

              {voiceoverError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {voiceoverError}
                </div>
              )}
            </div>
          )}

          {voiceoverResult && (
            <div
              className="commentBox"
              style={{ marginTop: "18px" }}
            >
              <span className="cardEyebrow">
                VOICEOVER READY
              </span>

              <h3 style={{ marginTop: "10px" }}>
                Narration generated ✓
              </h3>

              <p>
                {voiceoverResult.sceneCount} scenes ·{" "}
                {Math.floor(
                  voiceoverResult.totalDurationSeconds / 60
                )}
                :
                {String(
                  Math.round(
                    voiceoverResult.totalDurationSeconds %
                      60
                  )
                ).padStart(2, "0")}{" "}
                actual narration
              </p>

              <p
                style={{
                  marginTop: "8px",
                  opacity: 0.7,
                }}
              >
                Job: {voiceoverResult.jobId}
              </p>

              {voiceoverResult.scenes.map((scene) => (
                <p
                  key={scene.sceneNumber}
                  style={{ marginTop: "6px" }}
                >
                  Scene {scene.sceneNumber}
                  {" · "}
                  {scene.durationSeconds}s
                  {" · "}
                  {scene.fileName}
                </p>
              ))}

              <div
                className="emptyState"
                style={{ marginTop: "14px" }}
              >
                <div>
                  Target:{" "}
                  {
                    voiceoverResult
                      .durationDiagnostics
                      .targetVideoMinutes
                  }{" "}
                  min
                </div>

                <div>
                  Actual narration:{" "}
                  {(
                    voiceoverResult
                      .durationDiagnostics
                      .actualDurationSeconds / 60
                  ).toFixed(2)}{" "}
                  min
                </div>

                <div>
                  Difference:{" "}
                  {voiceoverResult.durationDiagnostics
                    .durationDifferenceSeconds > 0
                    ? "+"
                    : ""}
                  {voiceoverResult.durationDiagnostics
                    .durationDifferenceSeconds.toFixed(1)}
                  s (
                  {voiceoverResult.durationDiagnostics
                    .durationDifferencePercent > 0
                    ? "+"
                    : ""}
                  {voiceoverResult.durationDiagnostics
                    .durationDifferencePercent.toFixed(2)}
                  %)
                </div>

                <div>
                  Voice speed:{" "}
                  {
                    voiceoverResult
                      .durationDiagnostics.effectiveWpm
                  }{" "}
                  WPM
                </div>
              </div>

              {voiceoverResult.durationDiagnostics
                .durationTargetMet ? (
                <div
                  className="emptyState"
                  style={{ marginTop: "14px" }}
                >
                  Duration target reached ✓
                </div>
              ) : voiceoverResult.durationDiagnostics
                  .durationDifferenceSeconds < 0 ? (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  Narration is shorter than the selected
                  target. Script expansion is recommended
                  before final render.
                </div>
              ) : null}
            </div>
          )}

          {voiceoverResult && (
            <div
              className="commentBox"
              style={{ marginTop: "22px" }}
            >
              <span className="cardEyebrow">
                MEDIA PRODUCTION
              </span>

              <h3 style={{ marginTop: "10px" }}>
                Visuals, music & final render
              </h3>

              <p>
                Brahma will resolve scene visuals, generate
                background music and assemble the final video.
              </p>

              {!visualsResolveResult && (
                <div
                  className="draftActions"
                  style={{ marginTop: "22px" }}
                >
                  <button
                    className="primaryButton"
                    disabled={
                      visualsResolving ||
                      videoRendering
                    }
                    onClick={resolveVisuals}
                  >
                    {visualsResolving
                      ? "Resolving visuals..."
                      : "Resolve Visuals 🎞️"}
                  </button>
                </div>
              )}

              {visualsResolveError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {visualsResolveError}
                </div>
              )}

              {visualsResolveResult && (
                <div
                  className="emptyState"
                  style={{
                    marginTop: "14px",
                    marginBottom: "14px",
                  }}
                >
                  <strong>VISUALS READY ✓</strong>

                  <div style={{ marginTop: "6px" }}>
                    {visualsResolveResult.resolvedCount}
                    {" / "}
                    {visualsResolveResult.sceneCount}
                    {" scenes resolved"}

                    {visualsResolveResult.failedCount > 0 &&
                      ` · ${visualsResolveResult.failedCount} failed`}
                  </div>
                </div>
              )}

              {visualsResolveResult &&
                visualsResolveResult.failedCount > 0 && (
                  <div
                    className="emptyState errorState"
                    style={{ marginBottom: "14px" }}
                  >
                    <strong>
                      Some visuals could not be resolved.
                    </strong>

                    {visualsResolveResult.failures.map(
                      (failure) => (
                        <div
                          key={failure.sceneNumber}
                          style={{ marginTop: "6px" }}
                        >
                          Scene {failure.sceneNumber}:{" "}
                          {failure.reason}
                        </div>
                      )
                    )}
                  </div>
                )}

              {visualsResolveResult &&
                visualsResolveResult.failedCount === 0 &&
                !bgmResult && (
                  <div
                    className="draftActions"
                    style={{ marginTop: "22px" }}
                  >
                    <button
                      className="primaryButton"
                      disabled={
                        bgmGenerating ||
                        videoRendering
                      }
                      onClick={generateBgm}
                    >
                      {bgmGenerating
                        ? "Generating AI Music..."
                        : "Generate AI Music 🎵"}
                    </button>
                  </div>
                )}

              {bgmError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {bgmError}
                </div>
              )}

              {bgmResult && (
                <div
                  className="emptyState"
                  style={{
                    marginTop: "14px",
                    marginBottom: "14px",
                  }}
                >
                  <strong>AI MUSIC READY ✓</strong>

                  <div style={{ marginTop: "6px" }}>
                    {bgmResult.bgm.durationSeconds}s ·{" "}
                    {bgmResult.bgm.model}
                  </div>
                </div>
              )}

              {visualsResolveResult &&
                visualsResolveResult.failedCount === 0 &&
                bgmResult &&
                !videoRenderResult && (
                  <div
                    className="draftActions"
                    style={{ marginTop: "22px" }}
                  >
                    <button
                      className="primaryButton"
                      disabled={videoRendering}
                      onClick={renderVideo}
                    >
                      {videoRendering
                        ? "Rendering video..."
                        : "Render Final Video 🎬"}
                    </button>
                  </div>
                )}

              {videoRenderError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {videoRenderError}
                </div>
              )}
            </div>
          )}

          {videoRenderResult && (
            <div
              className="commentBox"
              style={{ marginTop: "18px" }}
            >
              <span className="cardEyebrow">
                VIDEO READY ✓
              </span>

              <h3 style={{ marginTop: "10px" }}>
                Final video rendered
              </h3>

              <p>
                {videoRenderResult.sceneCount} scenes rendered
                {" · "}
                {videoRenderResult.fileName}
              </p>

              <p
                style={{
                  marginTop: "8px",
                  opacity: 0.7,
                }}
              >
                Duration:{" "}
                {Math.floor(
                  videoRenderResult.totalDurationSeconds / 60
                )}
                :
                {String(
                  Math.round(
                    videoRenderResult.totalDurationSeconds %
                      60
                  )
                ).padStart(2, "0")}
              </p>

              <video
                key={videoRenderResult.jobId}
                controls
                preload="metadata"
                style={{
                  width: "100%",
                  marginTop: "16px",
                  borderRadius: "12px",
                  background: "#000",
                }}
                src={`/api/youtube/ai-studio/video-file?jobId=${encodeURIComponent(
                  videoRenderResult.jobId
                )}`}
              >
                Your browser does not support video playback.
              </video>
            </div>
          )}
          {project.source_type === "growth" && (
            <div
              className="commentBox"
              style={{
                marginTop: "18px",
                padding: "18px",
              }}
            >
              <span className="cardEyebrow">
                LEARNING MEMORY
              </span>

              <h3 style={{ marginTop: "10px" }}>
                Link the published YouTube video
              </h3>

              <p style={{ opacity: 0.72 }}>
                Brahma will use the published result to compare
                prediction vs actual performance and learn from it.
              </p>

              {project.published_video_id ? (
                <div
                  style={{
                    marginTop: "14px",
                    padding: "12px 14px",
                    border: "1px solid var(--border)",
                    borderRadius: "10px",
                  }}
                >
                  <strong>
                    Published video linked ✓
                  </strong>

                  <div
                    style={{
                      marginTop: "6px",
                      opacity: 0.72,
                    }}
                  >
                    Video ID: {project.published_video_id}
                  </div>

                  <div
                    style={{
                      marginTop: "6px",
                      opacity: 0.72,
                    }}
                  >
                    Learning status:{" "}
                    {project.learning_status ?? "published"}
                  </div>

                  {(() => {
                    const publishedMs = project.published_at
                      ? new Date(project.published_at).getTime()
                      : null;

                    const ageHours =
                      publishedMs &&
                      Number.isFinite(publishedMs)
                        ? (Date.now() - publishedMs) /
                          (1000 * 60 * 60)
                        : null;

                    const nextCheckpoint =
                      !project.measured_24h_at
                        ? {
                            label: "24h",
                            targetHours: 24,
                          }
                        : !project.measured_72h_at
                          ? {
                              label: "72h",
                              targetHours: 72,
                            }
                          : !project.measured_7d_at
                            ? {
                                label: "7d",
                                targetHours: 168,
                              }
                            : null;

                    const remainingHours =
                      nextCheckpoint &&
                      ageHours !== null
                        ? Math.max(
                            0,
                            nextCheckpoint.targetHours -
                              ageHours
                          )
                        : null;

                    return (
                      <div
                        style={{
                          marginTop: "16px",
                          padding: "14px",
                          border: "1px solid var(--border)",
                          borderRadius: "12px",
                        }}
                      >
                        <span className="cardEyebrow">
                          NEXT LEARNING EVENT
                        </span>

                        <div
                          style={{
                            marginTop: "10px",
                          }}
                        >
                          <strong>
                            {!project.published_at
                              ? "Waiting for publish timestamp"
                              : nextCheckpoint
                                ? `${nextCheckpoint.label} checkpoint`
                                : "Learning cycle complete ✓"}
                          </strong>

                          {nextCheckpoint &&
                            remainingHours !== null && (
                              <small
                                style={{
                                  display: "block",
                                  marginTop: "6px",
                                  opacity: 0.68,
                                }}
                              >
                                {remainingHours > 1
                                  ? `Approximately ${remainingHours.toFixed(
                                      1
                                    )} hours remaining`
                                  : remainingHours > 0
                                    ? "Due within the next hour"
                                    : "Checkpoint window is due now"}
                              </small>
                            )}
                        </div>
                      </div>
                    );
                  })()}

                  <div
                    style={{
                      marginTop: "16px",
                      padding: "14px",
                      border: "1px solid var(--border)",
                      borderRadius: "12px",
                    }}
                  >
                    <span className="cardEyebrow">
                      TRACKING STATUS
                    </span>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(140px, 1fr))",
                        gap: "10px",
                        marginTop: "12px",
                      }}
                    >
                      <div className="statCard">
                        <span>Current stage</span>
                        <strong
                          style={{
                            textTransform: "capitalize",
                          }}
                        >
                          {project.learning_status ??
                            "published"}
                        </strong>
                      </div>

                      <div className="statCard">
                        <span>Checkpoints captured</span>
                        <strong>
                          {[
                            project.measured_24h_at,
                            project.measured_72h_at,
                            project.measured_7d_at,
                          ].filter(Boolean).length}
                          /3
                        </strong>
                      </div>

                      <div className="statCard">
                        <span>Late recovery</span>
                        <strong>
                          {project.recovered_at
                            ? "Recovered ✓"
                            : "Not needed"}
                        </strong>

                        {project.recovered_at &&
                          project.recovery_target && (
                            <small
                              style={{
                                display: "block",
                                marginTop: "6px",
                                opacity: 0.68,
                              }}
                            >
                              {project.recovery_target} checkpoint
                            </small>
                          )}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      marginTop: "14px",
                      display: "flex",
                      gap: "10px",
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <button
                      type="button"
                      className="primaryButton"
                      disabled={learningSyncing}
                      onClick={syncLearningMemory}
                    >
                      {learningSyncing
                        ? "Syncing..."
                        : "Sync Actual Results"}
                    </button>

                    {project.measured_at && (
                      <small style={{ opacity: 0.65 }}>
                        Last measured{" "}
                        {new Date(
                          project.measured_at
                        ).toLocaleString()}
                      </small>
                    )}
                  </div>

                  {project.actual_views !== null && (
                    <div
                      style={{
                        marginTop: "16px",
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(2, minmax(0, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div className="statCard">
                        <span>Actual views</span>
                        <strong>
                          {Number(
                            project.actual_views ?? 0
                          ).toLocaleString()}
                        </strong>
                      </div>

                      <div className="statCard">
                        <span>
                          Age-normalized performance
                        </span>
                        <strong>
                          {Number(
                            project.actual_performance_ratio ?? 0
                          ).toFixed(2)}
                          ×
                        </strong>
                      </div>
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: "14px",
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(3, minmax(0, 1fr))",
                      gap: "10px",
                    }}
                  >
                    {[
                      {
                        label: "24h",
                        measured: project.measured_24h_at,
                        ratio: project.ratio_24h,
                      },
                      {
                        label: "72h",
                        measured: project.measured_72h_at,
                        ratio: project.ratio_72h,
                      },
                      {
                        label: "7d",
                        measured: project.measured_7d_at,
                        ratio: project.ratio_7d,
                      },
                    ].map((checkpoint) => (
                      <div
                        key={checkpoint.label}
                        className="statCard"
                      >
                        <span>
                          {checkpoint.label} checkpoint
                        </span>

                        <strong>
                          {checkpoint.measured
                            ? "Captured ✓"
                            : "Pending"}
                        </strong>

                        {checkpoint.measured &&
                          checkpoint.ratio !== null && (
                            <small
                              style={{
                                display: "block",
                                marginTop: "6px",
                                opacity: 0.68,
                              }}
                            >
                              {Number(
                                checkpoint.ratio
                              ).toFixed(2)}
                              × baseline
                            </small>
                          )}
                      </div>
                    ))}
                  </div>

                  {project.learning_summary && (
                    <div
                      style={{
                        marginTop: "14px",
                        padding: "14px",
                        borderRadius: "10px",
                        background:
                          "rgba(37,99,235,0.06)",
                        border:
                          "1px solid rgba(37,99,235,0.12)",
                      }}
                    >
                      <span className="cardEyebrow">
                        BRAHMA LESSON
                      </span>

                      <p
                        style={{
                          marginTop: "8px",
                          marginBottom: 0,
                          lineHeight: 1.6,
                        }}
                      >
                        {project.learning_summary}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    gap: "10px",
                    flexWrap: "wrap",
                    marginTop: "14px",
                  }}
                >
                  <input
                    type="text"
                    value={publishedVideoInput}
                    placeholder="YouTube URL or video ID"
                    onChange={(event) =>
                      setPublishedVideoInput(
                        event.target.value
                      )
                    }
                    style={{
                      flex: "1 1 320px",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--border)",
                    }}
                  />

                  <button
                    type="button"
                    className="primaryButton"
                    disabled={
                      publishedVideoSaving ||
                      !publishedVideoInput.trim()
                    }
                    onClick={linkPublishedVideo}
                  >
                    {publishedVideoSaving
                      ? "Linking..."
                      : "Link Published Video"}
                  </button>
                </div>
              )}

              {publishedVideoError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "12px" }}
                >
                  {publishedVideoError}
                </div>
              )}


              {learningSyncError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "12px" }}
                >
                  {learningSyncError}
                </div>
              )}
            </div>
          )}

        </section>
      )}
    </main>
  );
}
