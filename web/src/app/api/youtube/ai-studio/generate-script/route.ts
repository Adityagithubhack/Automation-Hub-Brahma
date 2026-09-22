import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

type GenerateScriptRequest = {
  projectId: string;
  targetVideoMinutes?: number;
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

    const requestedVideoMinutes =
      Number(body.targetVideoMinutes ?? 10);

    const targetVideoMinutes = Math.max(
      0.5,
      Math.min(
        30,
        Number.isFinite(requestedVideoMinutes)
          ? requestedVideoMinutes
          : 10
      )
    );

    const wordsPerMinute = 154;

    const targetWordCount = Math.round(
      targetVideoMinutes * wordsPerMinute
    );

    const minimumWordCount = Math.max(
      50,
      Math.round(targetWordCount * 0.97)
    );

    const maximumWordCount = Math.max(
      minimumWordCount,
      Math.round(targetWordCount * 1.05)
    );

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
- Match the requested video duration as closely as possible.
- Brahma will provide the target duration dynamically.
- Duration must come from useful substance, not filler or repetition.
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

VIDEO DURATION REQUIREMENT:

- Requested target duration: ${targetVideoMinutes} minutes.
- Target approximately ${targetWordCount} spoken words.
- Acceptable minimum: approximately ${minimumWordCount} spoken words.
- Preferred upper range: approximately ${maximumWordCount} spoken words.
- The hook, intro, sections, outro, and CTA all count toward spoken narration.
- Write enough complete narration to genuinely approach the requested duration.
- For shorter videos, keep the structure compact.
- For longer videos, expand with useful explanation, examples, context, comparisons, implications, and practical takeaways.
- Do not pad with repetition, filler, fake suspense, silence, or meaningless wording.
- Brahma will measure actual narration duration with TTS and ffprobe after generation.`,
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

    // AUTO LONG-FORM REPAIR
    const countSpokenWords = (candidate: any) => {
      const spoken = [
        candidate?.hook,
        candidate?.intro,
        ...(Array.isArray(candidate?.sections)
          ? candidate.sections.map(
              (section: { narration?: string }) =>
                section.narration || ""
            )
          : []),
        candidate?.outro,
        candidate?.callToAction,
      ]
        .filter(Boolean)
        .join(" ");

      return spoken
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;
    };

    const targetWordCountMin = minimumWordCount;
    const targetWordCountMax = maximumWordCount;

    let expansionAttempts = 0;

    while (
      countSpokenWords(script) < minimumWordCount &&
      expansionAttempts < 2
    ) {
      expansionAttempts += 1;

      const currentWordCount =
        countSpokenWords(script);

      const expansionResponse = await fetch(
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
                content: `You are the long-form script repair engine inside Automation Hub — Brahma.

Your job is to expand an already approved and generated YouTube script without changing its core concept.

Rules:

- Preserve the approved creative direction.
- Preserve the overall meaning and factual boundaries.
- Do not copy the source trend video.
- Do not invent unsupported factual claims.
- Do not add filler, repetition, fake suspense, or meaningless padding.
- Add useful explanation, context, examples, comparisons, implications, transitions, and practical takeaways.
- Keep narration natural for professional spoken delivery.
- Keep visual notes useful and concise.
- Return the COMPLETE repaired script, not only the added text.
- Target approximately ${targetWordCountMin}–${targetWordCountMax} spoken words.
- The finished script must be suitable for approximately ${targetVideoMinutes} minutes of narration.
- Human approval remains required before publishing.`,
              },
              {
                role: "user",
                content: `The current script is too short.

Current spoken word count: ${currentWordCount}
Minimum acceptable spoken word count: ${minimumWordCount}
Preferred range: ${targetWordCountMin}–${targetWordCountMax}

Approved project context:

${JSON.stringify(context, null, 2)}

Current script:

${JSON.stringify(script, null, 2)}

Rewrite and expand the COMPLETE script.

Important:
- Keep the same approved concept.
- Expand weak or short sections substantially.
- Prefer useful depth over adding many unnecessary sections.
- Do not merely repeat existing sentences using different wording.
- Make the narration genuinely long enough for long-form YouTube delivery.`,
              },
            ],

            response_format: {
              type: "json_schema",
              json_schema: {
                name: "youtube_full_script_expanded",
                strict: true,
                schema: outputSchema,
              },
            },
          }),
        }
      );

      const expansionData =
        await expansionResponse.json();

      if (!expansionResponse.ok) {
        console.error(
          "Groq script expansion failed:",
          expansionData
        );
        break;
      }

      const expandedOutput =
        expansionData.choices?.[0]?.message?.content;

      if (!expandedOutput) {
        console.error(
          "Groq expansion returned no content."
        );
        break;
      }

      try {
        script = JSON.parse(expandedOutput);
      } catch (error) {
        console.error(
          "Groq expansion returned invalid JSON:",
          error
        );
        break;
      }
    }

    const spokenText = [
      script.hook,
      script.intro,
      ...(Array.isArray(script.sections)
        ? script.sections.map(
            (section: { narration?: string }) =>
              section.narration || ""
          )
        : []),
      script.outro,
      script.callToAction,
    ]
      .filter(Boolean)
      .join(" ");

    const wordCount = spokenText
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    const estimatedMinutes = Number(
      (wordCount / wordsPerMinute).toFixed(1)
    );

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      model: "openai/gpt-oss-20b",
      projectId: project.id,
      wordCount,
      estimatedMinutes,
      targetVideoMinutes,
      targetWordCount,
      minimumWordCount,
      maximumWordCount,
      durationTargetMet:
        wordCount >= minimumWordCount &&
        wordCount <= maximumWordCount,
      expansionAttempts,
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
