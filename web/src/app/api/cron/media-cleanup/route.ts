import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BRAHMA_MEDIA_RETENTION_MS } from "@/lib/youtube/media-retention";

// Daily Vercel cron: delete finished production media from private
// storage once its newest file is older than the 48-hour retention
// window promised in Settings. Objects live at <userId>/<jobId>/<file>;
// collectFiles recurses, so thumbnails (<jobId>/thumbnail/thumbnail.jpg)
// are deleted with the rest of the job. Database project records stay.
const BUCKET = process.env.BRAHMA_MEDIA_BUCKET?.trim() || "brahma-private-media";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FINISHED = new Set([
  "voiceover-ready", "visuals-ready", "bgm-ready",
  "render-ready", "published", "failed",
]);

type Storage = ReturnType<typeof createAdminClient>["storage"];

async function listAll(storage: Storage, prefix: string) {
  const entries = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await storage
      .from(BUCKET)
      .list(prefix, { limit: 1000, offset });
    if (error) throw new Error(`List ${prefix || "/"} failed: ${error.message}`);
    entries.push(...data);
    if (data.length < 1000) return entries;
  }
}

async function collectFiles(
  storage: Storage,
  prefix: string
): Promise<{ key: string; updatedAt: number }[]> {
  const files: { key: string; updatedAt: number }[] = [];
  for (const entry of await listAll(storage, prefix)) {
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.id === null) files.push(...(await collectFiles(storage, key)));
    else
      files.push({
        key,
        updatedAt: Date.parse(entry.updated_at ?? entry.created_at ?? ""),
      });
  }
  return files;
}

export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    console.error("Media cleanup cron rejected: CRON_SECRET is not configured.");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const presented = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${expectedSecret}`);
  if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const storage = createAdminClient().storage;
  const now = Date.now();
  let deletedJobs = 0;
  let deletedObjects = 0;
  let deletedThumbnails = 0;
  let skipped = 0;

  for (const user of await listAll(storage, "")) {
    if (user.id !== null || !UUID.test(user.name)) continue;
    for (const job of await listAll(storage, user.name)) {
      if (job.id !== null || !UUID.test(job.name)) continue;
      const prefix = `${user.name}/${job.name}`;
      try {
        const files = await collectFiles(storage, prefix);
        if (!files.length) continue;
        const newest = Math.max(...files.map((f) => f.updatedAt || 0));
        if (!newest || now - newest < BRAHMA_MEDIA_RETENTION_MS) continue;
        const manifestKey = `${prefix}/manifest.json`;
        if (!files.some((f) => f.key === manifestKey)) {
          skipped++;
          continue;
        }
        const { data, error } = await storage.from(BUCKET).download(manifestKey);
        if (error) throw new Error(error.message);
        const manifest = JSON.parse(await data.text()) as { status?: string };
        if (!manifest.status || !FINISHED.has(manifest.status)) {
          skipped++;
          continue;
        }
        for (let i = 0; i < files.length; i += 100) {
          const keys = files.slice(i, i + 100).map((f) => f.key);
          const { error: removeError } = await storage.from(BUCKET).remove(keys);
          if (removeError) throw new Error(removeError.message);
          deletedObjects += keys.length;
          deletedThumbnails += keys.filter((k) =>
            k.includes("/thumbnail/")
          ).length;
        }
        deletedJobs++;
      } catch (error) {
        skipped++;
        console.warn(`Media cleanup skipped ${prefix}:`, error);
      }
    }
  }

  return NextResponse.json({ ok: true, deletedJobs, deletedObjects, deletedThumbnails, skipped });
}
