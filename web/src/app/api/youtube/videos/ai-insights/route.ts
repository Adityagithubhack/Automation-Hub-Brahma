import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  getGroqRuntimeForUser,
  GroqRuntimeError,
} from "@/lib/ai-providers/groq-runtime";

type InsightRequest = {
  video: {
    id: string;
    title: string;
  };

  range: {
    key: string;
    startDate: string;
    endDate: string;
  };

  analytics: {
    views: number;
    estimatedMinutesWatched: number;
    averageViewDuration: number;
    averageViewPercentage: number;
    likes: number;
    comments: number;
    shares: number;
    subscribersGained: number;
    subscribersLost: number;
    netSubscribers: number;
  };

  comparison?: {
    startDate: string;
    endDate: string;
    analytics: {
      views: number;
      estimatedMinutesWatched: number;
      likes: number;
      comments: number;
      shares: number;
      subscribersGained: number;
      subscribersLost: number;
      netSubscribers: number;
    };
  } | null;

  reach?: {
    trafficSources: Array<{
      key: string;
      views: number;
      estimatedMinutesWatched: number;
    }>;

    geography: Array<{
      key: string;
      views: number;
      estimatedMinutesWatched: number;
    }>;

    devices: Array<{
      key: string;
      views: number;
      estimatedMinutesWatched: number;
    }>;
  } | null;

  audience?: {
    demographics: Array<{
      ageGroup: string;
      gender: string;
      viewerPercentage: number;
    }>;

    subscriptionStatus: Array<{
      subscribedStatus: string;
      views: number;
      estimatedMinutesWatched: number;
    }>;

    availability: {
      demographics: boolean;
      subscriptionStatus: boolean;
    };
  } | null;
};

const outputSchema = {
  type: "object",
  additionalProperties: false,

  properties: {
    summary: {
      type: "string",
    },

    positives: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: {
        type: "string",
      },
    },

    concerns: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: {
        type: "string",
      },
    },

    opportunities: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: {
        type: "string",
      },
    },

    nextActions: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: {
        type: "string",
      },
    },

    dataLimitations: {
      type: "array",
      minItems: 0,
      maxItems: 5,
      items: {
        type: "string",
      },
    },
  },

  required: [
    "summary",
    "positives",
    "concerns",
    "opportunities",
    "nextActions",
    "dataLimitations",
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
        {
          error: "Unauthorized",
        },
        {
          status: 401,
        }
      );
    }

    const body =
      (await request.json()) as InsightRequest;

    if (
      !body.video?.id ||
      !body.video?.title ||
      !body.analytics ||
      !body.range
    ) {
      return NextResponse.json(
        {
          error:
            "Video analytics data is required.",
        },
        {
          status: 400,
        }
      );
    }

    const snapshot = {
      video: body.video,
      range: body.range,
      analytics: body.analytics,
      comparison:
        body.comparison ?? null,
      reach: body.reach ?? null,
      audience: body.audience ?? null,
    };

    const groq = await getGroqRuntimeForUser(
      user.id,
      {
        feature:
          "youtube-video-insights",
      }
    );

    const {
      response,
      source: groqSource,
    } = await groq.request(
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

          messages: [
            {
              role: "system",

              content: `You are the YouTube Analytics Intelligence Engine inside Automation Hub — Brahma.

Analyze only the analytics supplied by the application.

Rules:
- Never invent metrics, traffic sources, audience attributes, benchmarks, or historical performance.
- Never treat missing data as zero unless the supplied data explicitly contains zero.
- Clearly distinguish observation from interpretation.
- Do not claim causation from correlation.
- Do not claim that a title, thumbnail, hook, topic, or algorithm caused a result unless the supplied data proves it.
- If data is sparse, explicitly say that confidence is limited.
- Treat unavailable demographics or subscriber-status analytics as unavailable, not as zero.
- Use comparison data only when it is supplied.
- Recommendations must be practical experiments or next steps, not guarantees.
- Do not recommend misleading clickbait, spam, fake engagement, or policy manipulation.
- Do not perform or imply any automatic publishing or channel action.
- Human approval is required for consequential actions.
- Keep the analysis concise and specific.`,
            },

            {
              role: "user",

              content: `Analyze this real YouTube video analytics snapshot:

${JSON.stringify(
  snapshot,
  null,
  2
)}

Return:
- a concise performance summary
- 1 to 4 positive signals
- 1 to 4 concerns or weak signals
- 1 to 4 opportunities worth testing
- 1 to 5 concrete next actions
- any important data limitations`,
            },
          ],

          response_format: {
            type: "json_schema",

            json_schema: {
              name:
                "youtube_video_ai_insights",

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
        "Groq YouTube insights failed:",
        data
      );

      return NextResponse.json(
        {
          error:
            "AI insights generation failed.",

          providerStatus:
            response.status,
        },
        {
          status: 502,
        }
      );
    }

    const outputText =
      data.choices?.[0]?.message
        ?.content;

    if (!outputText) {
      return NextResponse.json(
        {
          error:
            "AI returned no usable insights.",
        },
        {
          status: 502,
        }
      );
    }

    let insights;

    try {
      insights =
        JSON.parse(outputText);
    } catch {
      return NextResponse.json(
        {
          error:
            "AI returned invalid structured insights.",
        },
        {
          status: 502,
        }
      );
    }

    return NextResponse.json({
      generatedAt:
        new Date().toISOString(),

      model:
        "openai/gpt-oss-20b",

      providerSource:
        groqSource,

      insights,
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
      "YouTube AI insights error:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unexpected AI insights error.",
      },
      {
        status: 500,
      }
    );
  }
}
