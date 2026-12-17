import { NextResponse } from "next/server";
import { enrichExplanation, toAnalysisResult } from "@/lib/ai/pipeline";
import { getProvider } from "@/lib/ai/providers";
import { DiagnoseRequestSchema } from "@/lib/ai/schemas";
import { diagnose } from "@/lib/diagnosis/diagnose";
import { ERROR_LABEL } from "@/lib/diagnosis/types";
import type { PipelineStage } from "@/lib/pipeline-types";
import { buildCorrectPlan, buildLessonPlan } from "@/lib/tutor/plan";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Stages 3–4: deterministic verification + diagnosis, optional model-written explanation. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Expected a JSON body." }, { status: 400 });
  }
  const parsed = DiagnoseRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", message: parsed.error.issues[0]?.message ?? "Invalid input." }, { status: 400 });
  }
  const { question, steps, source, topic } = parsed.data;
  const stages: PipelineStage[] = [];

  const t0 = Date.now();
  const diagnosis = diagnose({ question, steps });
  const transformations = diagnosis.steps.filter((s) => s.status !== "given").length;
  stages.push({
    id: "verify",
    label: "Mathematical verification",
    status: diagnosis.verdict === "cannot_verify" ? "warn" : "ok",
    detail:
      diagnosis.verdict === "cannot_verify"
        ? `Could not verify: ${diagnosis.issues.join(" ")}`
        : `Checked ${transformations} transformation${transformations === 1 ? "" : "s"} by comparing solution sets symbolically. ${
            diagnosis.firstErrorIndex !== null
              ? `First change in the solution set at step ${diagnosis.firstErrorIndex + 1}.`
              : "No step changes the solution set."
          }${diagnosis.correctPath?.verified ? " Correct path verified by substitution." : ""}`,
    ms: Date.now() - t0,
  });
  stages.push({
    id: "diagnose",
    label: "Error diagnosis",
    status: diagnosis.mistake ? (diagnosis.mistake.errorType === "unclassified" ? "warn" : "ok") : "skipped",
    detail: diagnosis.mistake
      ? `${ERROR_LABEL[diagnosis.mistake.errorType]} — cause confidence ${Math.round(diagnosis.mistake.confidence * 100)}%, localisation confidence ${Math.round(
          diagnosis.localizationConfidence * 100,
        )}%. Classified by matching the student's line against simulated mistakes.`
      : diagnosis.verdict === "correct"
        ? "No mistake to diagnose."
        : "Skipped — working could not be verified.",
  });

  const provider = getProvider();
  if (diagnosis.mistake && diagnosis.mistake.errorType !== "missing_step") {
    if (provider && source !== "sample") {
      const t1 = Date.now();
      const enriched = await enrichExplanation(provider, diagnosis);
      diagnosis.mistake = enriched.mistake;
      stages.push({
        id: "explain",
        label: "Explanation writing",
        status: enriched.status === "model" ? "ok" : "fallback",
        detail: enriched.note,
        ms: Date.now() - t1,
      });
    } else {
      stages.push({
        id: "explain",
        label: "Explanation writing",
        status: "skipped",
        detail: provider
          ? "Sample scenario: verified templates keep the demo reproducible."
          : "Demo mode: verified, deterministic explanation templates.",
      });
    }
  }

  const plan = diagnosis.verdict === "correct" ? buildCorrectPlan(diagnosis) : buildLessonPlan(diagnosis);
  const nextQuestion =
    diagnosis.verdict === "correct"
      ? (plan?.explain.questionLight ?? "")
      : plan
        ? plan.openers.direct
        : "Could you re-type the lines I couldn't read?";
  const result = toAnalysisResult(diagnosis, { topic }, nextQuestion);
  return NextResponse.json({ diagnosis, result, stages });
}
