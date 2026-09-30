import {
  mkdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";
import sharp from "sharp";

import {
  decryptProviderSecret,
} from "@/lib/ai-providers/credentials";
import { createClient } from "@/lib/supabase/server";
import {
  tryOptionalImageProviders,
} from "@/lib/ai-providers/image-fallback-runtime";
import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";

export const runtime = "nodejs";
export const maxDuration = 60;

const POLLINATIONS_MODEL = "flux";
const MAX_PROVIDER_IMAGE_BYTES =
  25 * 1024 * 1024;

type GenerateThumbnailRequest = {
  jobId?: string;
};

type ThumbnailManifest = {
  provider:
    | "creator-upload"
    | "ai-generated";
  fileName: string;
  relativePath: string;
  width: number;
  height: number;
  model?: string;
  createdAt: string;
};

type JobManifest = {
  jobId: string;
  userId: string;
  projectId: string;
  status: string;
  thumbnail?: ThumbnailManifest;
};

type PollinationsCredential = {
  encrypted_secret: string;
  encryption_iv: string;
  encryption_tag: string;
  status: string;
  expires_at: string | null;
};

class ThumbnailGenerationError extends Error {
  status: number;
  code: string;

  constructor(
    code: string,
    message: string,
    status: number
  ) {
    super(message);
    this.name =
      "ThumbnailGenerationError";
    this.code = code;
    this.status = status;
  }
}

function buildThumbnailPrompt(project: {
  source_video_title: string | null;
  recommended_angle: string | null;
  generated_script: unknown;
}) {
  const scriptContext =
    JSON.stringify(
      project.generated_script ?? {}
    )
      .replace(/\s+/g, " ")
      .slice(0, 2200);

  return [
    "Create a professional high-click-through YouTube thumbnail in 16:9 landscape format.",
    "Use one clear focal subject, cinematic lighting, strong contrast, bold composition and clean visual hierarchy.",
    "Make it understandable instantly on a small mobile screen.",
    "Leave some clean negative space where the creator may add title text later.",
    "Do not generate written text, captions, logos, watermarks, UI screenshots or misleading claims.",
    "Do not imitate a specific creator or copyrighted thumbnail.",
    `Video topic: ${
      project.source_video_title ||
      "YouTube educational video"
    }.`,
    `Approved creative angle: ${
      project.recommended_angle ||
      "Clear, engaging and informative"
    }.`,
    `Script context: ${scriptContext}`,
  ].join(" ");
}

async function compressThumbnail(
  inputBuffer: Buffer
) {
  const qualities = [88, 76, 64];

  for (const quality of qualities) {
    const outputBuffer =
      await sharp(inputBuffer, {
        failOn: "error",
      })
        .rotate()
        .resize(1280, 720, {
          fit: "cover",
          position: "centre",
        })
        .jpeg({
          quality,
          mozjpeg: true,
        })
        .toBuffer();

    if (
      outputBuffer.length <=
      2 * 1024 * 1024
    ) {
      return outputBuffer;
    }
  }

  throw new ThumbnailGenerationError(
    "THUMBNAIL_TOO_LARGE",
    "Generated thumbnail could not be compressed below YouTube's size limit.",
    502
  );
}

export async function POST(
  request: Request
) {
  try {
    const supabase =
      await createClient();

    const {
      data: { user },
      error: authError,
    } =
      await supabase.auth.getUser();

    if (
      authError ||
      !user
    ) {
      return NextResponse.json(
        {
          error:
            "Authentication required.",
        },
        { status: 401 }
      );
    }

    const body =
      (await request.json()) as
        GenerateThumbnailRequest;

    const jobId =
      body.jobId?.trim() ?? "";

    if (
      !jobId ||
      !/^[0-9a-f-]{36}$/i.test(
        jobId
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Valid jobId is required.",
        },
        { status: 400 }
      );
    }

    const jobDirectory =
      getVideoJobDirectory(jobId);

    const manifestPath =
      path.join(
        jobDirectory,
        "manifest.json"
      );

    let manifest: JobManifest;

    try {
      manifest = JSON.parse(
        await readFile(
          manifestPath,
          "utf8"
        )
      ) as JobManifest;
    } catch {
      throw new ThumbnailGenerationError(
        "VIDEO_JOB_NOT_FOUND",
        "Video job was not found.",
        404
      );
    }

    if (
      manifest.jobId !== jobId ||
      manifest.userId !== user.id
    ) {
      throw new ThumbnailGenerationError(
        "VIDEO_JOB_NOT_FOUND",
        "Video job was not found.",
        404
      );
    }

    if (
      manifest.status !==
      "render-ready"
    ) {
      throw new ThumbnailGenerationError(
        "VIDEO_NOT_READY",
        "Render the final video before generating a thumbnail.",
        409
      );
    }

    const {
      data: project,
      error: projectError,
    } = await supabase
      .from("youtube_ai_projects")
      .select(`
        id,
        status,
        source_video_title,
        recommended_angle,
        generated_script,
        render_result
      `)
      .eq(
        "id",
        manifest.projectId
      )
      .eq(
        "user_id",
        user.id
      )
      .eq(
        "status",
        "approved"
      )
      .maybeSingle();

    if (
      projectError ||
      !project
    ) {
      throw new ThumbnailGenerationError(
        "PROJECT_NOT_FOUND",
        "Approved AI Studio project was not found.",
        404
      );
    }

    if (
      project.render_result?.jobId !==
      jobId
    ) {
      throw new ThumbnailGenerationError(
        "RENDER_MISMATCH",
        "Thumbnail job does not match the current render.",
        409
      );
    }

    const {
      data: credentialData,
      error: credentialError,
    } = await supabase
      .from(
        "ai_provider_credentials"
      )
      .select(`
        encrypted_secret,
        encryption_iv,
        encryption_tag,
        status,
        expires_at
      `)
      .eq(
        "user_id",
        user.id
      )
      .eq(
        "provider",
        "pollinations"
      )
      .maybeSingle();

    if (credentialError) {
      throw new ThumbnailGenerationError(
        "POLLINATIONS_LOOKUP_FAILED",
        "Failed to load your Pollinations connection.",
        500
      );
    }

    const credential =
      credentialData as
        PollinationsCredential | null;

    if (
      !credential ||
      credential.status !==
        "connected"
    ) {
      throw new ThumbnailGenerationError(
        "POLLINATIONS_NOT_CONNECTED",
        "Connect your Pollinations account in AI Providers before generating a thumbnail.",
        428
      );
    }

    if (
      credential.expires_at &&
      new Date(
        credential.expires_at
      ).getTime() <= Date.now()
    ) {
      await supabase
        .from(
          "ai_provider_credentials"
        )
        .update({
          status: "expired",
          updated_at:
            new Date().toISOString(),
        })
        .eq(
          "user_id",
          user.id
        )
        .eq(
          "provider",
          "pollinations"
        );

      throw new ThumbnailGenerationError(
        "POLLINATIONS_EXPIRED",
        "Your Pollinations connection has expired. Reconnect it in AI Providers.",
        428
      );
    }

    let pollinationsToken: string;

    try {
      pollinationsToken =
        decryptProviderSecret({
          encryptedSecret:
            credential.encrypted_secret,
          encryptionIv:
            credential.encryption_iv,
          encryptionTag:
            credential.encryption_tag,
        }).trim();
    } catch {
      throw new ThumbnailGenerationError(
        "POLLINATIONS_DECRYPT_FAILED",
        "Your Pollinations connection could not be loaded. Reconnect it in AI Providers.",
        500
      );
    }

    if (!pollinationsToken) {
      throw new ThumbnailGenerationError(
        "POLLINATIONS_TOKEN_EMPTY",
        "Your Pollinations token is unavailable. Reconnect Pollinations.",
        500
      );
    }

    const prompt =
      buildThumbnailPrompt(project);

    const generationUrl =
      new URL(
        `https://gen.pollinations.ai/image/${encodeURIComponent(
          prompt
        )}`
      );

    generationUrl.searchParams.set(
      "model",
      POLLINATIONS_MODEL
    );
    generationUrl.searchParams.set(
      "width",
      "1280"
    );
    generationUrl.searchParams.set(
      "height",
      "720"
    );
    generationUrl.searchParams.set(
      "nologo",
      "true"
    );
    generationUrl.searchParams.set(
      "safe",
      "true"
    );
    generationUrl.searchParams.set(
      "private",
      "true"
    );

    let providerResponse:
      Response | null = null;

    let pollinationsError:
      unknown = null;

    try {
      providerResponse =
        await fetch(
          generationUrl,
          {
            method: "GET",
            headers: {
              Authorization:
                `Bearer ${pollinationsToken}`,
              Accept: "image/*",
            },
            cache: "no-store",
            signal:
              AbortSignal.timeout(
                50_000
              ),
          }
        );
    } catch (error) {
      pollinationsError =
        error;
    }

    let providerBuffer:
      Buffer | null = null;

    let thumbnailProvider:
      | "pollinations"
      | "stability"
      | "replicate" =
      "pollinations";

    let thumbnailModel =
      POLLINATIONS_MODEL;

    let thumbnailCredentialSource:
      | "personal-oauth"
      | "personal" =
      "personal-oauth";

    if (
      providerResponse?.ok
    ) {
      const contentType =
        providerResponse.headers
          .get("content-type") ??
        "";

      const contentLength =
        Number(
          providerResponse.headers
            .get(
              "content-length"
            ) ?? 0
        );

      if (
        !contentType.startsWith(
          "image/"
        ) ||
        contentLength >
          MAX_PROVIDER_IMAGE_BYTES
      ) {
        throw new ThumbnailGenerationError(
          "INVALID_PROVIDER_OUTPUT",
          "Pollinations returned an invalid image.",
          502
        );
      }

      providerBuffer =
        Buffer.from(
          await providerResponse
            .arrayBuffer()
        );
    } else {
      if (
        providerResponse &&
        (
          providerResponse.status ===
            401 ||
          providerResponse.status ===
            403
        )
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
          .eq(
            "user_id",
            user.id
          )
          .eq(
            "provider",
            "pollinations"
          );

        throw new ThumbnailGenerationError(
          "POLLINATIONS_INVALID",
          "Pollinations rejected your connection. Reconnect it in AI Providers.",
          428
        );
      }

      const fallback =
        await tryOptionalImageProviders(
          user.id,
          prompt,
          "youtube-ai-thumbnail"
        );

      if (fallback) {
        providerBuffer =
          fallback.buffer;
        thumbnailProvider =
          fallback.provider;
        thumbnailModel =
          fallback.model;
        thumbnailCredentialSource =
          fallback
            .credentialSource;
      } else {
        const providerMessage =
          providerResponse
            ? (
                await providerResponse
                  .text()
                  .catch(() => "")
              )
                .trim()
                .slice(0, 500)
            : "";

        if (
          providerResponse?.status ===
            402
        ) {
          throw new ThumbnailGenerationError(
            "POLLINATIONS_BUDGET_EXHAUSTED",
            "Pollinations and connected optional image providers could not generate this thumbnail.",
            402
          );
        }

        throw new ThumbnailGenerationError(
          "IMAGE_GENERATION_FAILED",
          providerMessage ||
            (
              pollinationsError instanceof
              Error
                ? pollinationsError.message
                : "All connected image providers failed."
            ),
          502
        );
      }
    }

    if (
      !providerBuffer ||
      providerBuffer.length === 0 ||
      providerBuffer.length >
        MAX_PROVIDER_IMAGE_BYTES
    ) {
      throw new ThumbnailGenerationError(
        "INVALID_PROVIDER_IMAGE_SIZE",
        "The image provider returned an invalid image.",
        502
      );
    }

    const outputBuffer =
      await compressThumbnail(
        providerBuffer
      );

    const thumbnailDirectory =
      path.join(
        jobDirectory,
        "thumbnail"
      );

    await mkdir(
      thumbnailDirectory,
      {
        recursive: true,
      }
    );

    const fileName =
      "thumbnail.jpg";

    const outputPath =
      path.join(
        thumbnailDirectory,
        fileName
      );

    await writeFile(
      outputPath,
      outputBuffer
    );

    const generatedAt =
      new Date().toISOString();

    const thumbnail:
      ThumbnailManifest = {
      provider: "ai-generated",
      fileName,
      relativePath:
        path.posix.join(
          "thumbnail",
          fileName
        ),
      width: 1280,
      height: 720,
      model: thumbnailModel,
      createdAt: generatedAt,
    };

    await writeFile(
      manifestPath,
      JSON.stringify(
        {
          ...manifest,
          thumbnail,
        },
        null,
        2
      ),
      "utf8"
    );

    const {
      error: usageError,
    } = await supabase
      .from(
        "ai_provider_usage_events"
      )
      .insert({
        user_id: user.id,
        provider: thumbnailProvider,
        feature:
          "youtube-ai-thumbnail",
        model:
          POLLINATIONS_MODEL,
        generated_images: 1,
        metadata: {
          jobId,
          projectId:
            project.id,
          credentialSource:
            thumbnailCredentialSource,
          width: 1280,
          height: 720,
          bytes:
            outputBuffer.length,
        },
      });

    if (usageError) {
      console.error(
        "Pollinations usage logging failed:",
        usageError
      );
    }

    return NextResponse.json({
      success: true,
      provider: thumbnailProvider,
      credentialSource:
        thumbnailCredentialSource,
      generatedAt,
      thumbnail: {
        ...thumbnail,
        bytes:
          outputBuffer.length,
      },
    });
  } catch (error) {
    console.error(
      "Brahma AI thumbnail generation error:",
      error
    );

    if (
      error instanceof
      ThumbnailGenerationError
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

    if (
      error instanceof Error &&
      error.name ===
        "TimeoutError"
    ) {
      return NextResponse.json(
        {
          error:
            "Pollinations took too long to generate the thumbnail. Try again.",
          code:
            "POLLINATIONS_TIMEOUT",
        },
        { status: 504 }
      );
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "AI thumbnail generation failed.",
      },
      { status: 500 }
    );
  }
}
