import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

import { createClient } from "@/lib/supabase/server";
import {
  getPexelsRuntimeForUser,
  PexelsRuntimeError,
} from "@/lib/ai-providers/pexels-runtime";
import {
  searchPixabayVideoForUser,
} from "@/lib/ai-providers/pixabay-runtime";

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

function chooseVideoFile(video: PexelsVideo) {
  const candidates = video.video_files
    .filter(
      (file) =>
        file.file_type === "video/mp4" &&
        file.width &&
        file.height &&
        file.width >= file.height
    )
    .sort((a, b) => {
      const aWidth = a.width ?? 0;
      const bWidth = b.width ?? 0;

      const aDistance = Math.abs(aWidth - 1920);
      const bDistance = Math.abs(bWidth - 1920);

      return aDistance - bDistance;
    });

  return candidates[0] ?? null;
}

async function searchPexelsVideo(
  pexels: Awaited<
    ReturnType<
      typeof getPexelsRuntimeForUser
    >
  >,
  query: string,
  userId: string
) {
  const params =
    new URLSearchParams({
      query,
      orientation:
        "landscape",
      per_page: "5",
    });

  const {
    response,
    source,
  } = await pexels.request(
    `https://api.pexels.com/v1/videos/search?${params.toString()}`,
    {
      method: "GET",
      headers: {
        Accept:
          "application/json",
      },
    }
  );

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
      const file =
        chooseVideoFile(
          video
        );

      if (file) {
        return {
          provider:
            "pexels" as const,
          video,
          file,
          source,
        };
      }
    }
  }

  const pixabay =
    await searchPixabayVideoForUser(
      userId,
      query
    );

  if (pixabay) {
    return pixabay;
  }

  if (!response.ok) {
    throw new Error(
      `Pexels search failed with HTTP ${response.status}, and Pixabay fallback was unavailable.`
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

    const pexels =
      await getPexelsRuntimeForUser(
        user.id,
        {
          feature:
            "youtube-stock-visual-search",
        }
      );

    const body = (await request.json()) as {
      jobId?: string;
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

    const manifest = JSON.parse(
      await readFile(manifestPath, "utf8")
    ) as VoiceManifest;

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

    let resolvedCount = 0;
    let failedCount = 0;

    const credentialSources =
      new Set<string>();

    const failures: {
      sceneNumber: number;
      reason: string;
    }[] = [];

    for (const scene of manifest.scenes) {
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
            user.id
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

        const downloadResponse = await fetch(file.link, {
          cache: "no-store",
        });

        if (!downloadResponse.ok) {
          throw new Error(
            `Visual download failed with HTTP ${downloadResponse.status}.`
          );
        }

        const bytes = Buffer.from(
          await downloadResponse.arrayBuffer()
        );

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
          width: file.width ?? video.width,
          height: file.height ?? video.height,
          durationSeconds: video.duration,
          resolvedQuery: query,
        };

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
