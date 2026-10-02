import { readdir, readFile, rm, lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RETENTION_MS = 48 * 60 * 60 * 1000;
const deleteMode = process.argv.includes("--delete");
const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jobsRoot = process.env.BRAHMA_VIDEO_JOBS_ROOT?.trim()
  ? path.resolve(process.env.BRAHMA_VIDEO_JOBS_ROOT.trim())
  : path.resolve(webRoot, "..", ".brahma", "video-jobs");

async function directorySize(directory) {
  let bytes = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const item = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) bytes += await directorySize(item);
    else if (entry.isFile()) bytes += (await lstat(item)).size;
  }
  return bytes;
}

export async function cleanup(root = jobsRoot, now = Date.now(), remove = deleteMode) {
  const rootStats = await lstat(root).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!rootStats) { console.log("No media jobs directory. Nothing to clean."); return; }
  if (!rootStats.isDirectory() || rootStats.isSymbolicLink()) throw new Error("Refusing a symlink/non-directory jobs root.");
  let eligible = 0, deleted = 0, bytes = 0;
  console.log(`${remove ? "DELETE MODE" : "DRY RUN"} · 48 hours since manifest modification · ${root}`);
  for (const entry of await readdir(root, { withFileTypes: true })) {
    // Never recurse into unrelated folders, links, or arbitrary names.
    if (!entry.isDirectory() || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.name)) continue;
    const directory = path.join(root, entry.name);
    const manifestPath = path.join(directory, "manifest.json");
    try {
      const before = await lstat(manifestPath);
      if (!before.isFile() || before.isSymbolicLink() || now - before.mtimeMs < RETENTION_MS) continue;
      const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
      if (manifest.jobId !== entry.name || typeof manifest.userId !== "string") { console.warn("SKIP invalid ownership manifest", entry.name); continue; }
      // Skip incomplete jobs; their timestamp alone cannot establish that no worker is active.
      if (!new Set(["voiceover-ready", "visuals-ready", "bgm-ready", "render-ready", "published", "failed"]).has(manifest.status)) { console.warn("SKIP unfinished job", entry.name); continue; }
      const size = await directorySize(directory);
      eligible++; bytes += size;
      console.log(`ELIGIBLE ${entry.name} ${(size / 1048576).toFixed(2)} MB (includes audio, visuals, video and thumbnails)`);
      if (remove) {
        const after = await lstat(manifestPath);
        if (after.mtimeMs !== before.mtimeMs || after.ino !== before.ino) { console.warn("SKIP changed job", entry.name); continue; }
        await rm(directory, { recursive: true, force: false });
        deleted++;
      }
    } catch (error) {
      console.warn(`SKIP ${entry.name}: ${error.message}`);
    }
  }
  console.log(JSON.stringify({ eligible, eligibleBytes: bytes, deleted, mode: remove ? "delete" : "dry-run" }));
  if (!remove) console.log("No files deleted. Review before using --delete. Run only when media workers are idle.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await cleanup();
}
