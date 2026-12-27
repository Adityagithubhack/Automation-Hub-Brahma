import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

import { createClient } from "@/lib/supabase/server";
import { persistMediaJobFile, restoreMediaJobFile } from "@/lib/youtube/media-object-storage";
import {
  getPexelsRuntimeForUser,
  PexelsRuntimeError,
} from "@/lib/ai-providers/pexels-runtime";
import {
  searchPixabayVideoForUser,
} from "@/lib/ai-providers/pixabay-runtime";
import {
  MAX_VISUAL_BYTES,
  rankVisualFiles,
  visualTooLargeMessage,
} from "@/lib/youtube/visual-selection";
import {
  getProviderStates,
  getRoutedProviderForTask,
} from "@/lib/ai-providers/routing-server";

export const runtime = "nodejs";
export const maxDuration = 300;

type ManifestScene = {
  sceneNumber: number;
  fileName: string;
  durationSeconds: number;
  narration: string;
  visualQuery?: string;
  visualPrompt?: string;
  caption?: string;
  transition?: string;
  visualAsset?: {
    provider:
      | "pexels"
      | "pixabay";
    pexelsVideoId?: number;
    pixabayVideoId?: number;
    fileName: string;
    relativePath: string;
    sourceUrl: string;
    creatorName: string;
    creatorUrl: string;
    width: number;
    height: number;
    durationSeconds: number;
    resolvedQuery: string;
  };
};

type VoiceManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;
  totalDurationSeconds: number;
  scenes: ManifestScene[];
};

type PexelsVideoFile = {
  id: number;
  quality: string;
  file_type: string;
  width: number | null;
  height: number | null;
  link: string;
};

type PexelsVideo = {
  id: number;
  width: number;
  height: number;
  duration: number;
  url: string;
  user: {
    name: string;
    url: string;
  };
  video_files: PexelsVideoFile[];
};

function chooseVideoFiles(video: PexelsVideo) {
  return rankVisualFiles(
    video.video_files.filter(
      (file) => file.file_type === "video/mp4"
    )
  );
}

function sleep(
  milliseconds: number
) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function searchPexelsVideo(
  pexels: Awaited<
    ReturnType<
      typeof getPexelsRuntimeForUser
    >
  > | null,
  query: string,
  userId: string,
  excludedVideoIds:
    Set<number>,
  variationOffset: number,
  options?: {
    /** False when Pexels is pinned: no Pixabay substitution. */
    allowPixabayFallback?: boolean;
  }
) {
  const simplifiedQuery = query
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(" ");

  const searchQueries = Array.from(
    new Set(
      [
        query.trim(),
        simplifiedQuery,
      ].filter(Boolean)
    )
  );

  let lastStatus: number | null = null;
  let lastTransportError:
    string | null = null;

  const retryDelays = [
    1500,
    3000,
    6000,
  ];

  for (
    let attempt = 0;
    pexels && attempt < 4;
    attempt += 1
  ) {
    const searchQuery =
      searchQueries[
        Math.min(
          attempt,
          searchQueries.length - 1
        )
      ];

    const params =
      new URLSearchParams({
        query: searchQuery,
        orientation: "landscape",
        size: "medium",
        per_page: "12",
        page: String(
          1 +
          (
            variationOffset +
            attempt
          ) %
            3
        ),
      });

    let runtimeResult:
      Awaited<
        ReturnType<
          typeof pexels.request
        >
      >;

    try {
      runtimeResult =
        await pexels.request(
          `https://api.pexels.com/v1/videos/search?${params.toString()}`,
          {
            method: "GET",
            headers: {
              Accept:
                "application/json",
            },
          }
        );
    } catch (error) {
      lastTransportError =
        error instanceof Error
          ? error.message
          : "Pexels request failed.";

      if (attempt < 3) {
        await sleep(
          retryDelays[attempt]
        );
        continue;
      }

      break;
    }

    const {
      response,
      source,
    } = runtimeResult;

    if (
      response.status === 401 ||
      response.status === 403
    ) {
      throw new Error(
        "Pexels rejected the connected API key. Reconnect Pexels in AI Providers."
      );
    }

    if (response.ok) {
      const data =
        await response.json() as {
          videos?:
            PexelsVideo[];
        };

      for (
        const video of
          data.videos ?? []
      ) {
        if (
          excludedVideoIds.has(
            video.id
          )
        ) {
          continue;
        }

        const files =
          chooseVideoFiles(video);

        if (files.length) {
          return {
            provider:
              "pexels" as const,
            video,
            file: files[0],
            fallbackFiles: files.slice(1),
            source,
          };
        }
      }

      break;
    }

    lastStatus = response.status;

    const retryable =
      response.status === 429 ||
      response.status >= 500;

    if (
      !retryable ||
      attempt === 3
    ) {
      break;
    }

    await sleep(
      retryDelays[attempt]
    );
  }

  try {
    const pixabay =
      options?.allowPixabayFallback === false
        ? null
        : await searchPixabayVideoForUser(
        userId,
        simplifiedQuery || query
      );

    if (pixabay) {
      return pixabay;
    }
  } catch (error) {
    console.warn(
      "Pixabay visual fallback failed:",
      error
    );
  }

  if (
    lastStatus !== null ||
    lastTransportError
  ) {
    throw new Error(
      "Stock footage provider is temporarily unavailable. Retry the missing visuals."
    );
  }

  return null;
}

