"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";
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
    originalFileName?: string | null;
  };
};

type MusicSettings = {
  mode?: "ai" | "upload" | "none";
  provider?: string | null;
  originalFileName?: string | null;
};

type VideoRenderResult = {
  jobId: string;
  status: string;
  fileName: string;
  sceneCount: number;
  totalDurationSeconds: number;

  publishedVideoId?: string;
  publishedAt?: string;
  youtubeUrl?: string;

  publishMetadata?: {
    title?: string;
    description?: string;
    tags?: string[];
    categoryId?: string;
    privacyStatus?: string;
    madeForKids?: boolean;
  };
};

type VoiceSettings = {
  voice?: string;
  rate?: number;
  pitch?: number;
};

type Project = {
  id: string;
  source_type: "growth" | "trends" | "manual" | null;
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
  music_settings: MusicSettings | null;
  bgm_result: BgmResult | null;
  render_result: VideoRenderResult | null;
  media_available: boolean;
  media_expires_at: string | null;
  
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

function formatMediaRemaining(
  expiresAt: string | null,
  now: number
) {
  if (!expiresAt) {
    return null;
  }

  const expiry = new Date(expiresAt).getTime();

  if (!Number.isFinite(expiry)) {
    return null;
  }

  const remaining = Math.max(0, expiry - now);

  if (remaining <= 0) {
    return "Expired";
  }

  const totalMinutes = Math.ceil(
    remaining / (60 * 1000)
  );

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0) {
    return `${minutes}m`;
  }

  return `${hours}h ${minutes}m`;
}

export default function YouTubeAIStudioProjectPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();

  const [project, setProject] = useState<Project | null>(null);
  const [mediaClockNow, setMediaClockNow] =
    useState(() => Date.now());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMediaClockNow(Date.now());
    }, 60_000);

    return () => {
      window.clearInterval(timer);
    };
  }, []);
  const [error, setError] = useState("");

  const [targetVideoMinutes, setTargetVideoMinutes] =
    useState(10);

  const [script, setScript] = useState<Script | null>(null);
  const [scriptGenerating, setScriptGenerating] =
    useState(false);
  const [scriptError, setScriptError] = useState("");
  const [scriptDiagnostics, setScriptDiagnostics] =
    useState<ScriptDiagnostics | null>(null);

  const [manualScriptSaving, setManualScriptSaving] =
    useState(false);
  const [manualScriptTitle, setManualScriptTitle] =
    useState("");
  const [manualScriptHook, setManualScriptHook] =
    useState("");
  const [manualScriptIntro, setManualScriptIntro] =
    useState("");
  const [manualScriptBody, setManualScriptBody] =
    useState("");
  const [manualScriptOutro, setManualScriptOutro] =
    useState("");
  const [manualScriptCta, setManualScriptCta] =
    useState("");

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

  const [voiceMode, setVoiceMode] = useState<
    "ai" | "upload" | "none"
  >("ai");
  const [customVoiceFile, setCustomVoiceFile] =
    useState<File | null>(null);
  const [customVoiceUploading, setCustomVoiceUploading] =
    useState(false);
  const [customVoiceFileName, setCustomVoiceFileName] =
    useState("");

  const [voiceInputMode, setVoiceInputMode] = useState<
    "file" | "record"
  >("file");

  const [voiceRecording, setVoiceRecording] =
    useState(false);

  const [voiceRecordingSeconds, setVoiceRecordingSeconds] =
    useState(0);

  const [recordedVoiceFile, setRecordedVoiceFile] =
    useState<File | null>(null);

  const [recordedVoiceUrl, setRecordedVoiceUrl] =
    useState("");

  const mediaRecorderRef =
    useRef<MediaRecorder | null>(null);

  const voiceStreamRef =
    useRef<MediaStream | null>(null);

  const voiceRecordingTimerRef =
    useRef<number | null>(null);

  const voiceRecordingChunksRef =
    useRef<Blob[]>([]);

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

  const [visualOverrideUploadingScene, setVisualOverrideUploadingScene] =
    useState<number | null>(null);
  const [visualOverrideError, setVisualOverrideError] =
    useState("");
  const [visualOverrideScenes, setVisualOverrideScenes] =
    useState<number[]>([]);
  const [visualRestorableScenes, setVisualRestorableScenes] =
    useState<number[]>([]);

  const [visualPreviewVersion, setVisualPreviewVersion] =
    useState<Record<number, number>>({});

  const [bgmGenerating, setBgmGenerating] =
    useState(false);
  const [bgmError, setBgmError] = useState("");
  const [bgmResult, setBgmResult] =
    useState<BgmResult | null>(null);

  const [musicMode, setMusicMode] = useState<
    "ai" | "upload" | "none"
  >("ai");
  const [customMusicFile, setCustomMusicFile] =
    useState<File | null>(null);
  const [customMusicUploading, setCustomMusicUploading] =
    useState(false);
  const [customMusicFileName, setCustomMusicFileName] =
    useState("");

  const [videoRendering, setVideoRendering] =
    useState(false);


  const [videoRenderError, setVideoRenderError] =
    useState("");
  const [videoRenderResult, setVideoRenderResult] =
    useState<VideoRenderResult | null>(null);

  const [publishTitle, setPublishTitle] = useState("");
  const [publishDescription, setPublishDescription] =
    useState("");
  const [publishTags, setPublishTags] = useState("");
  const [publishPrivacy, setPublishPrivacy] = useState<
    "private" | "unlisted" | "public"
  >("private");
  const [publishMadeForKids, setPublishMadeForKids] =
    useState<boolean | null>(null);
  const [publishConfirmed, setPublishConfirmed] =
    useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");
  const [metadataGenerating, setMetadataGenerating] =
    useState(false);
  const [metadataError, setMetadataError] = useState("");

  const [thumbnailUploading, setThumbnailUploading] =
    useState(false);
  const [thumbnailGenerating, setThumbnailGenerating] =
    useState(false);
  const [thumbnailError, setThumbnailError] =
    useState("");
  const [thumbnailReady, setThumbnailReady] =
    useState(false);
  const [thumbnailVersion, setThumbnailVersion] =
    useState(0);

  const [publishResult, setPublishResult] = useState<{
    publishedVideoId: string;
    youtubeUrl: string;
    title: string;
    privacyStatus: string;
    publishedAt: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (voiceRecordingTimerRef.current !== null) {
        window.clearInterval(
          voiceRecordingTimerRef.current
        );
      }

      voiceStreamRef.current?.getTracks().forEach(
        (track) => track.stop()
      );

      if (recordedVoiceUrl) {
        URL.revokeObjectURL(recordedVoiceUrl);
      }
    };
  }, [recordedVoiceUrl]);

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

        if (loadedProject.source_type === "manual") {
          const loadedScript =
            loadedProject.generated_script ?? null;

          setManualScriptTitle(
            loadedScript?.title ?? ""
          );
          setManualScriptHook(
            loadedScript?.hook ?? ""
          );
          setManualScriptIntro(
            loadedScript?.intro ?? ""
          );
          setManualScriptBody(
            loadedScript?.sections
              ?.map((section) => section.narration)
              .filter(Boolean)
              .join("\n\n") ?? ""
          );
          setManualScriptOutro(
            loadedScript?.outro ?? ""
          );
          setManualScriptCta(
            loadedScript?.callToAction ?? ""
          );
        }

        setScenePlan(loadedProject.scene_plan ?? null);
        setVoiceoverResult(
          loadedProject.voiceover_result ?? null
        );

        setVisualOverrideScenes([]);

        if (loadedProject.voiceover_result?.jobId) {
          try {
            const overrideResponse = await fetch(
              `/api/youtube/ai-studio/visual-override?jobId=${encodeURIComponent(
                loadedProject.voiceover_result.jobId
              )}`,
              {
                cache: "no-store",
              }
            );

            const overrideData =
              await overrideResponse.json();

            if (overrideResponse.ok) {
              const restoredScenes = Array.isArray(
                overrideData?.overriddenScenes
              )
                ? overrideData.overriddenScenes
                    .map(
                      (item: {
                        sceneNumber?: unknown;
                      }) => item.sceneNumber
                    )
                    .filter(
                      (
                        sceneNumber: unknown
                      ): sceneNumber is number =>
                        typeof sceneNumber ===
                          "number" &&
                        Number.isInteger(
                          sceneNumber
                        )
                    )
                : [];

              setVisualOverrideScenes(
                restoredScenes
              );

              const restorableScenes =
                Array.isArray(
                  overrideData?.overriddenScenes
                )
                  ? overrideData.overriddenScenes
                      .filter(
                        (item: {
                          sceneNumber?: unknown;
                          canRestore?: unknown;
                        }) =>
                          item.canRestore === true &&
                          typeof item.sceneNumber ===
                            "number" &&
                          Number.isInteger(
                            item.sceneNumber
                          )
                      )
                      .map(
                        (item: {
                          sceneNumber: number;
                        }) => item.sceneNumber
                      )
                  : [];

              setVisualRestorableScenes(
                restorableScenes
              );
            } else {
              console.warn(
                "Could not restore visual overrides:",
                overrideData?.error
              );
            }
          } catch (overrideError) {
            console.warn(
              "Visual override restore failed:",
              overrideError
            );
          }
        }

        setBgmResult(
          loadedProject.bgm_result ?? null
        );

        const savedMusicMode =
          loadedProject.music_settings?.mode;

        if (
          savedMusicMode === "ai" ||
          savedMusicMode === "upload" ||
          savedMusicMode === "none"
        ) {
          setMusicMode(savedMusicMode);
        } else if (
          loadedProject.bgm_result?.bgm?.provider ===
          "creator-upload"
        ) {
          setMusicMode("upload");
        } else if (
          loadedProject.bgm_result &&
          loadedProject.bgm_result.bgm.enabled === false
        ) {
          setMusicMode("none");
        } else {
          setMusicMode("ai");
        }

        if (
          savedMusicMode === "upload" ||
          loadedProject.bgm_result?.bgm?.provider ===
            "creator-upload"
        ) {
          setCustomMusicFileName(
            loadedProject.music_settings
              ?.originalFileName ||
              loadedProject.bgm_result?.bgm
                ?.originalFileName ||
              ""
          );
        } else {
          setCustomMusicFileName("");
        }

        setVideoRenderResult(
          loadedProject.render_result ?? null
        );

        if (loadedProject.voice_settings?.voice) {
          if (
            loadedProject.voice_settings.voice ===
            "creator-upload"
          ) {
            setVoiceMode("upload");
          } else if (
            loadedProject.voice_settings.voice ===
            "none"
          ) {
            setVoiceMode("none");
          } else {
            setVoiceMode("ai");
            setVoiceName(
              loadedProject.voice_settings.voice
            );
          }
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

  async function saveManualScript() {
    if (
      !project ||
      project.source_type !== "manual" ||
      manualScriptSaving
    ) {
      return;
    }

    const hasContent =
      manualScriptHook.trim() ||
      manualScriptIntro.trim() ||
      manualScriptBody.trim() ||
      manualScriptOutro.trim() ||
      manualScriptCta.trim();

    if (!manualScriptTitle.trim() || !hasContent) {
      setScriptError(
        "Add a title and some spoken script content first."
      );
      return;
    }

    try {
      setManualScriptSaving(true);
      setScriptError("");
      setScriptDiagnostics(null);

      const manualScript: Script = {
        title: manualScriptTitle.trim(),
        hook: manualScriptHook.trim(),
        intro: manualScriptIntro.trim(),
        sections: [
          {
            heading: "Main Script",
            narration: manualScriptBody.trim(),
            visualNotes: "",
          },
        ],
        outro: manualScriptOutro.trim(),
        callToAction: manualScriptCta.trim(),
      };

      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "save-script",
            projectId: project.id,
            script: manualScript,
            targetVideoMinutes,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error || "Failed to save custom script."
        );
      }

      setScript(data.script ?? manualScript);
      setScenePlan(null);
      setScenePlanError("");
      setVoiceoverResult(null);
      setVoiceoverError("");
      setVisualsResolveResult(null);
      setVisualsResolveError("");
      setVisualOverrideScenes([]);
      setVisualRestorableScenes([]);
      setBgmResult(null);
      setBgmError("");
      setVideoRenderResult(null);
      setVideoRenderError("");

      setProject((current) =>
        current
          ? {
              ...current,
              source_video_title:
                (data.script ?? manualScript).title,
              generated_script:
                data.script ?? manualScript,
              target_video_minutes:
                data.targetVideoMinutes ??
                targetVideoMinutes,
              scene_plan: null,
              voice_settings: null,
              voiceover_result: null,
              music_settings: null,
              bgm_result: null,
              render_result: null,
            }
          : current
      );
    } catch (error) {
      setScriptError(
        error instanceof Error
          ? error.message
          : "Failed to save custom script."
      );
    } finally {
      setManualScriptSaving(false);
    }
  }

  function resetProductionAfterPlan() {
    setVoiceoverResult(null);
    setVoiceoverError("");
    setVoicePreviewError("");

    setVisualsResolveResult(null);
    setVisualsResolveError("");
    setVisualOverrideError("");
    setVisualOverrideScenes([]);
    setVisualRestorableScenes([]);

    setBgmResult(null);
    setBgmError("");

    setCustomVoiceFile(null);
    setCustomVoiceFileName("");
    setVoiceInputMode("file");
    discardVoiceRecording();
    setVoiceMode("ai");

    setCustomMusicFile(null);
    setCustomMusicFileName("");
    setMusicMode("ai");

    setVideoRenderResult(null);
    setVideoRenderError("");
  }

  async function clearVideoPlanAndProduction() {
    if (!project) {
      return;
    }

    try {
      setScenePlanError("");

      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "clear-video-plan",
            projectId: project.id,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to clear video plan."
        );
      }

      setScenePlan(null);
      resetProductionAfterPlan();

      setProject((current) =>
        current
          ? {
              ...current,
              scene_plan: null,
              voice_settings: null,
              voiceover_result: null,
              music_settings: null,
              bgm_result: null,
              render_result: null,
            }
          : current
      );
    } catch (error) {
      setScenePlanError(
        error instanceof Error
          ? error.message
          : "Failed to clear video plan."
      );
    }
  }

  async function clearScriptAndProduction() {
    if (!project) {
      return;
    }

    try {
      setScriptError("");

      const response = await fetch(
        "/api/youtube/ai-studio/projects",
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "clear-script",
            projectId: project.id,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to clear script."
        );
      }

      setScript(null);
      setScriptDiagnostics(null);

      setScenePlan(null);
      setScenePlanError("");

      resetProductionAfterPlan();

      setProject((current) =>
        current
          ? {
              ...current,
              generated_script: null,
              scene_plan: null,
              voice_settings: null,
              voiceover_result: null,
              music_settings: null,
              bgm_result: null,
              render_result: null,
            }
          : current
      );
    } catch (error) {
      setScriptError(
        error instanceof Error
          ? error.message
          : "Failed to clear script."
      );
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
      setVoiceMode("ai");
      setVoiceoverGenerating(true);
      setVoiceoverError("");
      setVoiceoverResult(null);
      setCustomVoiceFile(null);
      setCustomVoiceFileName("");

      // New narration creates a new media job.
      // Everything produced from the previous job is stale.
      setVisualsResolveResult(null);
      setVisualsResolveError("");
      setVisualOverrideScenes([]);
      setVisualRestorableScenes([]);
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

  function clearVoiceRecordingTimer() {
    if (voiceRecordingTimerRef.current !== null) {
      window.clearInterval(
        voiceRecordingTimerRef.current
      );
      voiceRecordingTimerRef.current = null;
    }
  }

  function stopVoiceStream() {
    voiceStreamRef.current?.getTracks().forEach(
      (track) => track.stop()
    );
    voiceStreamRef.current = null;
  }

  function discardVoiceRecording() {
    clearVoiceRecordingTimer();

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }

    mediaRecorderRef.current = null;
    voiceRecordingChunksRef.current = [];
    stopVoiceStream();

    if (recordedVoiceUrl) {
      URL.revokeObjectURL(recordedVoiceUrl);
    }

    setRecordedVoiceUrl("");
    setRecordedVoiceFile(null);
    setVoiceRecording(false);
    setVoiceRecordingSeconds(0);
  }

  async function startVoiceRecording() {
    if (
      voiceRecording ||
      customVoiceUploading ||
      voiceoverGenerating
    ) {
      return;
    }

    try {
      setVoiceoverError("");

      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      ) {
        throw new Error(
          "Voice recording is not supported in this browser."
        );
      }

      if (recordedVoiceUrl) {
        URL.revokeObjectURL(recordedVoiceUrl);
      }

      setRecordedVoiceUrl("");
      setRecordedVoiceFile(null);
      setVoiceRecordingSeconds(0);

      const stream =
        await navigator.mediaDevices.getUserMedia({
          audio: true,
        });

      voiceStreamRef.current = stream;

      const preferredMimeTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
        "audio/ogg",
      ];

      const supportedMimeType =
        preferredMimeTypes.find((mimeType) =>
          MediaRecorder.isTypeSupported(mimeType)
        );

      const recorder = supportedMimeType
        ? new MediaRecorder(stream, {
            mimeType: supportedMimeType,
          })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      voiceRecordingChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          voiceRecordingChunksRef.current.push(
            event.data
          );
        }
      };

      recorder.onstop = () => {
        clearVoiceRecordingTimer();
        stopVoiceStream();
        setVoiceRecording(false);

        const mimeType =
          recorder.mimeType || "audio/webm";

        const blob = new Blob(
          voiceRecordingChunksRef.current,
          {
            type: mimeType,
          }
        );

        voiceRecordingChunksRef.current = [];

        if (!blob.size) {
          setVoiceoverError(
            "The recording was empty. Please record again."
          );
          return;
        }

        const baseMimeType =
          mimeType
            .toLowerCase()
            .split(";")[0]
            .trim();

        const extension =
          baseMimeType === "audio/mp4"
            ? "m4a"
            : baseMimeType === "audio/ogg"
              ? "ogg"
              : "webm";

        const file = new File(
          [blob],
          `brahma-voice-${Date.now()}.${extension}`,
          {
            type: mimeType,
          }
        );

        const previewUrl =
          URL.createObjectURL(blob);

        setRecordedVoiceFile(file);
        setRecordedVoiceUrl(previewUrl);
      };

      recorder.onerror = () => {
        clearVoiceRecordingTimer();
        stopVoiceStream();
        setVoiceRecording(false);
        setVoiceoverError(
          "Voice recording failed. Please try again."
        );
      };

      recorder.start(1000);

      setVoiceRecording(true);

      voiceRecordingTimerRef.current =
        window.setInterval(() => {
          setVoiceRecordingSeconds(
            (current) => current + 1
          );
        }, 1000);
    } catch (error) {
      clearVoiceRecordingTimer();
      stopVoiceStream();
      setVoiceRecording(false);

      setVoiceoverError(
        error instanceof Error
          ? error.message
          : "Could not access your microphone."
      );
    }
  }

  function stopVoiceRecording() {
    if (
      !mediaRecorderRef.current ||
      mediaRecorderRef.current.state === "inactive"
    ) {
      return;
    }

    mediaRecorderRef.current.stop();
  }

  async function uploadCustomVoice(
    fileOverride?: File
  ) {
    const voiceFile =
      fileOverride ?? customVoiceFile;

    if (
      !project ||
      !scenePlan ||
      !voiceFile ||
      customVoiceUploading ||
      voiceoverGenerating
    ) {
      return;
    }

    try {
      setVoiceMode("upload");
      setCustomVoiceUploading(true);
      setVoiceoverError("");
      setVoicePreviewError("");
      setVoiceoverResult(null);

      // New narration creates a completely new media job.
      setVisualsResolveResult(null);
      setVisualsResolveError("");
      setVisualOverrideScenes([]);
      setVisualRestorableScenes([]);
      setBgmResult(null);
      setBgmError("");
      setVideoRenderResult(null);
      setVideoRenderError("");

      const formData = new FormData();

      formData.append(
        "projectId",
        project.id
      );

      formData.append(
        "targetVideoMinutes",
        String(targetVideoMinutes)
      );

      formData.append(
        "scenes",
        JSON.stringify(
          scenePlan.scenes.map((scene) => ({
            sceneNumber: scene.sceneNumber,
            narration: scene.narration,
            visualQuery: scene.visualQuery,
            visualPrompt: scene.visualPrompt,
            caption: scene.caption,
            transition: scene.transition,
          }))
        )
      );

      formData.append(
        "file",
        voiceFile
      );

      setCustomVoiceFile(voiceFile);
      setCustomVoiceFileName(voiceFile.name);

      const response = await fetch(
        "/api/youtube/ai-studio/upload-voice",
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to prepare your narration."
        );
      }

      setVoiceoverResult(data);
      setCustomVoiceFileName(
        voiceFile.name
      );

      setProject((current) =>
        current
          ? {
              ...current,
              voice_settings: {
                voice: "creator-upload",
                rate: 0,
                pitch: 0,
              },
              voiceover_result: data,
              render_result: null,
            }
          : current
      );
    } catch (error) {
      setVoiceoverError(
        error instanceof Error
          ? error.message
          : "Failed to prepare your narration."
      );
    } finally {
      setCustomVoiceUploading(false);
    }
  }

  async function prepareNoVoice() {
    if (
      !project ||
      !scenePlan ||
      voiceoverGenerating ||
      customVoiceUploading
    ) {
      return;
    }

    try {
      setVoiceMode("none");
      setVoiceoverGenerating(true);
      setVoiceoverError("");
      setVoicePreviewError("");
      setVoiceoverResult(null);
      setCustomVoiceFile(null);
      setCustomVoiceFileName("");

      setVisualsResolveResult(null);
      setVisualsResolveError("");
      setVisualOverrideScenes([]);
      setVisualRestorableScenes([]);
      setBgmResult(null);
      setBgmError("");
      setVideoRenderResult(null);
      setVideoRenderError("");

      const response = await fetch(
        "/api/youtube/ai-studio/no-voice",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
            targetVideoMinutes,
            scenes: scenePlan.scenes.map(
              (scene) => ({
                sceneNumber: scene.sceneNumber,
                narration: scene.narration,
                durationSeconds:
                  scene.durationSeconds,
                visualQuery: scene.visualQuery,
                visualPrompt:
                  scene.visualPrompt,
                caption: scene.caption,
                transition: scene.transition,
              })
            ),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "No Voice preparation failed."
        );
      }

      setVoiceoverResult(data);

      setProject((current) =>
        current
          ? {
              ...current,
              voice_settings: {
                voice: "none",
                rate: 0,
                pitch: 0,
              },
              voiceover_result: data,
              render_result: null,
            }
          : current
      );
    } catch (error) {
      setVoiceoverError(
        error instanceof Error
          ? error.message
          : "No Voice preparation failed."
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

  function refreshSceneVisualPreview(
    sceneNumber: number
  ) {
    setVisualPreviewVersion((current) => ({
      ...current,
      [sceneNumber]:
        (current[sceneNumber] ?? 0) + 1,
    }));
  }

  async function replaceSceneVisual(
    sceneNumber: number,
    file: File
  ) {
    if (
      !voiceoverResult ||
      visualOverrideUploadingScene !== null ||
      videoRendering
    ) {
      return;
    }

    try {
      setVisualOverrideUploadingScene(sceneNumber);
      setVisualOverrideError("");

      const formData = new FormData();

      formData.append(
        "jobId",
        voiceoverResult.jobId
      );

      formData.append(
        "sceneNumber",
        String(sceneNumber)
      );

      formData.append(
        "file",
        file
      );

      const response = await fetch(
        "/api/youtube/ai-studio/visual-override",
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Visual replacement failed."
        );
      }

      setVisualsResolveResult((current) => {
        if (!current) {
          return {
            jobId: data.jobId,
            status: data.status,
            sceneCount: data.sceneCount,
            resolvedCount: data.resolvedCount,
            failedCount: data.failedCount,
            failures: data.failures ?? [],
          };
        }

        return {
          ...current,
          status: data.status,
          sceneCount: data.sceneCount,
          resolvedCount: data.resolvedCount,
          failedCount: data.failedCount,
          failures: data.failures ?? [],
        };
      });

      setVisualOverrideScenes((current) =>
        current.includes(sceneNumber)
          ? current
          : [...current, sceneNumber]
      );

      if (data?.canRestore === true) {
        setVisualRestorableScenes(
          (current) =>
            current.includes(sceneNumber)
              ? current
              : [...current, sceneNumber]
        );
      }

      // Visual change invalidates the final render only.
      setVideoRenderResult(null);
      setVideoRenderError("");

      setProject((current) =>
        current
          ? {
              ...current,
              render_result: null,
            }
          : current
      );
      refreshSceneVisualPreview(
        sceneNumber
      );

    } catch (error) {
      setVisualOverrideError(
        error instanceof Error
          ? error.message
          : "Visual replacement failed."
      );
    } finally {
      setVisualOverrideUploadingScene(null);
    }
  }

  async function restoreSceneVisual(
    sceneNumber: number
  ) {
    if (
      !voiceoverResult ||
      visualOverrideUploadingScene !== null ||
      videoRendering
    ) {
      return;
    }

    try {
      setVisualOverrideUploadingScene(
        sceneNumber
      );
      setVisualOverrideError("");

      const response = await fetch(
        `/api/youtube/ai-studio/visual-override?jobId=${encodeURIComponent(
          voiceoverResult.jobId
        )}&sceneNumber=${encodeURIComponent(
          String(sceneNumber)
        )}`,
        {
          method: "DELETE",
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Original visual restore failed."
        );
      }

      setVisualOverrideScenes(
        (current) =>
          current.filter(
            (item) => item !== sceneNumber
          )
      );

      setVisualRestorableScenes(
        (current) =>
          current.filter(
            (item) => item !== sceneNumber
          )
      );

      setVisualsResolveResult((current) =>
        current
          ? {
              ...current,
              status: data.status,
              sceneCount: data.sceneCount,
              resolvedCount:
                data.resolvedCount,
              failedCount:
                data.failedCount,
              failures:
                data.failures ?? [],
            }
          : current
      );

      setVideoRenderResult(null);
      setVideoRenderError("");

      setProject((current) =>
        current
          ? {
              ...current,
              render_result: null,
            }
          : current
      );
      refreshSceneVisualPreview(
        sceneNumber
      );

    } catch (error) {
      setVisualOverrideError(
        error instanceof Error
          ? error.message
          : "Original visual restore failed."
      );
    } finally {
      setVisualOverrideUploadingScene(
        null
      );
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
      setMusicMode("ai");
      setBgmGenerating(true);
      setBgmError("");
      setBgmResult(null);
      setCustomMusicFileName("");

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

  async function uploadCustomMusic() {
    if (
      !voiceoverResult ||
      !visualsResolveResult ||
      visualsResolveResult.failedCount > 0 ||
      !customMusicFile ||
      customMusicUploading ||
      videoRendering
    ) {
      return;
    }

    try {
      setMusicMode("upload");
      setCustomMusicUploading(true);
      setBgmError("");
      setBgmResult(null);

      // Any music change invalidates the previous render.
      setVideoRenderResult(null);
      setVideoRenderError("");

      const formData = new FormData();
      formData.append(
        "jobId",
        voiceoverResult.jobId
      );
      formData.append("mode", "upload");
      formData.append("file", customMusicFile);

      const response = await fetch(
        "/api/youtube/ai-studio/music",
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to upload background music."
        );
      }

      setBgmResult(data);
      setCustomMusicFileName(
        customMusicFile.name
      );
    } catch (error) {
      setBgmError(
        error instanceof Error
          ? error.message
          : "Failed to upload background music."
      );
    } finally {
      setCustomMusicUploading(false);
    }
  }

  async function chooseNoMusic() {
    if (
      !voiceoverResult ||
      !visualsResolveResult ||
      visualsResolveResult.failedCount > 0 ||
      customMusicUploading ||
      bgmGenerating ||
      videoRendering
    ) {
      return;
    }

    try {
      setMusicMode("none");
      setBgmError("");
      setBgmResult(null);
      setCustomMusicFile(null);
      setCustomMusicFileName("");

      // Any music change invalidates the previous render.
      setVideoRenderResult(null);
      setVideoRenderError("");

      const response = await fetch(
        "/api/youtube/ai-studio/music",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            jobId: voiceoverResult.jobId,
            mode: "none",
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to disable background music."
        );
      }

      setBgmResult(data);
    } catch (error) {
      setBgmError(
        error instanceof Error
          ? error.message
          : "Failed to disable background music."
      );
    }
  }

  async function generateThumbnail() {
    if (
      !videoRenderResult?.jobId ||
      thumbnailUploading ||
      thumbnailGenerating
    ) {
      return;
    }

    setThumbnailGenerating(true);
    setThumbnailError("");

    try {
      const response = await fetch(
        "/api/youtube/ai-studio/generate-thumbnail",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            jobId: videoRenderResult.jobId,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ??
            "Failed to generate AI thumbnail."
        );
      }

      setThumbnailReady(true);
      setThumbnailVersion(Date.now());
    } catch (error) {
      setThumbnailError(
        error instanceof Error
          ? error.message
          : "Failed to generate AI thumbnail."
      );
    } finally {
      setThumbnailGenerating(false);
    }
  }

  async function uploadThumbnail(
    file: File
  ) {
    if (
      !videoRenderResult ||
      thumbnailUploading
    ) {
      return;
    }

    try {
      setThumbnailUploading(true);
      setThumbnailError("");

      const formData =
        new FormData();

      formData.append(
        "jobId",
        videoRenderResult.jobId
      );

      formData.append(
        "file",
        file
      );

      const response = await fetch(
        "/api/youtube/ai-studio/thumbnail",
        {
          method: "POST",
          body: formData,
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to upload thumbnail."
        );
      }

      setThumbnailReady(true);

      setThumbnailVersion(
        (current) =>
          current + 1
      );
    } catch (error) {
      setThumbnailError(
        error instanceof Error
          ? error.message
          : "Failed to upload thumbnail."
      );
    } finally {
      setThumbnailUploading(false);
    }
  }

  async function removeThumbnail() {
    if (
      !videoRenderResult ||
      thumbnailUploading
    ) {
      return;
    }

    try {
      setThumbnailUploading(true);
      setThumbnailError("");

      const response = await fetch(
        "/api/youtube/ai-studio/thumbnail",
        {
          method: "DELETE",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            jobId:
              videoRenderResult.jobId,
          }),
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to remove thumbnail."
        );
      }

      setThumbnailReady(false);

      setThumbnailVersion(
        (current) =>
          current + 1
      );
    } catch (error) {
      setThumbnailError(
        error instanceof Error
          ? error.message
          : "Failed to remove thumbnail."
      );
    } finally {
      setThumbnailUploading(false);
    }
  }

  async function generatePublishMetadata() {
    if (!project || metadataGenerating) {
      return;
    }

    try {
      setMetadataGenerating(true);
      setMetadataError("");
      setPublishError("");

      const response = await fetch(
        "/api/youtube/ai-studio/generate-metadata",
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
            "Failed to generate YouTube metadata."
        );
      }

      const metadata = data?.metadata;

      setPublishTitle(
        String(metadata?.title ?? "")
      );

      setPublishDescription(
        String(metadata?.description ?? "")
      );

      setPublishTags(
        Array.isArray(metadata?.tags)
          ? metadata.tags.join(", ")
          : ""
      );
    } catch (error) {
      setMetadataError(
        error instanceof Error
          ? error.message
          : "Failed to generate YouTube metadata."
      );
    } finally {
      setMetadataGenerating(false);
    }
  }

  async function publishToYouTube() {
    if (
      !project ||
      !videoRenderResult ||
      publishing
    ) {
      return;
    }

    if (!publishConfirmed) {
      setPublishError(
        "Confirm that you want to publish this video."
      );
      return;
    }

    if (publishMadeForKids === null) {
      setPublishError(
        "Select whether this video is made for kids."
      );
      return;
    }

    try {
      setPublishing(true);
      setPublishError("");
      setPublishResult(null);

      const response = await fetch(
        "/api/youtube/ai-studio/publish",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
            jobId: videoRenderResult.jobId,
            title: publishTitle.trim(),
            description: publishDescription.trim(),
            tags: publishTags
              .split(",")
              .map((tag) => tag.trim())
              .filter(Boolean),
            privacyStatus: publishPrivacy,
            madeForKids: publishMadeForKids,
            confirmPublish: true,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Failed to publish video to YouTube."
        );
      }

      setPublishResult({
        publishedVideoId:
          data.publishedVideoId,
        youtubeUrl:
          data.youtubeUrl,
        title:
          data.title,
        privacyStatus:
          data.privacyStatus,
        publishedAt:
          data.publishedAt,
      });

      setVideoRenderResult((current) =>
        current
          ? {
              ...current,
              publishedVideoId:
                data.publishedVideoId,
              publishedAt:
                data.publishedAt,
              youtubeUrl:
                data.youtubeUrl,
              publishMetadata: {
                title:
                  publishTitle.trim(),
                description:
                  publishDescription.trim(),
                tags: publishTags
                  .split(",")
                  .map((tag) => tag.trim())
                  .filter(Boolean),
                privacyStatus:
                  publishPrivacy,
                madeForKids:
                  publishMadeForKids ?? false,
              },
            }
          : current
      );

      setProject((current) =>
        current
          ? {
              ...current,
              published_video_id:
                data.publishedVideoId,
              published_at:
                data.publishedAt,
              learning_status:
                "published",
            }
          : current
      );

      setPublishConfirmed(false);
    } catch (error) {
      setPublishError(
        error instanceof Error
          ? error.message
          : "Failed to publish video to YouTube."
      );
    } finally {
      setPublishing(false);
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
              {project.source_type === "manual"
                ? "MY SCRIPT"
                : project.source_type === "growth"
                  ? "GROWTH"
                  : "TRENDS"}
            </span>

            <h1>
              {project.source_type === "manual"
                ? script?.title ||
                  "Create a video from your script"
                : project.source_video_title}
            </h1>

            <p>
              {project.source_type === "manual"
                ? "Bring your script. Brahma will build the complete production around it."
                : project.source_channel_title ||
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
              <span>
                {project.source_type === "manual"
                  ? "Project ✓"
                  : "Concept ✓"}
              </span>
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
              PRODUCTION CHOICES
            </span>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "12px",
                marginTop: "14px",
              }}
            >
              <div
                className="emptyState"
                style={{
                  textAlign: "left",
                  padding: "14px",
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    opacity: 0.6,
                    marginBottom: "6px",
                  }}
                >
                  VOICE
                </div>

                <strong>
                  {voiceMode === "upload"
                    ? "My Voice"
                    : voiceMode === "none"
                      ? "No Voice"
                      : "AI Voice"}
                </strong>

                <div
                  style={{
                    marginTop: "5px",
                    fontSize: "12px",
                    opacity: 0.65,
                  }}
                >
                  {voiceMode === "upload"
                    ? customVoiceFileName ||
                      "Creator narration"
                    : voiceMode === "none"
                      ? "Spoken narration disabled"
                      : voiceName.replace(
                          /Neural$/,
                          ""
                        )}
                </div>
              </div>

              <div
                className="emptyState"
                style={{
                  textAlign: "left",
                  padding: "14px",
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    opacity: 0.6,
                    marginBottom: "6px",
                  }}
                >
                  MUSIC
                </div>

                <strong>
                  {musicMode === "upload"
                    ? "My Music"
                    : musicMode === "none"
                      ? "No Music"
                      : "AI Music"}
                </strong>

                <div
                  style={{
                    marginTop: "5px",
                    fontSize: "12px",
                    opacity: 0.65,
                  }}
                >
                  {musicMode === "upload"
                    ? customMusicFileName ||
                      "Creator audio"
                    : musicMode === "none"
                      ? "Background music disabled"
                      : "Brahma-generated soundtrack"}
                </div>
              </div>

              <div
                className="emptyState"
                style={{
                  textAlign: "left",
                  padding: "14px",
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    opacity: 0.6,
                    marginBottom: "6px",
                  }}
                >
                  VISUALS
                </div>

                <strong>
                  {visualsResolveResult
                    ? visualsResolveResult.failedCount === 0
                      ? "Ready ✓"
                      : "Needs attention"
                    : "Not resolved"}
                </strong>

                <div
                  style={{
                    marginTop: "5px",
                    fontSize: "12px",
                    opacity: 0.65,
                  }}
                >
                  {visualsResolveResult
                    ? `${visualsResolveResult.resolvedCount} / ${visualsResolveResult.sceneCount} scenes resolved`
                    : "Resolve scene visuals before rendering"}
                </div>
              </div>

              <div
                className="emptyState"
                style={{
                  textAlign: "left",
                  padding: "14px",
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    opacity: 0.6,
                    marginBottom: "6px",
                  }}
                >
                  FINAL VIDEO
                </div>

                <strong>
                  {videoRenderResult
                    ? "Rendered ✓"
                    : "Not rendered"}
                </strong>

                <div
                  style={{
                    marginTop: "5px",
                    fontSize: "12px",
                    opacity: 0.65,
                  }}
                >
                  {videoRenderResult
                    ? `${videoRenderResult.sceneCount} scenes · ${Math.round(
                        videoRenderResult.totalDurationSeconds
                      )} sec`
                    : "Final render pending"}
                </div>

                {project.media_available &&
                  project.media_expires_at && (
                    <div
                      style={{
                        marginTop: "8px",
                        fontSize: "12px",
                        fontWeight: 600,
                        opacity: 0.85,
                      }}
                    >
                      {formatMediaRemaining(
                        project.media_expires_at,
                        mediaClockNow
                      ) === "Expired"
                        ? "Media expiry reached · cleanup pending"
                        : `Media expires in ${formatMediaRemaining(
                            project.media_expires_at,
                            mediaClockNow
                          )}`}
                    </div>
                  )}

                {!project.media_available &&
                  (project.voiceover_result ||
                    project.render_result) && (
                    <div
                      style={{
                        marginTop: "8px",
                        fontSize: "12px",
                        fontWeight: 600,
                        opacity: 0.75,
                      }}
                    >
                      Local media expired · regenerate to continue
                    </div>
                  )}
              </div>
            </div>
          </div>

          {project.source_type !== "manual" && (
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
          )}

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



            {project.source_type !== "manual" ? (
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
                    onClick={clearScriptAndProduction}
                  >
                    Clear script
                  </button>
                )}
              </div>
            ) : (
              <div
                className="commentBox"
                style={{ marginTop: "16px" }}
              >
                <span className="cardEyebrow">
                  YOUR SCRIPT
                </span>

                <p
                  style={{
                    marginTop: "8px",
                    opacity: 0.72,
                  }}
                >
                  Write or paste your script here. Brahma
                  will use it to build the scene plan,
                  narration, visuals, music and final video.
                </p>

                <div
                  style={{
                    display: "grid",
                    gap: "12px",
                    marginTop: "16px",
                  }}
                >
                  <input
                    value={manualScriptTitle}
                    onChange={(event) =>
                      setManualScriptTitle(
                        event.target.value
                      )
                    }
                    placeholder="Video title"
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                    }}
                  />

                  <textarea
                    value={manualScriptHook}
                    onChange={(event) =>
                      setManualScriptHook(
                        event.target.value
                      )
                    }
                    placeholder="Opening hook"
                    rows={3}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      resize: "vertical",
                    }}
                  />

                  <textarea
                    value={manualScriptIntro}
                    onChange={(event) =>
                      setManualScriptIntro(
                        event.target.value
                      )
                    }
                    placeholder="Intro"
                    rows={4}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      resize: "vertical",
                    }}
                  />

                  <textarea
                    value={manualScriptBody}
                    onChange={(event) =>
                      setManualScriptBody(
                        event.target.value
                      )
                    }
                    placeholder="Main script"
                    rows={12}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      resize: "vertical",
                    }}
                  />

                  <textarea
                    value={manualScriptOutro}
                    onChange={(event) =>
                      setManualScriptOutro(
                        event.target.value
                      )
                    }
                    placeholder="Outro"
                    rows={3}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      resize: "vertical",
                    }}
                  />

                  <textarea
                    value={manualScriptCta}
                    onChange={(event) =>
                      setManualScriptCta(
                        event.target.value
                      )
                    }
                    placeholder="Call to action"
                    rows={3}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      resize: "vertical",
                    }}
                  />
                </div>

                <div
                  className="draftActions"
                  style={{ marginTop: "14px" }}
                >
                  <button
                    type="button"
                    className="primaryButton"
                    disabled={manualScriptSaving}
                    onClick={saveManualScript}
                  >
                    {manualScriptSaving
                      ? "Saving my script..."
                      : "Use My Script"}
                  </button>
                </div>
              </div>
            )}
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
                {project.source_type === "manual"
                  ? "MY SCRIPT"
                  : "GENERATED SCRIPT"}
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
                    onClick={clearVideoPlanAndProduction}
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

                  <div
                    style={{
                      marginTop: "14px",
                      paddingTop: "14px",
                      borderTop:
                        "1px solid rgba(255,255,255,0.08)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <strong>
                          Scene Visual
                        </strong>

                        <div
                          style={{
                            marginTop: "4px",
                            fontSize: "12px",
                            opacity: 0.65,
                          }}
                        >
                          {visualOverrideScenes.includes(
                            scene.sceneNumber
                          )
                            ? "Your uploaded visual is being used."
                            : "Keep Brahma's visual or replace this scene only."}
                        </div>
                      </div>

                      {visualOverrideScenes.includes(
                        scene.sceneNumber
                      ) && (
                        <span className="cardEyebrow">
                          YOUR VISUAL ✓
                        </span>
                      )}
                    </div>

                    {voiceoverResult?.jobId && (
                      <div
                        style={{
                          marginTop: "14px",
                          width: "100%",
                          maxWidth: "520px",
                          borderRadius: "14px",
                          overflow: "hidden",
                          border:
                            "1px solid rgba(255,255,255,0.10)",
                          background:
                            "rgba(8,8,12,0.96)",
                          boxShadow:
                            "0 10px 28px rgba(0,0,0,0.16)",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent:
                              "space-between",
                            gap: "10px",
                            flexWrap: "wrap",
                            padding: "10px 12px",
                          }}
                        >
                          <div>
                            <strong
                              style={{
                                display: "block",
                                fontSize: "12px",
                                letterSpacing:
                                  "0.04em",
                              }}
                            >
                              SCENE {scene.sceneNumber} PREVIEW
                            </strong>

                            <span
                              style={{
                                display: "block",
                                marginTop: "3px",
                                fontSize: "11px",
                                opacity: 0.58,
                              }}
                            >
                              Preview only · {scene.durationSeconds}s
                            </span>
                          </div>

                          <span
                            style={{
                              display:
                                "inline-flex",
                              alignItems:
                                "center",
                              minHeight: "26px",
                              padding:
                                "0 10px",
                              borderRadius:
                                "999px",
                              border:
                                visualOverrideScenes.includes(
                                  scene.sceneNumber
                                )
                                  ? "1px solid rgba(34,197,94,0.35)"
                                  : "1px solid rgba(139,92,246,0.35)",
                              background:
                                visualOverrideScenes.includes(
                                  scene.sceneNumber
                                )
                                  ? "rgba(34,197,94,0.10)"
                                  : "rgba(139,92,246,0.12)",
                              fontSize: "10px",
                              fontWeight: 800,
                              letterSpacing:
                                "0.06em",
                              whiteSpace:
                                "nowrap",
                            }}
                          >
                            {visualOverrideScenes.includes(
                              scene.sceneNumber
                            )
                              ? "YOUR VISUAL ✓"
                              : "BRAHMA VISUAL"}
                          </span>
                        </div>

                        <video
                          key={`${voiceoverResult.jobId}-${scene.sceneNumber}-${visualPreviewVersion[scene.sceneNumber] ?? 0}`}
                          src={`/api/youtube/ai-studio/scene-visual?jobId=${encodeURIComponent(
                            voiceoverResult.jobId
                          )}&sceneNumber=${encodeURIComponent(
                            String(scene.sceneNumber)
                          )}&v=${
                            visualPreviewVersion[
                              scene.sceneNumber
                            ] ?? 0
                          }`}
                          controls
                          preload="metadata"
                          playsInline
                          style={{
                            display: "block",
                            width: "100%",
                            aspectRatio:
                              "16 / 9",
                            objectFit:
                              "contain",
                            background:
                              "#000",
                          }}
                        />
                      </div>
                    )}

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        flexWrap: "wrap",
                        marginTop: "14px",
                      }}
                    >
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                        minHeight: "42px",
                        padding: "0 16px",
                        borderRadius: "12px",
                        border:
                          "1px solid rgba(139,92,246,0.42)",
                        background:
                          "linear-gradient(135deg, rgba(124,58,237,0.18), rgba(59,130,246,0.12))",
                        boxShadow:
                          "0 8px 24px rgba(124,58,237,0.10), inset 0 1px 0 rgba(255,255,255,0.08)",
                        color: "inherit",
                        fontSize: "13px",
                        fontWeight: 700,
                        letterSpacing: "0.01em",
                        cursor:
                          visualOverrideUploadingScene !== null
                            ? "not-allowed"
                            : "pointer",
                        opacity:
                          visualOverrideUploadingScene !== null
                            ? 0.55
                            : 1,
                        transition:
                          "transform 160ms ease, border-color 160ms ease, background 160ms ease, box-shadow 160ms ease",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "15px",
                          lineHeight: 1,
                        }}
                      >
                        ✦
                      </span>

                      {visualOverrideUploadingScene ===
                      scene.sceneNumber
                        ? "Uploading visual..."
                        : visualOverrideScenes.includes(
                            scene.sceneNumber
                          )
                          ? "Replace Visual Again"
                          : "Replace Visual"}

                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,video/x-m4v,.jpg,.jpeg,.png,.webp,.mp4,.mov,.webm,.m4v"
                        disabled={
                          visualOverrideUploadingScene !==
                          null
                        }
                        onChange={(event) => {
                          const file =
                            event.target.files?.[0];

                          if (!file) {
                            return;
                          }

                          replaceSceneVisual(
                            scene.sceneNumber,
                            file
                          );

                          event.currentTarget.value = "";
                        }}
                        style={{
                          display: "none",
                        }}
                      />
                    </label>

                    {visualOverrideScenes.includes(
                      scene.sceneNumber
                    ) &&
                      visualRestorableScenes.includes(
                        scene.sceneNumber
                      ) && (
                        <button
                          type="button"
                          onClick={() =>
                            restoreSceneVisual(
                              scene.sceneNumber
                            )
                          }
                          disabled={
                            visualOverrideUploadingScene !==
                            null
                          }
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "7px",
                            minHeight: "42px",
                            padding: "0 16px",
                            borderRadius: "12px",
                            border:
                              "1px solid rgba(255,255,255,0.14)",
                            background:
                              "rgba(255,255,255,0.055)",
                            color: "inherit",
                            fontSize: "13px",
                            fontWeight: 700,
                            cursor:
                              visualOverrideUploadingScene !==
                              null
                                ? "not-allowed"
                                : "pointer",
                            opacity:
                              visualOverrideUploadingScene !==
                              null
                                ? 0.55
                                : 1,
                          }}
                        >
                          ↶ Restore Original
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {visualOverrideError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "16px" }}
                >
                  {visualOverrideError}
                </div>
              )}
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
                Narration
              </h3>

              <p>
                Use a Brahma AI narrator or bring your own
                recorded narration.
              </p>

              <div
                style={{
                  display: "flex",
                  gap: "8px",
                  flexWrap: "wrap",
                  marginTop: "16px",
                }}
              >
                <button
                  type="button"
                  className={
                    voiceMode === "ai"
                      ? "primaryButton"
                      : "secondaryButton"
                  }
                  disabled={
                    voiceoverGenerating ||
                    customVoiceUploading
                  }
                  onClick={() => {
                    setVoiceMode("ai");
                    setCustomVoiceFile(null);
                    setCustomVoiceFileName("");
                    setVoiceoverResult(null);
                    setVoiceoverError("");
                    setVisualsResolveResult(null);
                    setBgmResult(null);
                    setVideoRenderResult(null);
                  }}
                >
                  AI Voice ✦
                </button>

                <button
                  type="button"
                  className={
                    voiceMode === "upload"
                      ? "primaryButton"
                      : "secondaryButton"
                  }
                  disabled={
                    voiceoverGenerating ||
                    customVoiceUploading
                  }
                  onClick={() => {
                    setVoiceMode("upload");
                    setVoiceoverResult(null);
                    setVoiceoverError("");
                    setVoicePreviewError("");
                    setVisualsResolveResult(null);
                    setBgmResult(null);
                    setVideoRenderResult(null);
                  }}
                >
                  Upload My Voice
                </button>

                <button
                  type="button"
                  className={
                    voiceMode === "none"
                      ? "primaryButton"
                      : "secondaryButton"
                  }
                  disabled={
                    voiceoverGenerating ||
                    customVoiceUploading
                  }
                  onClick={prepareNoVoice}
                >
                  {voiceMode === "none" &&
                  voiceoverGenerating
                    ? "Preparing..."
                    : "No Voice"}
                </button>
              </div>

              {voiceMode === "ai" && (
                <>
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
                </>
              )}

              {voiceMode === "upload" && (
                <div
                  style={{
                    marginTop: "18px",
                    padding: "18px",
                    borderRadius: "16px",
                    border:
                      "1px solid rgba(124,58,237,0.14)",
                    background:
                      "rgba(124,58,237,0.035)",
                  }}
                >
                  <span className="cardEyebrow">
                    YOUR NARRATION
                  </span>

                  <h4 style={{ marginTop: "8px" }}>
                    Bring your own voice
                  </h4>

                  <p
                    style={{
                      marginTop: "6px",
                      opacity: 0.72,
                      lineHeight: 1.6,
                    }}
                  >
                    Upload a complete narration or record it
                    directly in Brahma. Read the full script
                    in scene order.
                  </p>

                  <div
                    className="draftActions"
                    style={{ marginTop: "16px" }}
                  >
                    <button
                      type="button"
                      className={
                        voiceInputMode === "file"
                          ? "primaryButton"
                          : "secondaryButton"
                      }
                      disabled={
                        customVoiceUploading ||
                        voiceRecording
                      }
                      onClick={() =>
                        setVoiceInputMode("file")
                      }
                    >
                      Upload Audio File
                    </button>

                    <button
                      type="button"
                      className={
                        voiceInputMode === "record"
                          ? "primaryButton"
                          : "secondaryButton"
                      }
                      disabled={
                        customVoiceUploading ||
                        voiceRecording
                      }
                      onClick={() =>
                        setVoiceInputMode("record")
                      }
                    >
                      🎙 Record Voice
                    </button>
                  </div>

                  {voiceInputMode === "file" && (
                    <>
                      <input
                        type="file"
                        accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/ogg,audio/webm,.mp3,.wav,.m4a,.aac,.flac,.ogg,.webm"
                        disabled={customVoiceUploading}
                        onChange={(event) => {
                          const file =
                            event.target.files?.[0] ??
                            null;

                          setCustomVoiceFile(file);
                          setCustomVoiceFileName(
                            file?.name ?? ""
                          );

                          setVoiceoverResult(null);
                          setVoiceoverError("");
                          setVisualsResolveResult(null);
                          setVisualOverrideScenes([]);
                          setVisualRestorableScenes([]);
                          setBgmResult(null);
                          setVideoRenderResult(null);
                        }}
                        style={{
                          marginTop: "16px",
                          display: "block",
                        }}
                      />

                      {customVoiceFile && (
                        <div
                          style={{
                            marginTop: "10px",
                            fontSize: "13px",
                            opacity: 0.72,
                          }}
                        >
                          Selected:{" "}
                          <strong>
                            {customVoiceFile.name}
                          </strong>
                        </div>
                      )}

                      <div
                        className="draftActions"
                        style={{ marginTop: "14px" }}
                      >
                        <button
                          type="button"
                          className="primaryButton"
                          disabled={
                            !customVoiceFile ||
                            customVoiceUploading
                          }
                          onClick={() =>
                            uploadCustomVoice()
                          }
                        >
                          {customVoiceUploading
                            ? "Preparing your voice..."
                            : "Use My Voice →"}
                        </button>
                      </div>
                    </>
                  )}

                  {voiceInputMode === "record" && (
                    <div style={{ marginTop: "18px" }}>
                      {!voiceRecording &&
                        !recordedVoiceFile && (
                          <div
                            className="draftActions"
                          >
                            <button
                              type="button"
                              className="primaryButton"
                              disabled={
                                customVoiceUploading
                              }
                              onClick={
                                startVoiceRecording
                              }
                            >
                              ● Start Recording
                            </button>
                          </div>
                        )}

                      {voiceRecording && (
                        <div
                          style={{
                            padding: "16px",
                            borderRadius: "14px",
                            border:
                              "1px solid rgba(239,68,68,0.22)",
                            background:
                              "rgba(239,68,68,0.045)",
                          }}
                        >
                          <strong>
                            ● Recording{" "}
                            {String(
                              Math.floor(
                                voiceRecordingSeconds /
                                  60
                              )
                            ).padStart(2, "0")}
                            :
                            {String(
                              voiceRecordingSeconds % 60
                            ).padStart(2, "0")}
                          </strong>

                          <p
                            style={{
                              marginTop: "6px",
                              opacity: 0.68,
                            }}
                          >
                            Read the full narration in the
                            same order as the video plan.
                          </p>

                          <div
                            className="draftActions"
                            style={{
                              marginTop: "12px",
                            }}
                          >
                            <button
                              type="button"
                              className="primaryButton"
                              onClick={
                                stopVoiceRecording
                              }
                            >
                              ■ Stop Recording
                            </button>
                          </div>
                        </div>
                      )}

                      {!voiceRecording &&
                        recordedVoiceFile &&
                        recordedVoiceUrl && (
                          <div
                            style={{
                              padding: "16px",
                              borderRadius: "14px",
                              border:
                                "1px solid rgba(124,58,237,0.14)",
                            }}
                          >
                            <strong>
                              Recording ready ✓
                            </strong>

                            <div
                              style={{
                                marginTop: "12px",
                              }}
                            >
                              <audio
                                controls
                                src={recordedVoiceUrl}
                                style={{
                                  width: "100%",
                                }}
                              />
                            </div>

                            <div
                              className="draftActions"
                              style={{
                                marginTop: "14px",
                              }}
                            >
                              <button
                                type="button"
                                className="primaryButton"
                                disabled={
                                  customVoiceUploading
                                }
                                onClick={() =>
                                  uploadCustomVoice(
                                    recordedVoiceFile
                                  )
                                }
                              >
                                {customVoiceUploading
                                  ? "Preparing your voice..."
                                  : "Use Recording →"}
                              </button>

                              <button
                                type="button"
                                className="secondaryButton"
                                disabled={
                                  customVoiceUploading
                                }
                                onClick={
                                  discardVoiceRecording
                                }
                              >
                                Discard
                              </button>
                            </div>
                          </div>
                        )}
                    </div>
                  )}

                  <p
                    style={{
                      marginTop: "12px",
                      marginBottom: 0,
                      fontSize: "12px",
                      opacity: 0.58,
                    }}
                  >
                    Best results: use a quiet room, keep a
                    consistent distance from the microphone,
                    and avoid long unrelated pauses.
                  </p>
                </div>
              )}

              {voiceMode === "none" && (
                <div
                  style={{
                    marginTop: "18px",
                    padding: "18px",
                    borderRadius: "16px",
                    border:
                      "1px solid rgba(124,58,237,0.14)",
                    background:
                      "rgba(124,58,237,0.035)",
                  }}
                >
                  <span className="cardEyebrow">
                    NO NARRATION
                  </span>

                  <h4 style={{ marginTop: "8px" }}>
                    Voice disabled
                  </h4>

                  <p
                    style={{
                      marginTop: "6px",
                      opacity: 0.72,
                      lineHeight: 1.6,
                    }}
                  >
                    Brahma will keep the scene timing,
                    visuals, captions and music, but no
                    spoken narration will be used.
                  </p>
                </div>
              )}

              {voiceMode === "ai" &&
                voicePreviewError && (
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
                {voiceMode === "upload"
                  ? "YOUR VOICE READY"
                  : voiceMode === "none"
                    ? "NO VOICE READY"
                    : "AI VOICE READY"}
              </span>

              <h3 style={{ marginTop: "10px" }}>
                {voiceMode === "upload"
                  ? "Creator narration prepared ✓"
                  : voiceMode === "none"
                    ? "Silent video timing prepared ✓"
                    : "Narration generated ✓"}
              </h3>

              {voiceMode === "upload" &&
                customVoiceFileName && (
                  <p
                    style={{
                      marginTop: "6px",
                      opacity: 0.7,
                    }}
                  >
                    {customVoiceFileName}
                  </p>
                )}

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
                visualsResolveResult.failedCount === 0 && (
                  <div
                    style={{
                      marginTop: "22px",
                      padding: "18px",
                      borderRadius: "16px",
                      border:
                        "1px solid rgba(124,58,237,0.14)",
                      background:
                        "rgba(124,58,237,0.035)",
                    }}
                  >
                    <span className="cardEyebrow">
                      BACKGROUND MUSIC
                    </span>

                    <h4 style={{ marginTop: "8px" }}>
                      Choose your soundtrack
                    </h4>

                    <p
                      style={{
                        marginTop: "6px",
                        opacity: 0.72,
                      }}
                    >
                      Let Brahma generate music, upload your
                      own track, or render the video without
                      background music.
                    </p>

                    <div
                      style={{
                        display: "flex",
                        gap: "8px",
                        flexWrap: "wrap",
                        marginTop: "14px",
                      }}
                    >
                      <button
                        type="button"
                        className={
                          musicMode === "ai"
                            ? "primaryButton"
                            : "secondaryButton"
                        }
                        disabled={
                          bgmGenerating ||
                          customMusicUploading ||
                          videoRendering
                        }
                        onClick={() => {
                          setMusicMode("ai");
                          setCustomMusicFile(null);
                          setCustomMusicFileName("");
                          setBgmResult(null);
                          setBgmError("");
                          setVideoRenderResult(null);
                          setVideoRenderError("");
                        }}
                      >
                        AI Music ✦
                      </button>

                      <button
                        type="button"
                        className={
                          musicMode === "upload"
                            ? "primaryButton"
                            : "secondaryButton"
                        }
                        disabled={
                          bgmGenerating ||
                          customMusicUploading ||
                          videoRendering
                        }
                        onClick={() => {
                          setMusicMode("upload");
                          setBgmResult(null);
                          setBgmError("");
                          setVideoRenderResult(null);
                          setVideoRenderError("");
                        }}
                      >
                        Upload My Music
                      </button>

                      <button
                        type="button"
                        className={
                          musicMode === "none"
                            ? "primaryButton"
                            : "secondaryButton"
                        }
                        disabled={
                          bgmGenerating ||
                          customMusicUploading ||
                          videoRendering
                        }
                        onClick={chooseNoMusic}
                      >
                        No Music
                      </button>
                    </div>

                    {musicMode === "ai" &&
                      !bgmResult && (
                        <div
                          className="draftActions"
                          style={{ marginTop: "14px" }}
                        >
                          <button
                            type="button"
                            className="primaryButton"
                            disabled={
                              bgmGenerating ||
                              customMusicUploading ||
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

                    {musicMode === "upload" && (
                      <div
                        style={{
                          marginTop: "14px",
                          display: "grid",
                          gap: "10px",
                        }}
                      >
                        <input
                          type="file"
                          accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/ogg,.mp3,.wav,.m4a,.aac,.flac,.ogg"
                          disabled={
                            customMusicUploading ||
                            videoRendering
                          }
                          onChange={(event) => {
                            const file =
                              event.target.files?.[0] ??
                              null;

                            setCustomMusicFile(file);
                            setCustomMusicFileName(
                              file?.name ?? ""
                            );
                            setBgmResult(null);
                            setBgmError("");
                            setVideoRenderResult(null);
                            setVideoRenderError("");
                          }}
                        />

                        {customMusicFile && (
                          <div
                            style={{
                              fontSize: "13px",
                              opacity: 0.72,
                            }}
                          >
                            Selected:{" "}
                            <strong>
                              {customMusicFile.name}
                            </strong>
                          </div>
                        )}

                        <div className="draftActions">
                          <button
                            type="button"
                            className="primaryButton"
                            disabled={
                              !customMusicFile ||
                              customMusicUploading ||
                              videoRendering
                            }
                            onClick={uploadCustomMusic}
                          >
                            {customMusicUploading
                              ? "Uploading & preparing..."
                              : "Use This Music →"}
                          </button>
                        </div>
                      </div>
                    )}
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
                    textAlign: "left",
                  }}
                >
                  <strong>
                    {bgmResult.bgm.enabled === false
                      ? "NO BACKGROUND MUSIC ✓"
                      : bgmResult.bgm.provider ===
                          "creator-upload"
                        ? "YOUR MUSIC READY ✓"
                        : "AI MUSIC READY ✓"}
                  </strong>

                  <div style={{ marginTop: "6px" }}>
                    {bgmResult.bgm.enabled === false
                      ? "The final video will use narration without background music."
                      : bgmResult.bgm.provider ===
                          "creator-upload"
                        ? `${customMusicFileName || "Creator audio"} · ${bgmResult.bgm.durationSeconds}s`
                        : `${bgmResult.bgm.durationSeconds}s · ${bgmResult.bgm.model}`}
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
          {videoRenderResult &&
            !videoRenderResult.publishedVideoId && (
            <div
              className="commentBox"
              style={{ marginTop: "18px" }}
            >
              <span className="cardEyebrow">
                REVIEW + PUBLISH
              </span>

              <h3 style={{ marginTop: "10px" }}>
                Publish to YouTube
              </h3>

              <p
                style={{
                  marginTop: "8px",
                  opacity: 0.72,
                  lineHeight: 1.6,
                }}
              >
                Brahma can prepare the title, description
                and tags automatically. You can edit
                everything before publishing.
              </p>

              <div
                className="draftActions"
                style={{ marginTop: "14px" }}
              >
                <button
                  type="button"
                  className="secondaryButton"
                  disabled={metadataGenerating}
                  onClick={generatePublishMetadata}
                  style={{
                    background:
                      "linear-gradient(135deg, rgba(124,58,237,0.18), rgba(59,130,246,0.12))",
                    border:
                      "1px solid rgba(139,92,246,0.35)",
                    boxShadow:
                      "0 8px 24px rgba(76,29,149,0.12)",
                    borderRadius: "12px",
                    padding: "11px 16px",
                    fontWeight: 700,
                    letterSpacing: "0.01em",
                  }}
                >
                  {metadataGenerating
                    ? "Generating metadata..."
                    : publishTitle ||
                        publishDescription ||
                        publishTags
                      ? "Regenerate with AI ✦"
                      : "Generate with AI ✦"}
                </button>
              </div>

              {metadataError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "12px" }}
                >
                  {metadataError}
                </div>
              )}

              <div
                className="commentBox"
                style={{
                  marginTop: "18px",
                  padding: "16px",
                }}
              >
                <span className="cardEyebrow">
                  THUMBNAIL
                </span>

                <h3
                  style={{
                    marginTop: "8px",
                  }}
                >
                  YouTube Thumbnail
                </h3>

                <p
                  style={{
                    marginTop: "6px",
                    opacity: 0.7,
                  }}
                >
                  Generate with AI or upload your
                  own thumbnail. You can replace it
                  before publishing.
                </p>

                {thumbnailReady && (
                  <img
                    key={thumbnailVersion}
                    src={`/api/youtube/ai-studio/thumbnail?jobId=${encodeURIComponent(
                      videoRenderResult.jobId
                    )}&v=${thumbnailVersion}`}
                    alt="YouTube thumbnail preview"
                    style={{
                      width: "100%",
                      maxWidth: "640px",
                      aspectRatio: "16 / 9",
                      objectFit: "cover",
                      display: "block",
                      marginTop: "14px",
                      borderRadius: "12px",
                    }}
                  />
                )}

                <div
                  className="draftActions"
                  style={{
                    marginTop: "14px",
                    display: "flex",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    type="button"
                    className="secondaryButton"
                    onClick={generateThumbnail}
                    disabled={
                      thumbnailGenerating ||
                      thumbnailUploading ||
                      !videoRenderResult?.jobId
                    }
                    title="Generate a YouTube thumbnail with your connected Pollinations account"
                    style={{
                      background:
                        "linear-gradient(135deg, #7c3aed, #2563eb)",
                      color: "#ffffff",
                      border:
                        "1px solid rgba(139,92,246,0.45)",
                      borderRadius: "12px",
                      padding: "11px 16px",
                      fontWeight: 700,
                    }}
                  >
                    {thumbnailGenerating
                      ? "Generating Thumbnail..."
                      : thumbnailReady
                        ? "Regenerate AI Thumbnail ✦"
                        : "AI Thumbnail ✦"}
                  </button>

                  <label
                    className="secondaryButton"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      cursor:
                        thumbnailUploading
                          ? "not-allowed"
                          : "pointer",
                    }}
                  >
                    {thumbnailUploading
                      ? "Uploading..."
                      : thumbnailReady
                        ? "Replace Thumbnail"
                        : "Upload My Thumbnail"}

                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={
                        thumbnailUploading ||
                        thumbnailGenerating
                      }
                      style={{ display: "none" }}
                      onChange={(event) => {
                        const file =
                          event.target.files?.[0];

                        if (file) {
                          uploadThumbnail(file);
                        }

                        event.currentTarget.value =
                          "";
                      }}
                    />
                  </label>

                  {thumbnailReady && (
                    <button
                      type="button"
                      className="secondaryButton"
                      disabled={
                        thumbnailUploading ||
                        thumbnailGenerating
                      }
                      onClick={removeThumbnail}
                    >
                      Remove
                    </button>
                  )}
                </div>

                {thumbnailError && (
                  <div
                    className="emptyState errorState"
                    style={{ marginTop: "12px" }}
                  >
                    {thumbnailError}
                  </div>
                )}
              </div>

              <div
                style={{
                  display: "grid",
                  gap: "14px",
                  marginTop: "18px",
                }}
              >
                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "6px",
                      fontWeight: 600,
                    }}
                  >
                    Title
                  </label>

                  <input
                    value={publishTitle}
                    maxLength={100}
                    placeholder="YouTube video title"
                    onChange={(event) =>
                      setPublishTitle(
                        event.target.value
                      )
                    }
                    style={{
                      width: "100%",
                    }}
                  />

                  <div
                    style={{
                      marginTop: "5px",
                      fontSize: "12px",
                      opacity: 0.65,
                    }}
                  >
                    {publishTitle.length}/100
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "6px",
                      fontWeight: 600,
                    }}
                  >
                    Description
                  </label>

                  <textarea
                    value={publishDescription}
                    maxLength={5000}
                    rows={7}
                    placeholder="YouTube description"
                    onChange={(event) =>
                      setPublishDescription(
                        event.target.value
                      )
                    }
                    style={{
                      width: "100%",
                      resize: "vertical",
                    }}
                  />

                  <div
                    style={{
                      marginTop: "5px",
                      fontSize: "12px",
                      opacity: 0.65,
                    }}
                  >
                    {publishDescription.length}/5000
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "6px",
                      fontWeight: 600,
                    }}
                  >
                    Tags
                  </label>

                  <input
                    value={publishTags}
                    placeholder="ai, technology, documentary"
                    onChange={(event) =>
                      setPublishTags(
                        event.target.value
                      )
                    }
                    style={{
                      width: "100%",
                    }}
                  />

                  <div
                    style={{
                      marginTop: "5px",
                      fontSize: "12px",
                      opacity: 0.65,
                    }}
                  >
                    Separate tags with commas.
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "6px",
                      fontWeight: 600,
                    }}
                  >
                    Privacy
                  </label>

                  <select
                    value={publishPrivacy}
                    onChange={(event) =>
                      setPublishPrivacy(
                        event.target.value as
                          | "private"
                          | "unlisted"
                          | "public"
                      )
                    }
                    style={{
                      width: "100%",
                    }}
                  >
                    <option value="private">
                      Private
                    </option>
                    <option value="unlisted">
                      Unlisted
                    </option>
                    <option value="public">
                      Public
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "8px",
                      fontWeight: 600,
                    }}
                  >
                    Is this video made for kids?
                  </label>

                  <div
                    style={{
                      display: "flex",
                      gap: "14px",
                      flexWrap: "wrap",
                    }}
                  >
                    <label>
                      <input
                        type="radio"
                        name="publishMadeForKids"
                        checked={
                          publishMadeForKids ===
                          true
                        }
                        onChange={() =>
                          setPublishMadeForKids(
                            true
                          )
                        }
                      />{" "}
                      Yes
                    </label>

                    <label>
                      <input
                        type="radio"
                        name="publishMadeForKids"
                        checked={
                          publishMadeForKids ===
                          false
                        }
                        onChange={() =>
                          setPublishMadeForKids(
                            false
                          )
                        }
                      />{" "}
                      No
                    </label>
                  </div>
                </div>

                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "10px",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={publishConfirmed}
                    onChange={(event) =>
                      setPublishConfirmed(
                        event.target.checked
                      )
                    }
                  />

                  <span>
                    I reviewed the final video and
                    metadata and want Brahma to publish
                    this video to my connected YouTube
                    channel.
                  </span>
                </label>
              </div>

              {publishError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {publishError}
                </div>
              )}

              {publishResult && (
                <div
                  className="emptyState"
                  style={{
                    marginTop: "14px",
                    textAlign: "left",
                  }}
                >
                  <strong>
                    Published to YouTube ✓
                  </strong>

                  <div
                    style={{
                      marginTop: "7px",
                      opacity: 0.75,
                    }}
                  >
                    {publishResult.title}
                  </div>

                  <div
                    style={{
                      marginTop: "7px",
                    }}
                  >
                    <a
                      href={publishResult.youtubeUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open on YouTube ↗
                    </a>
                  </div>
                </div>
              )}

              {!videoRenderResult.publishedVideoId &&
                !publishResult && (
                  <div
                    className="draftActions"
                    style={{ marginTop: "18px" }}
                  >
                    <button
                      type="button"
                      className="primaryButton"
                      disabled={
                        publishing ||
                        !publishTitle.trim() ||
                        publishMadeForKids === null ||
                        !publishConfirmed
                      }
                      onClick={publishToYouTube}
                    >
                      {publishing
                        ? "Publishing to YouTube..."
                        : "Publish to YouTube"}
                    </button>
                  </div>
                )}

            </div>
          )}

          {videoRenderResult?.publishedVideoId && (
            <div
              className="commentBox"
              style={{ marginTop: "18px" }}
            >
              <span className="cardEyebrow">
                PUBLISHED ✓
              </span>

              <h3 style={{ marginTop: "10px" }}>
                This render is published
              </h3>

              <p
                style={{
                  marginTop: "8px",
                  opacity: 0.72,
                }}
              >
                YouTube video{" "}
                <strong>
                  {videoRenderResult.publishedVideoId}
                </strong>
              </p>

              <a
                href={
                  videoRenderResult.youtubeUrl ||
                  `https://youtu.be/${videoRenderResult.publishedVideoId}`
                }
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "inline-block",
                  marginTop: "10px",
                }}
              >
                Open on YouTube ↗
              </a>
            </div>
          )}

          {project.source_type === "growth" && (
            <div
              className="commentBox"
              style={{
                marginTop: "18px",
                padding: "16px",
              }}
            >
              <span className="cardEyebrow">
                LEARNING MEMORY
              </span>

              <p
                style={{
                  marginTop: "8px",
                  marginBottom: 0,
                  opacity: 0.72,
                  lineHeight: 1.6,
                }}
              >
                Published video results for Growth projects are now
                managed centrally in Growth → Learning Memory.
              </p>

              <button
                type="button"
                className="secondaryButton"
                style={{
                  marginTop: "12px",
                }}
                onClick={() => {
                  window.location.href =
                    "/?platform=youtube&tab=growth";
                }}
              >
                Open Learning Memory
              </button>
            </div>
          )}


        </section>
      )}
    </main>
  );
}
