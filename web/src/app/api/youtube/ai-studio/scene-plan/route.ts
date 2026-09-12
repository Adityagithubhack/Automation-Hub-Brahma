import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

type ScriptSection = {
  heading: string;
  narration: string;
  visualNotes: string;
};

type ScenePlanRequest = {
  projectId: string;
  script: {
    title: string;
    hook: string;
    intro: string;
    sections: ScriptSection[];
    outro: string;
    callToAction: string;
  };
};

const scenePlanSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    videoTitle: {
      type: "string",
    },

    estimatedDurationSeconds: {
      type: "integer",
    },

    scenes: {
      type: "array",
      minItems: 6,
      maxItems: 40,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          sceneNumber: {
            type: "integer",
          },

          purpose: {
            type: "string",
          },

          narration: {
            type: "string",
          },

          durationSeconds: {
            type: "integer",
          },

          visualType: {
            type: "string",
            enum: [
              "stock-video",
              "generated-image",
              "screen-recording",
              "text-card",
            ],
          },

          visualQuery: {
            type: "string",
          },

          visualPrompt: {
            type: "string",
          },

          caption: {
            type: "string",
          },

          transition: {
            type: "string",
          },
        },

        required: [
          "sceneNumber",
          "purpose",
          "narration",
          "durationSeconds",
          "visualType",
          "visualQuery",
          "visualPrompt",
          "caption",
          "transition",
        ],
      },
    },
  },

  required: [
    "videoTitle",
    "estimatedDurationSeconds",
    "scenes",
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

    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "AI scene planning is not configured." },
        { status: 503 }
      );
    }

    const body = (await request.json()) as ScenePlanRequest;

    if (!body.projectId?.trim()) {
      return NextResponse.json(
        { error: "Approved project ID is required." },
        { status: 400 }
      );
    }

    if (
      !body.script?.title?.trim() ||
      !Array.isArray(body.script.sections) ||
      body.script.sections.length === 0
    ) {
      return NextResponse.json(
        { error: "A generated script is required." },
        { status: 400 }
      );
    }

    const { data: project, error: projectError } =
      await supabase
        .from("youtube_ai_projects")
        .select(
          `
            id,
            source_video_title,
            recommended_angle,
            status
          `
        )
        .eq("id", body.projectId)
        .eq("user_id", user.id)
        .eq("status", "approved")
        .single();

    if (projectError || !project) {
      return NextResponse.json(
        {
          error:
            "Approved YouTube AI project was not found.",
        },
        { status: 404 }
      );
    }

    const context = {
      approvedProject: {
        id: project.id,
        sourceTrendTitle: project.source_video_title,
        approvedAngle: project.recommended_angle,
      },

      script: body.script,
    };

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",

        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          model: "openai/gpt-oss-20b",
          reasoning_effort: "low",

          messages: [
            {
              role: "system",

              content: `You are the Video Production Planner inside Automation Hub — Brahma.

Your task is to convert an approved YouTube script into a practical scene-by-scene production plan for an automated faceless video pipeline.

Rules:

- Preserve the meaning and order of the approved script.
- Every important narration segment must be represented.
- Split long narration into smaller scenes when useful.
- Prefer scenes around 5–15 seconds.
- Keep narration natural and complete.
- visualQuery must be short and suitable for searching a stock-video library.
- visualPrompt must describe an original visual that could be generated when stock footage is unavailable.
- Do not request copyrighted logos, movie footage, TV footage, or clips from the source creator.
- Use stock-video for real-world generic B-roll.
- Use generated-image for conceptual or difficult-to-source visuals.
- Use screen-recording for software/interface demonstrations.
- Use text-card sparingly for emphasis.
- caption should be concise and readable on screen.
- transitions should be simple and production-friendly.
- Do not add factual claims that are not present in the supplied script.
- The result will later drive TTS, visual retrieval, captions, and FFmpeg rendering.`,
            },

            {
              role: "user",

              content: `Create the scene production plan for this approved YouTube script:

${JSON.stringify(context, null, 2)}

Return a complete chronological scene list.

For every scene include:

- scene number
- purpose
- exact narration for that scene
- estimated duration in seconds
- visual type
- stock-footage search query
- AI visual-generation prompt
- short on-screen caption
- transition

Also estimate the total video duration.`,
            },
          ],

          response_format: {
            type: "json_schema",

            json_schema: {
              name: "youtube_scene_plan",
              strict: true,
              schema: scenePlanSchema,
            },
          },
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error(
        "Groq scene-plan generation failed:",
        data
      );

      return NextResponse.json(
        {
          error: "AI scene planning failed.",
          providerStatus: response.status,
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
            "AI returned no usable scene plan.",
        },
        { status: 502 }
      );
    }

    let scenePlan;

    try {
      scenePlan = JSON.parse(outputText);
    } catch {
      return NextResponse.json(
        {
          error:
            "AI returned invalid structured scene-plan output.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      model: "openai/gpt-oss-20b",
      projectId: project.id,
      scenePlan,
    });
  } catch (error) {
    console.error(
      "YouTube scene planning error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Unexpected AI scene planning error.",
      },
      { status: 500 }
    );
  }
}
