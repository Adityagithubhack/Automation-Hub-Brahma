// The app icons are stored in the repo as base64 text (the push tooling
// cannot carry binary files), so decode them into real PNG files before
// Next.js builds. Without this the live site serves text at the .png URLs
// and the logo shows as a broken image in email and on the home screen.
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const iconsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

for (const name of await readdir(iconsDir)) {
  if (!name.endsWith(".png")) continue;
  const file = path.join(iconsDir, name);
  const current = await readFile(file);
  if (current.subarray(0, 4).equals(PNG_MAGIC)) continue; // already a real PNG
  const decoded = Buffer.from(current.toString("utf8").trim(), "base64");
  if (!decoded.subarray(0, 4).equals(PNG_MAGIC)) {
    throw new Error(`${name} is neither a PNG nor base64 PNG data`);
  }
  await writeFile(file, decoded);
  console.log(`decoded ${name} (${decoded.length} bytes)`);
}
