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
  getGroqRuntimeForUser,
} from "@/lib/ai-providers/groq-runtime";
import {
  tryOptionalImageProviders,
} from "@/lib/ai-providers/image-fallback-runtime";
import {
  getRoutedProviderForTask,
} from "@/lib/ai-providers/routing-server";
import {
  getVideoJobDirectory,
} from "@/lib/youtube/media-storage";
import {
  persistMediaJobFile,
  restoreMediaJobFile,
} from "@/lib/youtube/media-object-storage";

export const runtime = "nodejs";
export const maxDuration = 120;

const POLLINATIONS_MODEL = "flux";
const MAX_PROVIDER_IMAGE_BYTES =
  25 * 1024 * 1024;

type GenerateThumbnailRequest = {
  jobId?: string;
  title?: string;
  description?: string;
  tags?: string[];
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
  is_enabled: boolean;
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


type ThumbnailLayout =
  | "left"
  | "right"
  | "top"
  | "bottom";

type ThumbnailTextStyle =
  | "cinematic"
  | "boxed"
  | "outline"
  | "split"
  | "minimal";

type ThumbnailCreativePlan = {
  headline: string;
  visualConcept: string;
  focalSubject: string;
  setting: string;
  emotion: string;
  layout: ThumbnailLayout;
  textStyle: ThumbnailTextStyle;
  accentColor: string;
  visualMode: string;
};

const thumbnailPlanSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    headline: {
      type: "string",
    },
    visualConcept: {
      type: "string",
    },
    focalSubject: {
      type: "string",
    },
    setting: {
      type: "string",
    },
    emotion: {
      type: "string",
    },
  },
  required: [
    "headline",
    "visualConcept",
    "focalSubject",
    "setting",
    "emotion",
  ],
};

