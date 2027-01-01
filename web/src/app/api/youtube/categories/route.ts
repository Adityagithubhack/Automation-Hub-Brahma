import { NextRequest, NextResponse } from "next/server";
import type { YouTubeCategoryItem } from "@/lib/youtube/api-types";
import { createClient } from "@/lib/supabase/server";

type YouTubeAccount = {
  platform_user_id: string;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
};

async function refreshYouTubeAccessToken(refreshToken: string) {
  const clientId = process.env.GOOGLE_YOUTUBE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_YOUTUBE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth credentials are not configured.");
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data?.error_description ??
        data?.error ??
        "Failed to refresh YouTube access token."
    );
  }

  return {
    accessToken: data.access_token as string,
    expiresIn: Number(data.expires_in ?? 3600),
  };
}

type CategoryAvailability = {
  available: boolean;
  checkedAt: number;
};

const categoryAvailabilityCache = new Map<
  string,
  CategoryAvailability
>();

const CATEGORY_CACHE_TTL = 30 * 60 * 1000;

async function checkTrendAvailability(
  accessToken: string,
  region: string,
  categoryId: string
) {
  const cacheKey = `${region}:${categoryId}`;
  const cached = categoryAvailabilityCache.get(cacheKey);

  if (
    cached &&
    Date.now() - cached.checkedAt < CATEGORY_CACHE_TTL
  ) {
    return cached.available;
  }

  const url = new URL(
    "https://www.googleapis.com/youtube/v3/videos"
  );

  url.searchParams.set("part", "id");
  url.searchParams.set("chart", "mostPopular");
  url.searchParams.set("regionCode", region);
  url.searchParams.set("videoCategoryId", categoryId);
  url.searchParams.set("maxResults", "1");

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const data = await response.json();

  const available =
    response.ok &&
    Array.isArray(data.items) &&
    data.items.length > 0;

  categoryAvailabilityCache.set(cacheKey, {
    available,
    checkedAt: Date.now(),
  });

  return available;
}

async function fetchCategories(accessToken: string, region: string) {
  const url = new URL(
    "https://www.googleapis.com/youtube/v3/videoCategories"
  );

  url.searchParams.set("part", "snippet");
  url.searchParams.set("regionCode", region);

  return fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const region = (
      searchParams.get("region") ?? "IN"
    ).toUpperCase();

    if (!/^[A-Z]{2}$/.test(region)) {
      return NextResponse.json(
        { error: "Invalid region code." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const userId = user.id;

    const { data: account, error: accountError } =
      await supabase
        .from("connected_accounts")
        .select(
          "platform_user_id, access_token, refresh_token, token_expires_at"
        )
        .eq("user_id", userId)
        .eq("platform", "youtube")
      .eq("is_active", true)
        .single<YouTubeAccount>();

    if (accountError || !account?.access_token) {
      return NextResponse.json(
        {
          error: "YouTube account is not connected.",
          reconnectRequired: true,
          neverConnected: true,
        },
        { status: 401 }
      );
    }

    let accessToken = account.access_token;
    const refreshToken = account.refresh_token;

    const expiresAt = account.token_expires_at
      ? new Date(account.token_expires_at).getTime()
      : 0;

    const tokenExpired =
      expiresAt > 0 &&
      Date.now() >= expiresAt - 60_000;

    async function persistRefreshedToken() {
      if (!refreshToken) {
        throw new Error(
          "YouTube refresh token is unavailable."
        );
      }

      const refreshed =
        await refreshYouTubeAccessToken(
          refreshToken
        );

      accessToken = refreshed.accessToken;

      const newExpiry = new Date(
        Date.now() + refreshed.expiresIn * 1000
      ).toISOString();

      const { error: updateError } =
        await supabase
          .from("connected_accounts")
          .update({
            access_token: accessToken,
            token_expires_at: newExpiry,
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", userId)
          .eq("platform", "youtube")
      .eq("platform_user_id", account!.platform_user_id);

      if (updateError) {
        console.error(
          "Failed to persist refreshed token:",
          updateError
        );
      }
    }

    if (tokenExpired && account.refresh_token) {
      await persistRefreshedToken();
    }

    let youtubeResponse =
      await fetchCategories(accessToken, region);

    if (
      youtubeResponse.status === 401 &&
      account.refresh_token
    ) {
      await persistRefreshedToken();

      youtubeResponse =
        await fetchCategories(accessToken, region);
    }

    const youtubeData =
      await youtubeResponse.json();

    if (!youtubeResponse.ok) {
      return NextResponse.json(
        {
          error:
            youtubeData?.error?.message ??
            "Failed to fetch YouTube categories.",
          reconnectRequired:
            youtubeResponse.status === 401,
        },
        { status: youtubeResponse.status }
      );
    }

    const assignableCategories = (
      youtubeData.items ?? []
    ).filter(
      (item: YouTubeCategoryItem) =>
        item.snippet?.assignable === true
    );

    const categories = await Promise.all(
      assignableCategories.map(async (item: YouTubeCategoryItem) => {
        const trendAvailable =
          await checkTrendAvailability(
            accessToken,
            region,
            item.id
          );

        return {
          id: item.id,
          title:
            item.snippet?.title ??
            "Unknown category",
          assignable: true,
          trendAvailable,
        };
      })
    );

    return NextResponse.json({
      region,
      totalCategories: categories.length,
      availableTrendCategories:
        categories.filter(
          (category) => category.trendAvailable
        ).length,
      categories,
    });
  } catch (error) {
    console.error(
      "YouTube categories route error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected server error.",
      },
      { status: 500 }
    );
  }
}
