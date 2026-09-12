import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

type GenerateScriptRequest = {
  projectId: string;
};

const outputSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: {
      type: "string",
    },
    hook: {
      type: "string",
    },
    intro: {
      type: "string",
    },
    sections: {
      type: "array",
      minItems: 5,
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          heading: {
            type: "string",
          },
          narration: {
            type: "string",
          },
          visualNotes: {
            type: "string",
          },
        },
        required: ["heading", "narration", "visualNotes"],
      },
    },
    outro: {
      type: "string",
    },
    callToAction: {
      type: "string",
    },
  },
  required: [
    "title",
    "hook",
    "intro",
    "sections",
    "outro",
    "callToAction",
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
        { error: "AI generation is not configured." },
        { status: 503 }
      );
    }

    const body = (await request.json()) as GenerateScriptRequest;

    if (!body.projectId?.trim()) {
      return NextResponse.json(
        { error: "Approved project ID is required." },
        { status: 400 }
      );
    }

    const { data: project, error: projectError } =
      await supabase
        .from("youtube_ai_projects")
        .select(
          `
            id,
            source_video_id,
            source_video_title,
            source_channel_title,
            trend_score,
            momentum,
            freshness,
            opportunity,
            saturation,
            cluster_keywords,
            recommended_angle,
            why_this_angle,
            titles,
            hooks,
            video_angles,
            outline,
            status,
            approved_at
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
      sourceTrend: {
        videoId: project.source_video_id,
        title: project.source_video_title,
        channelTitle: project.source_channel_title,
        trendScore: project.trend_score,
        momentum: project.momentum,
        freshness: project.freshness,
        opportunity: project.opportunity,
        saturation: project.saturation,
        clusterKeywords: project.cluster_keywords,
      },

      approvedStrategy: {
        recommendedAngle: project.recommended_angle,
        whyThisAngle: project.why_this_angle,
        titleCandidates: project.titles,
        hookCandidates: project.hooks,
        videoAngles: project.video_angles,
        outline: project.outline,
      },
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
              content: `You are the YouTube Script Engine inside Automation Hub — Brahma.

You receive a human-approved content strategy and turn it into an original, production-ready YouTube script.

Rules:

- The approved strategy is the creative direction.
- Do not copy the source trend video's wording, structure, title, or creator.
- Do not invent factual claims that are not supported by the supplied context.
- Do not present trend metrics as proof of causation.
- Avoid generic clickbait, filler, repetition, and fake urgency.
- Write naturally for spoken YouTube delivery.
- Keep pacing strong and useful.
- Each section must include narration and concise visual/B-roll guidance.
- Choose the strongest title and hook from the approved strategy, or refine them while preserving the approved concept.
- The final script must remain original.
- Nothing will be published automatically.
- Human approval remains required.`,
            },

            {
              role: "user",
              content: `Create a complete YouTube script from this approved project:

${JSON.stringify(context, null, 2)}

Produce:

- one final title
- one strong opening hook
- a concise intro
- 5 to 10 main sections
- full spoken narration for every section
- visual/B-roll notes for every section
- an outro
- a natural call to action

Aim for a substantial script suitable for roughly an 8–12 minute YouTube video unless the approved concept clearly benefits from being shorter.`,
            },
          ],

          response_format: {
            type: "json_schema",
            json_schema: {
              name: "youtube_full_script",
              strict: true,
              schema: outputSchema,
            },
          },
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error(
        "Groq script generation failed:",
        data
      );

      return NextResponse.json(
        {
          error: "AI script generation failed.",
          providerStatus: response.status,
        },
        { status: 502 }
      );
    }

    const outputText =
      data.choices?.[0]?.message?.content;

    if (!outputText) {
      return NextResponse.json(
        { error: "AI returned no usable script." },
        { status: 502 }
      );
    }

    let script;

    try {
      script = JSON.parse(outputText);
    } catch {
      return NextResponse.json(
        {
          error:
            "AI returned invalid structured script output.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      model: "openai/gpt-oss-20b",
      projectId: project.id,
      script,
    });
  } catch (error) {
    console.error(
      "YouTube script generation error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Unexpected AI script generation error.",
      },
      { status: 500 }
    );
  }
}
