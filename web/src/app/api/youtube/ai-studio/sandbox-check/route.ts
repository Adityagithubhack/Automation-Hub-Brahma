import { NextResponse } from "next/server";
import { start } from "workflow/api";

import { createClient } from "@/lib/supabase/server";
import { verifyAiStudioSandbox } from "@/workflows/ai-studio-sandbox";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Preview-only, authenticated smoke test. It never reads or writes user media.
 */
export async function POST() {
  if (process.env.VERCEL_ENV !== "preview") {
    return NextResponse.json({ error: "Preview deployments only." }, { status: 404 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const run = await start(verifyAiStudioSandbox, []);
    return NextResponse.json(
      {
        status: "queued",
        runId: run.runId,
        message: "Workflow + Sandbox smoke test started.",
      },
      { status: 202 },
    );
  } catch (startError) {
    console.error("AI Studio Sandbox smoke test could not start:", startError);
    return NextResponse.json(
      { error: "Could not start the Workflow + Sandbox smoke test." },
      { status: 500 },
    );
  }
}
