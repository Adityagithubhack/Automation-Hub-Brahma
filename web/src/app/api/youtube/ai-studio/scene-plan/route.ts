import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getGroqRuntimeForUser } from "@/lib/ai-providers/groq-runtime";

type ScriptSection = {
  heading: string;
  narration: string;
  visualNotes: string;
};

type ScenePlanRequest = {
  projectId: string;
  targetVideoMinutes?: number;
  script: {
    title: string;
    hook: string;
    intro: string;
    sections: ScriptSection[];
    outro: string;
    callToAction: string;
  };
};

type RawSegment = {
  purpose: string;
  narration: string;
  visualNotes?: string;
};

const WORDS_PER_MINUTE = 154;
const TARGET_WORDS_PER_SCENE = 36;

function countWords(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function splitIntoScenes(text: string) {
  const clean = text.trim();

  if (!clean) return [];

  const sentences =
    clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [clean];

  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const candidate = current
      ? `${current} ${sentence.trim()}`
      : sentence.trim();

    if (
      current &&
      countWords(candidate) > TARGET_WORDS_PER_SCENE
    ) {
      chunks.push(current.trim());
      current = sentence.trim();
    } else {
      current = candidate;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

function shortCaption(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .slice(0, 9)
    .join(" ");
}

const VISUAL_QUERY_STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "because", "been",
  "but", "by", "can", "could", "did", "do", "does", "for", "from",
  "had", "has", "have", "he", "her", "here", "him", "his", "how",
  "i", "if", "in", "into", "is", "it", "its", "just", "may", "more",
  "most", "not", "of", "on", "or", "our", "out", "she", "so", "some",
  "than", "that", "the", "their", "them", "then", "there", "these",
  "they", "this", "those", "to", "too", "up", "us", "was", "we",
  "were", "what", "when", "where", "which", "who", "why", "will",
  "with", "would", "you", "your",
]);

function meaningfulVisualWords(text: string) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^-+|-+$/g, ""))
    .filter(
      (word) =>
        word.length > 2 &&
        !VISUAL_QUERY_STOP_WORDS.has(word)
    );

  return [...new Set(words)];
}

function visualQuery(
  narration: string,
  purpose: string,
  visualNotes?: string
) {
  const noteWords = meaningfulVisualWords(visualNotes ?? "");
  const purposeWords = meaningfulVisualWords(purpose);
  const narrationWords = meaningfulVisualWords(narration);

  const keywords = [
    ...noteWords.slice(0, 3),
    ...purposeWords.slice(0, 2),
    ...narrationWords.slice(0, 5),
  ];

  const uniqueKeywords = [...new Set(keywords)].slice(0, 7);

  return uniqueKeywords.length > 0
    ? uniqueKeywords.join(" ")
    : "cinematic technology background";
}

type SemanticVisualScene = {
  sceneNumber: number;
  purpose: string;
  narration: string;
  visualQuery: string;
  visualPrompt: string;
};

function sleep(ms: number) {
  return new Promise<void>((resolve) =>
    setTimeout(resolve, ms)
  );
}

function getGroqRetryDelayMs(
  data: unknown,
  attempt: number
) {
  const message =
    typeof data === "object" &&
    data !== null &&
    "error" in data &&
    typeof (data as { error?: { message?: unknown } }).error
      ?.message === "string"
      ? (data as { error: { message: string } }).error.message
      : "";

  const match = message.match(
    /try again in\s+([0-9.]+)s/i
  );

  if (match) {
    const seconds = Number(match[1]);

    if (Number.isFinite(seconds)) {
      return Math.ceil(seconds * 1000) + 1500;
    }
  }

  return Math.min(
    5000 * 2 ** attempt,
    30000
  );
}