function escapeThumbnailXml(
  value: string
) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function significantWords(
  value: string
) {
  const ignored = new Set([
    "a",
    "an",
    "and",
    "are",
    "at",
    "be",
    "by",
    "for",
    "from",
    "how",
    "in",
    "is",
    "it",
    "of",
    "on",
    "or",
    "that",
    "the",
    "this",
    "to",
    "was",
    "were",
    "what",
    "when",
    "where",
    "why",
    "with",
    "your",
  ]);

  return value
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[^a-zA-Z0-9'\-\s]/g, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter(Boolean)
    .filter(
      (word) =>
        !ignored.has(
          word.toLowerCase()
        )
    );
}

function fallbackHeadline(
  title: string
) {
  const mainClause =
    title
      .split(/[|:—–!?]/)
      .map((part) => part.trim())
      .find(Boolean) ||
    title;

  const words =
    significantWords(mainClause)
      .slice(0, 5);

  if (words.length < 2) {
    return "WATCH THIS";
  }

  return words
    .join(" ")
    .toUpperCase();
}

function normalizeAiHeadline(
  candidate: unknown,
  title: string,
  description: string
) {
  const raw =
    typeof candidate === "string"
      ? candidate
          .replace(/["“”]/g, "")
          .replace(/\s+/g, " ")
          .trim()
      : "";

  const words =
    raw
      .split(/\s+/)
      .map((word) =>
        word.replace(
          /[^a-zA-Z0-9'\-]/g,
          ""
        )
      )
      .filter(Boolean);

  if (
    words.length < 2 ||
    words.length > 5
  ) {
    return fallbackHeadline(title);
  }

  const contextWords =
    new Set(
      significantWords(
        title + " " + description
      ).map((word) =>
        word.toLowerCase()
      )
    );

  const related =
    words.some((word) =>
      contextWords.has(
        word.toLowerCase()
      )
    );

  if (!related) {
    return fallbackHeadline(title);
  }

  return words
    .join(" ")
    .toUpperCase();
}

function designForSeed(
  seed: number
) {
  const layouts:
    ThumbnailLayout[] = [
      "left",
      "right",
      "bottom",
      "top",
    ];

  const styles:
    ThumbnailTextStyle[] = [
      "cinematic",
      "boxed",
      "split",
      "outline",
      "minimal",
    ];

  const accents = [
    "#facc15",
    "#22d3ee",
    "#fb7185",
    "#a3e635",
    "#fb923c",
    "#c084fc",
  ];

  const modes = [
    "dramatic documentary close-up",
    "symbolic object-focused macro scene",
    "dynamic wide environmental composition",
    "high-energy human action moment",
    "cinematic before-and-after contrast",
    "premium editorial still-life composition",
  ];

  return {
    layout:
      layouts[
        seed % layouts.length
      ],
    textStyle:
      styles[
        seed % styles.length
      ],
    accentColor:
      accents[
        seed % accents.length
      ],
    visualMode:
      modes[
        seed % modes.length
      ],
  };
}

async function createThumbnailCreativePlan(
  userId: string,
  title: string,
  description: string,
  seed: number
): Promise<ThumbnailCreativePlan> {
  const design =
    designForSeed(seed);

  const fallback:
    ThumbnailCreativePlan = {
    headline:
      fallbackHeadline(title),
    visualConcept:
      "A cinematic scene that directly represents the final video title.",
    focalSubject:
      "The most recognizable person, object or action from the video topic.",
    setting:
      "A believable environment directly related to the topic.",
    emotion:
      "Curiosity, momentum and clear practical value.",
    ...design,
  };

  try {
    const groq =
      await getGroqRuntimeForUser(
        userId,
        {
          feature:
            "youtube-thumbnail-planning",
        }
      );

    const { response } =
      await groq.request(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            model:
              "openai/gpt-oss-20b",
            reasoning_effort: "low",
            max_completion_tokens: 1200,
            messages: [
              {
                role: "system",
                content: [
                  "You are Brahma's professional YouTube thumbnail creative director.",
                  "Create one thumbnail plan based only on the supplied final publish title and description.",
                  "The headline must contain 2 to 5 words.",
                  "The headline must be a complete meaningful phrase, never half a sentence.",
                  "It must relate directly to the final title and actual content.",
                  "Do not copy an unrelated source-video title, person or channel.",
                  "Do not invent facts, names, numbers, claims or outcomes.",
                  "Choose one concrete visual scene, not abstract coloured lighting.",
                  "The visual must contain recognizable topic-specific people, objects, environment or action.",
                  "Do not request UI screenshots, browser windows, documents, logos or copyrighted designs.",
                  "Return concise production instructions.",
                ].join(" "),
              },
              {
                role: "user",
                content: JSON.stringify({
                  finalTitle: title,
                  finalDescription:
                    description.slice(
                      0,
                      3200
                    ),
                  requiredVariation:
                    design.visualMode,
                  requiredTextPosition:
                    design.layout,
                  variationSeed: seed,
                }),
              },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name:
                  "youtube_thumbnail_plan",
                strict: true,
                schema:
                  thumbnailPlanSchema,
              },
            },
          }),
        }
      );

    if (!response.ok) {
      return fallback;
    }

    const data =
      await response.json();

    const outputText =
      data.choices?.[0]
        ?.message?.content;

    if (!outputText) {
      return fallback;
    }

    const parsed =
      JSON.parse(outputText) as {
        headline?: unknown;
        visualConcept?: unknown;
        focalSubject?: unknown;
        setting?: unknown;
        emotion?: unknown;
      };

    return {
      headline:
        normalizeAiHeadline(
          parsed.headline,
          title,
          description
        ),
      visualConcept:
        typeof parsed.visualConcept ===
          "string" &&
        parsed.visualConcept.trim()
          ? parsed.visualConcept.trim()
          : fallback.visualConcept,
      focalSubject:
        typeof parsed.focalSubject ===
          "string" &&
        parsed.focalSubject.trim()
          ? parsed.focalSubject.trim()
          : fallback.focalSubject,
      setting:
        typeof parsed.setting ===
          "string" &&
        parsed.setting.trim()
          ? parsed.setting.trim()
          : fallback.setting,
      emotion:
        typeof parsed.emotion ===
          "string" &&
        parsed.emotion.trim()
          ? parsed.emotion.trim()
          : fallback.emotion,
      ...design,
    };
  } catch (error) {
    console.warn(
      "Thumbnail creative planning fallback:",
      error
    );

    return fallback;
  }
}

