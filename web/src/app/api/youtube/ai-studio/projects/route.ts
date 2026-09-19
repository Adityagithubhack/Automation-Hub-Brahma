import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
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

    const { data, error } = await supabase
      .from("youtube_ai_projects")
      .select(`
        id,
        source_video_id,
        source_video_title,
        source_channel_title,
        trend_score,
        momentum,
        freshness,
        opportunity,
        saturation,
        cluster_keywords,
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
