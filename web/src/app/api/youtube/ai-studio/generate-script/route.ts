import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  getGroqRuntimeForUser,
  GroqRuntimeError,
  type GroqCredentialSource,
} from "@/lib/ai-providers/groq-runtime";

export const runtime = "nodejs";
export const maxDuration = 600;

type GenerateScriptRequest = {
  projectId: string;
  targetVideoMinutes?: number;
  regenerate?: boolean;
  regenerationId?: string;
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
      minItems: 1,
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
            approved_at,
            generated_script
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

    const regenerationId =
      body.regenerationId?.trim() ||
      crypto.randomUUID();

    const previousScript =
      project.generated_script &&
      typeof project.generated_script === "object"
        ? project.generated_script as {
            title?: string;
            hook?: string;
            sections?: Array<{
              heading?: string;
            }>;
          }
        : null;

    const previousCreativeShape =
      body.regenerate && previousScript
        ? {
            title:
              previousScript.title ?? "",
            hook:
              previousScript.hook ?? "",
            sectionHeadings:
              Array.isArray(
                previousScript.sections
              )
                ? previousScript.sections
                    .map(
                      (section) =>
                        section.heading ?? ""
                    )
                    .filter(Boolean)
                : [],
          }
        : null;

    let response: Response | null = null;
    let data: any = null;

    const groq = await getGroqRuntimeForUser(
      user.id,
      {
        feature: "youtube-script",
      }
    );
    let groqSource: GroqCredentialSource = "personal";

    const maxInitialGenerationAttempts = 3;

    const maxCompletionTokens = Math.min(
      12000,
      Math.max(
        4096,
        Math.ceil(maximumWordCount * 2.6)
      )
    );

    for (
      let initialGenerationAttempt = 1;
      initialGenerationAttempt <= maxInitialGenerationAttempts;
      initialGenerationAttempt += 1
    ) {
      const groqResult = await groq.request(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-20b",
          reasoning_effort: "low",
          max_completion_tokens:
            maxCompletionTokens,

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
- Always complete every required JSON field, including outro and callToAction, before adding extra detail.
- Never continue expanding sections if doing so could omit the outro or callToAction.
- Do not invent surveys, percentages, submissions, downloadable resources, deadlines, personal experiences or named participant stories.
- Brahma will provide the target duration dynamically.
- Duration must come from useful substance, not filler or repetition.
- Each section must include narration and concise visual/B-roll guidance.
- Choose the strongest title and hook from the approved strategy, or refine them while preserving the approved concept.
- The final script must remain original.
- When regeneration mode is active, create a genuinely fresh creative execution.
- Do not reuse the previous title, opening hook, section order, examples, transitions, phrasing, or conclusion structure.
- Preserve the approved topic and factual direction, but approach it from a new narrative route.
- A regeneration identifier is supplied only to force creative variation; never mention it in the script.
- Nothing will be published automatically.
- Human approval remains required.`,
            },

            {
              role: "user",
              content: `Create a complete YouTube script from this approved project:

${JSON.stringify(context, null, 2)}

REGENERATION MODE:
${body.regenerate ? "ACTIVE" : "INACTIVE"}

REGENERATION IDENTIFIER:
${regenerationId}

PREVIOUS CREATIVE SHAPE TO AVOID:
${previousCreativeShape
  ? JSON.stringify(previousCreativeShape, null, 2)
  : "No previous script exists."}

Produce:

- one final title
- one strong opening hook
- a concise intro
- Use a section count appropriate for the requested duration:
  - 0.5 to 2 minutes: 1 to 3 main sections
  - over 2 to 8 minutes: 3 to 6 main sections
  - over 8 to 15 minutes: 4 to 8 main sections
  - over 15 to 30 minutes: 5 to 10 main sections
- The total spoken-word target is more important than maximizing the number of sections
- full spoken narration for every section
- visual/B-roll notes for every section
- an outro
- a natural call to action

VIDEO DURATION REQUIREMENT:

- Requested target duration: ${targetVideoMinutes} minutes.
- Target approximately ${targetWordCount} spoken words.
- Acceptable minimum: approximately ${minimumWordCount} spoken words.
- Preferred upper range: approximately ${maximumWordCount} spoken words.
- The completed output must stay between ${minimumWordCount} and ${maximumWordCount} spoken words.
- Reserve enough output space to finish the outro and callToAction.
- Complete the JSON document before approaching the output-token limit.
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

      response = groqResult.response;
      groqSource = groqResult.source;

      data = await response.json();

      if (response.ok) {
        break;
      }

      const providerCode = data?.error?.code;
      const isSchemaGenerationFailure =
        response.status === 400 &&
        providerCode === "json_validate_failed";

      const isRetryable =
        isSchemaGenerationFailure ||
        response.status >= 500;

      console.error(
        `[BRAHMA GROQ ERROR] attempt=${initialGenerationAttempt} status=${response.status} statusText=${response.statusText} code=${providerCode ?? "unknown"} retryable=${isRetryable} body=${JSON.stringify(data)}`
      );

      if (
        !isRetryable ||
        initialGenerationAttempt >= maxInitialGenerationAttempts
      ) {
        break;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, initialGenerationAttempt * 1500)
      );
    }

    if (!response || !response.ok) {
      return NextResponse.json(
        {
          error: "AI script generation failed.",
          providerStatus: response?.status ?? 502,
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

    // SCRIPT DURATION DIAGNOSTICS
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

    let expansionAttempts = 0;
    let shorteningAttempts = 0;

    const initialSpokenWordCount =
      countSpokenWords(script);

    if (
      initialSpokenWordCount < minimumWordCount ||
      initialSpokenWordCount > maximumWordCount
    ) {
      const needsExpansion =
        initialSpokenWordCount < minimumWordCount;

      if (needsExpansion) {
        expansionAttempts = 1;
      } else {
        shorteningAttempts = 1;
      }

      try {
        const repairResult =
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
                reasoning_effort:
                  "low",
                max_completion_tokens:
                  maxCompletionTokens,
                messages: [
                  {
                    role: "system",
                    content:
                      "You repair a structured YouTube script while preserving its approved concept. Return the complete required JSON document. Never invent facts, statistics, resources, deadlines, participants or personal experiences.",
                  },
                  {
                    role: "user",
                    content: `Rewrite this script so its total spoken narration is between ${minimumWordCount} and ${maximumWordCount} words, ideally close to ${targetWordCount} words.

Count only hook, intro, section narration, outro and callToAction.

The current script contains ${initialSpokenWordCount} spoken words and must be ${needsExpansion ? "expanded with useful supported explanation" : "shortened without losing the core value"}.

Requirements:
- Preserve the approved topic and original useful ideas.
- Keep visualNotes concise.
- Return every required field.
- Do not omit outro or callToAction.
- Do not add unsupported factual claims.
- Do not include commentary outside JSON.

Current script:
${JSON.stringify(script)}`,
                  },
                ],
                response_format: {
                  type: "json_schema",
                  json_schema: {
                    name:
                      "youtube_full_script_repair",
                    strict: true,
                    schema:
                      outputSchema,
                  },
                },
              }),
            }
          );

        const repairResponse =
          repairResult.response;

        const repairData =
          await repairResponse.json();

        if (repairResponse.ok) {
          const repairedOutput =
            repairData.choices?.[0]
              ?.message?.content;

          if (repairedOutput) {
            const repairedScript =
              JSON.parse(
                repairedOutput
              );

            const repairedWordCount =
              countSpokenWords(
                repairedScript
              );

            const oldDifference =
              Math.abs(
                initialSpokenWordCount -
                targetWordCount
              );

            const repairedDifference =
              Math.abs(
                repairedWordCount -
                targetWordCount
              );

            if (
              repairedDifference <
              oldDifference
            ) {
              script = repairedScript;
              groqSource =
                repairResult.source;
            }
          }
        } else {
          console.warn(
            "[BRAHMA SCRIPT REPAIR FAILED]",
            repairResponse.status,
            repairData
          );
        }
      } catch (repairError) {
        console.warn(
          "[BRAHMA SCRIPT REPAIR ERROR]",
          repairError
        );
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

    const generatedAt = new Date().toISOString();

    const { error: persistenceError } = await supabase
      .from("youtube_ai_projects")
      .update({
        generated_script: script,
        target_video_minutes: targetVideoMinutes,
        scene_plan: null,
        voice_settings: null,
        voiceover_job_id: null,
        voiceover_result: null,
        music_settings: null,
        bgm_result: null,
        render_result: null,
        updated_at: generatedAt,
      })
      .eq("id", project.id)
      .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "YouTube script persistence error:",
        persistenceError
      );

      return NextResponse.json(
        {
          error:
            "Script generated but could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      generatedAt,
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
      shorteningAttempts,
      regenerationId,
      regenerated:
        body.regenerate === true,
      script,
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
