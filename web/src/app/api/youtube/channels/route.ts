import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabase.from("connected_accounts")
    .select("platform_user_id, platform_username, is_active")
    .eq("user_id", user.id).eq("platform", "youtube").order("connected_at");
  if (error) return NextResponse.json({ error: "Could not load channels. Check that the channel migration has been applied." }, { status: 500 });
  return NextResponse.json({ channels: data }, { headers: { "Cache-Control": "private, no-store" } });
}

async function change(request: Request, disconnect: boolean) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const channelId = body?.channelId;
  if (typeof channelId !== "string" || !/^UC[\w-]{22}$/.test(channelId)) return NextResponse.json({ error: "Invalid channel ID" }, { status: 400 });
  if (disconnect) {
    // Local disconnect only. Revoking a shared Google grant could disconnect other channels.
    const { data, error } = await supabase.from("connected_accounts").delete()
      .eq("user_id", user.id).eq("platform", "youtube").eq("platform_user_id", channelId)
      .select("platform_user_id");
    if (error) return NextResponse.json({ error: "Could not disconnect channel" }, { status: 500 });
    if (!data?.length) return NextResponse.json({ error: "Channel not found" }, { status: 404 });
  } else {
    const { error } = await supabase.rpc("activate_youtube_channel", { channel_id: channelId });
    if (error) return NextResponse.json({ error: "Could not switch channel" }, { status: 409 });
  }
  return NextResponse.json({ success: true });
}
export async function PATCH(request: Request) { return change(request, false); }
export async function DELETE(request: Request) { return change(request, true); }
