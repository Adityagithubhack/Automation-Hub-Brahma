import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function hashSecret(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function getCredential(request: NextRequest) {
  const match = /^Bearer ([A-Za-z0-9_-]{40,100})$/.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
}

async function authenticateDevice(request: NextRequest) {
  const credential = getCredential(request);
  if (!credential) return null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("youtube_ai_render_worker_devices")
    .select("id, user_id, enabled, revoked_at, resource_limit_percent")
    .eq("credential_hash", hashSecret(credential))
    .maybeSingle();

  if (error) throw error;
  if (!data || !data.enabled || data.revoked_at) return null;
  return data;
}

export async function POST(request: NextRequest) {
  const device = await authenticateDevice(request).catch((error) => {
    console.error("Render worker device authentication error:", error);
    return null;
  });
  if (!device) {
    return NextResponse.json({ error: "Device credential is invalid or revoked." }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({})) as {
      action?: string;
      jobId?: string;
      progress?: number;
      stage?: string;
      error?: string;
    };
    const admin = createAdminClient();
    const workerId = `desktop:${device.id}`;

    if (body.action === "claim") {
      // Recover stale desktop leases after two minutes without a heartbeat.
      // A conditional update below prevents two devices claiming the same job.
      const now = new Date().toISOString();
      const staleBefore = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const staleFilter = `and(status.eq.processing,worker_id.like.desktop:*,heartbeat_at.lt.${staleBefore}),and(status.eq.processing,worker_id.like.desktop:*,heartbeat_at.is.null)`;

      const { error: exhaustedError } = await admin
        .from("youtube_ai_render_jobs")
        .update({
          status: "failed",
          stage: "failed after worker lease expired",
          error_message: "Desktop worker lease expired after the maximum number of attempts.",
          finished_at: now,
          worker_id: null,
          locked_at: null,
          heartbeat_at: null,
          updated_at: now,
        })
        .eq("user_id", device.user_id)
        .eq("status", "processing")
        .like("worker_id", "desktop:%")
        .filter("attempt_count", "gte", 5)
        .or(staleFilter);
      if (exhaustedError) throw exhaustedError;

      const { data: candidate, error: candidateError } = await admin
        .from("youtube_ai_render_jobs")
        .select("id, user_id, project_id, media_job_id, payload, status, progress, attempt_count, max_attempts, started_at, created_at, heartbeat_at")
        .eq("user_id", device.user_id)
        .lt("attempt_count", 5)
        .or(`status.eq.queued,${staleFilter}`)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (candidateError) throw candidateError;
      if (!candidate) return NextResponse.json({ job: null });

      let leaseQuery = admin
        .from("youtube_ai_render_jobs")
        .update({
          status: "processing",
          stage: "desktop worker starting",
          progress: Math.max(1, candidate.progress ?? 0),
          attempt_count: candidate.attempt_count + 1,
          worker_id: workerId,
          locked_at: now,
          heartbeat_at: now,
          started_at: candidate.started_at ?? now,
          error_message: null,
          updated_at: now,
        })
        .eq("id", candidate.id)
        .eq("user_id", device.user_id)
        .eq("status", candidate.status)
        .eq("attempt_count", candidate.attempt_count)
        .lt("attempt_count", candidate.max_attempts);

      if (candidate.status === "processing") {
        leaseQuery = candidate.heartbeat_at
          ? leaseQuery.eq("heartbeat_at", candidate.heartbeat_at)
          : leaseQuery.is("heartbeat_at", null);
      }

      const { data: leased, error: leaseError } = await leaseQuery
        .select("id, user_id, project_id, media_job_id, payload, status, progress, stage, attempt_count, max_attempts")
        .maybeSingle();

      if (leaseError) throw leaseError;
      if (!leased) return NextResponse.json({ job: null });
      await admin.from("youtube_ai_render_worker_devices")
        .update({ last_seen_at: now })
        .eq("id", device.id)
        .eq("enabled", true)
        .is("revoked_at", null);

      // Media access is intentionally not included here. The follow-up
      // media-grant API must validate the lease and issue job-scoped URLs.
      return NextResponse.json({
        job: {
          id: leased.id,
          projectId: leased.project_id,
          mediaJobId: leased.media_job_id,
          payload: leased.payload,
          progress: leased.progress,
          stage: leased.stage,
          attempt: leased.attempt_count,
          resourceLimitPercent: device.resource_limit_percent ?? 50,
        },
        workerId,
      });
    }

    if (body.action === "heartbeat") {
      const jobId = body.jobId?.trim() ?? "";
      const progress = body.progress;
      const stage = body.stage?.trim() ?? "desktop rendering";
      if (!/^[0-9a-f-]{36}$/i.test(jobId) ||
          typeof progress !== "number" || !Number.isFinite(progress) ||
          progress < 0 || progress > 99 || stage.length < 1 || stage.length > 120) {
        return NextResponse.json({ error: "Invalid heartbeat payload." }, { status: 400 });
      }

      const now = new Date().toISOString();
      const { data, error } = await admin
        .from("youtube_ai_render_jobs")
        .update({
          heartbeat_at: now,
          locked_at: now,
          progress: Math.round(progress),
          stage,
          updated_at: now,
        })
        .eq("id", jobId)
        .eq("user_id", device.user_id)
        .eq("worker_id", workerId)
        .eq("status", "processing")
        .select("id, progress, stage")
        .maybeSingle();

      if (error) throw error;
      if (!data) return NextResponse.json({ error: "Render lease is no longer active." }, { status: 409 });
      await admin.from("youtube_ai_render_worker_devices")
        .update({ last_seen_at: now })
        .eq("id", device.id)
        .eq("enabled", true)
        .is("revoked_at", null);
      return NextResponse.json({ ok: true, job: data });
    }

    if (body.action === "fail") {
      const jobId = body.jobId?.trim() ?? "";
      const message = body.error?.trim() || "Desktop render failed.";
      if (!/^[0-9a-f-]{36}$/i.test(jobId) || message.length > 2000) {
        return NextResponse.json({ error: "Invalid failure payload." }, { status: 400 });
      }

      const { data: current, error: readError } = await admin
        .from("youtube_ai_render_jobs")
        .select("id, attempt_count, max_attempts")
        .eq("id", jobId)
        .eq("user_id", device.user_id)
        .eq("worker_id", workerId)
        .eq("status", "processing")
        .maybeSingle();
      if (readError) throw readError;
      if (!current) {
        return NextResponse.json({ error: "Render lease is no longer active." }, { status: 409 });
      }

      const retry = current.attempt_count < current.max_attempts;
      const now = new Date().toISOString();
      const { data: failed, error: failError } = await admin
        .from("youtube_ai_render_jobs")
        .update({
          status: retry ? "queued" : "failed",
          stage: retry ? "retry queued" : "failed",
          error_message: message.slice(0, 2000),
          finished_at: retry ? null : now,
          worker_id: null,
          locked_at: null,
          heartbeat_at: null,
          updated_at: now,
        })
        .eq("id", jobId)
        .eq("user_id", device.user_id)
        .eq("worker_id", workerId)
        .eq("status", "processing")
        .select("id, status, attempt_count, max_attempts")
        .maybeSingle();
      if (failError) throw failError;
      if (!failed) return NextResponse.json({ error: "Render lease changed before failure was recorded." }, { status: 409 });

      return NextResponse.json({ ok: true, job: failed, retryScheduled: retry });
    }

    return NextResponse.json({ error: "Unsupported worker action." }, { status: 400 });
  } catch (error) {
    console.error("Render worker job API error:", error);
    return NextResponse.json({ error: "Could not process render worker request." }, { status: 500 });
  }
}
