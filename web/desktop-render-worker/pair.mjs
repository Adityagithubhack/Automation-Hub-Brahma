import { hostname, platform as osPlatform } from "node:os";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const apiBase = process.env.BRAHMA_API_BASE_URL?.replace(/\/$/, "");
if (!apiBase || !/^https:\/\//i.test(apiBase)) {
  throw new Error("Set BRAHMA_API_BASE_URL to your HTTPS Brahma deployment URL.");
}

const platformMap = { darwin: "macos", win32: "windows", linux: "linux" };
const platform = platformMap[osPlatform()];
if (!platform) throw new Error(`Unsupported desktop platform: ${osPlatform()}`);

const terminal = createInterface({ input: stdin, output: stdout });
try {
  const code = (await terminal.question("Paste the one-time Brahma pairing code: ")).trim();
  const deviceName = (await terminal.question(`Device name [${hostname()}]: `)).trim() || hostname();
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) {
    throw new Error("Pairing code must be the 32-character code generated in Brahma.");
  }
  if (deviceName.length < 1 || deviceName.length > 100) {
    throw new Error("Device name must be between 1 and 100 characters.");
  }

  const response = await fetch(`${apiBase}/api/youtube/ai-studio/render-workers/pairing`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code, deviceName, platform }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Pairing failed (${response.status}).`);

  console.log("");
  console.log(`Paired device: ${body.device?.device_name || deviceName}`);
  console.log(`Platform: ${body.device?.platform || platform}`);
  console.log("");
  console.log("DEVICE CREDENTIAL (shown once; do not share it):");
  console.log(body.credential);
  console.log("");
  console.log("Store this credential in your operating system's secure credential store before running the worker.");
  console.log("Do not paste it into chat, commit it, or put it in shell history.");
} finally {
  terminal.close();
}
