import { NextResponse } from "next/server";

import {
  DEFAULT_WORKSPACE_PREFERENCES,
  isWorkspaceTab,
  normalizeWorkspacePreferences,
} from "@/lib/workspace-preferences";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type SettingsRow = {
  start_tab: string;
  remember_last_tab: boolean;
  density: string;
  reduce_motion: boolean;
};

function fromRow(row: SettingsRow | null) {
  if (!row) return DEFAULT_WORKSPACE_PREFERENCES;
  return normalizeWorkspacePreferences({
    startTab: isWorkspaceTab(row.start_tab) ? row.start_tab : undefined,
    rememberLastTab: row.remember_last_tab,
    density: row.density === "compact" ? "compact" : "comfortable",
    reduceMotion: row.reduce_motion,
  });
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("workspace_settings")
      .select("start_tab,remember_last_tab,density,reduce_motion")
      .eq("user_id", user.id)
      .maybeSingle<SettingsRow>();

    if (error) throw error;
    return NextResponse.json({ settings: fromRow(data) });
  } catch (error) {
    console.error("Workspace settings load failed:", error);
    return NextResponse.json({ error: "Workspace settings could not be loaded." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    if (!isWorkspaceTab(body?.startTab)) {
      return NextResponse.json({ error: "Choose a valid default start page." }, { status: 400 });
    }
    if (typeof body?.rememberLastTab !== "boolean" || typeof body?.reduceMotion !== "boolean") {
      return NextResponse.json({ error: "Invalid workspace preference values." }, { status: 400 });
    }
    if (body?.density !== "comfortable" && body?.density !== "compact") {
      return NextResponse.json({ error: "Choose a valid interface density." }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("workspace_settings")
      .upsert({
        user_id: user.id,
        start_tab: body.startTab,
        remember_last_tab: body.rememberLastTab,
        density: body.density,
        reduce_motion: body.reduceMotion,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" })
      .select("start_tab,remember_last_tab,density,reduce_motion")
      .single<SettingsRow>();

    if (error) throw error;
    return NextResponse.json({ settings: fromRow(data) });
  } catch (error) {
    console.error("Workspace settings save failed:", error);
    return NextResponse.json({ error: "Workspace settings could not be saved." }, { status: 500 });
  }
}
