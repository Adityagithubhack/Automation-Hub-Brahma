import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import type { ChatCompletionData } from "@/lib/ai-providers/chat-types";
import {
  getGroqRuntimeForUser,
  GroqRuntimeError,
} from "@/lib/ai-providers/groq-runtime";

export const runtime = "nodejs";
export const maxDuration = 300;



type RawScriptSection = {
  heading?: string;
  narration?: string;
  visualNotes?: string;
  visual_notes?: string;
  outro?: string;
  callToAction?: string;
  call_to_action?: string;
  [key: string]: unknown;
};

type ScriptDocument = {
  title?: unknown;
  hook?: unknown;
  intro?: unknown;
  sections?: RawScriptSection[];
  outro?: unknown;
  callToAction?: unknown;
  call_to_action?: unknown;
  [key: string]: unknown;
};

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
    let data: ChatCompletionData | null = null;

    const groq = await getGroqRuntimeForUser(
      user.id,
      {
        feature: "youtube-script",
      }
    );

    const maxInitialGenerationAttempts = 3;

    const maxCompletionTokens = Math.min(
      6000,
      Math.max(
        3000,
        Math.ceil(
          Math.min(
            maximumWordCount,
            1800
          ) * 2.6
        )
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

GENERATION MODE:
${
  targetVideoMinutes > 10
    ? `Create a strong foundation draft of approximately 1200–1600 spoken words. Do not attempt all ${targetWordCount} words in this first response. Brahma will expand every section safely in smaller follow-up batches. Still return a complete title, hook, intro, sections, outro and callToAction.`
    : `Create the complete script close to ${targetWordCount} spoken words.`
}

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
                  type: "json_object",
                },
        }),
      }
      );

      response = groqResult.response;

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
      data?.choices?.[0]?.message?.content;

    if (!outputText) {
      return NextResponse.json(
        { error: "AI returned no usable script." },
        { status: 502 }
      );
    }

    let script: ScriptDocument;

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

    /*
     * Groq can return valid JSON with visual notes embedded
     * inside narration. Normalize it before duration
     * expansion and downstream production.
     */
    if (
      !script ||
      typeof script !== "object"
    ) {
      throw new Error(
        "AI returned an invalid script document."
      );
    }

    const rawSections =
      Array.isArray(script.sections)
        ? script.sections
        : [];

    if (rawSections.length === 0) {
      throw new Error(
        "AI returned a script without production sections."
      );
    }

    const lastRawSection =
      rawSections[
        rawSections.length - 1
      ] as RawScriptSection | undefined;

    const normalizedSections =
      rawSections
        .map(
          (
            section: RawScriptSection,
            index: number
          ) => {
            let narration =
              String(
                section?.narration ?? ""
              ).trim();

            let visualNotes =
              String(
                section?.visualNotes ??
                section?.visual_notes ??
                ""
              ).trim();

            const embeddedVisualNotes =
              narration.match(
                /(?:\n|\r)\s*(?:Visual\s*Notes?|VisualNotes)\s*:\s*([\s\S]+)$/i
              );

            if (
              embeddedVisualNotes
            ) {
              if (!visualNotes) {
                visualNotes =
                  embeddedVisualNotes[1]
                    .replace(
                      /\n\s*---\s*$/,
                      ""
                    )
                    .trim();
              }

              narration =
                narration
                  .slice(
                    0,
                    embeddedVisualNotes.index
                  )
                  .trim();
            }

            narration =
              narration
                .replace(
                  /\n\s*---\s*$/,
                  ""
                )
                .trim();

            if (!narration) {
              return null;
            }

            return {
              heading:
                String(
                  section?.heading ??
                    `Section ${index + 1}`
                ).trim(),
              narration,
              visualNotes:
                visualNotes ||
                "Use relevant supporting footage, readable on-screen text and contextual B-roll for this section.",
            };
          }
        )
        .filter(
          (
            section
          ): section is {
            heading: string;
            narration: string;
            visualNotes: string;
          } => section !== null
        );

    if (
      normalizedSections.length === 0
    ) {
      throw new Error(
        "AI returned no usable script sections."
      );
    }

    script = {
      title:
        String(
          script.title ??
            project.source_video_title ??
            "YouTube Video"
        ).trim(),

      hook:
        String(
          script.hook ?? ""
        ).trim(),

      intro:
        String(
          script.intro ?? ""
        ).trim(),

      sections:
        normalizedSections,

      outro:
        String(
          script.outro ??
            lastRawSection?.outro ??
            "Thanks for watching."
        ).trim(),

      callToAction:
        String(
          script.callToAction ??
            script.call_to_action ??
            lastRawSection
              ?.callToAction ??
            lastRawSection
              ?.call_to_action ??
            "Subscribe for more videos and share your thoughts in the comments."
        ).trim(),
    };

    // SCRIPT DURATION DIAGNOSTICS
    const countSpokenWords = (candidate: ScriptDocument) => {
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

    let currentSpokenWordCount =
      countSpokenWords(script);

    /*
     * Long scripts cannot reliably be produced as one
     * enormous structured response. Expand narration in
     * small section batches and merge the results.
     */
    const sectionExpansionSchema = {
      type: "object",
      additionalProperties: false,
      properties: {
        sections: {
          type: "array",
          minItems: 1,
          maxItems: 1,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              sectionIndex: {
                type: "integer",
              },
              narration: {
                type: "string",
              },
            },
            required: [
              "sectionIndex",
              "narration",
            ],
          },
        },
      },
      required: ["sections"],
    } as const;

    if (
      currentSpokenWordCount <
        minimumWordCount &&
      Array.isArray(script.sections) &&
      script.sections.length > 0
    ) {
      const maxExpansionRounds =
        targetVideoMinutes >= 20
          ? 6
          : targetVideoMinutes >= 10
            ? 4
            : 3;

      for (
        let expansionRound = 1;
        expansionRound <=
          maxExpansionRounds;
        expansionRound += 1
      ) {
        if (
          currentSpokenWordCount >=
          minimumWordCount
        ) {
          break;
        }

        const sectionCount =
          script.sections.length;

        const batchRateLimitRetries =
          new Map<number, number>();

        for (
          let batchStart = 0;
          batchStart < sectionCount;
          batchStart += 1
        ) {
          if (
            currentSpokenWordCount >=
            targetWordCount
          ) {
            break;
          }

          const batchIndexes = [
            batchStart,
          ];

          const remainingWords =
            Math.max(
              targetWordCount -
                currentSpokenWordCount,
              0
            );

          const remainingSections =
            Math.max(
              sectionCount -
                batchStart,
              1
            );

          const desiredExtraPerSection =
            Math.max(
              100,
              Math.ceil(
                remainingWords /
                  remainingSections
              )
            );

          const batchSections =
            batchIndexes.map(
              (sectionIndex) => {
                const section =
                  script.sections?.[
                    sectionIndex
                  ];

                const existingNarration =
                  String(
                    section?.narration ??
                      ""
                  ).trim();

                const existingWords =
                  existingNarration
                    .split(/\s+/)
                    .filter(Boolean)
                    .length;

                const desiredWords =
                  existingWords +
                  desiredExtraPerSection;

                return {
                  sectionIndex,
                  heading:
                    section?.heading ??
                    `Section ${
                      sectionIndex + 1
                    }`,
                  existingNarration,
                  existingWords,
                  desiredWords,
                  minimumWords:
                    Math.max(
                      existingWords + 60,
                      Math.round(
                        desiredWords * 0.92
                      )
                    ),
                  maximumWords:
                    Math.round(
                      desiredWords * 1.08
                    ),
                  nextSectionHeading:
                    script.sections?.[
                      sectionIndex + 1
                    ]?.heading ?? null,
                };
              }
            );

          expansionAttempts += 1;

          try {
            /*
             * Personal Groq accounts commonly have an
             * 8K TPM allowance. Pace long-form batches.
             */
            if (
              targetVideoMinutes > 10
            ) {
              await new Promise<void>(
                (resolve) =>
                  setTimeout(
                    resolve,
                    targetVideoMinutes >= 20
                      ? 16000
                      : 10000
                  )
              );
            }

            const expansionResult =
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
                      Math.min(
                        1800,
                        maxCompletionTokens
                      ),
                    messages: [
                      {
                        role: "system",
                        content:
                          "You expand individual sections of a production-ready YouTube script. Return only valid schema-matching JSON. Preserve the approved topic and all supported facts. Add meaningful explanation, emotional context, consequences, comparisons and transitions without repetition or filler. Never invent facts, statistics, quotes, events, sources or personal experiences.",
                      },
                      {
                        role: "user",
                        content: `Expand the requested script sections for a ${targetVideoMinutes}-minute YouTube video.

PROJECT CONTEXT:
${JSON.stringify(context)}

SCRIPT TITLE:
${String(script.title ?? "")}

OPENING HOOK:
${String(script.hook ?? "")}

INTRO:
${String(script.intro ?? "")}

FULL SECTION ORDER:
${JSON.stringify(
  script.sections.map(
    (
      section: {
        heading?: string;
      },
      index: number
    ) => ({
      sectionIndex: index,
      heading:
        section?.heading ??
        `Section ${index + 1}`,
    })
  )
)}

SECTIONS TO REWRITE:
${JSON.stringify(batchSections)}

RULES:
- Return exactly the requested sectionIndex values.
- Return the complete replacement narration for each requested section.
- Respect each section's minimumWords and maximumWords.
- Preserve every useful point from existingNarration.
- Add genuinely new depth rather than restating sentences.
- Keep the narration natural for spoken delivery.
- Connect smoothly with the previous and next sections.
- Do not write headings inside narration.
- Do not mention word counts or these instructions.
- Do not add visual notes.
- Do not return hook, intro, title, outro or call-to-action.
- Do not include markdown or commentary outside JSON.
- Each replacement must be substantially longer than its existing narration.`,
                      },
                    ],
                    response_format: {
                      type: "json_schema",
                      json_schema: {
                        name:
                          "youtube_section_expansion",
                        strict: true,
                        schema:
                          sectionExpansionSchema,
                      },
                    },
                  }),
                }
              );

            const expansionResponse =
              expansionResult.response;

            const expansionData =
              await expansionResponse.json();

            if (
              expansionResponse.status ===
              429
            ) {
              const previousRetries =
                batchRateLimitRetries.get(
                  batchStart
                ) ?? 0;

              const message =
                String(
                  expansionData?.error
                    ?.message ?? ""
                );

              const secondsMatch =
                message.match(
                  /try again in ([0-9.]+)s/i
                );

              const millisecondsMatch =
                message.match(
                  /try again in ([0-9.]+)ms/i
                );

              const headerSeconds =
                Number(
                  expansionResponse
                    .headers
                    .get("retry-after") ??
                    ""
                );

              const waitMs =
                Number.isFinite(
                  headerSeconds
                ) &&
                headerSeconds > 0
                  ? Math.ceil(
                      headerSeconds *
                        1000
                    )
                  : secondsMatch
                    ? Math.ceil(
                        Number(
                          secondsMatch[1]
                        ) * 1000
                      )
                    : millisecondsMatch
                      ? Math.ceil(
                          Number(
                            millisecondsMatch[1]
                          )
                        )
                      : 20000;

              if (
                previousRetries < 2
              ) {
                batchRateLimitRetries.set(
                  batchStart,
                  previousRetries + 1
                );

                console.warn(
                  `[BRAHMA RATE LIMIT] section=${batchStart} retry=${previousRetries + 1} waiting=${waitMs}ms`
                );

                await new Promise<void>(
                  (resolve) =>
                    setTimeout(
                      resolve,
                      Math.max(
                        waitMs + 750,
                        1500
                      )
                    )
                );

                /*
                 * The for-loop adds one next, so moving
                 * back one repeats this same section.
                 */
                batchStart -= 1;
                continue;
              }
            }

            if (!expansionResponse.ok) {
              console.warn(
                "[BRAHMA SECTION EXPANSION FAILED]",
                expansionRound,
                batchStart,
                expansionResponse.status,
                expansionData
              );

              continue;
            }

            const expansionOutput =
              expansionData.choices?.[0]
                ?.message?.content;

            if (
              typeof expansionOutput !==
                "string" ||
              !expansionOutput.trim()
            ) {
              console.warn(
                "[BRAHMA SECTION EXPANSION EMPTY]",
                expansionRound,
                batchStart
              );

              continue;
            }

            const parsedExpansion =
              JSON.parse(
                expansionOutput
              );

            const expandedSections =
              Array.isArray(
                parsedExpansion?.sections
              )
                ? parsedExpansion.sections
                : [];

            for (
              const expandedSection of
                expandedSections
            ) {
              const sectionIndex =
                Number(
                  expandedSection
                    ?.sectionIndex
                );

              if (
                !batchIndexes.includes(
                  sectionIndex
                )
              ) {
                continue;
              }

              const replacementNarration =
                String(
                  expandedSection
                    ?.narration ?? ""
                ).trim();

              const existingNarration =
                String(
                  script.sections?.[
                    sectionIndex
                  ]?.narration ?? ""
                ).trim();

              const replacementWords =
                replacementNarration
                  .split(/\s+/)
                  .filter(Boolean)
                  .length;

              const existingWords =
                existingNarration
                  .split(/\s+/)
                  .filter(Boolean)
                  .length;

              if (
                replacementWords <=
                  existingWords ||
                replacementWords < 80
              ) {
                console.warn(
                  `[BRAHMA SECTION EXPANSION REJECTED] section=${sectionIndex} existing=${existingWords} candidate=${replacementWords}`
                );

                continue;
              }

              script.sections[
                sectionIndex
              ] = {
                ...script.sections[
                  sectionIndex
                ],
                narration:
                  replacementNarration,
              };
            }

            currentSpokenWordCount =
              countSpokenWords(script);


            console.info(
              `[BRAHMA LONG SCRIPT] round=${expansionRound} batch=${batchStart / 2 + 1} words=${currentSpokenWordCount} target=${targetWordCount}`
            );
          } catch (expansionError) {
            console.warn(
              "[BRAHMA SECTION EXPANSION ERROR]",
              expansionRound,
              batchStart,
              expansionError
            );
          }
        }
      }
    }

    /*
     * A rare oversized response gets one final compacting
     * pass. Long-form expansion itself never rewrites the
     * complete script in one request.
     */
    if (
      currentSpokenWordCount >
      maximumWordCount
    ) {
      shorteningAttempts += 1;

      try {
        const shorteningResult =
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
                      "You carefully shorten a structured YouTube script without removing its key value. Return only the complete schema-matching JSON.",
                  },
                  {
                    role: "user",
                    content: `Shorten this script to between ${minimumWordCount} and ${maximumWordCount} spoken words.

Count hook, intro, section narration, outro and callToAction only.
Remove repetition before removing useful information.
Return the complete script as JSON with every required field.

SCRIPT:
${JSON.stringify(script)}`,
                  },
                ],
                response_format: {
                  type: "json_schema",
                  json_schema: {
                    name:
                      "youtube_script_shortening",
                    strict: true,
                    schema:
                      outputSchema,
                  },
                },
              }),
            }
          );

        const shorteningResponse =
          shorteningResult.response;

        const shorteningData =
          await shorteningResponse.json();

        if (shorteningResponse.ok) {
          const shorteningOutput =
            shorteningData.choices?.[0]
              ?.message?.content;

          if (
            typeof shorteningOutput ===
              "string" &&
            shorteningOutput.trim()
          ) {
            const shortenedScript =
              JSON.parse(
                shorteningOutput
              );

            const shortenedWords =
              countSpokenWords(
                shortenedScript
              );

            if (
              shortenedWords <
                currentSpokenWordCount &&
              shortenedWords >=
                minimumWordCount
            ) {
              script =
                shortenedScript;
              currentSpokenWordCount =
                shortenedWords;
            }
          }
        }
      } catch (shorteningError) {
        console.warn(
          "[BRAHMA SCRIPT SHORTENING ERROR]",
          shorteningError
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
