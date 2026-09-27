import { createClient } from "@supabase/supabase-js";
import {
  readdir,
  readFile,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";

const RETENTION_HOURS = 48;
const DELETE_MODE = process.argv.includes("--delete");

const jobsRoot = path.resolve(
  process.cwd(),
  "..",
  ".brahma",
  "video-jobs"
);

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL;

const serviceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(
    "Supabase environment variables are missing."
  );
}

if (
  !jobsRoot.endsWith(
    path.join(".brahma", "video-jobs")
  )
) {
  throw new Error(
    `Unsafe cleanup root rejected: ${jobsRoot}`
  );
}

const supabase = createClient(
  supabaseUrl,
  serviceRoleKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

function extractJobId(value) {
  if (!value) {
    return null;
  }

  if (typeof value === "string") {
    try {
      return extractJobId(JSON.parse(value));
    } catch {
      return null;
    }
  }

  if (
    typeof value === "object" &&
    typeof value.jobId === "string"
  ) {
    return value.jobId;
  }

  return null;
}

async function directorySize(directory) {
  let total = 0;

  const entries = await readdir(directory, {
    withFileTypes: true,
  });

  for (const entry of entries) {
    const entryPath = path.join(
      directory,
      entry.name
    );

    if (entry.isDirectory()) {
      total += await directorySize(entryPath);
    } else if (entry.isFile()) {
      total += (await stat(entryPath)).size;
    }
  }

  return total;
}

function formatBytes(bytes) {
  const units = [
    "B",
    "KB",
    "MB",
    "GB",
    "TB",
  ];

  let value = bytes;
  let unitIndex = 0;

  while (
    value >= 1024 &&
    unitIndex < units.length - 1
  ) {
    value /= 1024;
    unitIndex += 1;
  }

  return `${value.toFixed(
    unitIndex === 0 ? 0 : 1
  )} ${units[unitIndex]}`;
}

async function getJobTimestamp(jobDirectory) {
  const manifestPath = path.join(
    jobDirectory,
    "manifest.json"
  );

  try {
    const manifestStats = await stat(
      manifestPath
    );

    return manifestStats.mtimeMs;
  } catch {
    const directoryStats = await stat(
      jobDirectory
    );

    return directoryStats.mtimeMs;
  }
}

async function getManifestStatus(
  jobDirectory
) {
  try {
    const raw = await readFile(
      path.join(
        jobDirectory,
        "manifest.json"
      ),
      "utf8"
    );

    const manifest = JSON.parse(raw);

    return typeof manifest?.status === "string"
      ? manifest.status
      : "unknown";
  } catch {
    return "missing-manifest";
  }
}

console.log(
  `\nBrahma Media Cleanup — ${
    DELETE_MODE ? "DELETE MODE" : "DRY RUN"
  }`
);

console.log(`Root: ${jobsRoot}`);
console.log(
  `Retention: ${RETENTION_HOURS} hours\n`
);

const {
  data: projects,
  error: projectError,
} = await supabase
  .from("youtube_ai_projects")
  .select(
    "voiceover_result,render_result"
  );

if (projectError) {
  throw new Error(
    `Could not read protected project jobs: ${projectError.message}`
  );
}

const protectedJobIds = new Set();

for (const project of projects ?? []) {
  const voiceJobId = extractJobId(
    project.voiceover_result
  );

  const renderJobId = extractJobId(
    project.render_result
  );

  if (voiceJobId) {
    protectedJobIds.add(voiceJobId);
  }

  if (renderJobId) {
    protectedJobIds.add(renderJobId);
  }
}

console.log(
  `Protected DB-linked jobs: ${protectedJobIds.size}\n`
);

const entries = await readdir(jobsRoot, {
  withFileTypes: true,
});

const now = Date.now();
const retentionMs =
  RETENTION_HOURS * 60 * 60 * 1000;

let scannedJobs = 0;
let protectedJobs = 0;
let eligibleJobs = 0;
let eligibleBytes = 0;
let deletedJobs = 0;
let deletedBytes = 0;

for (const entry of entries) {
  if (!entry.isDirectory()) {
    continue;
  }

  scannedJobs += 1;

  const jobId = entry.name;
  const jobDirectory = path.join(
    jobsRoot,
    jobId
  );

  if (protectedJobIds.has(jobId)) {
    protectedJobs += 1;

    console.log(
      `KEEP      ${jobId}  DB-linked`
    );

    continue;
  }

  const timestamp =
    await getJobTimestamp(jobDirectory);

  const ageHours =
    (now - timestamp) /
    (60 * 60 * 1000);

  if (ageHours < RETENTION_HOURS) {
    console.log(
      `KEEP      ${jobId}  ${ageHours.toFixed(
        1
      )}h old`
    );

    continue;
  }

  const size =
    await directorySize(jobDirectory);

  const status =
    await getManifestStatus(jobDirectory);

  eligibleJobs += 1;
  eligibleBytes += size;

  console.log(
    `${DELETE_MODE ? "DELETE" : "ELIGIBLE"}  ${jobId}  ${ageHours.toFixed(
      1
    )}h  ${formatBytes(size)}  ${status}`
  );

  if (DELETE_MODE) {
    await rm(jobDirectory, {
      recursive: true,
      force: true,
    });

    deletedJobs += 1;
    deletedBytes += size;
  }
}

console.log("\n===== SUMMARY =====");
console.log(`Scanned: ${scannedJobs}`);
console.log(
  `Protected DB-linked: ${protectedJobs}`
);
console.log(
  `Eligible (>48h, unreferenced): ${eligibleJobs}`
);
console.log(
  `Eligible storage: ${formatBytes(
    eligibleBytes
  )}`
);

if (DELETE_MODE) {
  console.log(
    `Deleted: ${deletedJobs}`
  );
  console.log(
    `Freed: ${formatBytes(deletedBytes)}`
  );
} else {
  console.log(
    "\nDRY RUN ONLY — nothing was deleted."
  );
  console.log(
    "Use --delete only after reviewing this list."
  );
}
