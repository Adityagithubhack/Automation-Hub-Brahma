import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  getGroqRuntimeForUser,
  GroqRuntimeError,
} from "@/lib/ai-providers/groq-runtime";

type GenerateMetadataRequest = {
  projectId?: string;
  regenerate?: boolean;
  regenerationId?: string;
  previousMetadata?: {
    title?: string;
    description?: string;
    tags?: string[];
  };
};

const outputSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: {
      type: "string",
    },
    description: {
      type: "string",
    },
    tags: {
      type: "array",
      minItems: 10,
      maxItems: 15,
      items: {
        type: "string",
      },
    },
  },
  required: [
    "title",
    "description",
    "tags",
  ],
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body =
      (await request.json()) as GenerateMetadataRequest;

    const projectId =
      body.projectId?.trim() ?? "";

    if (!projectId) {
      return NextResponse.json(
        {
          error:
            "Approved project ID is required.",
        },
        { status: 400 }
      );
    }

    const {
      data: project,
      error: projectError,
    } = await supabase
      .from("youtube_ai_projects")
      .select(`
        id,
        source_type,
        source_video_title,
        source_channel_title,
        cluster_keywords,
        recommended_angle,
        why_this_angle,
        generated_script,
        status,
        render_result
      `)
      .eq("id", projectId)
      .eq("user_id", user.id)
      .eq("status", "approved")
      .maybeSingle();

    if (projectError) {
      throw projectError;
    }

    if (!project) {
      return NextResponse.json(
        {
          error:
            "Approved AI Studio project was not found.",
        },
        { status: 404 }
      );
    }

    if (!project.generated_script) {
      return NextResponse.json(
        {
          error:
            "Generate or save the script before creating YouTube metadata.",
        },
        { status: 409 }
      );
    }

    if (
      !project.render_result ||
      project.render_result.status !==
        "render-ready"
    ) {
      return NextResponse.json(
        {
          error:
            "Render the final video before creating publish metadata.",
        },
        { status: 409 }
      );
    }

    const regenerationId =
      body.regenerationId?.trim() ||
      crypto.randomUUID();

    const previousMetadata =
      body.regenerate
        ? {
            title:
              body.previousMetadata
                ?.title
                ?.trim() ?? "",
            description:
              body.previousMetadata
                ?.description
                ?.trim()
                .slice(0, 1800) ??
              "",
            tags:
              Array.isArray(
                body.previousMetadata
                  ?.tags
              )
                ? body.previousMetadata
                    ?.tags
                    ?.map(
                      (tag) =>
                        String(tag)
                          .trim()
                    )
                    .filter(Boolean)
                    .slice(0, 15)
                : [],
          }
        : null;

    const context = {
      sourceType: project.source_type,

      sourceReference: {
        title:
          project.source_video_title,
        channel:
          project.source_channel_title,
      },

      strategy: {
        recommendedAngle:
          project.recommended_angle,
        whyThisAngle:
          project.why_this_angle,
        clusterKeywords:
          project.cluster_keywords,
      },

      finalScript:
        project.generated_script,
    };

    const groq = await getGroqRuntimeForUser(
      user.id,
      {
        feature: "youtube-metadata",
      }
    );

    const {
      response,
      source: groqSource,
    } = await groq.request(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",

        headers: {          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          model:
            "openai/gpt-oss-20b",

          reasoning_effort: "low",
          temperature:
            body.regenerate
              ? 0.9
              : 0.7,

          messages: [
            {
              role: "system",

              content: `You are the YouTube Publishing Metadata Engine inside Automation Hub — Brahma.

Your job is to prepare strong, accurate and natural YouTube metadata for a finished video.

Rules:

- Base the metadata on the final script and approved project context.
- Do not copy the source/reference video's title.
- Do not invent facts, achievements, statistics, quotes, dates or claims that are not supported by the supplied project/script.
- Never claim the video contains footage, interviews, evidence or sources unless the supplied script actually supports that.
- Keep the title natural and specific, not spammy.
- Title must be 100 characters or fewer.
- Description must accurately explain what the viewer will get from the video.
- Write a polished, useful description with 2 to 4 short readable paragraphs.
- Open with a compelling topic-specific summary instead of generic filler.
- Explain the main viewer value and important subjects covered in the finished video.
- End with one natural call to action when appropriate.
- Do not repeat the title as the first description line.
- Do not use fake chapters, timestamps, sources or links.
- Description should normally be 500 to 1400 characters when the script contains enough context.
- Description may include a natural call to action.
- Do not write hashtags inside the description. Brahma will append one validated hashtag block later.
- Avoid keyword stuffing.
- Tags must be unique, concise and directly relevant to the finished video.
- Prioritize high-intent topic phrases, exact subject terms, audience intent, format terms and supplied cluster keywords.
- Never add unrelated popular or trending terms merely to chase traffic.
- Avoid duplicate and near-duplicate tags.
- Do not include hashtags inside the tags array.
- Return at least 10 and at most 15 useful tags.
- When regeneration mode is active, do not repeat the previous title or description wording.
- Change the title angle, opening phrasing, description structure and tag mix while staying accurate.
- Never mention the regeneration identifier.
- Nothing will be published automatically.
- A human will review and may edit everything before publishing.`,
            },

            {
              role: "user",

              content: `Create publish-ready YouTube metadata for this finished Brahma video:

${JSON.stringify(
  context,
  null,
  2
)}

REGENERATION MODE:
${body.regenerate ? "ACTIVE" : "INACTIVE"}

REGENERATION IDENTIFIER:
${regenerationId}

PREVIOUS METADATA TO AVOID:
${previousMetadata
  ? JSON.stringify(
      previousMetadata,
      null,
      2
    )
  : "No previous metadata exists."}

Return:

- one final YouTube title
- one complete YouTube description
- 10 to 15 unique, highly relevant tags

The output must describe the actual finished video represented by the supplied script.`,
            },
          ],

          response_format: {
            type: "json_schema",

            json_schema: {
              name:
                "youtube_publish_metadata",

              strict: true,

              schema:
                outputSchema,
            },
          },
        }),
      }
    );

    const data =
      await response.json();

    if (!response.ok) {
      console.error(
        "[BRAHMA METADATA GROQ ERROR]",
        response.status,
        data
      );

      return NextResponse.json(
        {
          error:
            "AI metadata generation failed.",
          providerStatus:
            response.status,
        },
        { status: 502 }
      );
    }

    const outputText =
      data.choices?.[0]?.message?.content;

    if (!outputText) {
      return NextResponse.json(
        {
          error:
            "AI returned no usable metadata.",
        },
        { status: 502 }
      );
    }

    let metadata: {
      title: string;
      description: string;
      tags: string[];
    };

    try {
      metadata =
        JSON.parse(outputText);
    } catch {
      return NextResponse.json(
        {
          error:
            "AI returned invalid structured metadata.",
        },
        { status: 502 }
      );
    }

    metadata.title =
      String(metadata.title ?? "")
        .trim()
        .slice(0, 100);

    metadata.description =
      String(
        metadata.description ?? ""
      )
        .split("\n")
        .filter((line) => {
          const trimmed = line.trim();

          return !/^(?:#[\p{L}\p{N}_-]+\s*)+$/u.test(
            trimmed
          );
        })
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, 5000);

    metadata.tags =
      Array.isArray(metadata.tags)
        ? metadata.tags
            .map((tag) =>
              String(tag)
                .replace(/^#+/, "")
                .replace(/\s+/g, " ")
                .trim()
            )
            .filter(Boolean)
            .filter(
              (tag, index, tags) =>
                tags.findIndex(
                  (candidate) =>
                    candidate.toLocaleLowerCase() ===
                    tag.toLocaleLowerCase()
                ) === index
            )
            .slice(0, 15)
        : [];

    if (
      !metadata.title ||
      !metadata.description ||
      metadata.tags.length < 10
    ) {
      return NextResponse.json(
        {
          error:
            "AI returned incomplete metadata.",
        },
        { status: 502 }
      );
    }

    const currentRenderResult =
      project.render_result &&
      typeof project.render_result ===
        "object" &&
      !Array.isArray(
        project.render_result
      )
        ? project.render_result as
            Record<string, unknown>
        : {};

    const currentPublishMetadata =
      currentRenderResult
        .publishMetadata &&
      typeof currentRenderResult
        .publishMetadata ===
        "object" &&
      !Array.isArray(
        currentRenderResult
          .publishMetadata
      )
        ? currentRenderResult
            .publishMetadata as
              Record<string, unknown>
        : {};

    const savedPublishMetadata = {
      ...currentPublishMetadata,
      title:
        metadata.title,
      description:
        metadata.description,
      tags:
        metadata.tags,
      draftGeneratedAt:
        new Date().toISOString(),
      draftRegenerationId:
        regenerationId,
    };

    const savedRenderResult = {
      ...currentRenderResult,
      publishMetadata:
        savedPublishMetadata,
    };

    const {
      error:
        persistenceError,
    } = await supabase
      .from(
        "youtube_ai_projects"
      )
      .update({
        render_result:
          savedRenderResult,
        updated_at:
          new Date().toISOString(),
      })
      .eq("id", project.id)
      .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "YouTube metadata draft persistence error:",
        persistenceError
      );

      return NextResponse.json(
        {
          error:
            "Metadata was generated but could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      model:
        "openai/gpt-oss-20b",
      providerSource: groqSource,
      generatedAt:
        new Date().toISOString(),
      regenerationId,
      regenerated:
        body.regenerate === true,
      metadata,
      renderResult:
        savedRenderResult,
    });
  } catch (error) {
    if (error instanceof GroqRuntimeError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
        },
        { status: error.status }
      );
    }

    console.error(
      "YouTube metadata generation error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected AI metadata generation error.",
      },
      { status: 500 }
    );
  }
}
