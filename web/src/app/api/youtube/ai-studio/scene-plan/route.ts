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

type RawSegment = {
  purpose: string;
  narration: string;
  visualNotes?: string;
};

const WORDS_PER_MINUTE = 145;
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

function visualQuery(text: string) {
  return text
    .replace(/[^\w\s-]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(" ");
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
          visualQuery: visualQuery(chunk),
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

    const totalWords = scenes.reduce(
      (sum, scene) =>
        sum + countWords(scene.narration),
      0
    );

    const estimatedDurationSeconds = Math.round(
      (totalWords / WORDS_PER_MINUTE) * 60
    );

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      model: "deterministic-script-preserving-v1",
      projectId: project.id,
      scenePlan: {
        videoTitle: body.script.title,
        estimatedDurationSeconds,
        scenes,
      },
      diagnostics: {
        totalWords,
        sceneCount: scenes.length,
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
