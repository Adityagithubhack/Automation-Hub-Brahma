import { NextResponse } from "next/server";
import { stat } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@/lib/supabase/server";
import { BRAHMA_VIDEO_JOBS_ROOT } from "@/lib/youtube/media-storage";
import { getMediaExpiryAt } from "@/lib/youtube/media-retention";

async function enrichProjectWithMediaRetention<
  T extends {
    voiceover_job_id?: string | null;
    voiceover_result?: { jobId?: string } | null;
    render_result?: { jobId?: string } | null;
  }
>(project: T) {
  const jobId =
    project.render_result?.jobId ??
    project.voiceover_result?.jobId ??
    project.voiceover_job_id ??
    null;

  if (!jobId) {
    return {
      ...project,
      media_available: false,
      media_expires_at: null,
    };
  }

  const manifestPath = path.join(
    BRAHMA_VIDEO_JOBS_ROOT,
    jobId,
    "manifest.json"
  );

  try {
    const manifestStats = await stat(manifestPath);

    return {
      ...project,
      media_available: true,
      media_expires_at: getMediaExpiryAt(
        manifestStats.mtime
      ),
    };
  } catch {
    return {
      ...project,
      media_available: false,
      media_expires_at: null,
    };
  }
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const requestUrl =
      new URL(request.url);

    const projectId =
      requestUrl.searchParams
        .get("projectId")
        ?.trim() ?? "";

    const mode =
      requestUrl.searchParams
        .get("mode")
        ?.trim() ?? "";

    if (mode === "source-status") {
      const {
        data: statusProjects,
        error: statusError,
      } = await supabase
        .from("youtube_ai_projects")
        .select(`
          id,
          source_type,
          source_video_id,
          source_video_title,
          published_video_id,
          render_result,
          updated_at
        `)
        .eq("user_id", user.id)
        .neq("source_video_id", "manual")
        .order("updated_at", {
          ascending: false,
        })
        .limit(1000);

      if (statusError) {
        throw statusError;
      }

      return NextResponse.json({
        projects: statusProjects ?? [],
      });
    }

    const projectFields = `
        id,
        source_type,
        source_video_id,
        source_video_title,
        source_channel_title,
        trend_score,
        momentum,
        freshness,
        opportunity,
        saturation,
        cluster_keywords,
        predicted_opportunity_score,
        predicted_channel_fit,
        published_video_id,
        actual_views,
        actual_performance_ratio,
        learning_status,
        learning_summary,
        measured_at,
        published_at,
        measurement_age_hours,
        views_24h,
        views_72h,
        views_7d,
        ratio_24h,
        ratio_72h,
        ratio_7d,
        measured_24h_at,
        measured_72h_at,
        measured_7d_at,
        recovery_views,
        recovery_age_hours,
        recovery_ratio,
        recovery_target,
        recovered_at,

        recommended_angle,
        why_this_angle,
        titles,
        hooks,
        video_angles,
        outline,
        status,
        target_video_minutes,
        generated_script,
        scene_plan,
        voice_settings,
        voiceover_job_id,
        voiceover_result,
        music_settings,
        bgm_result,
        render_result,
        updated_at
      `;

    if (projectId) {
      const { data: project, error } = await supabase
        .from("youtube_ai_projects")
        .select(projectFields)
        .eq("id", projectId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!project) {
        return NextResponse.json(
          { error: "Project not found." },
          { status: 404 }
        );
      }

      const enrichedProject =
        await enrichProjectWithMediaRetention(
          project
        );

      return NextResponse.json({
        project: enrichedProject,
      });
    }

    const { data, error } = await supabase
      .from("youtube_ai_projects")
      .select(`
        id,
        source_type,
        source_video_id,
        source_video_title,
        source_channel_title,
        trend_score,
        momentum,
        freshness,
        opportunity,
        saturation,
        cluster_keywords,
        predicted_opportunity_score,
        predicted_channel_fit,
        published_video_id,
        actual_views,
        actual_performance_ratio,
        learning_status,
        learning_summary,
        measured_at,
        published_at,
        measurement_age_hours,
        views_24h,
        views_72h,
        views_7d,
        ratio_24h,
        ratio_72h,
        ratio_7d,
        measured_24h_at,
        measured_72h_at,
        measured_7d_at,
        recovery_views,
        recovery_age_hours,
        recovery_ratio,
        recovery_target,
        recovered_at,

        recommended_angle,
        why_this_angle,
        titles,
        hooks,
        video_angles,
        outline,
        status,
        target_video_minutes,
        generated_script,
        scene_plan,
        voice_settings,
        voiceover_job_id,
        voiceover_result,
        music_settings,
        bgm_result,
        render_result,
        updated_at
      `)
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(25);

    if (error) {
      throw error;
    }

    const projects = await Promise.all(
      (data ?? []).map((project) =>
        enrichProjectWithMediaRetention(project)
      )
    );

    return NextResponse.json({
      projects,
    });
  } catch (error) {
    console.error("Saved projects load failed:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load saved projects.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const projectId =
      typeof body?.projectId === "string"
        ? body.projectId.trim()
        : "";

    if (!projectId) {
      return NextResponse.json(
        { error: "Project ID is required." },
        { status: 400 }
      );
    }

    const { data: project, error: findError } =
      await supabase
        .from("youtube_ai_projects")
        .select("id")
        .eq("id", projectId)
        .eq("user_id", user.id)
        .maybeSingle();

    if (findError) {
      throw findError;
    }

    if (!project) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    const { error: deleteError } = await supabase
      .from("youtube_ai_projects")
      .delete()
      .eq("id", projectId)
      .eq("user_id", user.id);

    if (deleteError) {
      throw deleteError;
    }

    return NextResponse.json({
      success: true,
      projectId,
    });
  } catch (error) {
    console.error("Project deletion failed:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete project.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const action =
      typeof body?.action === "string"
        ? body.action.trim()
        : "";

    if (action === "create-manual") {
      const title =
        typeof body?.title === "string" &&
        body.title.trim()
          ? body.title.trim()
          : "My Script Project";

      const { data, error } = await supabase
        .from("youtube_ai_projects")
        .insert({
          user_id: user.id,

          source_type: "manual",

          source_video_id: "manual",
          source_video_title: title,
          source_channel_title: "",

          trend_score: 0,
          momentum: null,
          freshness: null,
          opportunity: null,
          saturation: null,
          cluster_keywords: [],

          recommended_angle:
            "Creator-provided script",
          why_this_angle:
            "Created directly from the creator's own script.",

          titles: [],
          hooks: [],
          video_angles: [],
          outline: [],

          status: "approved",
        })
        .select("id")
        .single();

      if (error) {
        throw error;
      }

      return NextResponse.json(
        {
          success: true,
          projectId: data.id,
          sourceType: "manual",
        },
        { status: 201 }
      );
    }

    const sourceType =
      body?.sourceType === "growth"
        ? "growth"
        : body?.sourceType === "reference"
          ? "reference"
          : "trends";

    const video = body?.video;
    const strategy = body?.strategy;

    if (
      !video?.id ||
      !video?.title ||
      !strategy?.recommendedAngle ||
      !strategy?.whyThisAngle
    ) {
      return NextResponse.json(
        {
          error:
            "Video and generated AI strategy are required.",
        },
        { status: 400 }
      );
    }

    const {
      data: existingSourceProjects,
      error: existingSourceError,
    } = await supabase
      .from("youtube_ai_projects")
      .select(`
        id,
        published_video_id,
        render_result,
        updated_at
      `)
      .eq("user_id", user.id)
      .eq(
        "source_video_id",
        String(video.id)
      )
      .order("updated_at", {
        ascending: false,
      })
      .limit(20);

    if (existingSourceError) {
      throw existingSourceError;
    }

    const existingProject =
      existingSourceProjects?.find(
        (item) =>
          Boolean(
            item.published_video_id ||
              (
                item.render_result as {
                  publishedVideoId?: string;
                } | null
              )?.publishedVideoId
          )
      ) ??
      existingSourceProjects?.[0] ??
      null;

    if (existingProject) {
      const existingRender =
        existingProject.render_result as {
          publishedVideoId?: string;
        } | null;

      return NextResponse.json({
        success: true,
        existing: true,
        projectId: existingProject.id,
        publishedVideoId:
          existingProject.published_video_id ??
          existingRender?.publishedVideoId ??
          null,
      });
    }

    const { data, error } = await supabase
      .from("youtube_ai_projects")
      .insert({
        user_id: user.id,

        source_type: sourceType,

        source_video_id: video.id,
        source_video_title: video.title,
        source_channel_title: video.channelTitle ?? "",

        trend_score: video.trendScore ?? 0,
        momentum: video.momentum ?? null,
        freshness: video.freshness ?? null,
        opportunity: video.opportunity ?? null,
        saturation: video.saturation ?? null,
        cluster_keywords: video.clusterKeywords ?? [],

        recommended_angle: strategy.recommendedAngle,
        why_this_angle: strategy.whyThisAngle,

        titles: strategy.titles ?? [],
        hooks: strategy.hooks ?? [],
        video_angles: strategy.videoAngles ?? [],
        outline: strategy.outline ?? [],

        status: "approved",
      })
      .select("id")
      .single();

    if (error) {
      throw error;
    }

    return NextResponse.json(
      {
        success: true,
        projectId: data.id,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Project creation failed:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to create AI Studio project.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();

    const projectId =
      typeof body?.projectId === "string"
        ? body.projectId.trim()
        : "";

    const action =
      typeof body?.action === "string"
        ? body.action.trim()
        : "";

    if (
      action === "clear-script" ||
      action === "clear-video-plan"
    ) {
      if (!projectId) {
        return NextResponse.json(
          { error: "Project ID is required." },
          { status: 400 }
        );
      }

      const { data: existingProject, error: findError } =
        await supabase
          .from("youtube_ai_projects")
          .select("id")
          .eq("id", projectId)
          .eq("user_id", user.id)
          .maybeSingle();

      if (findError) {
        throw findError;
      }

      if (!existingProject) {
        return NextResponse.json(
          { error: "Project not found." },
          { status: 404 }
        );
      }

      const updatePayload: Record<string, unknown> = {
        scene_plan: null,
        voice_settings: null,
        voiceover_job_id: null,
        voiceover_result: null,
        music_settings: null,
        bgm_result: null,
        render_result: null,
        updated_at: new Date().toISOString(),
      };

      if (action === "clear-script") {
        updatePayload.generated_script = null;
      }

      const { error: updateError } = await supabase
        .from("youtube_ai_projects")
        .update(updatePayload)
        .eq("id", projectId)
        .eq("user_id", user.id);

      if (updateError) {
        throw updateError;
      }

      return NextResponse.json({
        success: true,
        action,
      });
    }

    if (action === "save-script") {
      if (!projectId) {
        return NextResponse.json(
          { error: "Project ID is required." },
          { status: 400 }
        );
      }

      const script = body?.script;

      const validSections =
        Array.isArray(script?.sections) &&
        script.sections.length > 0 &&
        script.sections.every(
          (section: unknown) =>
            typeof section === "object" &&
            section !== null &&
            typeof (section as { heading?: unknown }).heading ===
              "string" &&
            typeof (section as { narration?: unknown })
              .narration === "string" &&
            typeof (section as { visualNotes?: unknown })
              .visualNotes === "string"
        );

      const validScript =
        script &&
        typeof script === "object" &&
        typeof script.title === "string" &&
        typeof script.hook === "string" &&
        typeof script.intro === "string" &&
        validSections &&
        typeof script.outro === "string" &&
        typeof script.callToAction === "string";

      if (!validScript) {
        return NextResponse.json(
          {
            error:
              "Custom script is incomplete or has an invalid structure.",
          },
          { status: 400 }
        );
      }

      const normalizedScript = {
        title: script.title.trim(),
        hook: script.hook.trim(),
        intro: script.intro.trim(),
        sections: script.sections.map(
          (section: {
            heading: string;
            narration: string;
            visualNotes: string;
          }) => ({
            heading: section.heading.trim(),
            narration: section.narration.trim(),
            visualNotes: section.visualNotes.trim(),
          })
        ),
        outro: script.outro.trim(),
        callToAction: script.callToAction.trim(),
      };

      const hasSpokenContent =
        normalizedScript.hook ||
        normalizedScript.intro ||
        normalizedScript.sections.some(
          (section: { narration: string }) =>
            Boolean(section.narration)
        ) ||
        normalizedScript.outro ||
        normalizedScript.callToAction;

      if (!normalizedScript.title || !hasSpokenContent) {
        return NextResponse.json(
          {
            error:
              "Add a title and some spoken script content before saving.",
          },
          { status: 400 }
        );
      }

      const targetVideoMinutes =
        typeof body?.targetVideoMinutes === "number" &&
        Number.isFinite(body.targetVideoMinutes)
          ? Math.max(
              0.5,
              Math.min(30, body.targetVideoMinutes)
            )
          : null;

      const { data: existingProject, error: findError } =
        await supabase
          .from("youtube_ai_projects")
          .select("id")
          .eq("id", projectId)
          .eq("user_id", user.id)
          .maybeSingle();

      if (findError) {
        throw findError;
      }

      if (!existingProject) {
        return NextResponse.json(
          { error: "Project not found." },
          { status: 404 }
        );
      }

      const updatePayload: Record<string, unknown> = {
        generated_script: normalizedScript,
        scene_plan: null,
        voice_settings: null,
        voiceover_job_id: null,
        voiceover_result: null,
        music_settings: null,
        bgm_result: null,
        render_result: null,
        updated_at: new Date().toISOString(),
      };

      if (targetVideoMinutes !== null) {
        updatePayload.target_video_minutes =
          targetVideoMinutes;
      }

      const { error: updateError } = await supabase
        .from("youtube_ai_projects")
        .update(updatePayload)
        .eq("id", projectId)
        .eq("user_id", user.id);

      if (updateError) {
        throw updateError;
      }

      return NextResponse.json({
        success: true,
        action: "save-script",
        script: normalizedScript,
        targetVideoMinutes,
      });
    }

    const publishedVideoInput =
      typeof body?.publishedVideo === "string"
        ? body.publishedVideo.trim()
        : "";

    if (!projectId || !publishedVideoInput) {
      return NextResponse.json(
        {
          error:
            "Project ID and published YouTube video are required.",
        },
        { status: 400 }
      );
    }

    function extractYouTubeVideoId(value: string) {
      const raw = value.trim();

      if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) {
        return raw;
      }

      try {
        const url = new URL(raw);

        if (url.hostname.includes("youtu.be")) {
          const id = url.pathname
            .split("/")
            .filter(Boolean)[0];

          return id &&
            /^[a-zA-Z0-9_-]{11}$/.test(id)
            ? id
            : null;
        }

        const queryId = url.searchParams.get("v");

        if (
          queryId &&
          /^[a-zA-Z0-9_-]{11}$/.test(queryId)
        ) {
          return queryId;
        }

        const parts = url.pathname
          .split("/")
          .filter(Boolean);

        const candidate =
          parts.find(
            (part) =>
              /^[a-zA-Z0-9_-]{11}$/.test(part)
          ) ?? null;

        return candidate;
      } catch {
        return null;
      }
    }

    const publishedVideoId =
      extractYouTubeVideoId(
        publishedVideoInput
      );

    if (!publishedVideoId) {
      return NextResponse.json(
        {
          error:
            "Enter a valid YouTube URL or 11-character video ID.",
        },
        { status: 400 }
      );
    }

    const { data: project, error: findError } =
      await supabase
        .from("youtube_ai_projects")
        .select("id, source_type")
        .eq("id", projectId)
        .eq("user_id", user.id)
        .maybeSingle();

    if (findError) {
      throw findError;
    }

    if (!project) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    const {
      data: duplicateProject,
      error: duplicateProjectError,
    } = await supabase
      .from("youtube_ai_projects")
      .select("id, source_video_title")
      .eq("user_id", user.id)
      .eq(
        "published_video_id",
        publishedVideoId
      )
      .neq("id", projectId)
      .limit(1)
      .maybeSingle();

    if (duplicateProjectError) {
      throw duplicateProjectError;
    }

    if (duplicateProject) {
      return NextResponse.json(
        {
          error:
            "This YouTube video is already linked to another Brahma project.",
        },
        { status: 409 }
      );
    }

    const {
      data: duplicateMemoryVideo,
      error: duplicateMemoryError,
    } = await supabase
      .from("youtube_learning_videos")
      .select("id, project_id")
      .eq("user_id", user.id)
      .eq(
        "published_video_id",
        publishedVideoId
      )
      .neq("project_id", projectId)
      .limit(1)
      .maybeSingle();

    if (duplicateMemoryError) {
      throw duplicateMemoryError;
    }

    if (duplicateMemoryVideo) {
      return NextResponse.json(
        {
          error:
            "This YouTube video already belongs to another Learning Memory project.",
        },
        { status: 409 }
      );
    }

    const { error: updateError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          published_video_id:
            publishedVideoId,
          published_at: null,
          learning_status:
            "published",

          actual_views: null,
          actual_performance_ratio: null,
          learning_summary: null,
          measurement_age_hours: null,
          measured_at: null,

          views_24h: null,
          views_72h: null,
          views_7d: null,

          ratio_24h: null,
          ratio_72h: null,
          ratio_7d: null,

          measured_24h_at: null,
          measured_72h_at: null,
          measured_7d_at: null,

          recovery_views: null,
          recovery_age_hours: null,
          recovery_ratio: null,
          recovery_target: null,
          recovered_at: null,

          updated_at:
            new Date().toISOString(),
        })
        .eq("id", projectId)
        .eq("user_id", user.id);

    if (updateError) {
      throw updateError;
    }

    return NextResponse.json({
      success: true,
      publishedVideoId,
      learningStatus: "published",
    });
  } catch (error) {
    console.error(
      "Published video link failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to link published video.",
      },
      { status: 500 }
    );
  }
}
