import { NextResponse } from "next/server";
import { judgeUnderstanding } from "@/lib/ai/pipeline";
import { getProvider } from "@/lib/ai/providers";
import { TutorRequestSchema } from "@/lib/ai/schemas";
import type { Diagnosis } from "@/lib/diagnosis/types";
import {
  applyEvaluation,
  evaluateReply,
  requestHint,
  revealFullSolution,
  startSession,
  switchStrategy,
} from "@/lib/tutor/engine";
import type { Evaluation, TutorSession } from "@/lib/tutor/types";

export const runtime = "nodejs";
export const maxDuration = 30;

function looksLikeSession(s: unknown): s is TutorSession {
  const o = s as TutorSession;
  return !!o && typeof o === "object" && Array.isArray(o.messages) && o.messages.length < 400 && typeof o.checkpoint === "string";
}

/** Stages 5–7: teaching strategy selection, response evaluation, progress tracking. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Expected a JSON body." }, { status: 400 });
  }
  const parsed = TutorRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", message: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
  }
  const input = parsed.data;

  if (input.action === "start") {
    const d = input.diagnosis as Diagnosis;
    if (!d || typeof d !== "object" || !Array.isArray(d.steps)) {
      return NextResponse.json({ error: "bad_request", message: "Missing diagnosis." }, { status: 400 });
    }
    return NextResponse.json({ session: startSession(d, { profileId: input.profileId ?? null, openerStyle: input.openerStyle }) });
  }

  if (!looksLikeSession(input.session)) {
    return NextResponse.json({ error: "bad_request", message: "Invalid session." }, { status: 400 });
  }
  const session = input.session;

  switch (input.action) {
    case "reply": {
      let evaluation: Evaluation = evaluateReply(session, input.message);
      const provider = getProvider();
      const judgeable =
        evaluation.kind === "unclear" &&
        (session.checkpoint === "explain" || (session.checkpoint === "identify" && session.plan?.identify.expect.type === "concept"));
      if (provider && judgeable && session.plan) {
        const lastQuestion = [...session.messages].reverse().find((m) => m.role === "tutor")?.text ?? "";
        const judged = await judgeUnderstanding(provider, {
          tutorQuestion: lastQuestion,
          concept: session.plan.concept,
          studentReply: input.message,
        });
        if (judged) evaluation = judged;
      }
      return NextResponse.json({ session: applyEvaluation(session, input.message, evaluation), evaluation });
    }
    case "hint":
      return NextResponse.json({ session: requestHint(session) });
    case "strategy":
      return NextResponse.json({ session: switchStrategy(session, input.strategy) });
    case "reveal":
      return NextResponse.json({ session: revealFullSolution(session) });
  }
}
