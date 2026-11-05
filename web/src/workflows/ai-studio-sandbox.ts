import { Sandbox } from "@vercel/sandbox";

/**
 * Sandbox execution belongs in a Workflow step: steps have full Node.js
 * access, while the workflow orchestrator runs in a restricted VM.
 */
async function runSandboxSmokeTest() {
  "use step";

  console.log("Starting Brahma Vercel Sandbox smoke test.");

  const sandbox = await Sandbox.create({
    timeout: 60_000,
    persistent: false,
    resources: { vcpus: 1 },
    networkPolicy: "deny-all",
  });

  try {
    const command = await sandbox.runCommand("node", [
      "-e",
      "process.stdout.write('BRAHMA_SANDBOX_OK')",
    ]);
    const stdout = (await command.stdout()).trim();

    if (command.exitCode !== 0 || stdout !== "BRAHMA_SANDBOX_OK") {
      const stderr = await command.stderr();
      throw new Error(
        `Vercel Sandbox smoke test failed (exit ${command.exitCode}): ${stderr || stdout}`,
      );
    }

    console.log("Brahma Vercel Sandbox smoke test passed.");
    return {
      status: "ok" as const,
      output: stdout,
      sandboxName: sandbox.name,
    };
  } finally {
    await sandbox.stop();
  }
}

/**
 * Small deployment smoke test. It deliberately does not access user media
 * or credentials, and delegates all Node.js SDK work to a retryable step.
 */
export async function verifyAiStudioSandbox() {
  "use workflow";

  return await runSandboxSmokeTest();
}
