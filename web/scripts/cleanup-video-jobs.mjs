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

const entries = await readdir(jobsRoot, {
  withFileTypes: true,
});

const now = Date.now();
const retentionMs =
  RETENTION_HOURS * 60 * 60 * 1000;

let scannedJobs = 0;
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
  `Eligible (>48h): ${eligibleJobs}`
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
