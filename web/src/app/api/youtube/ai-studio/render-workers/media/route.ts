import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const BUCKET = process.env.BRAHMA_MEDIA_BUCKET?.trim() || "brahma-private-media";
const MAX_SCENES = 180;

function hashSecret(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function credential(request: NextRequest) {
  return /^Bearer ([A-Za-z0-9_-]{40,100})$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}

function safeRelativePath(value: unknown) {
  if (typeof value !== "string" || !value || value.length > 1024 ||
      value.startsWith("/") || value.includes("\\") || value.includes("\0")) {
    throw new Error("Invalid media path.");
  }
  const segments = value.split("/");
  if (segments.some((part) => !part || part === "." || part === ".." || part.trim() !== part)) {
    throw new Error("Invalid media path.");
  }
  return value;
}

async function getDevice(request: NextRequest) {
  const token = credential(request);
  if (!token) return null;
  const { data, error } = await createAdminClient()
    .from("youtube_ai_render_worker_devices")
    .select("id, user_id, enabled, revoked_at")
    .eq("credential_hash", hashSecret(token))
    .maybeSingle();
  if (error) throw error;
  if (!data || !data.enabled || data.revoked_at) return null;
  return data;
}

async function getLeasedJob(jobId: string, device: { id: string; user_id: string }) {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return null;
  const { data, error } = await createAdminClient()
    .from("youtube_ai_render_jobs")
    .select("id, user_id, project_id, media_job_id, payload, worker_id, status, attempt_count, max_attempts")
    .eq("id", jobId)
    .eq("user_id", device.user_id)
    .eq("worker_id", `desktop:${device.id}`)
    .eq("status", "processing")
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function manifestForJob(job: { user_id: string; media_job_id: string; project_id: string }) {
  const { data, error } = await createAdminClient().storage.from(BUCKET)
    .download(`${job.user_id}/${job.media_job_id}/manifest.json`);
  if (error) throw new Error("Could not read the render manifest.");
  const manifest = JSON.parse(await data.text()) as {
    jobId?: string; userId?: string; projectId?: string;
    scenes?: Array<{ sceneNumber?: number; fileName?: string; durationSeconds?: number; visualAsset?: { relativePath?: string; fileName?: string } }>;
    bgm?: { enabled?: boolean; relativePath?: string };
    totalDurationSeconds?: number;
  };
  if (manifest.jobId !== job.media_job_id || manifest.userId !== job.user_id ||
      manifest.projectId !== job.project_id || !Array.isArray(manifest.scenes) ||
      manifest.scenes.length < 1 || manifest.scenes.length > MAX_SCENES ||
      !Number.isFinite(manifest.totalDurationSeconds) ||
      (manifest.totalDurationSeconds ?? 0) <= 0 || (manifest.totalDurationSeconds ?? 0) > 1800) {
    throw new Error("Render manifest failed validation.");
  }
  const paths = new Set<string>(["manifest.json"]);
  const sceneNumbers = new Set<number>();
  let summedSceneDuration = 0;
  for (const scene of manifest.scenes) {
    if (!Number.isInteger(scene.sceneNumber) || (scene.sceneNumber ?? 0) < 1 ||
        (scene.sceneNumber ?? 0) > MAX_SCENES || sceneNumbers.has(scene.sceneNumber!) ||
        !/^scene-\d{3}\.mp3$/.test(scene.fileName ?? "") ||
        !Number.isFinite(scene.durationSeconds) || (scene.durationSeconds ?? 0) <= 0 ||
        (scene.durationSeconds ?? 0) > 1800) {
      throw new Error("Render scene metadata failed validation.");
    }
    sceneNumbers.add(scene.sceneNumber!);
    summedSceneDuration += scene.durationSeconds!;
    paths.add(safeRelativePath(`audio/${scene.fileName}`));
    const visual = safeRelativePath(scene.visualAsset?.relativePath);
    if (!visual.startsWith("visuals/") ||
        visual.split("/").at(-1) !== scene.visualAsset?.fileName) {
      throw new Error("Render visual metadata failed validation.");
    }
    paths.add(visual);
  }
  if (summedSceneDuration > 1800.5) {
    throw new Error("Combined scene duration exceeds the 30-minute render limit.");
  }
  if (manifest.bgm?.enabled) {
    if (manifest.bgm.relativePath !== "bgm/background.wav") throw new Error("Invalid background music path.");
    paths.add("bgm/background.wav");
  }
  return { manifest, paths: [...paths] };
}

export async function POST(request: NextRequest) {
  try {
    const device = await getDevice(request);
    if (!device) return NextResponse.json({ error: "Device credential is invalid or revoked." }, { status: 401 });

    const body = await request.json().catch(() => ({})) as { action?: string; jobId?: string; result?: unknown };
    const job = await getLeasedJob(body.jobId?.trim() ?? "", device);
    if (!job) return NextResponse.json({ error: "Active render lease not found." }, { status: 409 });

    const admin = createAdminClient();
    if (body.action === "grant-media") {
      const { manifest, paths } = await manifestForJob(job);
      const assets: Array<{ path: string; url: string }> = [];
      for (const path of paths) {
        const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(
          `${job.user_id}/${job.media_job_id}/${path}`, 300,
        );
        if (error || !data?.signedUrl) throw new Error(`Could not sign media asset: ${path}`);
        assets.push({ path, url: data.signedUrl });
      }
      const outputPath = `${job.user_id}/${job.media_job_id}/final-video.mp4`;
      const { data: upload, error: uploadError } = await admin.storage.from(BUCKET)
        .createSignedUploadUrl(outputPath, { upsert: true });
      if (uploadError || !upload?.signedUrl || !upload?.token) {
        throw new Error("Could not create the scoped output upload grant.");
      }
      return NextResponse.json({
        manifest,
        assets,
        output: { path: outputPath, relativePath: "final-video.mp4", token: upload.token },
        expiresInSeconds: 300,
      });
    }

    if (body.action === "complete") {
      const result = body.result as {
        fileName?: string; totalDurationSeconds?: number; sceneCount?: number;
        renderedAt?: string; renderVersion?: number; audioMix?: { voicePercent?: number; musicPercent?: number };
      } | undefined;
      if (!result || result.fileName !== "final-video.mp4" ||
          result.sceneCount === undefined || !Number.isInteger(result.sceneCount) ||
          result.sceneCount < 1 || result.sceneCount > MAX_SCENES ||
          !Number.isFinite(result.totalDurationSeconds) ||
          (result.totalDurationSeconds ?? 0) <= 0 || (result.totalDurationSeconds ?? 0) > 1800) {
        return NextResponse.json({ error: "Invalid render result." }, { status: 400 });
      }

      const { manifest } = await manifestForJob(job);
      if (result.sceneCount !== manifest.scenes?.length ||
          Math.abs((result.totalDurationSeconds ?? 0) - (manifest.totalDurationSeconds ?? 0)) > 1) {
        return NextResponse.json({ error: "Render result does not match the validated manifest." }, { status: 400 });
      }

      const { data: project, error: projectError } = await admin
        .from("youtube_ai_projects").select("id, user_id, status")
        .eq("id", job.project_id).eq("user_id", device.user_id).eq("status", "approved").maybeSingle();
      if (projectError) throw projectError;
      if (!project) return NextResponse.json({ error: "Project is not available for rendering." }, { status: 409 });

      // Check object metadata without downloading a potentially multi-gigabyte MP4.
      const { data: outputFiles, error: outputError } = await admin.storage.from(BUCKET)
        .list(`${job.user_id}/${job.media_job_id}`, { search: "final-video.mp4", limit: 20 });
      const output = outputFiles?.find((file) => file.name === "final-video.mp4");
      const outputSize = Number(output?.metadata?.size ?? 0);
      if (outputError || !output || !Number.isFinite(outputSize) || outputSize <= 0 || outputSize > 512 * 1024 * 1024) {
        return NextResponse.json({ error: "Rendered output was not uploaded." }, { status: 409 });
      }
      const { data: completed, error: completeError } = await admin
        .from("youtube_ai_render_jobs")
        .update({
          status: "succeeded", progress: 100, stage: "complete",
          result: { ...result, jobId: job.media_job_id, status: "render-ready" },
          error_message: null, finished_at: new Date().toISOString(),
          heartbeat_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        })
        .eq("id", job.id).eq("user_id", device.user_id)
        .eq("worker_id", `desktop:${device.id}`).eq("status", "processing")
        .select("id").maybeSingle();
      if (completeError) throw completeError;
      if (!completed) return NextResponse.json({ error: "Render lease was lost before completion." }, { status: 409 });

      const renderResult = { ...result, jobId: job.media_job_id, status: "render-ready" };
      const { error: updateProjectError } = await admin.from("youtube_ai_projects")
        .update({ render_result: renderResult, updated_at: new Date().toISOString() })
        .eq("id", job.project_id).eq("user_id", device.user_id);
      if (updateProjectError) {
        console.error("Render completed but project result update failed:", updateProjectError);
        return NextResponse.json({ error: "Render uploaded but project result update failed." }, { status: 500 });
      }
      return NextResponse.json({ ok: true, result: renderResult });
    }

    return NextResponse.json({ error: "Unsupported media action." }, { status: 400 });
  } catch (error) {
    console.error("Render worker media API error:", error);
    return NextResponse.json({ error: "Could not grant media access or finalize render." }, { status: 500 });
  }
}