function buildThumbnailPrompt(
  plan: ThumbnailCreativePlan,
  title: string,
  seed: number
) {
  const subjectPlacement =
    plan.layout === "left"
      ? "Place the main subject on the RIGHT half."
      : plan.layout === "right"
        ? "Place the main subject on the LEFT half."
        : plan.layout === "top"
          ? "Keep the TOP area visually clean and place the main subject lower in the frame."
          : "Keep the BOTTOM area visually clean and place the main subject higher in the frame.";

  return [
    "Create a premium, photorealistic YouTube thumbnail background in an exact 16:9 landscape frame.",
    "This is a fresh visual composition, not a colour variation of a previous image.",
    "The scene must directly communicate the supplied video topic at a glance.",
    "Use a real, concrete scene with recognizable topic-specific subjects, objects, actions and environment.",
    "Do not create generic neon portraits unless the topic genuinely requires one.",
    "Do not include any letters, words, typography, captions, logos, watermarks, UI, browser windows, documents, charts, fake controls or social-media branding.",
    "Reserve clean negative space for typography that Brahma will add separately.",
    subjectPlacement,
    "Use cinematic depth, deliberate lighting, strong subject separation and professional editorial colour grading.",
    "Avoid clutter and keep the focal idea readable at mobile thumbnail size.",
    "Final video title: " + title + ".",
    "Required visual approach: " +
      plan.visualMode + ".",
    "Visual concept: " +
      plan.visualConcept + ".",
    "Main focal subject: " +
      plan.focalSubject + ".",
    "Setting: " +
      plan.setting + ".",
    "Emotional direction: " +
      plan.emotion + ".",
    "Unique generation seed: " +
      String(seed) + ".",
  ].join(" ");
}

function balanceHeadlineLines(
  headline: string
) {
  const words =
    headline
      .split(/\s+/)
      .filter(Boolean);

  if (words.length <= 3) {
    return [words.join(" ")];
  }

  const splitAt =
    Math.ceil(
      words.length / 2
    );

  return [
    words
      .slice(0, splitAt)
      .join(" "),
    words
      .slice(splitAt)
      .join(" "),
  ];
}