export async function POST(request: NextRequest) {
  try {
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

    /*
     * Per-task routing for stock visuals: pinned provider is
     * exclusive; Auto uses Pexels then Pixabay, skipping whichever
     * is switched off / not connected.
     */
    const routedVisualProvider =
      await getRoutedProviderForTask(user.id, "visuals");

    let pexels: Awaited<
      ReturnType<typeof getPexelsRuntimeForUser>
    > | null = null;

    if (routedVisualProvider !== "pixabay") {
      try {
        pexels = await getPexelsRuntimeForUser(user.id, {
          feature: "youtube-stock-visual-search",
        });
      } catch (error) {
        if (routedVisualProvider === "pexels") {
          return NextResponse.json(
            {
              error:
                "Stock visuals are pinned to Pexels, but Pexels is off or not connected. Turn on Pexels in AI Providers or change the routing.",
            },
            { status: 428 }
          );
        }
        if (
          !(
            error instanceof PexelsRuntimeError &&
            (error.code === "PEXELS_NOT_CONNECTED" ||
              error.code === "PEXELS_DISABLED")
          )
        ) {
          throw error;
        }
      }
    }

    if (!pexels && routedVisualProvider !== "pexels") {
      const states = await getProviderStates(user.id);
      const pixabayUsable = states.some(
        (state) =>
          state.provider === "pixabay" &&
          state.connected &&
          state.isEnabled
      );
      if (!pixabayUsable) {
        return NextResponse.json(
          {
            error:
              "No provider is available for stock visuals. Connect and turn on Pexels or Pixabay in AI Providers.",
          },
          { status: 428 }
        );
      }
    }

    const body = (await request.json()) as {
      jobId?: string;
      regenerateAll?: boolean;
      regenerationId?: string;
    };

    const jobId = body.jobId?.trim();

    if (!jobId || !/^[0-9a-f-]{36}$/i.test(jobId)) {
      return NextResponse.json(
        { error: "Invalid video job ID." },
        { status: 400 }
      );
    }

    const jobDirectory = getVideoJobDirectory(jobId);

    const manifestPath = path.join(
      jobDirectory,
      "manifest.json"
    );

    let manifest: VoiceManifest;
    try {
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as VoiceManifest;
    } catch {
      await restoreMediaJobFile(user.id, jobId, "manifest.json", manifestPath);
      manifest = JSON.parse(await readFile(manifestPath, "utf8")) as VoiceManifest;
    }

    if (
      manifest.jobId !== jobId ||
      manifest.userId !== user.id
    ) {
      return NextResponse.json(
        { error: "Video job not found." },
        { status: 404 }
      );
    }

    const { data: project, error: projectError } =
      await supabase
        .from("youtube_ai_projects")
        .select("id, user_id, status")
        .eq("id", manifest.projectId)
        .eq("user_id", user.id)
        .eq("status", "approved")
        .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: "Approved AI Studio project not found." },
        { status: 404 }
      );
    }

    if (!manifest.scenes.length) {
      return NextResponse.json(
        { error: "Voiceover job contains no scenes." },
        { status: 400 }
      );
    }

    const visualsDirectory = path.join(
      jobDirectory,
      "visuals"
    );

    await mkdir(visualsDirectory, {
      recursive: true,
    });

    const regenerateAll =
      body.regenerateAll === true;

    const regenerationId =
      body.regenerationId?.trim() ||
      crypto.randomUUID();

    let variationHash = 0;

    for (const character of regenerationId) {
      variationHash =
        (
          variationHash * 31 +
          character.charCodeAt(0)
        ) >>> 0;
    }

    const excludedVideoIds =
      new Set<number>();

    for (const scene of manifest.scenes) {
      const previousId =
        scene.visualAsset
          ?.pexelsVideoId ??
        scene.visualAsset
          ?.pixabayVideoId;

      if (
        typeof previousId ===
          "number"
      ) {
        excludedVideoIds.add(
          previousId
        );
      }
    }

    let resolvedCount = 0;
    let failedCount = 0;

    const credentialSources =
      new Set<string>();

    const failures: {
      sceneNumber: number;
      reason: string;
    }[] = [];

    for (const scene of manifest.scenes) {
      /*
       * Keep scenes that were already resolved.
       * A retry now processes only missing visuals.
       */
      if (
        scene.visualAsset &&
        !regenerateAll
      ) {
        const relativePath = scene.visualAsset.relativePath;
        const fileName = scene.visualAsset.fileName;
        if (
          typeof relativePath !== "string" ||
          !relativePath.startsWith("visuals/") ||
          relativePath.includes("\\") ||
          relativePath.split("/").some(
            (segment) =>
              !segment ||
              segment === "." ||
              segment === ".." ||
              segment.trim() !== segment
          ) ||
          typeof fileName !== "string" ||
          path.posix.basename(relativePath) !== fileName
        ) {
          throw new Error("Invalid existing visual path in media manifest.");
        }

        const visualPath = path.join(jobDirectory, relativePath);
        try {
          await readFile(visualPath);
        } catch {
          await restoreMediaJobFile(
            user.id,
            jobId,
            relativePath,
            visualPath,
          );
        }

        resolvedCount += 1;
        credentialSources.add(scene.visualAsset.provider);
        continue;
      }

      /*
       * Avoid sending a large burst of requests
       * for long videos.
       */
      await sleep(700);

      const query =
        scene.visualQuery?.trim() ||
        scene.narration
          .replace(/[^\w\s-]/g, "")
          .trim()
          .split(/\s+/)
          .slice(0, 6)
          .join(" ");

      if (!query) {
        failedCount += 1;
        failures.push({
          sceneNumber: scene.sceneNumber,
          reason: "No visual query available.",
        });
        continue;
      }

      try {
        const result =
          await searchPexelsVideo(
            pexels,
            query,
            user.id,
            excludedVideoIds,
            variationHash +
              scene.sceneNumber,
            {
              allowPixabayFallback:
                routedVisualProvider !== "pexels",
            }
          );

        if (!result) {
          failedCount += 1;
          failures.push({
            sceneNumber: scene.sceneNumber,
            reason: "No landscape Pexels video found.",
          });
          continue;
        }

        const {
          video,
          file,
          source:
            credentialSource,
          provider:
            visualProvider,
        } = result;

        credentialSources.add(
          credentialSource
        );

        excludedVideoIds.add(
          video.id
        );

        const candidateFiles = [
          file,
          ...("fallbackFiles" in result
            ? result.fallbackFiles ?? []
            : []),
        ];
        let bytes: Buffer | null = null;
        let chosenFile = file;
        let largestSeen = 0;
        for (const candidate of candidateFiles) {
          const downloadResponse = await fetch(candidate.link, {
            cache: "no-store",
          });
          if (!downloadResponse.ok) {
            throw new Error(
              `Visual download failed with HTTP ${downloadResponse.status}.`
            );
          }
          const declared = Number(
            downloadResponse.headers.get("content-length") ?? 0
          );
          if (declared > MAX_VISUAL_BYTES) {
            largestSeen = Math.max(largestSeen, declared);
            await downloadResponse.body?.cancel().catch(() => {});
            continue;
          }
          const downloaded = Buffer.from(
            await downloadResponse.arrayBuffer()
          );
          if (downloaded.byteLength > MAX_VISUAL_BYTES) {
            largestSeen = Math.max(
              largestSeen,
              downloaded.byteLength
            );
            continue;
          }
          bytes = downloaded;
          chosenFile = candidate;
          break;
        }
        if (!bytes) {
          throw new Error(
            visualTooLargeMessage(largestSeen)
          );
        }

        const visualFileName = `scene-${String(
          scene.sceneNumber
        ).padStart(3, "0")}.mp4`;

        const visualPath = path.join(
          visualsDirectory,
          visualFileName
        );

        await writeFile(visualPath, bytes);

        scene.visualAsset = {
          provider:
            visualProvider,
          pexelsVideoId:
            visualProvider ===
              "pexels"
              ? video.id
              : undefined,
          pixabayVideoId:
            visualProvider ===
              "pixabay"
              ? video.id
              : undefined,
          fileName: visualFileName,
          relativePath: path.posix.join(
            "visuals",
            visualFileName
          ),
          sourceUrl: video.url,
          creatorName: video.user.name,
          creatorUrl: video.user.url,
          width: chosenFile.width ?? video.width,
          height: chosenFile.height ?? video.height,
          durationSeconds: video.duration,
          resolvedQuery: query,
        };

        await persistMediaJobFile(
          user.id,
          jobId,
          scene.visualAsset.relativePath,
          bytes,
        );
        resolvedCount += 1;
      } catch (error) {
        if (
          error instanceof
          PexelsRuntimeError
        ) {
          throw error;
        }

        failedCount += 1;

        failures.push({
          sceneNumber: scene.sceneNumber,
          reason:
            error instanceof Error
              ? error.message
              : "Unknown visual resolver error.",
        });
      }
    }

    const updatedManifest = {
      ...manifest,
      status:
        resolvedCount > 0
          ? "visuals-ready"
          : manifest.status,

      ...(regenerateAll
        ? {
            render: undefined,
            thumbnail: undefined,
          }
        : {}),
      visualResolution: {
        provider:
          "pexels-with-pixabay-fallback",
        credentialSources:
          Array.from(
            credentialSources
          ),
        resolvedCount,
        failedCount,
        resolvedAt:
          new Date().toISOString(),
      },
      scenes: manifest.scenes,
    };

    await writeFile(
      manifestPath,
      JSON.stringify(updatedManifest, null, 2),
      "utf8"
    );

    await persistMediaJobFile(
      user.id,
      jobId,
      "manifest.json",
      await readFile(manifestPath),
    );

    if (regenerateAll) {
      const {
        error:
          projectUpdateError,
      } = await supabase
        .from(
          "youtube_ai_projects"
        )
        .update({
          // Visuals are upstream of music and render.
          music_settings: null,
          bgm_result: null,
          render_result: null,
          updated_at:
            new Date().toISOString(),
        })
        .eq("id", project.id)
        .eq("user_id", user.id);

      if (projectUpdateError) {
        throw projectUpdateError;
      }
    }

    return NextResponse.json({
      jobId,
      status: updatedManifest.status,
      sceneCount: manifest.scenes.length,
      resolvedCount,
      failedCount,
      credentialSources:
        Array.from(
          credentialSources
        ),
      failures,
      regenerated:
        regenerateAll,
      regenerationId,
    });
  } catch (error) {
    if (
      error instanceof
      PexelsRuntimeError
    ) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
        },
        {
          status: error.status,
        }
      );
    }

    console.error(
      "Brahma visual resolver error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Visual resolution failed.",
      },
      { status: 500 }
    );
  }
}
