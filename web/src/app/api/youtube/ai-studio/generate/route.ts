import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type GenerateRequest = {
  title: string;
  channelTitle?: string;
  trendScore: number;
  momentum: string;
  freshness: string;
  opportunity: string;
  saturation?: string;
  clusterKeywords?: string[];
  viewsPerHour?: number;
  engagementRate?: number;

  // Optional Growth Engine context.
  brahmaOpportunityScore?: number;
  channelFit?: number;
  topPerformingTitles?: string[];
};

const outputSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    recommendedAngle: {
      type: "string",
    },
    whyThisAngle: {
      type: "string",
    },
    titles: {
      type: "array",
      minItems: 5,
      maxItems: 5,
      items: {
        type: "string",
      },
    },
    hooks: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: {
        type: "string",
      },
    },
    videoAngles: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          concept: { type: "string" },
          differentiation: { type: "string" },
        },
        required: ["name", "concept", "differentiation"],
      },
    },
    outline: {
      type: "array",
      minItems: 5,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          section: { type: "string" },
          purpose: { type: "string" },
        },
        required: ["section", "purpose"],
      },
    },
  },
  required: [
    "recommendedAngle",
    "whyThisAngle",
    "titles",
    "hooks",
    "videoAngles",
    "outline",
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

    const body = (await request.json()) as GenerateRequest;

    if (!body.title?.trim()) {
      return NextResponse.json(
        { error: "Video title is required." },
        { status: 400 }
      );
    }

    const context = {
      title: body.title.trim(),
      channelTitle: body.channelTitle ?? null,
      trendScore: body.trendScore,
      momentum: body.momentum,
      freshness: body.freshness,
      opportunity: body.opportunity,
      saturation: body.saturation ?? "Unknown",
      clusterKeywords: body.clusterKeywords ?? [],
      viewsPerHour: body.viewsPerHour ?? null,
      engagementRate: body.engagementRate ?? null,
      growthContext: {
        brahmaOpportunityScore:
          body.brahmaOpportunityScore ?? null,
        channelFit:
          body.channelFit ?? null,
        topPerformingTitles:
          body.topPerformingTitles?.slice(0, 5) ?? [],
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
              content: `You are the YouTube Content Strategy Engine inside Automation Hub — Brahma.

Your job is to turn trend signals into original YouTube content concepts.

Rules:
- Do not copy the source video's title or concept.
- Do not imitate the source creator.
- Treat trend metrics as signals, not guaranteed causal explanations.
- Prefer differentiated, useful, specific content.
- Avoid generic clickbait.
- Keep recommendations actionable.
- Human approval is required before any publishing action.`,
            },
            {
              role: "user",
              content: `Generate an original YouTube content strategy from this trend context:

${JSON.stringify(context, null, 2)}

Return:
- one recommended angle
- why that angle is strategically strong
- exactly 5 title ideas
- exactly 3 opening hooks
- exactly 3 differentiated video angles
- a practical 5–8 section video outline`,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "youtube_content_strategy",
              strict: true,
              schema: outputSchema,
            },
          },
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Groq generation failed:", data);

      return NextResponse.json(
        {
          error: "AI generation failed.",
          providerStatus: response.status,
        },
        { status: 502 }
      );
    }

    const outputText =
      data.choices?.[0]?.message?.content;

    if (!outputText) {
      return NextResponse.json(
        { error: "AI returned no usable output." },
        { status: 502 }
      );
    }

    let strategy;

    try {
      strategy = JSON.parse(outputText);
    } catch {
      return NextResponse.json(
        { error: "AI returned invalid structured output." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      model: "openai/gpt-oss-20b",
      strategy,
    });
  } catch (error) {
    console.error("AI Studio generation error:", error);

    return NextResponse.json(
      { error: "Unexpected AI generation error." },
      { status: 500 }
    );
  }
}
