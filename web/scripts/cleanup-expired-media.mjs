// Deletes Brahma production media from private storage after the
// 48-hour retention window. Objects live at <userId>/<jobId>/<file>.
// A job is eligible only when its newest object is older than 48h
// and its manifest shows a finished status, so active work is safe.
// Recursion includes thumbnails (<jobId>/thumbnail/thumbnail.jpg);
// database project records are not touched.
// Dry run by default; pass --delete to remove.
import { createClient } from "@supabase/supabase-js";

const RETENTION_MS = 48 * 60 * 60 * 1000;
const FINISHED = new Set([
  "voiceover-ready", "visuals-ready", "bgm-ready",
  "render-ready", "published", "failed",
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const deleteMode = process.argv.includes("--delete");
const bucket = process.env.BRAHMA_MEDIA_BUCKET?.trim() || "brahma-private-media";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
}
const isNewFormatKey =
  serviceKey.startsWith("sb_secret_") || serviceKey.startsWith("sb_publishable_");
const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  ...(isNewFormatKey
    ? {
        global: {
          fetch: async (input, init) => {
            const headers = new Headers(init?.headers);
            const authorization = headers.get("Authorization");
            if (authorization && authorization.replace(/^Bearer\s+/i, "") === serviceKey) {
              headers.delete("Authorization");
            }
            if (!headers.has("apikey")) headers.set("apikey", serviceKey);
            return fetch(input, { ...init, headers });
          },
        },
      }
    : {}),
});

async function listAll(prefix) {
  const entries = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .list(prefix, { limit: 1000, offset });
    if (error) throw new Error(`List ${prefix || "/"} failed: ${error.message}`);
    entries.push(...data);
    if (data.length < 1000) return entries;
  }
}

async function collectFiles(prefix) {
  const files = [];
  for (const entry of await listAll(prefix)) {
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.id === null) files.push(...(await collectFiles(key)));
    else files.push({ key, updatedAt: Date.parse(entry.updated_at ?? entry.created_at ?? "") });
  }
  return files;
}

const now = Date.now();
let eligible = 0;
let deletedJobs = 0;
let deletedObjects = 0;
console.log(`${deleteMode ? "DELETE MODE" : "DRY RUN"} · 48-hour media retention · bucket ${bucket}`);

for (const user of await listAll("")) {
  if (user.id !== null || !UUID.test(user.name)) continue;
  for (const job of await listAll(user.name)) {
    if (job.id !== null || !UUID.test(job.name)) continue;
    const prefix = `${user.name}/${job.name}`;
    try {
      const files = await collectFiles(prefix);
      if (!files.length) continue;
      const newest = Math.max(...files.map((f) => f.updatedAt || 0));
      if (!newest || now - newest < RETENTION_MS) continue;
      const manifestKey = `${prefix}/manifest.json`;
      if (!files.some((f) => f.key === manifestKey)) {
        console.warn("SKIP no manifest", prefix);
        continue;
      }
      const { data, error } = await supabase.storage.from(bucket).download(manifestKey);
      if (error) throw new Error(error.message);
      const manifest = JSON.parse(await data.text());
      if (!FINISHED.has(manifest.status)) {
        console.warn("SKIP unfinished job", prefix, manifest.status);
        continue;
      }
      eligible++;
      console.log(`ELIGIBLE ${prefix} · ${files.length} objects`);
      if (deleteMode) {
        for (let i = 0; i < files.length; i += 100) {
          const keys = files.slice(i, i + 100).map((f) => f.key);
          const { error: removeError } = await supabase.storage.from(bucket).remove(keys);
          if (removeError) throw new Error(removeError.message);
          deletedObjects += keys.length;
        }
        deletedJobs++;
      }
    } catch (error) {
      console.warn(`SKIP ${prefix}: ${error.message}`);
    }
  }
}
console.log(JSON.stringify({ eligible, deletedJobs, deletedObjects, mode: deleteMode ? "delete" : "dry-run" }));