async function improveVisualQueries(
  scenes: SemanticVisualScene[],
  userId: string
): Promise<SemanticVisualScene[]> {
  if (scenes.length === 0) {
    return scenes;
  }

  const groq = await getGroqRuntimeForUser(
    userId,
    {
      feature:
        "youtube-scene-visual-queries",
    }
  );

  const BATCH_SIZE = 5;
  const queryBySceneNumber = new Map<number, string>();

  for (
    let start = 0;
    start < scenes.length;
    start += BATCH_SIZE
  ) {
    const batch = scenes.slice(
      start,
      start + BATCH_SIZE
    );

    const allowedSceneNumbers = batch.map(
      (scene) => scene.sceneNumber
    );

    const outputSchema = {
      type: "object",
      additionalProperties: false,
      properties: {
        queries: {
          type: "array",
          minItems: batch.length,
          maxItems: batch.length,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              sceneNumber: {
                type: "integer",
                enum: allowedSceneNumbers,
              },
              query: {
                type: "string",
              },
            },
            required: ["sceneNumber", "query"],
          },
        },
      },
      required: ["queries"],
    };

    const context = batch.map((scene) => ({
      sceneNumber: scene.sceneNumber,
      purpose: scene.purpose,
      narration: scene.narration,
      visualPrompt: scene.visualPrompt,
    }));

    try {
      let data: any = null;
      let requestSucceeded = false;

      for (let attempt = 0; attempt < 3; attempt++) {
        const { response } = await groq.request(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-oss-20b",
            reasoning_effort: "low",
            messages: [
              {
                role: "system",
                content: `You create precise stock-video search queries for a faceless YouTube production system.

Rules:
- Return exactly one result for every supplied scene.
- Copy each supplied sceneNumber exactly as an integer.
- Never create, omit, duplicate, reorder, or renumber scenes.
- Use 3 to 6 useful English search terms per query.
- Make each query match that specific scene's narration.
- Prefer concrete people, objects, actions, locations, environments, instruments, technology, or activities that could realistically exist in stock footage.
- Use visualPrompt only as supporting context.
- Do not blindly reuse the same visualPrompt keywords across different scenes.
- Do not simply copy the opening words of narration.
- Avoid filler words such as scene, section, visual, footage, purpose, introduction, conclusion, show, or animation.
- Avoid searches for UI overlays, logos, copyrighted screenshots, fake statistics, or unverifiable events when a generic real-world visual can communicate the idea.
- For named people, songs, brands, or fictional concepts unlikely to exist in the stock library, convert the idea into a generic visually searchable concept.
- Do not invent factual claims.
- Do not rewrite the narration.
- Queries are intended for Pexels stock-video search.`,
              },
              {
                role: "user",
                content: `Generate one stock-video query for each scene below.

The only valid scene numbers are:
${allowedSceneNumbers.join(", ")}

Return every one exactly once.

${JSON.stringify(context, null, 2)}`,
              },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "scene_visual_query_batch",
                strict: true,
                schema: outputSchema,
              },
            },
          }),
        }
      );

        data = await response.json();

        if (response.ok) {
          requestSucceeded = true;
          break;
        }

        const isRateLimited =
          response.status === 429 ||
          data?.error?.code === "rate_limit_exceeded";

        if (!isRateLimited || attempt === 2) {
          console.error(
            `Semantic visual batch failed (${start + 1}-${start + batch.length}):`,
            data
          );
          break;
        }

        const waitMs = getGroqRetryDelayMs(
          data,
          attempt
        );

        console.warn(
          `Semantic visual batch rate limited (${start + 1}-${start + batch.length}). Retrying in ${Math.ceil(waitMs / 1000)}s...`
        );

        await sleep(waitMs);
      }

      if (!requestSucceeded || !data) {
        continue;
      }

      const outputText =
        data.choices?.[0]?.message?.content;

      if (!outputText) {
        continue;
      }

      const parsed = JSON.parse(outputText) as {
        queries?: Array<{
          sceneNumber: number;
          query: string;
        }>;
      };

      if (!Array.isArray(parsed.queries)) {
        continue;
      }

      const expectedNumbers = new Set(
        allowedSceneNumbers
      );

      const seenNumbers = new Set<number>();

      for (const item of parsed.queries) {
        if (
          !Number.isInteger(item.sceneNumber) ||
          !expectedNumbers.has(item.sceneNumber) ||
          seenNumbers.has(item.sceneNumber) ||
          typeof item.query !== "string"
        ) {
          continue;
        }

        const cleanedQuery = item.query
          .trim()
          .replace(/\s+/g, " ")
          .split(" ")
          .slice(0, 7)
          .join(" ");

        if (!cleanedQuery) {
          continue;
        }

        seenNumbers.add(item.sceneNumber);

        queryBySceneNumber.set(
          item.sceneNumber,
          cleanedQuery
        );
      }

      const hasMoreBatches =
        start + BATCH_SIZE < scenes.length;

      if (hasMoreBatches) {
        await sleep(8000);
      }
    } catch (error) {
      console.error(
        `Semantic visual batch error (${start + 1}-${start + batch.length}):`,
        error
      );
    }
  }

  return scenes.map((scene) => ({
    ...scene,
    visualQuery:
      queryBySceneNumber.get(scene.sceneNumber) ||
      scene.visualQuery,
  }));
}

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
      (await request.json()) as ScenePlanRequest;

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

    const targetDurationSeconds = Math.round(
      targetVideoMinutes * 60
    );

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
        .select("id, status")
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

    const segments: RawSegment[] = [];

    if (body.script.hook?.trim()) {
      segments.push({
        purpose: "Opening hook",
        narration: body.script.hook.trim(),
      });
    }

    if (body.script.intro?.trim()) {
      segments.push({
        purpose: "Introduction",
        narration: body.script.intro.trim(),
      });
    }

    for (const section of body.script.sections) {
      if (!section.narration?.trim()) continue;

      segments.push({
        purpose: section.heading || "Main section",
        narration: section.narration.trim(),
        visualNotes: section.visualNotes,
      });
    }

    if (body.script.outro?.trim()) {
      segments.push({
        purpose: "Outro",
        narration: body.script.outro.trim(),
      });
    }

    if (body.script.callToAction?.trim()) {
      segments.push({
        purpose: "Call to action",
        narration: body.script.callToAction.trim(),
      });
    }

    const scenes: {
      sceneNumber: number;
      purpose: string;
      narration: string;
      durationSeconds: number;
      visualType:
        | "stock-video"
        | "generated-image"
        | "screen-recording"
        | "text-card";
      visualQuery: string;
      visualPrompt: string;
      caption: string;
      transition: string;
    }[] = [];

    let sceneNumber = 1;

    for (const segment of segments) {
      const chunks = splitIntoScenes(
        segment.narration
      );

      for (const chunk of chunks) {
        const words = countWords(chunk);

        const durationSeconds = Math.max(
          4,
          Math.round(
            (words / WORDS_PER_MINUTE) * 60
          )
        );

        scenes.push({
          sceneNumber,
          purpose: segment.purpose,
          narration: chunk,
          durationSeconds,
          visualType: "stock-video",
          visualQuery: visualQuery(
            chunk,
            segment.purpose,
            segment.visualNotes
          ),
          visualPrompt:
            segment.visualNotes?.trim() ||
            `Create an original faceless visual illustrating: ${chunk.slice(
              0,
              180
            )}`,
          caption: shortCaption(chunk),
          transition: "cut",
        });

        sceneNumber += 1;
      }
    }

    const improvedScenes = await improveVisualQueries(
      scenes,
      user.id
    );

    const totalWords = improvedScenes.reduce(
      (sum, scene) =>
        sum + countWords(scene.narration),
      0
    );

    const estimatedDurationSeconds = Math.round(
      (totalWords / WORDS_PER_MINUTE) * 60
    );

    const durationDifferenceSeconds =
      estimatedDurationSeconds - targetDurationSeconds;

    const durationDifferenceRatio =
      targetDurationSeconds > 0
        ? Math.abs(durationDifferenceSeconds) /
          targetDurationSeconds
        : 0;

    const durationTargetMet =
      durationDifferenceRatio <= 0.05;

    const generatedAt = new Date().toISOString();

    const scenePlan = {
      videoTitle: body.script.title,
      targetVideoMinutes,
      targetDurationSeconds,
      estimatedDurationSeconds,
      scenes: improvedScenes,
    };

    const { error: persistenceError } = await supabase
      .from("youtube_ai_projects")
      .update({
        scene_plan: scenePlan,
        updated_at: generatedAt,
      })
      .eq("id", project.id)
      .eq("user_id", user.id);

    if (persistenceError) {
      console.error(
        "YouTube scene plan persistence error:",
        persistenceError
      );

      return NextResponse.json(
        {
          error:
            "Video plan generated but could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      generatedAt,
      model: "script-preserving-semantic-visuals-v3",
      projectId: project.id,
      scenePlan,
      diagnostics: {
        totalWords,
        sceneCount: improvedScenes.length,
        targetVideoMinutes,
        targetDurationSeconds,
        estimatedDurationSeconds,
        durationDifferenceSeconds,
        durationTargetMet,
        narrationPreserved: true,
      },
    });
  } catch (error) {
    console.error(
      "YouTube scene planning error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Unexpected scene planning error.",
      },
      { status: 500 }
    );
  }
}
