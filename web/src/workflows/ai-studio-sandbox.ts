import { Sandbox } from "@vercel/sandbox";

/**
 * Small deployment smoke test for the Workflow + Sandbox integration.
 * This deliberately does not access project media or credentials.
 */
export async function verifyAiStudioSandbox() {
  "use workflow";

  const sandbox = await Sandbox.create({
    timeout: 60_000,
    persistent: false,
    resources: { vcpus: 1 },
  });

  try {
    const command = await sandbox.runCommand("node", [
      "-e",
      "process.stdout.write('BRAHMA_SANDBOX_OK')",
    ]);
    const stdout = (await command.stdout()).trim();

    if (command.exitCode !== 0 || stdout !== "BRAHMA_SANDBOX_OK") {
      throw new Error(
        `Vercel Sandbox smoke test failed (exit ${command.exitCode}): ${stdout}`,
      );
    }

    return {
      status: "ok" as const,
      output: stdout,
      sandboxName: sandbox.name,
    };
  } finally {
    await sandbox.stop();
  }
}
