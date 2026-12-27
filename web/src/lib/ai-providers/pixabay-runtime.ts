import {
  decryptProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";
import {
  MAX_VISUAL_BYTES,
  rankVisualFiles,
} from "@/lib/youtube/visual-selection";

type PixabayCredential = {
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  status: string;
  is_enabled: boolean;
  consecutive_failures: number;
};

type PixabayVideoFile = {
  url?: string;
  width?: number;
  height?: number;
  size?: number;
};

type PixabayHit = {
  id?: number;
  pageURL?: string;
  duration?: number;
  user?: string;
  userImageURL?: string;
  videos?: {
    large?: PixabayVideoFile;
    medium?: PixabayVideoFile;
    small?: PixabayVideoFile;
    tiny?: PixabayVideoFile;
  };
};

export async function searchPixabayVideoForUser(
  userId: string,
  query: string
) {
  const supabase =
    await createClient();

  const {
    data,
    error,
  } = await supabase
    .from(
      "ai_provider_credentials"
    )
    .select(`
      encrypted_secret,
      encryption_iv,
      encryption_tag,
      status,
      is_enabled,
      consecutive_failures
    `)
    .eq("user_id", userId)
    .eq("provider", "pixabay")
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const credential =
    data as PixabayCredential;

  if (
    credential.status !==
      "connected" ||
    credential.is_enabled ===
      false
  ) {
    return null;
  }

  let apiKey: string;

  try {
    apiKey =
      decryptProviderSecret({
        encryptedSecret:
          credential
            .encrypted_secret,
        encryptionIv:
          credential
            .encryption_iv,
        encryptionTag:
          credential
            .encryption_tag,
      }).trim();
  } catch {
    return null;
  }

  if (!apiKey) {
    return null;
  }

  async function recordFailure(
    errorCode: string
  ) {
    const now =
      new Date().toISOString();

    await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        last_error_code:
          errorCode,
        last_error_at: now,
        consecutive_failures:
          (credential
            .consecutive_failures ??
            0) + 1,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq("provider", "pixabay");
  }

  async function recordSuccess() {
    const now =
      new Date().toISOString();

    await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        last_used_at: now,
        last_error_code: null,
        last_error_at: null,
        consecutive_failures: 0,
        updated_at: now,
      })
      .eq("user_id", userId)
      .eq("provider", "pixabay");
  }

  const url = new URL(
    "https://pixabay.com/api/videos/"
  );

  url.searchParams.set(
    "key",
    apiKey
  );
  url.searchParams.set(
    "q",
    query
  );
  url.searchParams.set(
    "per_page",
    "5"
  );
  url.searchParams.set(
    "safesearch",
    "true"
  );
  url.searchParams.set(
    "video_type",
    "film"
  );

  const response = await fetch(
    url,
    {
      headers: {
        Accept:
          "application/json",
      },
      cache: "no-store",
      signal:
        AbortSignal.timeout(
          25_000
        ),
    }
  );

  if (
    response.status === 400 ||
    response.status === 401 ||
    response.status === 403
  ) {
    await supabase
      .from(
        "ai_provider_credentials"
      )
      .update({
        status: "invalid",
        updated_at:
          new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq(
        "provider",
        "pixabay"
      );

    return null;
  }

  if (!response.ok) {
    await recordFailure(
      `HTTP_${response.status}`
    );

    return null;
  }

  const payload =
    await response.json() as {
      hits?: PixabayHit[];
    };

  for (
    const hit of
      payload.hits ?? []
  ) {
    const candidates = [
      hit.videos?.large,
      hit.videos?.medium,
      hit.videos?.small,
      hit.videos?.tiny,
    ].filter(
      (
        file
      ): file is PixabayVideoFile =>
        Boolean(
          file?.url &&
          file?.width &&
          file?.height &&
          (
            file.width ??
            0
          ) >=
            (
              file.height ??
              0
            )
        )
    );

    const ranked = rankVisualFiles(
      candidates
        .filter(
          (file) =>
            !file.size ||
            file.size <= MAX_VISUAL_BYTES
        )
        .map((file) => ({
          ...file,
          width: file.width ?? null,
          height: file.height ?? null,
        }))
    );
    const selected =
      ranked[0];

    if (
      !selected?.url ||
      !hit.id
    ) {
      continue;
    }

    const {
      error: usageError,
    } = await supabase
      .from(
        "ai_provider_usage_events"
      )
      .insert({
        user_id: userId,
        provider: "pixabay",
        feature:
          "youtube-stock-visual-search",
        model: null,
        generated_images: 0,
        metadata: {
          credentialSource:
            "personal",
          query,
          assetId:
            hit.id,
          endpoint:
            "/api/videos/",
        },
      });

    if (usageError) {
      console.error(
        "Pixabay usage logging failed:",
        usageError
      );
    }

    await recordSuccess();

    return {
      provider:
        "pixabay" as const,
      source:
        "personal" as const,
      video: {
        id: hit.id as number,
        width:
          selected.width ?? 0,
        height:
          selected.height ?? 0,
        duration:
          hit.duration ?? 0,
        url:
          hit.pageURL ?? "",
        user: {
          name:
            hit.user ??
            "Pixabay creator",
          url:
            hit.pageURL ?? "",
        },
        video_files: [],
      },
      file: {
        id: hit.id as number,
        quality: "hd",
        file_type:
          "video/mp4",
        width:
          selected.width ?? null,
        height:
          selected.height ?? null,
        link:
          selected.url,
      },
      fallbackFiles: ranked.slice(1).map((file) => ({
        id: hit.id as number,
        quality: "hd",
        file_type: "video/mp4",
        width: file.width ?? null,
        height: file.height ?? null,
        link: file.url as string,
      })),
    };
  }

  return null;
}
