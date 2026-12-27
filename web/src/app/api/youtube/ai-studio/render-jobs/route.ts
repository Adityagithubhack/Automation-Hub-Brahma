import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getVideoJobDirectory } from "@/lib/youtube/media-storage";
import { restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  dispatchRenderWorker,
  shouldRedispatchQueuedJob,
} from "@/lib/render-worker-dispatch";

export const runtime = "nodejs";
export const maxDuration = 30;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function clampPercent(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export async function POST(request: NextRequest) {
  if (process.env.BRAHMA_RENDER_QUEUE_ENABLED !== "true") {
    return NextResponse.json(
      {
        error: "Durable render queue is not enabled on this deployment.",
        code: "render_queue_disabled",
      },
      { status: 503 }
    );
  }
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const body = await request.json() as {
      jobId?: string;
      projectId?: string;
      renderRequestId?: string;
      forceRerender?: boolean;
      voiceVolumePercent?: number;
      musicVolumePercent?: number;
    };

    const jobId = body.jobId?.trim() ?? "";
    const projectId = body.projectId?.trim() ?? "";
    const idempotencyKey = body.renderRequestId?.trim() ?? "";
    if (!UUID_PATTERN.test(jobId) || !UUID_PATTERN.test(projectId) || !UUID_PATTERN.test(idempotencyKey)) {
      return NextResponse.json({ error: "Invalid project, media job, or render request ID." }, { status: 400 });
    }

    const { data: project, error: projectError } = await supabase
      .from("youtube_ai_projects")
      .select("id, user_id, status, render_result")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .eq("status", "approved")
      .maybeSingle();

    if (projectError || !project) {
      return NextResponse.json({ error: "Approved AI Studio project not found." }, { status: 404 });
    }

    const jobDirectory = getVideoJobDirectory(jobId);
    const manifestPath = path.join(jobDirectory, "manifest.json");
    let manifest: { jobId?: string; userId?: string; projectId?: string; scenes?: unknown[]; status?: string };
    try {
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as typeof manifest;
    } catch {
      await mkdir(jobDirectory, { recursive: true });
      await restoreMediaJobFile(user.id, jobId, "manifest.json", manifestPath);
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as typeof manifest;
    }

    if (manifest.jobId !== jobId || manifest.userId !== user.id || manifest.projectId !== project.id) {
      return NextResponse.json({ error: "Media job is not associated with this project." }, { status: 404 });
    }
    if (!Array.isArray(manifest.scenes) || manifest.scenes.length === 0) {
      return NextResponse.json({ error: "Voiceover job contains no scenes." }, { status: 400 });
    }

    const payload = {
      forceRerender: body.forceRerender === true,
      voiceVolumePercent: clampPercent(body.voiceVolumePercent, 100),
      musicVolumePercent: clampPercent(body.musicVolumePercent, 8),
    };

    const admin = createAdminClient();
    const { data: existing, error: existingError } = await admin
      .from("youtube_ai_render_jobs")
      .select("id, status, progress, stage, result, error_message, created_at")
      .eq("user_id", user.id)
      .eq("project_id", project.id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (existingError) throw new Error("Could not check the render queue. Apply the durable render queue migration first.");
    if (existing) return NextResponse.json(existing, { status: 200 });

    const { data: queued, error: queueError } = await admin
      .from("youtube_ai_render_jobs")
      .insert({
        user_id: user.id,
        project_id: project.id,
        media_job_id: jobId,
        idempotency_key: idempotencyKey,
        payload,
        status: "queued",
        progress: 0,
        stage: "queued",
      })
      .select("id, status, progress, stage, result, error_message, created_at")
      .single();

    if (queueError || !queued) {
      // A concurrent retry with the same idempotency key may win the insert.
      const { data: raced } = await admin
        .from("youtube_ai_render_jobs")
        .select("id, status, progress, stage, result, error_message, created_at")
        .eq("user_id", user.id)
        .eq("project_id", project.id)
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();
      if (raced) return NextResponse.json(raced);
      throw new Error(queueError?.message ?? "Could not enqueue render.");
    }

    const wake = await dispatchRenderWorker();
    return NextResponse.json(
      { ...queued, workerWake: wake.ok ? "dispatched" : "failed" },
      { status: 202 }
    );
  } catch (error) {
    console.error("AI Studio render enqueue error:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Could not enqueue video rendering.",
    }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const jobId = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!UUID_PATTERN.test(jobId)) {
      return NextResponse.json({ error: "Invalid render queue ID." }, { status: 400 });
    }

    const { data: job, error } = await supabase
      .from("youtube_ai_render_jobs")
      .select("id, project_id, media_job_id, status, progress, stage, result, error_message, created_at, started_at, finished_at")
      .eq("id", jobId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error || !job) {
      return NextResponse.json({ error: "Render job not found." }, { status: 404 });
    }
    // Self-heal: if the original wake-up dispatch failed, a job can
    // sit queued forever (the 5-minute schedule is unreliable).
    // Status polls re-wake the worker in throttled windows.
    if (
      job.status === "queued" &&
      shouldRedispatchQueuedJob(job.created_at)
    ) {
      const wake = await dispatchRenderWorker();
      return NextResponse.json({
        ...job,
        workerWake: wake.ok ? "redispatched" : "failed",
      });
    }
    return NextResponse.json(job);
  } catch (error) {
    console.error("AI Studio render status error:", error);
    return NextResponse.json({ error: "Could not load render status." }, { status: 500 });
  }
}
