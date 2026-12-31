"use client";

import {
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
} from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { friendlyError, friendlyRenderStage } from "@/lib/friendly-error";
import { listProjectMedia } from "@/lib/device-storage/media-store";
import {
  friendlyVoiceError,
  parseVoiceJsonResponse,
} from "@/lib/voice-response";
import {
  buildProjectSourceZip,
  MAX_SOURCE_ASSET_BYTES,
  MAX_SOURCE_TOTAL_BYTES,
} from "@/lib/device-storage/source-package";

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
  requiresRegeneration?: boolean;
  // Free voiceover queued on the background worker (no paid provider).
  queued?: boolean;
  queueId?: string;
  message?: string;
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
  renderedAt?: string;
  renderVersion?: string;
  rerendered?: boolean;

  audioMix?: {
    voicePercent: number;
    musicPercent: number;
  };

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
  source_type: "growth" | "trends" | "reference" | "manual" | null;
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

function toYouTubeHashtag(tag: string) {
  const words =
    tag
      .replace(/^#+/, "")
      .match(/[\p{L}\p{N}]+/gu) ?? [];

  if (words.length === 0) {
    return "";
  }

  return `#${words
    .map(
      (word) =>
        word.charAt(0).toUpperCase() +
        word.slice(1)
    )
    .join("")}`;
}

function appendYouTubeHashtags(
  description: string,
  tags: string[]
) {
  const cleanDescription = description
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();

      return !/^(?:#[\p{L}\p{N}_-]+\s*)+$/u.test(
        trimmed
      );
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const uniqueHashtags = new Map<string, string>();

  for (const tag of tags) {
    const hashtag = toYouTubeHashtag(tag);

    if (!hashtag) continue;

    const normalized =
      hashtag.toLocaleLowerCase();

    if (!uniqueHashtags.has(normalized)) {
      uniqueHashtags.set(
        normalized,
        hashtag
      );
    }

    if (uniqueHashtags.size >= 15) {
      break;
    }
  }

  const hashtags = [
    ...uniqueHashtags.values(),
  ];

  if (hashtags.length === 0) {
    return cleanDescription.slice(0, 5000);
  }

  const suffix = hashtags.join(" ");
  const availableDescriptionLength =
    Math.max(0, 5000 - suffix.length - 2);

  const baseDescription =
    cleanDescription
      .slice(
        0,
        availableDescriptionLength
      )
      .trim();

  return baseDescription
    ? `${baseDescription}\n\n${suffix}`
    : suffix.slice(0, 5000);
}

function renderResumeStorageKey(projectId: string) {
  return `brahma-ai-studio-render:${projectId}`;
}

export default function YouTubeAIStudioProjectPage() {
  const params = useParams<{ projectId: string }>();

  useEffect(() => {
    window.sessionStorage.setItem(
      "brahma-last-project-editor",
      window.location.pathname
    );
  }, []);

  const [project, setProject] = useState<Project | null>(null);
  const [sourcePackageLoading, setSourcePackageLoading] = useState(false);
  const [sourcePackageError, setSourcePackageError] = useState("");
  const [sourcePackageNotice, setSourcePackageNotice] = useState("");
  const [sourcePackageUrl, setSourcePackageUrl] = useState("");
  const sourcePackageUrlRef = useRef("");
  const [sourcePackageFileName, setSourcePackageFileName] = useState("");

  useEffect(() => {
    return () => {
      if (sourcePackageUrlRef.current) {
        URL.revokeObjectURL(sourcePackageUrlRef.current);
      }
    };
  }, []);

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

  const productionEstimate =
    useMemo(() => {
      const minutes =
        targetVideoMinutes;

      const estimatedScenes =
        Math.max(
          3,
          Math.min(
            180,
            Math.round(
              minutes * 5
            )
          )
        );

      const minimumMinutes =
        Math.max(
          3,
          Math.ceil(
            1 + minutes * 0.75
          )
        );

      const maximumMinutes =
        Math.max(
          minimumMinutes + 5,
          Math.ceil(
            4 + minutes * 1.8
          )
        );

      const formatTime = (
        value: number
      ) => {
        if (value < 60) {
          return `${value} min`;
        }

        const hours =
          Math.floor(value / 60);

        const remainingMinutes =
          value % 60;

        return remainingMinutes > 0
          ? `${hours} hr ${remainingMinutes} min`
          : `${hours} hr`;
      };

      const level =
        minutes <= 3
          ? {
              label:
                "Quick production",
              color: "#2563eb",
              background:
                "rgba(37,99,235,0.08)",
              border:
                "rgba(37,99,235,0.18)",
              message:
                "A short build with fewer scenes and a faster final render.",
            }
          : minutes <= 10
            ? {
                label:
                  "Standard production",
                color: "#047857",
                background:
                  "rgba(16,185,129,0.08)",
                border:
                  "rgba(16,185,129,0.18)",
                message:
                  "A balanced production size for routine videos.",
              }
            : minutes <= 20
              ? {
                  label:
                    "Long production",
                  color: "#b45309",
                  background:
                    "rgba(245,158,11,0.09)",
                  border:
                    "rgba(245,158,11,0.22)",
                  message:
                    "More script batches, voice scenes and visual processing will be required.",
                }
              : {
                  label:
                    "Extended production",
                  color: "#c2410c",
                  background:
                    "rgba(249,115,22,0.10)",
                  border:
                    "rgba(249,115,22,0.24)",
                  message:
                    "This is a large build. Visual generation and final rendering may take significantly longer.",
                };

      return {
        ...level,
        estimatedScenes,
        minimumMinutes,
        maximumMinutes,
        totalLabel:
          `${formatTime(
            minimumMinutes
          )}–${formatTime(
            maximumMinutes
          )}`,

        scriptLabel:
          `${Math.max(
            1,
            Math.ceil(
              minutes * 0.07
            )
          )}–${Math.ceil(
            1 + minutes * 0.17
          )} min`,

        voiceLabel:
          `${Math.max(
            1,
            Math.ceil(
              minutes * 0.1
            )
          )}–${Math.ceil(
            1 + minutes * 0.23
          )} min`,

        visualsLabel:
          `${Math.max(
            2,
            Math.ceil(
              minutes * 0.25
            )
          )}–${Math.ceil(
            2 + minutes * 0.6
          )} min`,

        renderLabel:
          `${Math.max(
            1,
            Math.ceil(
              minutes * 0.25
            )
          )}–${Math.ceil(
            2 + minutes * 0.65
          )} min`,
      };
    }, [targetVideoMinutes]);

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
  const [voiceoverStatus, setVoiceoverStatus] =
    useState("");
  const [voiceoverResult, setVoiceoverResult] =
    useState<VoiceoverResult | null>(null);
  const resumedVoiceoverQueueRef =
    useRef<string | null>(null);

  const [
    voiceRegenerationJobId,
    setVoiceRegenerationJobId,
  ] = useState<string | null>(null);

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

  const [musicChoicesOpen, setMusicChoicesOpen] =
    useState(false);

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
  const [videoRenderProgress, setVideoRenderProgress] =
    useState<number | null>(0);
  const [videoRenderStage, setVideoRenderStage] =
    useState("queued");
  const activeRenderResumeKeyRef = useRef<string | null>(null);

  const [videoRenderError, setVideoRenderError] =
    useState("");
  const [videoRenderResult, setVideoRenderResult] =
    useState<VideoRenderResult | null>(null);

  /*
   * Audio levels used by FFmpeg.
   * Music defaults to Brahma's existing 8% mix.
   */
  const [
    voiceMixPercent,
    setVoiceMixPercent,
  ] = useState(100);

  const [
    musicMixPercent,
    setMusicMixPercent,
  ] = useState(8);

  const liveMixVideoRef =
    useRef<HTMLVideoElement | null>(null);

  const liveMixMusicRef =
    useRef<HTMLAudioElement | null>(null);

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

  /*
   * Restore the saved publish draft whenever the
   * project/render state is loaded again.
   */
  useEffect(() => {
    const savedMetadata =
      videoRenderResult
        ?.publishMetadata;

    if (!savedMetadata) {
      return;
    }

    const savedTags =
      Array.isArray(
        savedMetadata.tags
      )
        ? savedMetadata.tags
            .map(
              (tag) =>
                String(tag).trim()
            )
            .filter(Boolean)
        : [];

    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    setPublishTitle(
      String(
        savedMetadata.title ?? ""
      )
    );

    setPublishDescription(
      appendYouTubeHashtags(
        String(
          savedMetadata.description ??
            ""
        ),
        savedTags
      )
    );

    setPublishTags(
      savedTags.join(", ")
    );

    if (
      savedMetadata.privacyStatus ===
        "private" ||
      savedMetadata.privacyStatus ===
        "unlisted" ||
      savedMetadata.privacyStatus ===
        "public"
    ) {
      setPublishPrivacy(
        savedMetadata.privacyStatus
      );
    }

    if (
      typeof savedMetadata
        .madeForKids === "boolean"
    ) {
      setPublishMadeForKids(
        savedMetadata.madeForKids
      );
    }
  }, [
    videoRenderResult
      ?.publishMetadata,
  ]);

  /*
   * A saved final render proves that every scene had
   * a resolved visual. Reconstruct this UI state after
   * refresh so music changes and re-rendering remain usable.
   */
  useEffect(() => {
    if (
      !videoRenderResult ||
      !voiceoverResult ||
      visualsResolveResult
    ) {
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    setVisualsResolveResult({
      jobId:
        videoRenderResult.jobId,
      status: "visuals-ready",
      sceneCount:
        voiceoverResult.sceneCount,
      resolvedCount:
        voiceoverResult.sceneCount,
      failedCount: 0,
      failures: [],
    });
  }, [
    videoRenderResult,
    voiceoverResult,
    visualsResolveResult,
  ]);

  /*
   * No final render means every publish-stage
   * artifact below it is stale.
   */
  useEffect(() => {
    if (videoRenderResult) {
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
    setPublishTitle("");
    setPublishDescription("");
    setPublishTags("");
    setPublishConfirmed(false);
    setPublishResult(null);
    setPublishError("");
    setMetadataError("");
    setThumbnailReady(false);
    setThumbnailError("");
  }, [videoRenderResult]);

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

  // Restore from the owned job on refresh; never write the manifest or extend retention.
  useEffect(() => {
    const jobId = videoRenderResult?.jobId;
    setThumbnailReady(false);
    if (!jobId) return;
    const controller = new AbortController();
    async function restoreThumbnail() {
      try {
        const response = await fetch(
          `/api/youtube/ai-studio/thumbnail?jobId=${encodeURIComponent(jobId!)}&metadata=1`,
          { cache: "no-store", signal: controller.signal }
        );
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted) {
          setThumbnailReady(data.available === true);
          setThumbnailVersion(Date.now());
        }
      } catch {
        // Missing/cleaned-up media should not break the project editor.
      }
    }
    void restoreThumbnail();
    return () => controller.abort();
  }, [videoRenderResult?.jobId]);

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
        const loadedVoiceover =
          loadedProject.voiceover_result;

        if (
          loadedVoiceover?.status ===
            "voiceover-queued" &&
          loadedVoiceover.queueId
        ) {
          // Free voice still generating on the background worker:
          // resume tracking instead of treating estimates as ready.
          setVoiceRegenerationJobId(null);
          setVoiceoverResult(null);
          if (
            resumedVoiceoverQueueRef.current !==
            loadedVoiceover.queueId
          ) {
            resumedVoiceoverQueueRef.current =
              loadedVoiceover.queueId;
            setVoiceoverGenerating(true);
            setVoiceoverError("");
            void pollQueuedVoiceover(
              loadedVoiceover.queueId,
              loadedVoiceover.message
            )
              .catch((error) => {
                setVoiceoverStatus("");
                setVoiceoverError(
                  friendlyVoiceError(error)
                );
              })
              .finally(() => {
                setVoiceoverGenerating(false);
              });
          }
        } else if (
          loadedVoiceover
            ?.requiresRegeneration === true &&
          loadedVoiceover.jobId
        ) {
          setVoiceRegenerationJobId(
            loadedVoiceover.jobId
          );
          setVoiceoverResult(null);
        } else {
          setVoiceRegenerationJobId(null);
          setVoiceoverResult(
            loadedVoiceover ?? null
          );
        }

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

        const savedAudioMix =
          loadedProject.render_result
            ?.audioMix;

        if (
          typeof savedAudioMix
            ?.voicePercent === "number"
        ) {
          setVoiceMixPercent(
            Math.max(
              0,
              Math.min(
                100,
                savedAudioMix.voicePercent
              )
            )
          );
        }

        if (
          typeof savedAudioMix
            ?.musicPercent === "number"
        ) {
          setMusicMixPercent(
            Math.max(
              0,
              Math.min(
                100,
                savedAudioMix.musicPercent
              )
            )
          );
        }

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

    const isRegeneration =
      Boolean(script);

    const regenerationId =
      crypto.randomUUID();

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
            existingJobId:
              voiceRegenerationJobId ??
              undefined,
            targetVideoMinutes,
            regenerate:
              isRegeneration,
            regenerationId,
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

      setScenePlan(null);
      setScenePlanError("");
      resetProductionAfterPlan();
      setThumbnailReady(false);

      setProject((current) =>
        current
          ? {
              ...current,
              generated_script:
                data.script,
              target_video_minutes:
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

    const isRegeneration =
      Boolean(scenePlan);

    const regenerationId =
      crypto.randomUUID();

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
            regenerate:
              isRegeneration,
            regenerationId,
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

      resetProductionAfterPlan();
      setThumbnailReady(false);

      setProject((current) =>
        current
          ? {
              ...current,
              scene_plan:
                data.scenePlan,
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
        const data = await parseVoiceJsonResponse(response);

        throw new Error(
          ((data?.error as string) || "Voice preview failed.") +
            " Preview needs a connected voice provider, but the free voice will still be generated in the voiceover step below."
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
      setVoicePreviewError(friendlyVoiceError(error));
    } finally {
      setVoicePreviewLoading(false);
    }
  }

  /*
   * Free voiceover runs on the background worker (no paid provider
   * connected). Poll the queue row until it finishes; the worker
   * saves the final result to the project, so reloading the page
   * also picks it up.
   */
  async function pollQueuedVoiceover(
    queueId: string,
    initialMessage?: string
  ) {
    setVoiceoverStatus(
      initialMessage ||
        "Free voice is being generated in the background. This can take a few minutes."
    );

    const deadline = Date.now() + 25 * 60 * 1000;

    while (true) {
      const response = await fetch(
        `/api/youtube/ai-studio/render-jobs?id=${encodeURIComponent(queueId)}`,
        { cache: "no-store" }
      );
      const job = (await parseVoiceJsonResponse(
        response
      )) as {
        status?: string;
        result?: VoiceoverResult;
        error?: string;
        error_message?: string;
        progress?: number;
        stage?: string;
      };

      if (!response.ok) {
        throw new Error(
          job?.error ||
            "Could not check free voiceover status."
        );
      }

      if (job.status === "succeeded") {
        if (!job.result) {
          throw new Error(
            "Free voice finished without a voiceover result. Please generate again."
          );
        }
        const finishedResult = job.result;
        setVoiceoverResult(finishedResult);
        setVoiceRegenerationJobId(null);
        setVoiceoverStatus("");
        setProject((current) =>
          current
            ? {
                ...current,
                voiceover_result: finishedResult,
              }
            : current
        );
        return;
      }

      if (
        job.status === "failed" ||
        job.status === "cancelled"
      ) {
        throw new Error(
          job.error_message ||
            "Free voiceover generation failed. Please try again."
        );
      }

      const progress =
        typeof job.progress === "number"
          ? Math.max(0, Math.min(100, job.progress))
          : 0;
      const stage =
        typeof job.stage === "string" && job.stage.trim()
          ? job.stage.trim()
          : "queued";
      setVoiceoverStatus(
        `Free voice is being generated — ${stage} (${progress}%). This can take a few minutes; keep this page open or come back and reload.`
      );

      if (Date.now() >= deadline) {
        throw new Error(
          "Free voice is taking longer than expected. It may still finish in the background — reload this page after a few minutes to check."
        );
      }

      await new Promise<void>((resolve) =>
        window.setTimeout(resolve, 15000)
      );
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
      setVoiceoverStatus("");
      setVoiceoverResult(null);
      setCustomVoiceFile(null);
      setCustomVoiceFileName("");

      /*
       * A normal voice generation starts fresh.
       * After Replace Visual, preserve that visual
       * by regenerating inside the same media job.
       */
      if (!voiceRegenerationJobId) {
        setVisualsResolveResult(null);
        setVisualsResolveError("");
        setVisualOverrideScenes([]);
        setVisualRestorableScenes([]);
      }

      setBgmResult(null);
      setBgmError("");
      setVideoRenderResult(null);
      setVideoRenderError("");

      /*
       * One retry on a non-JSON / 5xx response: during a deploy or
       * a transient function crash Vercel can answer HTML, which
       * Safari surfaces as the cryptic pattern error. A second
       * attempt a couple of seconds later normally lands on the
       * healthy deployment. JSON errors are never retried.
       */
      type VoiceoverResponse = VoiceoverResult & {
        error?: string;
        queued?: boolean;
        queueId?: string;
        message?: string;
        [key: string]: unknown;
      };
      let response: Response | null = null;
      let data: VoiceoverResponse | null = null;
      let lastParseError: unknown = null;

      for (let attempt = 1; attempt <= 2; attempt++) {
        response = await fetch(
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

        try {
          data = (await parseVoiceJsonResponse(
            response
          )) as VoiceoverResponse;
          break;
        } catch (parseError) {
          lastParseError = parseError;
          if (attempt === 2 || response.status < 500) {
            throw parseError;
          }
          await new Promise<void>((resolve) =>
            window.setTimeout(resolve, 2500)
          );
        }
      }

      if (!response || !data) {
        throw lastParseError instanceof Error
          ? lastParseError
          : new Error("Voiceover generation failed.");
      }

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Voiceover generation failed."
        );
      }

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

      if (data?.queued && data?.queueId) {
        // 202: free voice queued on the background worker. The
        // generating state stays on while we poll for the result.
        resumedVoiceoverQueueRef.current = data.queueId;
        await pollQueuedVoiceover(data.queueId, data.message);
        return;
      }

      setVoiceoverResult(data);
      setVoiceRegenerationJobId(null);
    } catch (error) {
      setVoiceoverStatus("");
      setVoiceoverError(friendlyVoiceError(error));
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

  async function resolveVisuals(
    regenerateAll = false
  ) {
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
            jobId:
              voiceoverResult.jobId,
            regenerateAll,
            regenerationId:
              crypto.randomUUID(),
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

      if (regenerateAll) {
        setThumbnailReady(false);

        setProject((current) =>
          current
            ? {
                ...current,
                render_result: null,
              }
            : current
        );
      }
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

      /*
       * A replaced visual changes the production.
       * Keep the current narration job because the
       * override lives inside it, but rebuild every
       * downstream media step.
       */
      setVideoRenderResult(null);
      setVideoRenderError("");

      setThumbnailReady(false);
      setThumbnailError("");


      /*
       * The previous visual-resolution result belongs to
       * the old production chain. Do not show a false tick.
       */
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
    const restoreJobId =
      voiceoverResult?.jobId ||
      voiceRegenerationJobId;

    if (
      !restoreJobId ||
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
          restoreJobId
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

      if (
        !voiceoverResult &&
        project?.voiceover_result
      ) {
        const restoredVoiceover = {
          ...project.voiceover_result,
          status: "voiceover-ready",
          requiresRegeneration: false,
        };

        setVoiceoverResult(
          restoredVoiceover
        );
        setVoiceRegenerationJobId(null);

        setProject((current) =>
          current
            ? {
                ...current,
                voiceover_result:
                  restoredVoiceover,
              }
            : current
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

      setThumbnailReady(false);
      setThumbnailError("");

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
      (
        !visualsResolveResult &&
        !videoRenderResult
      ) ||
      (
        visualsResolveResult &&
        visualsResolveResult.failedCount > 0
      ) ||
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
            jobId:
              voiceoverResult.jobId,
            regenerate:
              Boolean(bgmResult),
            regenerationId:
              crypto.randomUUID(),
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
      setMusicChoicesOpen(false);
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
      (
        !visualsResolveResult &&
        !videoRenderResult
      ) ||
      (
        visualsResolveResult &&
        visualsResolveResult.failedCount > 0
      ) ||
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
      setMusicChoicesOpen(false);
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
      (
        !visualsResolveResult &&
        !videoRenderResult
      ) ||
      (
        visualsResolveResult &&
        visualsResolveResult.failedCount > 0
      ) ||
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
      setMusicChoicesOpen(false);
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
      !publishTitle.trim() ||
      !publishDescription.trim() ||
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
            title: publishTitle.trim(),
            description: publishDescription.trim(),
            tags: publishTags
              .split(",")
              .map((tag) => tag.trim())
              .filter(Boolean),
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

    const isMetadataRegeneration =
      Boolean(
        publishTitle.trim() ||
        publishDescription.trim() ||
        publishTags.trim()
      );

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
            regenerate:
              isMetadataRegeneration,
            regenerationId:
              crypto.randomUUID(),
            previousMetadata: {
              title:
                publishTitle.trim(),
              description:
                publishDescription.trim(),
              tags:
                publishTags
                  .split(",")
                  .map(
                    (tag) =>
                      tag.trim()
                  )
                  .filter(Boolean),
            },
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

      /*
       * A thumbnail is created from the previous title
       * and description. Once fresh metadata succeeds,
       * remove that stale thumbnail before showing the
       * regenerated publishing draft.
       */
      if (
        isMetadataRegeneration &&
        videoRenderResult?.jobId
      ) {
        try {
          const thumbnailResponse =
            await fetch(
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

          if (
            !thumbnailResponse.ok &&
            thumbnailResponse.status !==
              404
          ) {
            const thumbnailData =
              await thumbnailResponse
                .json()
                .catch(() => null);

            throw new Error(
              thumbnailData?.error ||
                "Old thumbnail could not be removed."
            );
          }

          setThumbnailReady(false);
          setThumbnailError("");
          setThumbnailVersion(
            (current) =>
              current + 1
          );
        } catch (thumbnailRemovalError) {
          console.error(
            "Stale thumbnail removal failed:",
            thumbnailRemovalError
          );

          setThumbnailReady(false);

          setThumbnailError(
            "Metadata was regenerated, but the previous thumbnail could not be removed. Remove it manually before publishing."
          );
        }
      }

      const metadata = data?.metadata;

      setPublishTitle(
        String(metadata?.title ?? "")
      );

      const metadataTags =
        Array.isArray(metadata?.tags)
          ? metadata.tags
              .map((tag: unknown) =>
                String(tag).trim()
              )
              .filter(Boolean)
          : [];

      setPublishDescription(
        appendYouTubeHashtags(
          String(
            metadata?.description ?? ""
          ),
          metadataTags
        )
      );

      setPublishTags(
        metadataTags.join(", ")
      );

      const savedMetadata = {
        title:
          String(
            metadata?.title ?? ""
          ),
        description:
          String(
            metadata?.description ?? ""
          ),
        tags:
          metadataTags,
      };

      setVideoRenderResult(
        (current) =>
          current
            ? {
                ...current,
                publishMetadata: {
                  ...current
                    .publishMetadata,
                  ...savedMetadata,
                },
              }
            : current
      );

      setProject((current) => {
        if (
          !current ||
          !current.render_result
        ) {
          return current;
        }

        return {
          ...current,
          render_result: {
            ...current.render_result,
            publishMetadata: {
              ...current
                .render_result
                .publishMetadata,
              ...savedMetadata,
            },
          },
        };
      });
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


  const [
    learningMemorySaving,
    setLearningMemorySaving,
  ] = useState(false);

  const [
    learningMemorySaved,
    setLearningMemorySaved,
  ] = useState(false);

  const [
    learningMemoryError,
    setLearningMemoryError,
  ] = useState("");

  const [
    publishedVideoIdCopied,
    setPublishedVideoIdCopied,
  ] = useState(false);

  const learningCheckProjectId =
    project?.id;
  const learningCheckPublishedVideoId =
    videoRenderResult?.publishedVideoId ||
    project?.published_video_id;

  useEffect(() => {
    const publishedVideoId =
      learningCheckPublishedVideoId;

    if (
      !learningCheckProjectId ||
      !publishedVideoId
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing state from an external system (browser storage / network / URL) after mount; this app has no data-fetching library
      setLearningMemorySaved(false);
      return;
    }

    const controller =
      new AbortController();

    async function checkLearningMemory() {
      try {
        const response = await fetch(
          `/api/youtube/ai-studio/learning-videos?projectId=${encodeURIComponent(
            learningCheckProjectId ?? ""
          )}`,
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const data =
          await response.json();

        if (!response.ok) {
          return;
        }

        const alreadySaved =
          Array.isArray(data?.videos) &&
          data.videos.some(
            (video: {
              published_video_id?: string;
            }) =>
              video.published_video_id ===
              publishedVideoId
          );

        if (!controller.signal.aborted) {
          setLearningMemorySaved(
            alreadySaved
          );
        }
      } catch (error) {
        if (
          error instanceof DOMException &&
          error.name === "AbortError"
        ) {
          return;
        }
      }
    }

    void checkLearningMemory();

    return () => {
      controller.abort();
    };
  }, [
    learningCheckProjectId,
    learningCheckPublishedVideoId,
  ]);

  async function copyPublishedVideoId() {
    const publishedVideoId =
      videoRenderResult?.publishedVideoId;

    if (!publishedVideoId) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        publishedVideoId
      );

      setPublishedVideoIdCopied(true);

      window.setTimeout(() => {
        setPublishedVideoIdCopied(false);
      }, 1800);
    } catch {
      setLearningMemoryError(
        "Video ID could not be copied."
      );
    }
  }

  async function addPublishedVideoToLearningMemory() {
    const publishedVideoId =
      videoRenderResult?.publishedVideoId;

    if (
      !project ||
      !publishedVideoId ||
      learningMemorySaving ||
      learningMemorySaved
    ) {
      return;
    }

    try {
      setLearningMemorySaving(true);
      setLearningMemoryError("");

      /*
       * Check first so the same published
       * video is never added twice.
       */
      const existingResponse =
        await fetch(
          `/api/youtube/ai-studio/learning-videos?projectId=${encodeURIComponent(
            project.id
          )}`,
          {
            cache: "no-store",
          }
        );

      const existingData =
        await existingResponse.json();

      const alreadySaved =
        existingResponse.ok &&
        Array.isArray(
          existingData?.videos
        ) &&
        existingData.videos.some(
          (video: {
            published_video_id?: string;
          }) =>
            video.published_video_id ===
            publishedVideoId
        );

      if (alreadySaved) {
        setLearningMemorySaved(true);
        return;
      }

      const response = await fetch(
        "/api/youtube/ai-studio/learning-videos",
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            projectId: project.id,
            publishedVideo:
              publishedVideoId,
          }),
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "Video could not be saved to Learning Memory."
        );
      }

      setLearningMemorySaved(true);
    } catch (error) {
      setLearningMemoryError(
        error instanceof Error
          ? error.message
          : "Video could not be saved to Learning Memory."
      );
    } finally {
      setLearningMemorySaving(false);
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

      const publishTagList =
        publishTags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean);

      const finalPublishDescription =
        appendYouTubeHashtags(
          publishDescription,
          publishTagList
        );

      setPublishDescription(
        finalPublishDescription
      );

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
            description:
              finalPublishDescription,
            tags:
              publishTagList,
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
                  finalPublishDescription,
                tags:
                  publishTagList,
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

  function syncLiveMixMusic(
    force = false
  ) {
    const video =
      liveMixVideoRef.current;

    const music =
      liveMixMusicRef.current;

    if (!video || !music) {
      return;
    }

    const musicDuration =
      Number.isFinite(music.duration) &&
      music.duration > 0
        ? music.duration
        : 0;

    const targetTime =
      musicDuration > 0
        ? video.currentTime %
          musicDuration
        : video.currentTime;

    if (
      force ||
      Math.abs(
        music.currentTime -
          targetTime
      ) > 0.35
    ) {
      try {
        music.currentTime =
          targetTime;
      } catch {
        // The music metadata may still be loading.
      }
    }

    music.playbackRate =
      video.playbackRate;

    music.volume = Math.max(
      0,
      Math.min(
        1,
        musicMixPercent / 100
      )
    );
  }

  function handleLiveMixPlay() {
    const music =
      liveMixMusicRef.current;

    syncLiveMixMusic(true);

    if (!music) {
      return;
    }

    void music
      .play()
      .catch(() => {
        // Browser autoplay rules can require another user gesture.
      });
  }

  function handleLiveMixPause() {
    liveMixMusicRef.current?.pause();
  }

  function handleLiveMixEnded() {
    const music =
      liveMixMusicRef.current;

    if (!music) {
      return;
    }

    music.pause();

    try {
      music.currentTime = 0;
    } catch {
      // Ignore media reset failures.
    }
  }

  const processRenderRequest = useCallback(async (
    renderPayload: {
      projectId: string;
      jobId: string;
      forceRerender: boolean;
      renderRequestId: string;
      voiceVolumePercent: number;
      musicVolumePercent: number;
    },
    storageKey: string
  ) => {
    const response = await fetch("/api/youtube/ai-studio/render-jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(renderPayload),
    });
    const queued = await response.json();
    if (!response.ok && queued?.code === "render_queue_disabled") {
      // No durable worker on this deployment yet: render synchronously in
      // this request instead of leaving the job queued forever.
      setVideoRenderStage("rendering");
      setVideoRenderProgress(null);
      const directResponse = await fetch(
        "/api/youtube/ai-studio/render-video",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(renderPayload),
        }
      );
      const direct = await directResponse.json();
      if (!directResponse.ok) {
        throw new Error(direct?.error || "Video rendering failed.");
      }
      setVideoRenderProgress(100);
      setVideoRenderStage("succeeded");
      setVideoRenderResult(direct);
      setProject((current) =>
        current ? { ...current, render_result: direct } : current
      );
      window.localStorage.removeItem(storageKey);
      return;
    }
    if (!response.ok) {
      throw new Error(queued?.error || "Could not queue video rendering.");
    }
    if (!queued?.id) {
      throw new Error("The render queue returned an invalid job.");
    }

    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ ...renderPayload, queueId: queued.id })
    );

    while (true) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 2000));
      const statusResponse = await fetch(
        `/api/youtube/ai-studio/render-jobs?id=${encodeURIComponent(queued.id)}`,
        { cache: "no-store" }
      );
      const status = await statusResponse.json();
      if (!statusResponse.ok) {
        throw new Error(status?.error || "Could not read render job status.");
      }
      setVideoRenderProgress(
        typeof status.progress === "number"
          ? Math.max(0, Math.min(100, status.progress))
          : 0
      );
      setVideoRenderStage(
        typeof status.stage === "string" && status.stage.trim()
          ? status.stage
          : status.status
      );
      if (status.status === "succeeded") {
        if (!status.result) {
          throw new Error("Render worker completed without a video result.");
        }
        setVideoRenderResult(status.result);
        setProject((current) =>
          current ? { ...current, render_result: status.result } : current
        );
        window.localStorage.removeItem(storageKey);
        break;
      }
      if (status.status === "failed" || status.status === "cancelled") {
        window.localStorage.removeItem(storageKey);
        throw new Error(status.error_message || "Video rendering failed.");
      }
    }
  }, []);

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

    const storageKey = renderResumeStorageKey(project.id);
    if (window.localStorage.getItem(storageKey)) {
      setVideoRenderError(
        "A render is already queued or processing. Reload the page to resume tracking."
      );
      return;
    }

    const renderPayload = {
      projectId: project.id,
      jobId: voiceoverResult.jobId,
      forceRerender: Boolean(videoRenderResult),
      renderRequestId: crypto.randomUUID(),
      voiceVolumePercent: voiceMixPercent,
      musicVolumePercent:
        bgmResult?.bgm.enabled === false ? 0 : musicMixPercent,
    };

    try {
      setVideoRendering(true);
      setVideoRenderProgress(0);
      setVideoRenderStage("queued");
      setVideoRenderError("");
      setVideoRenderResult(null);
      window.localStorage.setItem(storageKey, JSON.stringify(renderPayload));
      activeRenderResumeKeyRef.current = storageKey;
      await processRenderRequest(renderPayload, storageKey);
    } catch (error) {
      setVideoRenderError(
        error instanceof Error ? error.message : "Video rendering failed."
      );
    } finally {
      activeRenderResumeKeyRef.current = null;
      setVideoRendering(false);
    }
  }

  useEffect(() => {
    if (!project?.id) return;

    const storageKey = renderResumeStorageKey(project.id);
    if (activeRenderResumeKeyRef.current === storageKey) return;

    const savedRequest = window.localStorage.getItem(storageKey);
    if (!savedRequest) return;

    let renderPayload: {
      projectId: string;
      jobId: string;
      forceRerender: boolean;
      renderRequestId: string;
      voiceVolumePercent: number;
      musicVolumePercent: number;
    };
    try {
      renderPayload = JSON.parse(savedRequest);
    } catch {
      window.localStorage.removeItem(storageKey);
      const timer = window.setTimeout(() => {
        setVideoRenderError("Saved render recovery data was invalid and has been cleared.");
      }, 0);
      return () => window.clearTimeout(timer);
    }

    if (
      renderPayload.projectId !== project.id ||
      !renderPayload.jobId ||
      !renderPayload.renderRequestId
    ) {
      window.localStorage.removeItem(storageKey);
      const timer = window.setTimeout(() => {
        setVideoRenderError("Saved render recovery data did not match this project.");
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const timer = window.setTimeout(() => {
      if (activeRenderResumeKeyRef.current === storageKey) return;
      activeRenderResumeKeyRef.current = storageKey;
      setVideoRendering(true);
      setVideoRenderError("");
      setVideoRenderStage("resuming render status");
      void processRenderRequest(renderPayload, storageKey)
        .catch((error) => {
          setVideoRenderError(
            error instanceof Error ? error.message : "Could not resume video rendering."
          );
        })
        .finally(() => {
          activeRenderResumeKeyRef.current = null;
          setVideoRendering(false);
        });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [project?.id, processRenderRequest]);

  const savedVoiceMixPercent =
    videoRenderResult?.audioMix
      ?.voicePercent ?? 100;

  const savedMusicMixPercent =
    videoRenderResult?.audioMix
      ?.musicPercent ?? 0;

  const liveAudioMixDirty =
    Boolean(videoRenderResult) &&
    (
      savedVoiceMixPercent !==
        voiceMixPercent ||
      savedMusicMixPercent !==
        (
          bgmResult?.bgm.enabled ===
          false
            ? 0
            : musicMixPercent
        )
    );


  // brahma-published-project-only-view
  const completedPublishedVideoId =
    videoRenderResult?.publishedVideoId ||
    project?.published_video_id ||
    null;

  if (project && completedPublishedVideoId) {
    const completedYoutubeUrl =
      videoRenderResult?.youtubeUrl ||
      `https://youtu.be/${completedPublishedVideoId}`;

    return (
      <main
        className="aiStudioPage"
        style={{
          maxWidth: "980px",
          margin: "0 auto",
          padding: "32px",
        }}
      >
        <button
          type="button"
          className="secondaryButton"
          onClick={() => {
            window.sessionStorage.removeItem(
              "brahma-last-project-editor"
            );

            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional full navigation so stale in-memory/session state is cleared
            window.location.href =
              "/?platform=youtube&tab=ai-studio";
          }}
        >
          ← Back to AI Studio
        </button>

        <section
          className="contentSection"
          style={{
            marginTop: "24px",
            display: "grid",
            gap: "18px",
          }}
        >
          <section
            style={{
              padding: "26px",
              borderRadius: "22px",
              border:
                "1px solid rgba(16,185,129,0.32)",
              background:
                "linear-gradient(135deg, rgba(16,185,129,0.14), rgba(5,150,105,0.045))",
              boxShadow:
                "0 18px 46px rgba(5,150,105,0.11)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "16px",
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: "48px",
                  height: "48px",
                  flexShrink: 0,
                  display: "grid",
                  placeItems: "center",
                  borderRadius: "15px",
                  color: "#ffffff",
                  background:
                    "linear-gradient(135deg, #10b981, #059669)",
                  boxShadow:
                    "0 10px 26px rgba(5,150,105,0.24)",
                  fontSize: "22px",
                  fontWeight: 900,
                }}
              >
                ✓
              </div>

              <div style={{ minWidth: 0, flex: 1 }}>
                <span className="cardEyebrow">
                  PUBLISHED TO YOUTUBE
                </span>

                <h1
                  style={{
                    marginTop: "8px",
                    marginBottom: 0,
                    fontSize: "28px",
                    lineHeight: 1.2,
                  }}
                >
                  Your video is live on YouTube
                </h1>

                <p
                  style={{
                    marginTop: "9px",
                    marginBottom: 0,
                    opacity: 0.72,
                    lineHeight: 1.65,
                  }}
                >
                  Publishing is complete. Your final video is
                  now available on the connected YouTube
                  channel.
                </p>

                <div
                  style={{
                    marginTop: "20px",
                    padding: "14px 16px",
                    borderRadius: "14px",
                    border:
                      "1px solid rgba(15,23,42,0.1)",
                    background: "var(--surface-raised)",
                  }}
                >
                  <span
                    style={{
                      display: "block",
                      fontSize: "10px",
                      fontWeight: 900,
                      letterSpacing: "0.13em",
                      opacity: 0.58,
                    }}
                  >
                    YOUTUBE VIDEO ID
                  </span>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      flexWrap: "wrap",
                      marginTop: "7px",
                    }}
                  >
                    <code
                      style={{
                        fontSize: "14px",
                        fontWeight: 800,
                      }}
                    >
                      {completedPublishedVideoId}
                    </code>

                    <button
                      type="button"
                      className="secondaryButton"
                      onClick={() =>
                        void navigator.clipboard.writeText(
                          completedPublishedVideoId
                        )
                      }
                    >
                      Copy ID
                    </button>
                  </div>
                </div>

                <div
                  className="draftActions"
                  style={{ marginTop: "16px" }}
                >
                  <a
                    className="primaryButton"
                    href={completedYoutubeUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Watch on YouTube ↗
                  </a>
                </div>
              </div>
            </div>
          </section>

          <section
            style={{
              padding: "24px",
              borderRadius: "22px",
              border: learningMemorySaved
                ? "1px solid rgba(16,185,129,0.28)"
                : "1px solid rgba(59,130,246,0.24)",
              background: learningMemorySaved
                ? "linear-gradient(135deg, rgba(16,185,129,0.12), transparent)"
                : "linear-gradient(135deg, rgba(59,130,246,0.09), rgba(124,58,237,0.045))",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "15px",
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: "44px",
                  height: "44px",
                  flexShrink: 0,
                  display: "grid",
                  placeItems: "center",
                  borderRadius: "14px",
                  color: learningMemorySaved
                    ? "#047857"
                    : "#2563eb",
                  background: learningMemorySaved
                    ? "rgba(34,197,94,0.13)"
                    : "rgba(59,130,246,0.12)",
                  fontSize: "19px",
                  fontWeight: 900,
                }}
              >
                {learningMemorySaved ? "✓" : "↗"}
              </div>

              <div style={{ minWidth: 0, flex: 1 }}>
                <span className="cardEyebrow">
                  LEARNING MEMORY
                </span>

                <h2
                  style={{
                    marginTop: "8px",
                    marginBottom: 0,
                    fontSize: "21px",
                  }}
                >
                  {learningMemorySaved
                    ? "Your video is saved in Learning Memory"
                    : "Add this video to Learning Memory"}
                </h2>

                <p
                  style={{
                    marginTop: "7px",
                    marginBottom: 0,
                    opacity: 0.72,
                    lineHeight: 1.6,
                  }}
                >
                  {learningMemorySaved
                    ? "Brahma will track its performance and use real results to improve future content decisions."
                    : "Save this published video so Brahma can track its real performance and learn from the results."}
                </p>

                {learningMemoryError && (
                  <p
                    className="errorText"
                    style={{
                      marginTop: "10px",
                      marginBottom: 0,
                    }}
                  >
                    {friendlyError(learningMemoryError)}
                  </p>
                )}

                <div
                  className="draftActions"
                  style={{ marginTop: "16px" }}
                >
                  {!learningMemorySaved ? (
                    <button
                      type="button"
                      className="primaryButton"
                      disabled={learningMemorySaving}
                      onClick={() =>
                        void addPublishedVideoToLearningMemory()
                      }
                    >
                      {learningMemorySaving
                        ? "Saving..."
                        : "Add to Learning Memory"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="primaryButton"
                      onClick={() => {
                        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional full navigation so stale in-memory/session state is cleared
                        window.location.href =
                          "/?platform=youtube&tab=growth&view=learning#learning-memory";
                      }}
                    >
                      Open Learning Memory →
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        </section>
      </main>
    );
  }


  async function downloadSourcePackage() {
    if (!project || sourcePackageLoading) return;

    setSourcePackageLoading(true);
    setSourcePackageError("");
    setSourcePackageNotice("");

    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Please sign in again before exporting this project.");
      }

      const deviceMedia = await listProjectMedia(user.id, project.id);
      const remoteAssets: import("@/lib/device-storage/source-package").SourcePackageAsset[] = [];
      const maxSingleBytes = MAX_SOURCE_ASSET_BYTES;
      const maxTotalBytes = MAX_SOURCE_TOTAL_BYTES;
      let plannedBytes = 0;

      // Account for device assets before downloading remote assets, matching ZIP inclusion order.
      for (const record of deviceMedia) {
        if (!(record.blob instanceof Blob)) continue;
        if (record.blob.size > maxSingleBytes) continue;
        if (plannedBytes + record.blob.size > maxTotalBytes) continue;
        plannedBytes += record.blob.size;
      }

      async function collectAsset(archivePath: string, url: string | null) {
        if (!url) {
          remoteAssets.push({
            path: archivePath,
            status: "unavailable",
            reason: "No media job is available for this asset.",
          });
          return;
        }

        try {
          const response = await fetch(url, {
            credentials: "same-origin",
            cache: "no-store",
          });

          if (!response.ok) {
            remoteAssets.push({
              path: archivePath,
              status: response.status === 404 || response.status === 410
                ? "expired"
                : "unavailable",
              reason: `Media endpoint returned HTTP ${response.status}.`,
            });
            return;
          }

          const contentLength = Number(response.headers.get("content-length") || 0);

          if (
            contentLength > maxSingleBytes ||
            (contentLength > 0 && plannedBytes + contentLength > maxTotalBytes)
          ) {
            await response.body?.cancel();
            remoteAssets.push({
              path: archivePath,
              status: "error",
              reason: contentLength > maxSingleBytes
                ? "Asset exceeds the 100 MiB per-file export limit."
                : "Asset would exceed the 150 MiB remote asset limit.",
            });
            return;
          }

          const contentType = (response.headers.get("content-type") || "")
            .split(";")[0]
            .trim()
            .toLowerCase();

          let outputPath = archivePath;
          if (archivePath === "media/thumbnail") {
            const extensionByType: Record<string, string> = {
              "image/jpeg": ".jpg",
              "image/png": ".png",
              "image/webp": ".webp",
              "image/avif": ".avif",
            };
            outputPath += extensionByType[contentType] || ".img";
          }

          if (!response.body) {
            remoteAssets.push({
              path: outputPath,
              status: "error",
              reason: "The server response did not contain a readable media stream.",
            });
            return;
          }

          const reader = response.body.getReader();
          const chunks: Uint8Array[] = [];
          let receivedBytes = 0;
          let exceededLimit = false;

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!value) continue;

              receivedBytes += value.byteLength;

              if (
                receivedBytes > maxSingleBytes ||
                plannedBytes + receivedBytes > maxTotalBytes
              ) {
                exceededLimit = true;
                await reader.cancel();
                break;
              }

              chunks.push(value);
            }
          } finally {
            reader.releaseLock();
          }

          if (exceededLimit) {
            remoteAssets.push({
              path: outputPath,
              status: "error",
              reason: receivedBytes > maxSingleBytes
                ? "Asset exceeded the 100 MiB per-file export limit while streaming."
                : "Asset exceeded the 150 MiB remote asset limit while streaming.",
            });
            return;
          }

          const blob = new Blob(chunks as BlobPart[], {
            type: contentType || "application/octet-stream",
          });

          plannedBytes += blob.size;
          remoteAssets.push({ path: outputPath, blob });
        } catch {
          remoteAssets.push({
            path: archivePath,
            status: "error",
            reason: "Could not fetch this asset; the connection may have failed.",
          });
        }
      }

      const renderJobId = project.render_result?.jobId;
      const visualJobId = project.voiceover_result?.jobId || renderJobId;

      await collectAsset(
        "media/final-video.mp4",
        renderJobId
          ? `/api/youtube/ai-studio/video-file?jobId=${encodeURIComponent(renderJobId)}`
          : null,
      );

      await collectAsset(
        "media/thumbnail",
        renderJobId
          ? `/api/youtube/ai-studio/thumbnail?jobId=${encodeURIComponent(renderJobId)}&download=1`
          : null,
      );

      for (const scene of project.scene_plan?.scenes ?? []) {
        const sceneNumber = scene.sceneNumber;
        const padded = String(sceneNumber).padStart(3, "0");

        await collectAsset(
          `media/scene-visuals/scene-${padded}.mp4`,
          visualJobId
            ? `/api/youtube/ai-studio/scene-visual?jobId=${encodeURIComponent(visualJobId)}&sceneNumber=${encodeURIComponent(String(sceneNumber))}`
            : null,
        );
      }

      const zip = await buildProjectSourceZip({
        project,
        deviceMedia,
        remoteAssets,
      });

      const objectUrl = URL.createObjectURL(zip);
      const safeProjectId = project.id.replace(/[^a-zA-Z0-9_-]/g, "_");

      if (sourcePackageUrlRef.current) {
        URL.revokeObjectURL(sourcePackageUrlRef.current);
      }
      sourcePackageUrlRef.current = objectUrl;

      setSourcePackageFileName(`brahma-source-${safeProjectId}.zip`);
      setSourcePackageUrl(objectUrl);

      const unavailableCount = remoteAssets.filter((asset) => !asset.blob).length;
      setSourcePackageNotice(
        unavailableCount
          ? `ZIP is ready. ${unavailableCount} server asset(s) were unavailable or skipped; see export-manifest.json inside the ZIP.`
          : "ZIP is ready. Tap the download link below.",
      );
    } catch (error) {
      setSourcePackageError(
        error instanceof Error ? error.message : "Could not create the source package.",
      );
    } finally {
      setSourcePackageLoading(false);
    }
  }

  return (
    <main
      className="aiStudioPage"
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
          window.sessionStorage.removeItem(
            "brahma-last-project-editor"
          );
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional full navigation so stale in-memory/session state is cleared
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
          {friendlyError(error)}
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
                  : project.source_type === "reference"
                    ? "REFERENCE"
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

          {Boolean(
            project.published_video_id ||
            videoRenderResult?.publishedVideoId
          ) && (
            <div
              style={{
                marginBottom: "18px",
                padding: "18px 20px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "16px",
                flexWrap: "wrap",
                borderRadius: "18px",
                border:
                  "1px solid rgba(16,185,129,0.34)",
                background:
                  "linear-gradient(135deg, rgba(16,185,129,0.14), rgba(5,150,105,0.055))",
                boxShadow:
                  "0 14px 36px rgba(5,150,105,0.1)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "14px",
                }}
              >
                <div
                  style={{
                    width: "44px",
                    height: "44px",
                    flex: "0 0 44px",
                    display: "grid",
                    placeItems: "center",
                    borderRadius: "999px",
                    color: "#ffffff",
                    background:
                      "linear-gradient(135deg, #10b981, #059669)",
                    boxShadow:
                      "0 8px 20px rgba(5,150,105,0.28)",
                    fontSize: "21px",
                    fontWeight: 900,
                  }}
                >
                  ✓
                </div>

                <div>
                  <span
                    style={{
                      display: "block",
                      color: "#047857",
                      fontSize: "12px",
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                    }}
                  >
                    PUBLISHED TO YOUTUBE
                  </span>

                  <strong
                    style={{
                      display: "block",
                      marginTop: "3px",
                      fontSize: "17px",
                    }}
                  >
                    All production steps complete
                  </strong>

                  <span
                    style={{
                      display: "block",
                      marginTop: "3px",
                      fontSize: "13px",
                      opacity: 0.68,
                    }}
                  >
                    This video has been successfully posted to
                    the connected YouTube channel.
                  </span>
                </div>
              </div>

              <a
                className="secondaryButton"
                href={
                  videoRenderResult?.youtubeUrl ||
                  "https://youtu.be/" +
                    (
                      project.published_video_id ||
                      videoRenderResult?.publishedVideoId ||
                      ""
                    )
                }
                target="_blank"
                rel="noreferrer"
                style={{
                  border:
                    "1px solid rgba(16,185,129,0.32)",
                  color: "#047857",
                  fontWeight: 700,
                  background:
                    "var(--surface-raised)",
                }}
              >
                View on YouTube ↗
              </a>
            </div>
          )}

          <div className="commentBox">
            <span className="cardEyebrow">
              PRODUCTION PROGRESS
            </span>

            <h3 style={{ marginTop: "8px" }}>
              Your production workflow
            </h3>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit, minmax(96px, 1fr))",
                gap: "10px",
                marginTop: "16px",
              }}
            >
              {[
                {
                  label:
                    project.source_type === "manual"
                      ? "Project"
                      : "Concept",
                  done: true,
                  current: false,
                },
                {
                  label: "Script",
                  done: Boolean(script),
                  current: !script,
                },
                {
                  label: "Scenes",
                  done: Boolean(scenePlan),
                  current:
                    Boolean(script) &&
                    !scenePlan,
                },
                {
                  label: "Voice",
                  done: Boolean(voiceoverResult),
                  current:
                    Boolean(scenePlan) &&
                    !voiceoverResult,
                },
                {
                  label: "Visuals",
                  done: Boolean(
                    videoRenderResult ||
                    (voiceoverResult &&
                      visualsResolveResult &&
                      visualsResolveResult.failedCount === 0)
                  ),
                  current:
                    Boolean(voiceoverResult) &&
                    !videoRenderResult &&
                    !visualsResolveResult,
                },
                {
                  label: "Music",
                  done: Boolean(
                    bgmResult ||
                    videoRenderResult
                  ),
                  current:
                    Boolean(
                      voiceoverResult &&
                      visualsResolveResult &&
                      visualsResolveResult.failedCount === 0
                    ) &&
                    !bgmResult &&
                    !videoRenderResult,
                },
                {
                  label: "Render",
                  done: Boolean(videoRenderResult),
                  current:
                    Boolean(bgmResult) &&
                    !videoRenderResult,
                },
                {
                  label: "Thumbnail",
                  done: thumbnailReady,
                  current:
                    Boolean(videoRenderResult) &&
                    !thumbnailReady,
                },
                {
                  label: "Publish",
                  done: Boolean(
                    project.published_video_id ||
                    videoRenderResult?.publishedVideoId
                  ),
                  current:
                    Boolean(videoRenderResult) &&
                    thumbnailReady &&
                    !project.published_video_id &&
                    !videoRenderResult?.publishedVideoId,
                },
              ].map((step, index) => (
                <div
                  key={step.label}
                  style={{
                    minHeight: "auto",
                    padding: "12px",
                    borderRadius: "14px",
                    border: step.done
                      ? "1px solid rgba(16,185,129,0.34)"
                      : step.current
                        ? "1px solid rgba(37,99,235,0.38)"
                        : "1px solid rgba(148,163,184,0.2)",
                    background: step.done
                      ? "rgba(16,185,129,0.08)"
                      : step.current
                        ? "rgba(37,99,235,0.08)"
                        : "rgba(148,163,184,0.045)",
                  }}
                >
                  <div
                    style={{
                      width: "26px",
                      height: "26px",
                      display: "grid",
                      placeItems: "center",
                      borderRadius: "999px",
                      marginBottom: "9px",
                      color: step.done
                        ? "#047857"
                        : step.current
                          ? "#1d4ed8"
                          : "rgba(100,116,139,0.8)",
                      background: step.done
                        ? "rgba(16,185,129,0.15)"
                        : step.current
                          ? "rgba(37,99,235,0.14)"
                          : "rgba(148,163,184,0.12)",
                      fontWeight: 800,
                      fontSize: "12px",
                    }}
                  >
                    {step.done ? "✓" : index + 1}
                  </div>

                  <strong
                    style={{
                      display: "block",
                      fontSize: "13px",
                    }}
                  >
                    {step.label}
                  </strong>

                  <span
                    style={{
                      display: "block",
                      marginTop: "3px",
                      fontSize: "11px",
                      opacity: 0.66,
                    }}
                  >
                    {step.done
                      ? step.label === "Publish"
                        ? "Posted"
                        : "Complete"
                      : step.current
                        ? "Current step"
                        : "Pending"}
                  </span>
                </div>
              ))}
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
                  order: 1,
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
                  order: 3,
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
                  order: 2,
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
                  {videoRenderResult
                    ? "Rendered ✓"
                    : visualsResolveResult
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
                  {videoRenderResult
                    ? `${videoRenderResult.sceneCount} scenes included in final video`
                    : visualsResolveResult
                      ? `${visualsResolveResult.resolvedCount} / ${visualsResolveResult.sceneCount} scenes resolved`
                      : "Resolve scene visuals before rendering"}
                </div>
              </div>

              <div
                className="emptyState"
                style={{
                  textAlign: "left",
                  order: 5,
                  padding: "14px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    opacity: 0.6,
                    marginBottom: "6px",
                  }}
                >
                  THUMBNAIL
                </div>

                <strong>
                  {thumbnailReady ? "Ready ✓" : "Not generated"}
                </strong>

                <div
                  style={{
                    marginTop: "5px",
                    fontSize: "12px",
                    opacity: 0.65,
                  }}
                >
                  {thumbnailReady
                    ? "Ready for YouTube publishing"
                    : "Generate or upload after rendering"}
                </div>

                {thumbnailReady &&
                  project.media_available &&
                  project.media_expires_at && (
                    <div
                      style={{
                        marginTop: "10px",
                        fontSize: "12px",
                        fontWeight: 600,
                        opacity: 0.85,
                      }}
                    >
                      {formatMediaRemaining(
                        project.media_expires_at,
                        mediaClockNow
                      ) === "Expired"
                        ? "Thumbnail expired · cleanup pending"
                        : `Available for ${formatMediaRemaining(
                            project.media_expires_at,
                            mediaClockNow
                          )}`}
                    </div>
                  )}

                {!project.media_available &&
                  thumbnailReady && (
                    <div
                      style={{
                        marginTop: "10px",
                        fontSize: "12px",
                        fontWeight: 600,
                        opacity: 0.75,
                      }}
                    >
                      Thumbnail media expired · regenerate to continue
                    </div>
                  )}
              </div>

              <div
                className="emptyState"
                style={{
                  textAlign: "left",
                  order: 4,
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

            <div
              style={{
                marginTop: "15px",
                padding: "16px",
                borderRadius: "15px",
                border:
                  "1px solid rgba(37,99,235,0.18)",
                background:
                  "linear-gradient(135deg, rgba(239,246,255,0.94), rgba(245,243,255,0.82))",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent:
                    "space-between",
                  gap: "14px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <span
                    style={{
                      display: "block",
                      color: "#2563eb",
                      fontSize: "10px",
                      fontWeight: 900,
                      letterSpacing:
                        "0.12em",
                    }}
                  >
                    SCRIPT GENERATION ESTIMATE
                  </span>

                  <strong
                    style={{
                      display: "block",
                      marginTop: "5px",
                      color: "var(--text)",
                      fontSize: "21px",
                    }}
                  >
                    Ready in about{" "}
                    {
                      productionEstimate.scriptLabel
                    }
                  </strong>

                  <span
                    style={{
                      display: "block",
                      marginTop: "4px",
                      color: "#4f46e5",
                      fontSize: "12px",
                      fontWeight: 850,
                    }}
                  >
                    First production step
                  </span>
                </div>

                <div
                  style={{
                    padding: "8px 11px",
                    borderRadius: "10px",
                    border:
                      "1px solid rgba(37,99,235,0.18)",
                    color: "#2563eb",
                    background:
                      "var(--surface-raised)",
                    fontSize: "12px",
                    fontWeight: 850,
                  }}
                >
                  {targetVideoMinutes ===
                  0.5
                    ? "30 sec"
                    : `${targetVideoMinutes} min`}{" "}
                  video
                </div>
              </div>

              <p
                style={{
                  margin:
                    "11px 0 0",
                  color: "#475569",
                  fontSize: "13px",
                  lineHeight: 1.55,
                }}
              >
                Brahma generates the full script first.
                Voice, visuals and final rendering happen
                later as separate approved steps, so you
                are not waiting for the entire production
                at once.
              </p>

              <details
                style={{
                  marginTop: "13px",
                  borderRadius: "11px",
                  border:
                    "1px solid rgba(148,163,184,0.16)",
                  background:
                    "var(--surface-raised)",
                }}
              >
                <summary
                  style={{
                    padding: "11px 12px",
                    color: "var(--text-soft)",
                    fontSize: "12px",
                    fontWeight: 850,
                    cursor: "pointer",
                    listStylePosition:
                      "inside",
                  }}
                >
                  View complete production estimate
                </summary>

                <div
                  style={{
                    padding:
                      "2px 12px 12px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent:
                        "space-between",
                      gap: "10px",
                      padding:
                        "10px 0 11px",
                      borderBottom:
                        "1px solid rgba(148,163,184,0.14)",
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        color: "#64748b",
                        fontSize: "12px",
                        fontWeight: 800,
                      }}
                    >
                      Typical full workflow
                    </span>

                    <strong
                      style={{
                        color: "var(--text)",
                        fontSize: "14px",
                      }}
                    >
                      {
                        productionEstimate.totalLabel
                      }
                    </strong>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(125px, 1fr))",
                      gap: "8px",
                      marginTop: "11px",
                    }}
                  >
                    {[
                      [
                        "Script",
                        productionEstimate.scriptLabel,
                      ],
                      [
                        "Voice",
                        productionEstimate.voiceLabel,
                      ],
                      [
                        "Visuals",
                        productionEstimate.visualsLabel,
                      ],
                      [
                        "Final render",
                        productionEstimate.renderLabel,
                      ],
                    ].map(
                      ([
                        label,
                        value,
                      ]) => (
                        <div
                          key={label}
                          style={{
                            padding:
                              "9px 10px",
                            borderRadius:
                              "9px",
                            background:
                              "var(--surface)",
                          }}
                        >
                          <span
                            style={{
                              display:
                                "block",
                              color:
                                "#64748b",
                              fontSize:
                                "9px",
                              fontWeight:
                                850,
                              letterSpacing:
                                "0.06em",
                              textTransform:
                                "uppercase",
                            }}
                          >
                            {label}
                          </span>

                          <strong
                            style={{
                              display:
                                "block",
                              marginTop:
                                "3px",
                              color:
                                "var(--text)",
                              fontSize:
                                "12px",
                            }}
                          >
                            {value}
                          </strong>
                        </div>
                      )
                    )}
                  </div>

                  <div
                    style={{
                      marginTop: "10px",
                      color: "#94a3b8",
                      fontSize: "10px",
                      lineHeight: 1.45,
                    }}
                  >
                    Approx.{" "}
                    {
                      productionEstimate.estimatedScenes
                    }{" "}
                    scenes. Provider traffic, retries and
                    rendering hardware can affect timing.
                  </div>
                </div>
              </details>
            </div>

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
              {friendlyError(scriptError)}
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
                style={{
                  marginTop: "14px",
                  padding: "13px 15px",
                  borderRadius: "14px",
                  border: scenePlan
                    ? "1px solid rgba(16,185,129,0.22)"
                    : "1px solid rgba(37,99,235,0.18)",
                  background: scenePlan
                    ? "rgba(16,185,129,0.055)"
                    : "rgba(37,99,235,0.055)",
                }}
              >
                <span className="cardEyebrow">
                  {scenePlan
                    ? "VIDEO PLAN COMPLETED ✓"
                    : scenePlanLoading
                      ? "VIDEO PLAN IN PROGRESS"
                      : "SCENE PLAN ESTIMATE"}
                </span>

                <strong
                  style={{
                    display: "block",
                    marginTop: "6px",
                    fontSize: "15px",
                  }}
                >
                  {scenePlan
                    ? `${scenePlan.scenes.length} scenes ready`
                    : scenePlanLoading
                      ? "Building timed scenes..."
                      : `Usually ready in about ${
                          targetVideoMinutes <= 5
                            ? "under 1 min"
                            : targetVideoMinutes <= 15
                              ? "1–2 min"
                              : "2–4 min"
                        }`}
                </strong>

                {!scenePlan && (
                  <span
                    style={{
                      display: "block",
                      marginTop: "4px",
                      fontSize: "12px",
                      opacity: 0.68,
                    }}
                  >
                    Brahma will organize the script into approximately{" "}
                    {productionEstimate.estimatedScenes} production scenes.
                  </span>
                )}
              </div>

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
                  {friendlyError(scenePlanError)}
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

                    {!videoRenderResult && (
                      <div
                        className="emptyState"
                        style={{ marginTop: "14px" }}
                      >
                        Visual previews will be available after
                        rendering the full video.
                      </div>
                    )}

                    {videoRenderResult &&
                      voiceoverResult?.jobId && (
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
                  {friendlyError(visualOverrideError)}
                </div>
              )}
            </div>
          )}

          {scenePlan && (
            <div
              id="voice-studio"
              className="commentBox"
              style={{
                marginTop: "22px",
                scrollMarginTop: "24px",
              }}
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
                  marginTop: "14px",
                  padding: "13px 15px",
                  borderRadius: "14px",
                  border: voiceoverResult
                    ? "1px solid rgba(16,185,129,0.22)"
                    : "1px solid rgba(37,99,235,0.18)",
                  background: voiceoverResult
                    ? "rgba(16,185,129,0.055)"
                    : "rgba(37,99,235,0.055)",
                }}
              >
                <span className="cardEyebrow">
                  {voiceoverResult
                    ? "VOICE COMPLETED ✓"
                    : voiceoverGenerating ||
                        customVoiceUploading
                      ? "VOICE IN PROGRESS"
                      : "VOICE GENERATION ESTIMATE"}
                </span>

                <strong
                  style={{
                    display: "block",
                    marginTop: "6px",
                    fontSize: "15px",
                  }}
                >
                  {voiceoverResult
                    ? "Narration is ready"
                    : voiceoverGenerating
                      ? "Generating narration..."
                      : customVoiceUploading
                        ? "Preparing your narration..."
                        : `Ready in about ${productionEstimate.voiceLabel}`}
                </strong>

                {!voiceoverResult && (
                  <span
                    style={{
                      display: "block",
                      marginTop: "4px",
                      fontSize: "12px",
                      opacity: 0.68,
                    }}
                  >
                    You can continue with visuals after this step finishes.
                  </span>
                )}
              </div>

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

                      const voiceDefaults: Record<
                        string,
                        { rate: number; pitch: number }
                      > = {
                        "en-US-AndrewNeural": { rate: -5, pitch: -3 },
                        "en-US-ChristopherNeural": { rate: -5, pitch: -2 },
                        "en-US-BrianNeural": { rate: 0, pitch: 0 },
                        "en-US-GuyNeural": { rate: 5, pitch: 2 },
                        "en-US-EmmaNeural": { rate: -5, pitch: 1 },
                        "en-US-AriaNeural": { rate: 0, pitch: 2 },
                        "en-GB-RyanNeural": { rate: -5, pitch: -2 },
                        "en-GB-SoniaNeural": { rate: -5, pitch: 1 },
                        "en-IN-PrabhatNeural": { rate: 0, pitch: 0 },
                        "en-IN-NeerjaNeural": { rate: -5, pitch: 1 },
                        "en-IN-NeerjaExpressiveNeural": { rate: 0, pitch: 3 },
                        "hi-IN-MadhurNeural": { rate: -5, pitch: -1 },
                        "hi-IN-SwaraNeural": { rate: -5, pitch: 1 },
                        "en-US-AnaNeural": { rate: 5, pitch: 4 },
                      };

                      const defaults = voiceDefaults[nextVoice];
                      if (defaults) {
                        setVoiceRate(defaults.rate);
                        setVoicePitch(defaults.pitch);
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
                    disabled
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
                    disabled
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
                style={{
                  marginTop: "16px",
                  marginBottom: "12px",
                  padding: "13px 15px",
                  borderRadius: "14px",
                  border:
                    "1px solid rgba(37,99,235,0.18)",
                  background:
                    "rgba(37,99,235,0.055)",
                }}
              >
                <span className="cardEyebrow">
                  {videoRendering
                    ? "FINAL RENDER IN PROGRESS"
                    : "FINAL RENDER ESTIMATE"}
                </span>

                <strong
                  style={{
                    display: "block",
                    marginTop: "6px",
                    fontSize: "15px",
                  }}
                >
                  {videoRendering
                    ? "Building your final video..."
                    : `Ready in about ${productionEstimate.renderLabel}`}
                </strong>

                <span
                  style={{
                    display: "block",
                    marginTop: "4px",
                    fontSize: "12px",
                    opacity: 0.68,
                  }}
                >
                  Voice, visuals and music are already safe while this runs.
                </span>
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
                  {friendlyError(voicePreviewError)}
                </div>
              )}

              {voiceoverStatus && (
                <div
                  className="emptyState"
                  style={{ marginTop: "14px" }}
                >
                  {voiceoverStatus}
                </div>
              )}

              {voiceoverError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {friendlyError(voiceoverError)}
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
                Visuals & background music
              </h3>

              <p>
                Review the visuals and soundtrack included in your final video.
              </p>

              <div
                style={{
                  marginTop: "14px",
                  padding: "13px 15px",
                  borderRadius: "14px",
                  border:
                    visualsResolveResult?.failedCount === 0 ||
                    videoRenderResult
                      ? "1px solid rgba(16,185,129,0.22)"
                      : "1px solid rgba(37,99,235,0.18)",
                  background:
                    visualsResolveResult?.failedCount === 0 ||
                    videoRenderResult
                      ? "rgba(16,185,129,0.055)"
                      : "rgba(37,99,235,0.055)",
                }}
              >
                <span className="cardEyebrow">
                  {visualsResolveResult?.failedCount === 0 ||
                  videoRenderResult
                    ? "VISUALS COMPLETED ✓"
                    : visualsResolving
                      ? "VISUALS IN PROGRESS"
                      : "VISUAL GENERATION ESTIMATE"}
                </span>

                <strong
                  style={{
                    display: "block",
                    marginTop: "6px",
                    fontSize: "15px",
                  }}
                >
                  {visualsResolveResult?.failedCount === 0 ||
                  videoRenderResult
                    ? `${voiceoverResult.sceneCount} scenes ready`
                    : visualsResolving
                      ? "Preparing scene visuals..."
                      : `Ready in about ${productionEstimate.visualsLabel}`}
                </strong>

                {!visualsResolveResult &&
                  !videoRenderResult &&
                  !visualsResolving && (
                    <span
                      style={{
                        display: "block",
                        marginTop: "4px",
                        fontSize: "12px",
                        opacity: 0.68,
                      }}
                    >
                      Time varies with scene count and footage availability.
                    </span>
                  )}
              </div>

              {videoRenderResult && (
                <div
                  style={{
                    display: "grid",
                    gap: "12px",
                    marginTop: "16px",
                  }}
                >
                  <div
                    className="emptyState"
                    style={{
                      minHeight: "auto",
                      textAlign: "left",
                      padding: "14px 16px",
                      border:
                        "1px solid rgba(16,185,129,0.24)",
                      background:
                        "rgba(16,185,129,0.055)",
                    }}
                  >
                    <strong>
                      VISUALS READY ✓
                    </strong>

                    <div style={{ marginTop: "6px" }}>
                      {voiceoverResult.sceneCount} scenes
                      included in final video
                    </div>

                    {!videoRenderResult.publishedVideoId &&
                      !project.published_video_id && (
                        <button
                          type="button"
                          className="secondaryButton"
                          disabled={
                            visualsResolving ||
                            videoRendering
                          }
                          onClick={() =>
                            resolveVisuals(true)
                          }
                          style={{
                            marginTop: "12px",
                          }}
                        >
                          {visualsResolving
                            ? "Regenerating All Visuals..."
                            : "Regenerate All Visuals ↻"}
                        </button>
                      )}
                  </div>

                  <div
                    className="emptyState"
                    style={{
                      minHeight: "auto",
                      textAlign: "left",
                      padding: "14px 16px",
                      border:
                        "1px solid rgba(16,185,129,0.24)",
                      background:
                        "rgba(16,185,129,0.055)",
                    }}
                  >
                    <strong>
                      {bgmResult?.bgm.enabled === false
                        ? "NO BACKGROUND MUSIC ✓"
                        : bgmResult?.bgm.provider ===
                            "creator-upload"
                          ? "YOUR MUSIC READY ✓"
                          : "AI MUSIC READY ✓"}
                    </strong>

                    <div style={{ marginTop: "6px" }}>
                      {bgmResult?.bgm.enabled === false
                        ? "Final video uses narration without background music."
                        : bgmResult?.bgm.provider ===
                            "creator-upload"
                          ? (customMusicFileName || "Creator audio") +
                            " · " +
                            bgmResult.bgm.durationSeconds +
                            "s"
                          : bgmResult
                            ? bgmResult.bgm.durationSeconds +
                              "s · " +
                              bgmResult.bgm.model
                            : "Soundtrack included in final video"}
                    </div>

                    <button
                      type="button"
                      className="secondaryButton"
                      disabled={
                        bgmGenerating ||
                        customMusicUploading ||
                        videoRendering
                      }
                      onClick={() =>
                        setMusicChoicesOpen(
                          (current) => !current
                        )
                      }
                      style={{ marginTop: "12px" }}
                    >
                      {musicChoicesOpen
                        ? "Close Music Options ↑"
                        : "Change Music ♪"}
                    </button>
                  </div>
                </div>
              )}

              {!videoRenderResult &&
                (
                  !visualsResolveResult ||
                  visualsResolveResult.failedCount > 0
                ) && (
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
                    onClick={() =>
                      resolveVisuals(false)
                    }
                  >
                    {visualsResolving
                      ? "Resolving visuals..."
                      : visualsResolveResult?.failedCount
                        ? `Retry ${visualsResolveResult.failedCount} Missing Visuals ↻`
                        : "Resolve Visuals 🎞️"}
                  </button>

                  {visualsResolveResult &&
                    visualsResolveResult.failedCount === 0 && (
                      <button
                        type="button"
                        className="secondaryButton"
                        disabled={
                          visualsResolving ||
                          videoRendering
                        }
                        onClick={() =>
                          resolveVisuals(true)
                        }
                      >
                        Regenerate All Visuals ↻
                      </button>
                    )}
                </div>
              )}

              {visualsResolveError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {friendlyError(visualsResolveError)}
                </div>
              )}

              {!videoRenderResult && visualsResolveResult && (
                <div
                  className="emptyState"
                  style={{
                    marginTop: "14px",
                    marginBottom: "14px",
                    minHeight: "auto",
                    textAlign: "left",
                    padding: "16px",
                    border:
                      visualsResolveResult.failedCount === 0
                        ? "1px solid rgba(16,185,129,0.24)"
                        : "1px solid rgba(245,158,11,0.3)",
                    background:
                      visualsResolveResult.failedCount === 0
                        ? "rgba(16,185,129,0.055)"
                        : "rgba(245,158,11,0.06)",
                  }}
                >
                  <strong>
                    {visualsResolveResult.failedCount === 0
                      ? "VISUALS READY ✓"
                      : "VISUALS NEED ATTENTION"}
                  </strong>

                  <div style={{ marginTop: "6px" }}>
                    {visualsResolveResult.resolvedCount} /{" "}
                    {visualsResolveResult.sceneCount} scenes resolved
                  </div>

                  {visualsResolveResult.failedCount > 0 && (
                    <>
                      <p
                        style={{
                          margin: "8px 0 0",
                          opacity: 0.72,
                          lineHeight: 1.5,
                        }}
                      >
                        {visualsResolveResult.failedCount} scenes are
                        missing because the footage provider was
                        temporarily unavailable. Existing visuals will
                        remain safe when you retry.
                      </p>

                      <div
                        style={{
                          marginTop: "8px",
                          fontSize: "12px",
                          opacity: 0.62,
                        }}
                      >
                        Missing scenes:{" "}
                        {visualsResolveResult.failures
                          .map((failure) => failure.sceneNumber)
                          .join(", ")}
                      </div>
                    </>
                  )}
                </div>
              )}

              {(
                  (
                    visualsResolveResult &&
                    visualsResolveResult.failedCount === 0
                  ) ||
                  Boolean(videoRenderResult)
                ) &&
                (
                  !bgmResult ||
                  musicChoicesOpen
                ) && (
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

                    <div
                      style={{
                        marginTop: "12px",
                        padding: "11px 13px",
                        borderRadius: "12px",
                        border: bgmResult
                          ? "1px solid rgba(16,185,129,0.22)"
                          : "1px solid rgba(124,58,237,0.18)",
                        background: bgmResult
                          ? "rgba(16,185,129,0.055)"
                          : "rgba(124,58,237,0.045)",
                      }}
                    >
                      <strong
                        style={{
                          display: "block",
                          fontSize: "13px",
                        }}
                      >
                        {bgmResult
                          ? "Music ready ✓"
                          : bgmGenerating ||
                              customMusicUploading
                            ? "Preparing music..."
                            : "Usually ready in about 1–2 min"}
                      </strong>
                    </div>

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
                          setBgmError("");
                        }}
                      >
                        Generate New AI Music ✦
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
                          setBgmError("");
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

                    {musicMode === "ai" && (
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
                            ? "Generating Fresh AI Music..."
                            : bgmResult
                              ? "Regenerate AI Music ↻"
                              : "Generate AI Music 🎵"}
                        </button>

                        <span
                          style={{
                            fontSize: "12px",
                            opacity: 0.65,
                            alignSelf: "center",
                          }}
                        >
                          AI music requires ElevenLabs (free) connected
                          in AI Providers. Videos can still be made
                          without music.
                        </span>

                        {bgmResult && (
                          <span
                            style={{
                              fontSize: "12px",
                              opacity: 0.65,
                              alignSelf: "center",
                            }}
                          >
                            A new soundtrack will replace the
                            current one.
                          </span>
                        )}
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
                  {friendlyError(bgmError)}
                </div>
              )}

              {!videoRenderResult && bgmResult && (
                <div
                  className="emptyState"
                  style={{
                    marginTop: "14px",
                    marginBottom: "12px",
                    minHeight: "auto",
                    textAlign: "left",
                    padding: "14px 16px",
                    border:
                      "1px solid rgba(16,185,129,0.24)",
                    background:
                      "rgba(16,185,129,0.055)",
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

              {videoRendering && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    marginTop: "14px",
                    padding: "14px 16px",
                    border: "1px solid rgba(59,130,246,0.24)",
                    borderRadius: "12px",
                    background: "rgba(59,130,246,0.06)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: "12px",
                      marginBottom: "8px",
                      fontSize: "13px",
                    }}
                  >
                    <strong>{friendlyRenderStage(videoRenderStage)}</strong>
                    <strong>{videoRenderProgress === null ? "Working…" : `${videoRenderProgress}%`}</strong>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Video generation progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={videoRenderProgress ?? undefined}
                    style={{
                      height: "7px",
                      overflow: "hidden",
                      borderRadius: "999px",
                      background: "rgba(127,127,127,0.2)",
                    }}
                  >
                    <div
                      style={{
                        width: videoRenderProgress === null ? "35%" : `${videoRenderProgress}%`,
                        height: "100%",
                        borderRadius: "999px",
                        background: "#3b82f6",
                        transition: "width 300ms ease",
                      }}
                    />
                  </div>
                  <p style={{ margin: "8px 0 0", fontSize: "12px", opacity: 0.7 }}>
                    {videoRenderProgress === null
                      ? "Brahma is making your video now. This step does not report a percentage, so no number is shown."
                      : "You can leave this page. Brahma keeps making your video, and the progress will be here when you come back."}
                  </p>
                  <ol style={{ display: "flex", gap: "14px", flexWrap: "wrap", margin: "10px 0 0", padding: 0, listStyle: "none", fontSize: "12px" }} aria-label="Video progress steps">
                    {["Waiting in line", "Making your video", "Done"].map((step, index) => {
                      const current = friendlyRenderStage(videoRenderStage);
                      const activeIndex = current === "Done" ? 2 : current === "Waiting in line" ? 0 : 1;
                      return (
                        <li key={step} aria-current={index === activeIndex ? "step" : undefined} style={{ opacity: index <= activeIndex ? 1 : 0.45, fontWeight: index === activeIndex ? 750 : 500 }}>
                          {index < activeIndex ? "✓ " : `${index + 1}. `}{step}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {videoRenderError && (
                <div
                  className="emptyState errorState"
                  style={{ marginTop: "14px" }}
                >
                  {friendlyError(videoRenderError)}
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
                ref={liveMixVideoRef}
                key={
                  videoRenderResult
                    .renderVersion ??
                  videoRenderResult
                    .renderedAt ??
                  videoRenderResult.jobId
                }
                controls
                preload="metadata"
                onLoadedMetadata={(event) => {
                  event.currentTarget.volume =
                    Math.max(
                      0,
                      Math.min(
                        1,
                        voiceMixPercent / 100
                      )
                    );

                  syncLiveMixMusic(true);
                }}
                onPlay={handleLiveMixPlay}
                onPause={handleLiveMixPause}
                onSeeking={() =>
                  syncLiveMixMusic(true)
                }
                onSeeked={() =>
                  syncLiveMixMusic(true)
                }
                onTimeUpdate={() =>
                  syncLiveMixMusic(false)
                }
                onRateChange={() =>
                  syncLiveMixMusic(true)
                }
                onEnded={handleLiveMixEnded}
                style={{
                  width: "100%",
                  marginTop: "16px",
                  borderRadius: "12px",
                  background: "#000",
                }}
                src={`/api/youtube/ai-studio/video-file?jobId=${encodeURIComponent(
                  videoRenderResult.jobId
                )}&stem=voice&v=${encodeURIComponent(
                  videoRenderResult.renderVersion ??
                    videoRenderResult.renderedAt ??
                    videoRenderResult.jobId
                )}`}
              >
                Your browser does not support video playback.
              </video>

              {bgmResult?.bgm.enabled !== false && (
                <audio
                  ref={liveMixMusicRef}
                  preload="metadata"
                  loop
                  src={`/api/youtube/ai-studio/video-file?jobId=${encodeURIComponent(
                    videoRenderResult.jobId
                  )}&stem=music&v=${encodeURIComponent(
                    videoRenderResult.renderVersion ??
                      videoRenderResult.renderedAt ??
                      videoRenderResult.jobId
                  )}`}
                />
              )}

              {!videoRenderResult.publishedVideoId &&
                !project.published_video_id && (
                  <div
                    style={{
                      marginTop: "18px",
                      padding: "18px",
                      borderRadius: "16px",
                      border:
                        "1px solid rgba(37,99,235,0.2)",
                      background:
                        "linear-gradient(135deg, rgba(37,99,235,0.07), rgba(124,58,237,0.05))",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent:
                          "space-between",
                        alignItems:
                          "flex-start",
                        gap: "14px",
                        flexWrap: "wrap",
                      }}
                    >
                      <div>
                        <span className="cardEyebrow">
                          LIVE AUDIO PREVIEW
                        </span>

                        <h4
                          style={{
                            marginTop: "7px",
                            marginBottom: 0,
                          }}
                        >
                          Balance voice and music
                        </h4>

                        <p
                          style={{
                            marginTop: "6px",
                            marginBottom: 0,
                            opacity: 0.72,
                            lineHeight: 1.5,
                          }}
                        >
                          Play the video and move the
                          sliders. You will hear every
                          change instantly without
                          re-rendering.
                        </p>
                      </div>

                      <span
                        style={{
                          padding: "7px 11px",
                          borderRadius: "999px",
                          color: "#047857",
                          background:
                            "rgba(16,185,129,0.11)",
                          border:
                            "1px solid rgba(16,185,129,0.2)",
                          fontSize: "11px",
                          fontWeight: 800,
                        }}
                      >
                        ● LIVE MIXER
                      </span>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(240px, 1fr))",
                        gap: "14px",
                        marginTop: "16px",
                      }}
                    >
                      <label
                        style={{
                          display: "block",
                          padding: "16px",
                          borderRadius: "14px",
                          background:
                            "var(--surface-raised)",
                          border:
                            "1px solid rgba(37,99,235,0.12)",
                        }}
                      >
                        <span
                          style={{
                            display: "flex",
                            justifyContent:
                              "space-between",
                            gap: "12px",
                            fontWeight: 800,
                          }}
                        >
                          <span>Voice volume</span>
                          <span>
                            {voiceMixPercent}%
                          </span>
                        </span>

                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          value={voiceMixPercent}
                          onChange={(event) => {
                            const nextValue =
                              Number(
                                event.target.value
                              );

                            setVoiceMixPercent(
                              nextValue
                            );

                            if (
                              liveMixVideoRef.current
                            ) {
                              liveMixVideoRef.current.volume =
                                nextValue / 100;
                            }
                          }}
                          style={{
                            width: "100%",
                            marginTop: "14px",
                            accentColor: "#2563eb",
                          }}
                        />

                        <small
                          style={{
                            display: "block",
                            marginTop: "8px",
                            opacity: 0.62,
                          }}
                        >
                          Narration and creator voice
                        </small>
                      </label>

                      <label
                        style={{
                          display: "block",
                          padding: "16px",
                          borderRadius: "14px",
                          background:
                            "var(--surface-raised)",
                          border:
                            "1px solid rgba(124,58,237,0.12)",
                          opacity:
                            bgmResult?.bgm.enabled ===
                            false
                              ? 0.55
                              : 1,
                        }}
                      >
                        <span
                          style={{
                            display: "flex",
                            justifyContent:
                              "space-between",
                            gap: "12px",
                            fontWeight: 800,
                          }}
                        >
                          <span>Music volume</span>
                          <span>
                            {bgmResult?.bgm.enabled ===
                            false
                              ? 0
                              : musicMixPercent}
                            %
                          </span>
                        </span>

                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          disabled={
                            bgmResult?.bgm.enabled ===
                            false
                          }
                          value={
                            bgmResult?.bgm.enabled ===
                            false
                              ? 0
                              : musicMixPercent
                          }
                          onChange={(event) => {
                            const nextValue =
                              Number(
                                event.target.value
                              );

                            setMusicMixPercent(
                              nextValue
                            );

                            if (
                              liveMixMusicRef.current
                            ) {
                              liveMixMusicRef.current.volume =
                                nextValue / 100;
                            }
                          }}
                          style={{
                            width: "100%",
                            marginTop: "14px",
                            accentColor: "#7c3aed",
                          }}
                        />

                        <small
                          style={{
                            display: "block",
                            marginTop: "8px",
                            opacity: 0.62,
                          }}
                        >
                          {bgmResult?.bgm.enabled ===
                          false
                            ? "Background music is disabled"
                            : "Background soundtrack"}
                        </small>
                      </label>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent:
                          "space-between",
                        gap: "14px",
                        flexWrap: "wrap",
                        marginTop: "16px",
                        paddingTop: "16px",
                        borderTop:
                          "1px solid rgba(148,163,184,0.18)",
                      }}
                    >
                      <div
                        style={{
                          fontSize: "12px",
                          opacity: 0.7,
                          lineHeight: 1.5,
                        }}
                      >
                        {liveAudioMixDirty
                          ? "Preview changed · save these levels for the final YouTube file."
                          : "The player is using your saved final audio levels."}
                      </div>

                      <button
                        type="button"
                        className="primaryButton"
                        disabled={
                          videoRendering ||
                          visualsResolveResult
                            ?.failedCount !== 0
                        }
                        onClick={renderVideo}
                        style={{
                          minWidth: "190px",
                          minHeight: "44px",
                          boxShadow:
                            "0 10px 24px rgba(37,99,235,0.2)",
                        }}
                      >
                        {videoRendering
                          ? liveAudioMixDirty
                            ? "Saving final mix..."
                            : "Re-rendering video..."
                          : liveAudioMixDirty
                            ? "Save Final Mix 🎚️"
                            : "Re-render Final Video ↻"}
                      </button>
                    </div>
                  </div>
                )}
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
                  {friendlyError(metadataError)}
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
                  // eslint-disable-next-line @next/next/no-img-element -- dynamic external image URL (YouTube CDN / signed storage / generated media), CSS-sized; next/image optimization is not applicable
                  <img
                    key={thumbnailVersion}
                    src={`/api/youtube/ai-studio/thumbnail?jobId=${encodeURIComponent(
                      videoRenderResult.jobId
                    )}&v=${thumbnailVersion}`}
                    alt="YouTube thumbnail preview"
                    onError={() => setThumbnailReady(false)}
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

                {(
                  !publishTitle.trim() ||
                  !publishDescription.trim()
                ) && (
                  <div
                    className="emptyState"
                    style={{
                      marginTop: "14px",
                      minHeight: "auto",
                      padding: "14px 16px",
                      textAlign: "left",
                      border:
                        "1px solid rgba(245,158,11,0.28)",
                      background:
                        "rgba(245,158,11,0.06)",
                    }}
                  >
                    <strong>
                      Generate title and description first
                    </strong>

                    <div
                      style={{
                        marginTop: "5px",
                        fontSize: "13px",
                        opacity: 0.72,
                      }}
                    >
                      Brahma uses the final metadata to plan a
                      relevant thumbnail headline, visual concept
                      and composition.
                    </div>
                  </div>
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
                  {publishTitle.trim() &&
                    publishDescription.trim() && (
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
                  )}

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
                    <a
                      className="secondaryButton"
                      href={`/api/youtube/ai-studio/thumbnail?jobId=${encodeURIComponent(videoRenderResult.jobId)}&download=1`}
                      download="youtube-thumbnail.jpg"
                    >
                      Download thumbnail
                    </a>
                  )}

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
                    {friendlyError(thumbnailError)}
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
                  {friendlyError(publishError)}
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
            <>
              <div
                className="commentBox"
                style={{
                  position: "relative",
                  overflow: "hidden",
                  marginTop: "18px",
                  padding: "24px",
                  border:
                    "1px solid rgba(34,197,94,0.3)",
                  background:
                    "linear-gradient(135deg, rgba(16,185,129,0.10), transparent 55%)",
                  boxShadow:
                    "0 18px 50px rgba(22,163,74,0.1)",
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    width: "190px",
                    height: "190px",
                    borderRadius: "999px",
                    right: "-72px",
                    top: "-92px",
                    background:
                      "radial-gradient(circle, rgba(34,197,94,0.2), rgba(34,197,94,0))",
                    pointerEvents: "none",
                  }}
                />

                <div
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "16px",
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: "48px",
                      height: "48px",
                      flex: "0 0 48px",
                      display: "grid",
                      placeItems: "center",
                      borderRadius: "15px",
                      color: "#ffffff",
                      background:
                        "linear-gradient(135deg, #22c55e, #15803d)",
                      boxShadow:
                        "0 10px 25px rgba(22,163,74,0.25)",
                      fontSize: "24px",
                      fontWeight: 900,
                    }}
                  >
                    ✓
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "7px",
                        padding: "5px 9px",
                        borderRadius: "999px",
                        color: "#166534",
                        background:
                          "rgba(34,197,94,0.12)",
                        border:
                          "1px solid rgba(34,197,94,0.2)",
                        fontSize: "10px",
                        fontWeight: 900,
                        letterSpacing: "0.1em",
                      }}
                    >
                      <span
                        style={{
                          width: "7px",
                          height: "7px",
                          borderRadius: "999px",
                          background: "#22c55e",
                          boxShadow:
                            "0 0 0 4px rgba(34,197,94,0.12)",
                        }}
                      />
                      PUBLISHED TO YOUTUBE
                    </span>

                    <h3
                      style={{
                        marginTop: "12px",
                        marginBottom: 0,
                        fontSize: "22px",
                        lineHeight: 1.25,
                        color: "#14532d",
                        letterSpacing: "-0.02em",
                      }}
                    >
                      Your video is live on YouTube
                    </h3>

                    <p
                      style={{
                        marginTop: "8px",
                        marginBottom: 0,
                        maxWidth: "650px",
                        color: "rgba(20,83,45,0.76)",
                        lineHeight: 1.6,
                      }}
                    >
                      Publishing is complete. Your final render
                      is now available on the connected YouTube
                      channel.
                    </p>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                        flexWrap: "wrap",
                        marginTop: "18px",
                        padding: "12px 14px",
                        borderRadius: "12px",
                        border:
                          "1px solid rgba(34,197,94,0.2)",
                        background:
                          "var(--surface-raised)",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            color:
                              "rgba(20,83,45,0.58)",
                            fontSize: "10px",
                            fontWeight: 900,
                            letterSpacing: "0.1em",
                          }}
                        >
                          YOUTUBE VIDEO ID
                        </div>

                        <code
                          style={{
                            display: "block",
                            marginTop: "5px",
                            color: "#14532d",
                            fontSize: "14px",
                            fontWeight: 800,
                            letterSpacing: "0.04em",
                          }}
                        >
                          {
                            videoRenderResult
                              .publishedVideoId
                          }
                        </code>
                      </div>

                      <button
                        type="button"
                        className="secondaryButton"
                        onClick={() =>
                          void copyPublishedVideoId()
                        }
                        style={{
                          minWidth: "100px",
                        }}
                      >
                        {publishedVideoIdCopied
                          ? "Copied ✓"
                          : "Copy ID"}
                      </button>
                    </div>

                    <div
                      className="draftActions"
                      style={{
                        marginTop: "16px",
                      }}
                    >
                      <a
                        className="primaryButton"
                        href={
                          videoRenderResult.youtubeUrl ||
                          `https://youtu.be/${videoRenderResult.publishedVideoId}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          textDecoration: "none",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        Watch on YouTube ↗
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {(
                <div
                  className="commentBox"
                  style={{
                    marginTop: "18px",
                    padding: "20px",
                    border:
                      learningMemorySaved
                        ? "1px solid rgba(34,197,94,0.24)"
                        : "1px solid rgba(59,130,246,0.2)",
                    background:
                      learningMemorySaved
                        ? "linear-gradient(135deg, rgba(16,185,129,0.10), transparent)"
                        : "linear-gradient(135deg, rgba(59,130,246,0.10), transparent)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "13px",
                    }}
                  >
                    <div
                      aria-hidden="true"
                      style={{
                        width: "40px",
                        height: "40px",
                        flex: "0 0 40px",
                        display: "grid",
                        placeItems: "center",
                        borderRadius: "12px",
                        color:
                          learningMemorySaved
                            ? "#166534"
                            : "#1d4ed8",
                        background:
                          learningMemorySaved
                            ? "rgba(34,197,94,0.13)"
                            : "rgba(59,130,246,0.12)",
                        fontSize: "19px",
                      }}
                    >
                      {learningMemorySaved
                        ? "✓"
                        : "↗"}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <span className="cardEyebrow">
                        LEARNING MEMORY
                      </span>

                      <h3
                        style={{
                          marginTop: "8px",
                          marginBottom: 0,
                        }}
                      >
                        {learningMemorySaved
                          ? "Your video is saved in Learning Memory"
                          : "Add this video to Learning Memory"}
                      </h3>

                      <p
                        style={{
                          marginTop: "7px",
                          marginBottom: 0,
                          opacity: 0.72,
                          lineHeight: 1.6,
                        }}
                      >
                        {learningMemorySaved
                          ? "Brahma will track this video's performance and use the results to improve future scripts, titles, thumbnails and channel recommendations."
                          : "Add this published video with one click. Brahma will verify the connected channel and begin tracking its real performance."}
                      </p>

                      {learningMemoryError && (
                        <p
                          className="errorText"
                          style={{
                            marginTop: "10px",
                            marginBottom: 0,
                          }}
                        >
                          {friendlyError(learningMemoryError)}
                        </p>
                      )}

                      <div
                        className="draftActions"
                        style={{
                          marginTop: "15px",
                        }}
                      >
                        {!learningMemorySaved ? (
                          <button
                            type="button"
                            className="primaryButton"
                            disabled={
                              learningMemorySaving
                            }
                            onClick={() =>
                              void addPublishedVideoToLearningMemory()
                            }
                          >
                            {learningMemorySaving
                              ? "Verifying and saving..."
                              : "Add to Learning Memory"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="primaryButton"
                            onClick={() => {
                              // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional full navigation so stale in-memory/session state is cleared
                              window.location.href =
                                "/?platform=youtube&tab=growth#learning-memory";
                            }}
                          >
                            Open Learning Memory →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}


          <div
            className="commentBox"
            style={{ marginTop: "28px", opacity: 0.88 }}
          >
            <span className="cardEyebrow">
              OPTIONAL BACKUP — NOT REQUIRED
            </span>
            <h3 style={{ marginTop: "8px", fontSize: "16px" }}>
              Source package (optional)
            </h3>
            <p style={{ fontSize: "13px", lineHeight: 1.6 }}>
              Not required to make or publish your video. Only
              download this if you want a backup
              ZIP of the project data, script, scene plan, settings and
              media that is still available.
            </p>
            <button
              type="button"
              className="secondaryButton"
              onClick={downloadSourcePackage}
              disabled={sourcePackageLoading}
              style={{ marginTop: "8px" }}
            >
              {sourcePackageLoading
                ? "Preparing backup ZIP..."
                : "Download backup ZIP (optional)"}
            </button>
            {sourcePackageUrl && (
              <p style={{ marginTop: "10px" }}>
                <a
                  href={sourcePackageUrl}
                  download={sourcePackageFileName}
                  className="secondaryButton"
                  style={{ display: "inline-block", textDecoration: "none" }}
                >
                  Tap to Download ZIP
                </a>
              </p>
            )}
            {sourcePackageError && (
              <p role="alert" style={{ color: "#dc2626", marginTop: "10px" }}>
                {friendlyError(sourcePackageError)}
              </p>
            )}
            {sourcePackageNotice && (
              <p role="status" style={{ marginTop: "10px" }}>
                {sourcePackageNotice}
              </p>
            )}
          </div>

        </section>
      )}
    </main>
  );
}
