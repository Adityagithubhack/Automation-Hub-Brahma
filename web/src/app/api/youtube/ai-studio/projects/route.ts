import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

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

    const projectId =
      new URL(request.url).searchParams
        .get("projectId")
        ?.trim() ?? "";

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

      return NextResponse.json({ project });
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
        render_result,
        updated_at
      `)
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(25);

    if (error) {
      throw error;
    }

    return NextResponse.json({
      projects: data ?? [],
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

    const sourceType =
      body?.sourceType === "growth" ? "growth" : "trends";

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

    if (project.source_type !== "growth") {
      return NextResponse.json(
        {
          error:
            "Learning Memory is only available for Growth projects.",
        },
        { status: 400 }
      );
    }

    const { error: updateError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          published_video_id:
            publishedVideoId,
          learning_status:
            "published",
          actual_views: null,
          actual_performance_ratio: null,
          learning_summary: null,
          measured_at: null,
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
