import { NextResponse } from "next/server";
import { extractFromImage } from "@/lib/ai/pipeline";
import { getProvider } from "@/lib/ai/providers";
import { AnalyzeRequestSchema } from "@/lib/ai/schemas";
import type { PipelineStage } from "@/lib/pipeline-types";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Stage 1–2: image understanding + step extraction (vision model, then confidence gate). */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Expected a JSON body." }, { status: 400 });
  }
  const parsed = AnalyzeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", message: parsed.error.issues[0]?.message ?? "Invalid image." }, { status: 400 });
  }

  const provider = getProvider();
  if (!provider) {
    return NextResponse.json(
      {
        error: "vision_unavailable",
        message:
          "Demo mode: no vision model is configured, so I can't read photos yet. Type your working below (your photo stays on screen for reference), or launch a sample.",
      },
      // 200 + typed error: an expected state in demo mode, not a server failure.
      { status: 200 },
    );
  }

  const [, mimeType, base64] = parsed.data.imageDataUrl.match(/^data:(image\/[a-z]+);base64,(.+)$/) ?? [];
  const t0 = Date.now();
  const outcome = await extractFromImage(provider, { mimeType, base64 });
  const stage: PipelineStage = {
    id: "vision",
    label: "Image understanding",
    status: outcome.status === "error" ? "error" : outcome.status === "ok" ? "ok" : "warn",
    detail:
      outcome.status === "error"
        ? outcome.message
        : `${provider.model} read ${outcome.extraction.student_steps.length} lines (overall confidence ${Math.round(outcome.extraction.overall_confidence * 100)}%). ${outcome.uncertainLines.length} need confirming.`,
    ms: Date.now() - t0,
  };
  // Provider failures are reported in-band (outcome.status === "error") so the UI can degrade gracefully.
  return NextResponse.json({ outcome, stage });
}