function buildThumbnailOverlay(
  plan: ThumbnailCreativePlan
) {
  const lines =
    balanceHeadlineLines(
      plan.headline
    );

  const sideLayout =
    plan.layout === "left" ||
    plan.layout === "right";

  const maxWidth =
    sideLayout
      ? 560
      : 1080;

  const longestLine =
    Math.max(
      ...lines.map(
        (line) => line.length
      ),
      1
    );

  const estimatedSize =
    Math.floor(
      maxWidth /
      Math.max(
        longestLine * 0.61,
        1
      )
    );

  const fontSize =
    Math.max(
      48,
      Math.min(
        sideLayout ? 88 : 82,
        estimatedSize
      )
    );

  const lineHeight =
    Math.round(
      fontSize * 1.08
    );

  const totalHeight =
    (
      lines.length - 1
    ) * lineHeight;

  const x =
    plan.layout === "left"
      ? 72
      : plan.layout === "right"
        ? 1208
        : 640;

  const anchor =
    plan.layout === "left"
      ? "start"
      : plan.layout === "right"
        ? "end"
        : "middle";

  const firstY =
    plan.layout === "top"
      ? 125
      : plan.layout === "bottom"
        ? 610 - totalHeight
        : 360 - totalHeight / 2;

  const shade =
    plan.layout === "left"
      ? '<linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#05030b" stop-opacity="0.96"/><stop offset="58%" stop-color="#080512" stop-opacity="0.16"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></linearGradient>'
      : plan.layout === "right"
        ? '<linearGradient id="shade" x1="1" y1="0" x2="0" y2="0"><stop offset="0%" stop-color="#05030b" stop-opacity="0.96"/><stop offset="58%" stop-color="#080512" stop-opacity="0.16"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></linearGradient>'
        : plan.layout === "top"
          ? '<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#05030b" stop-opacity="0.92"/><stop offset="55%" stop-color="#080512" stop-opacity="0.08"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></linearGradient>'
          : '<linearGradient id="shade" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#05030b" stop-opacity="0.94"/><stop offset="55%" stop-color="#080512" stop-opacity="0.08"/><stop offset="100%" stop-color="#000000" stop-opacity="0"/></linearGradient>';

  const boxX =
    plan.layout === "right"
      ? 628
      : sideLayout
        ? 42
        : 70;

  const boxWidth =
    sideLayout
      ? 610
      : 1140;

  const boxY =
    Math.max(
      36,
      firstY -
      fontSize -
      28
    );

  const boxHeight =
    totalHeight +
    fontSize +
    54;

  const box =
    plan.textStyle === "boxed"
      ? '<rect x="' +
        boxX +
        '" y="' +
        boxY +
        '" width="' +
        boxWidth +
        '" height="' +
        boxHeight +
        '" rx="24" fill="#05030b" fill-opacity="0.76" stroke="' +
        plan.accentColor +
        '" stroke-opacity="0.65" stroke-width="3"/>'
      : "";

  const strokeWidth =
    plan.textStyle === "minimal"
      ? 3
      : plan.textStyle === "outline"
        ? 10
        : 7;

  const text =
    lines
      .map((line, index) => {
        const accent =
          plan.textStyle === "split" &&
          index ===
            lines.length - 1;

        const fill =
          accent
            ? plan.accentColor
            : "#ffffff";

        return (
          '<text x="' +
          x +
          '" y="' +
          Math.round(
            firstY +
            index * lineHeight
          ) +
          '" text-anchor="' +
          anchor +
          '" fill="' +
          fill +
          '" stroke="#05030b" stroke-width="' +
          strokeWidth +
          '" paint-order="stroke" font-family="Arial, Helvetica, sans-serif" font-size="' +
          fontSize +
          '" font-weight="900" letter-spacing="-2">' +
          escapeThumbnailXml(line) +
          "</text>"
        );
      })
      .join("");

  const accentX =
    plan.layout === "right"
      ? 1084
      : plan.layout === "left"
        ? 72
        : 578;

  return Buffer.from(
    '<svg width="1280" height="720" viewBox="0 0 1280 720" xmlns="http://www.w3.org/2000/svg">' +
      "<defs>" +
        shade +
        '<radialGradient id="vignette" cx="50%" cy="50%" r="72%"><stop offset="54%" stop-color="#000000" stop-opacity="0"/><stop offset="100%" stop-color="#000000" stop-opacity="0.55"/></radialGradient>' +
      "</defs>" +
      '<rect width="1280" height="720" fill="url(#shade)"/>' +
      '<rect width="1280" height="720" fill="url(#vignette)"/>' +
      box +
      '<rect x="' +
        accentX +
        '" y="' +
        Math.max(
          34,
          boxY - 17
        ) +
        '" width="124" height="10" rx="5" fill="' +
        plan.accentColor +
      '"/>' +
      text +
      '<rect x="18" y="18" width="1244" height="684" rx="24" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="3"/>' +
    "</svg>"
  );
}

