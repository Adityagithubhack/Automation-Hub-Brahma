import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { createAuthenticatedYouTubeClient } from "@/lib/youtube/client";

type ConnectedChannel = {
  platform_user_id: string;
  platform_username: string;
  is_active: boolean;
};

type YouTubeChannelItem = {
  id?: string;
  snippet?: {
    title?: string;
    thumbnails?: {
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
};

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const { data, error } = await supabase
    .from("connected_accounts")
    .select("platform_user_id, platform_username, is_active")
    .eq("user_id", user.id)
    .eq("platform", "youtube")
    .order("connected_at");

  if (error) {
    return NextResponse.json(
      {
        error:
          "Could not load channels. Check that the channel migration has been applied.",
      },
      { status: 500 }
    );
  }

  const storedChannels = (data ?? []) as ConnectedChannel[];
  const liveChannels = new Map<string, YouTubeChannelItem>();

  if (storedChannels.length > 0) {
    try {
      const youtube = await createAuthenticatedYouTubeClient(
        supabase,
        user.id
      );
      const url = new URL(
        "https://www.googleapis.com/youtube/v3/channels"
      );

      url.searchParams.set("part", "snippet");
      url.searchParams.set(
        "id",
        storedChannels
          .map((channel) => channel.platform_user_id)
          .filter(Boolean)
          .slice(0, 50)
          .join(",")
      );

      const response = await youtube.request(url);
      const payload = await response.json();

      if (response.ok) {
        for (const item of (payload.items ?? []) as YouTubeChannelItem[]) {
          if (item.id) {
            liveChannels.set(item.id, item);
          }
        }
      } else {
        console.warn(
          "Could not refresh YouTube channel identities:",
          payload
        );
      }
    } catch (identityError) {
      // Channel switching must remain available if YouTube identity refresh fails.
      console.warn(
        "YouTube channel identity refresh failed:",
        identityError
      );
    }
  }

  const channels = storedChannels.map((channel) => {
    const live = liveChannels.get(channel.platform_user_id);
    const thumbnails = live?.snippet?.thumbnails;

    return {
      ...channel,
      platform_username:
        live?.snippet?.title ?? channel.platform_username,
      thumbnail:
        thumbnails?.high?.url ??
        thumbnails?.medium?.url ??
        thumbnails?.default?.url ??
        null,
    };
  });

  return NextResponse.json(
    { channels },
    {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    }
  );
}

async function change(
  request: Request,
  disconnect: boolean
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const channelId = body?.channelId;

  if (
    typeof channelId !== "string" ||
    !/^UC[\w-]{22}$/.test(channelId)
  ) {
    return NextResponse.json(
      { error: "Invalid channel ID" },
      { status: 400 }
    );
  }

  if (disconnect) {
    // Local disconnect only. Revoking a shared Google grant could disconnect other channels.
    const { data, error } = await supabase
      .from("connected_accounts")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "youtube")
      .eq("platform_user_id", channelId)
      .select("platform_user_id, is_active");

    if (error) {
      return NextResponse.json(
        { error: "Could not disconnect channel" },
        { status: 500 }
      );
    }

    if (!data?.length) {
      return NextResponse.json(
        { error: "Channel not found" },
        { status: 404 }
      );
    }

    if (data[0]?.is_active) {
      const { data: fallbackChannel } = await supabase
        .from("connected_accounts")
        .select("platform_user_id")
        .eq("user_id", user.id)
        .eq("platform", "youtube")
        .order("connected_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (fallbackChannel?.platform_user_id) {
        const { error: fallbackError } = await supabase.rpc(
          "activate_youtube_channel",
          { channel_id: fallbackChannel.platform_user_id }
        );

        if (fallbackError) {
          console.error(
            "Could not activate fallback YouTube channel:",
            fallbackError
          );
        }
      }
    }
  } else {
    const { error } = await supabase.rpc(
      "activate_youtube_channel",
      { channel_id: channelId }
    );

    if (error) {
      console.error(
        "Could not activate YouTube channel:",
        error
      );

      return NextResponse.json(
        {
          error:
            "Could not switch channel. Refresh and try again.",
          code: "YOUTUBE_CHANNEL_SWITCH_FAILED",
        },
        { status: 409 }
      );
    }
  }

  return NextResponse.json({ success: true });
}

export async function PATCH(request: Request) {
  return change(request, false);
}

export async function DELETE(request: Request) {
  return change(request, true);
}