async function compressThumbnail(
  inputBuffer: Buffer,
  plan: ThumbnailCreativePlan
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
        .composite([
          {
            input:
              buildThumbnailOverlay(
                plan
              ),
            top: 0,
            left: 0,
          },
        ])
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

    const publishTitle =
      body.title?.trim() ?? "";

    const publishDescription =
      body.description?.trim() ?? "";

    if (
      !publishTitle ||
      !publishDescription
    ) {
      throw new ThumbnailGenerationError(
        "PUBLISH_METADATA_REQUIRED",
        "Generate the final title and description before creating an AI thumbnail.",
        409
      );
    }

    if (
      publishTitle.length > 100 ||
      publishDescription.length > 5000
    ) {
      throw new ThumbnailGenerationError(
        "PUBLISH_METADATA_INVALID",
        "The final title or description exceeds YouTube's limits.",
        400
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
      /*
       * On Vercel the job directory is per-request scratch space;
       * the durable manifest lives in private media storage
       * (persisted by the render worker). Restore it before
       * declaring the job missing, like publish/thumbnail do.
       */
      try {
        await restoreMediaJobFile(
          user.id,
          jobId,
          "manifest.json",
          manifestPath
        );
        manifest = JSON.parse(
          await readFile(
            manifestPath,
            "utf8"
          )
        ) as JobManifest;
      } catch {
        throw new ThumbnailGenerationError(
          "VIDEO_JOB_NOT_FOUND",
          "Video job was not found. Render the final video first, then generate the thumbnail.",
          404
        );
      }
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

    const projectRenderReady =
      project.render_result?.status ===
      "render-ready";

    if (
      manifest.status !== "render-ready" &&
      !projectRenderReady
    ) {
      throw new ThumbnailGenerationError(
        "VIDEO_NOT_READY",
        "Render the final video before generating a thumbnail.",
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
        expires_at,
        is_enabled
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

    /*
     * Per-task routing: a pinned image provider is used
     * exclusively. Pollinations off / not connected with a
     * connected alternative (Stability/Replicate) uses that
     * alternative instead of blocking thumbnail generation.
     */
    const routedImageProvider =
      await getRoutedProviderForTask(user.id, "thumbnail");

    const pollinationsExpired = Boolean(
      credential?.expires_at &&
        new Date(credential.expires_at).getTime() <= Date.now()
    );

    const pollinationsUsable = Boolean(
      credential &&
        credential.status === "connected" &&
        credential.is_enabled !== false &&
        !pollinationsExpired
    );

    const usePollinations =
      routedImageProvider === "pollinations" ||
      (!routedImageProvider && pollinationsUsable);

    if (
      routedImageProvider === "pollinations" &&
      !pollinationsUsable
    ) {
      throw new ThumbnailGenerationError(
        "POLLINATIONS_PINNED_BUT_OFF",
        "Thumbnail generation is pinned to Pollinations, but Pollinations is off or not connected. Turn on Pollinations in AI Providers or change the routing.",
        428
      );
    }

    if (
      usePollinations &&
      credential &&
      pollinationsExpired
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

    let pollinationsToken = "";

    if (usePollinations && credential) {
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
    }

    const generationSeed =
      Math.floor(
        Math.random() *
        2_000_000_000
      );

    const creativePlan =
      await createThumbnailCreativePlan(
        user.id,
        publishTitle,
        publishDescription,
        generationSeed
      );

    const prompt =
      buildThumbnailPrompt(
        creativePlan,
        publishTitle,
        generationSeed
      );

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
    generationUrl.searchParams.set(
      "seed",
      String(generationSeed)
    );

    let providerResponse:
      Response | null = null;

    let pollinationsError:
      unknown = null;

    try {
      providerResponse = usePollinations
        ? await fetch(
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
          )
        : null;
      if (!usePollinations) {
        pollinationsError = new Error(
          routedImageProvider
            ? "The thumbnail will be generated with the pinned provider."
            : "Pollinations is off — trying a connected alternative image provider."
        );
      }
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
        routedImageProvider === "pollinations"
          ? null
          : await tryOptionalImageProviders(
              user.id,
              prompt,
              "youtube-ai-thumbnail",
              routedImageProvider
                ? {
                    only: routedImageProvider as
                      | "stability"
                      | "replicate",
                  }
                : undefined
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
            (routedImageProvider &&
            routedImageProvider !== "pollinations"
              ? "The pinned thumbnail provider could not generate an image. In AI Providers, check that it is connected and on, or set routing to Auto."
              : !pollinationsUsable && !routedImageProvider
                ? "No image provider is available for thumbnails. Connect and turn on Pollinations, Stability, or Replicate in AI Providers."
                : pollinationsError instanceof Error
                  ? pollinationsError.message
                  : "All connected image providers failed."),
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
        providerBuffer,
        creativePlan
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

    /*
     * Persist thumbnail + manifest to durable storage so the
     * thumbnail preview and publish routes can restore them on
     * a fresh serverless instance.
     */
    await persistMediaJobFile(
      user.id,
      jobId,
      thumbnail.relativePath,
      outputBuffer
    );
    await persistMediaJobFile(
      user.id,
      jobId,
      "manifest.json",
      await readFile(manifestPath)
    );

    const existingRenderResult =
      project.render_result &&
      typeof project.render_result === "object"
        ? project.render_result
        : {};

    const { error: thumbnailStateError } =
      await supabase
        .from("youtube_ai_projects")
        .update({
          render_result: {
            ...existingRenderResult,
            thumbnail: {
              status: "ready",
              provider: thumbnailProvider,
              headline:
                creativePlan.headline,
              layout:
                creativePlan.layout,
              textStyle:
                creativePlan.textStyle,
              generationSeed,
              updatedAt: generatedAt,
            },
          },
          updated_at: generatedAt,
        })
        .eq("id", project.id)
        .eq("user_id", user.id);

    if (thumbnailStateError) {
      console.error(
        "Thumbnail project-state persistence failed:",
        thumbnailStateError
      );
    }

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
