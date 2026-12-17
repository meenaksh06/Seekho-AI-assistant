import type { Diagnosis, MistakeDetail } from "../diagnosis/types";
import { formatNumber } from "../math/polynomial";
import type { Evaluation } from "../tutor/types";
import {
  generateStructured,
  InvalidStructuredOutputError,
  ProviderHTTPError,
  ProviderTimeoutError,
  type AIProvider,
  type VisionInput,
} from "./provider";
import {
  ExplanationSchema,
  ExtractionSchema,
  JudgementSchema,
  type AnalysisResult,
  type Extraction,
} from "./schemas";

/* ------------------------------------------------------------------ */
/* Thresholds                                                          */
/* ------------------------------------------------------------------ */

/** Lines below this OCR confidence are highlighted and must be confirmed. */
export const LINE_CONFIRM_THRESHOLD = 0.8;
/** Below this overall confidence we ask for a clearer photo instead of guessing. */
export const UNREADABLE_THRESHOLD = 0.45;

/* ------------------------------------------------------------------ */
/* 1. Image understanding + step extraction                            */
/* ------------------------------------------------------------------ */

export const EXTRACTION_SYSTEM = `You transcribe photographs of Class 10 students' handwritten mathematics.
Your job is FAITHFUL TRANSCRIPTION, not marking:
- Copy every line exactly as the student wrote it, INCLUDING their mistakes. Never correct their working.
- Keep the student's line order.
- Use plain-text maths: ^ for powers, / for fractions, * only where the student wrote a multiplication sign.
- Give each line a confidence between 0 and 1 for how sure you are of the transcription.
- If a line is hard to read, give your best guess, set "illegible": true and explain in "note".
- If you cannot read the image at all, set "readable": false.
- "question" is the printed/written question (e.g. "Solve 2(x + 3) = 14"). If it is not visible, use the student's first line.
- In "model_guess", optionally give the 1-based index of the first step you think is wrong and the error type. This is only a cross-check.
Respond with ONLY a JSON object.`;

export const EXTRACTION_PROMPT = `Read this photo of a student's maths working and return JSON with this exact shape:
{
  "readable": boolean,
  "question": string,
  "subject": string,
  "topic": string,
  "student_steps": [{ "text": string, "confidence": number, "illegible": boolean, "note": string | null }],
  "overall_confidence": number,
  "issues": string[],
  "model_guess": { "error_step": number | null, "error_type": string | null }
}`;

export type ExtractionOutcome =
  | {
      status: "ok" | "needs_confirmation" | "unreadable";
      extraction: Extraction;
      uncertainLines: number[];
      message: string;
    }
  | { status: "error"; code: "timeout" | "invalid_output" | "provider_error"; message: string };

/** Pure gate: decide whether to trust, confirm, or reject an extraction. */
export function gateExtraction(extraction: Extraction): Exclude<ExtractionOutcome, { status: "error" }> {
  const uncertainLines = extraction.student_steps
    .map((s, i) => (s.illegible || s.confidence < LINE_CONFIRM_THRESHOLD ? i : -1))
    .filter((i) => i >= 0);
  if (
    !extraction.readable ||
    extraction.overall_confidence < UNREADABLE_THRESHOLD ||
    extraction.student_steps.length === 0 ||
    !extraction.question.trim()
  ) {
    return {
      status: "unreadable",
      extraction,
      uncertainLines,
      message:
        "I can't read this clearly enough to check your thinking fairly. Please retake the photo flat, in good light, with all of the working in frame — or type it in.",
    };
  }
  if (uncertainLines.length > 0) {
    return {
      status: "needs_confirmation",
      extraction,
      uncertainLines,
      message: `I'm unsure about ${uncertainLines.length === 1 ? "one line" : `${uncertainLines.length} lines`}. Please check the highlighted ${uncertainLines.length === 1 ? "line" : "lines"} before I analyse anything.`,
    };
  }
  return { status: "ok", extraction, uncertainLines, message: "Here's what I read. Please confirm it matches your working." };
}

export function errorOutcome(err: unknown): Extract<ExtractionOutcome, { status: "error" }> {
  if (err instanceof ProviderTimeoutError) {
    return { status: "error", code: "timeout", message: "The vision model took too long to respond. Please try again, or type your working instead." };
  }
  if (err instanceof InvalidStructuredOutputError) {
    return { status: "error", code: "invalid_output", message: "The vision model returned something I couldn't trust. Please try again, or type your working instead." };
  }
  if (err instanceof ProviderHTTPError) {
    return { status: "error", code: "provider_error", message: `The vision model is unavailable right now (HTTP ${err.status}). You can type your working instead.` };
  }
  return { status: "error", code: "provider_error", message: "Something went wrong while reading the image. You can type your working instead." };
}

export async function extractFromImage(provider: AIProvider, image: VisionInput, timeoutMs?: number): Promise<ExtractionOutcome> {
  try {
    const extraction = await generateStructured(provider, ExtractionSchema, {
      system: EXTRACTION_SYSTEM,
      prompt: EXTRACTION_PROMPT,
      image,
      timeoutMs,
    });
    return gateExtraction(extraction);
  } catch (err) {
    return errorOutcome(err);
  }
}

/* ------------------------------------------------------------------ */
/* 2. Explanation (model writes words; verifier owns the facts)        */
/* ------------------------------------------------------------------ */

const SHAMING = /\b(stupid|careless|silly|obviously|lazy|dumb|you should know|easy mistake|simple mistake)\b/i;

/** Safety checks on model-written explanations. Returns reasons to reject (empty = safe). */
export function explanationSafetyIssues(
  text: { what_you_did: string; what_should_have_happened: string; why_it_matters: string },
  diagnosis: Diagnosis,
): string[] {
  const issues: string[] = [];
  const all = `${text.what_you_did} ${text.what_should_have_happened} ${text.why_it_matters}`;
  const m = diagnosis.mistake;
  if (SHAMING.test(all)) issues.push("contains blaming or shaming language");
  const x = diagnosis.variable;
  for (const v of diagnosis.correctPath?.values ?? []) {
    const answer = new RegExp(`\\b${x}\\s*=\\s*${formatNumber(v).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?!\\d|\\.\\d)`);
    const expectedIsAnswer = m?.expectedLine && answer.test(m.expectedLine);
    if (answer.test(all) && !expectedIsAnswer) issues.push("reveals the final answer too early");
  }
  if (m) {
    const toNumbers = m.toLine.match(/\d+(?:\.\d+)?/g) ?? [];
    if (toNumbers.length && !toNumbers.some((n) => text.what_you_did.includes(n))) {
      issues.push("doesn't refer to the student's actual step");
    }
    if (/\b(is|was) (correct|right)\b/i.test(text.what_you_did)) issues.push("contradicts the verifier");
  }
  return issues;
}

export interface EnrichResult {
  mistake: MistakeDetail;
  status: "model" | "template" | "rejected" | "error";
  note: string;
}

export async function enrichExplanation(provider: AIProvider, diagnosis: Diagnosis, timeoutMs = 15_000): Promise<EnrichResult> {
  const m = diagnosis.mistake!;
  try {
    const out = await generateStructured(
      provider,
      ExplanationSchema,
      {
        system: `You are a warm, precise maths coach for Class 10 students. A deterministic verifier has ALREADY located the mistake; you must NOT change its findings. Write short, kind explanations (max 45 words each). Never blame the student. Never state the final answer to the question.`,
        prompt: JSON.stringify({
          task: "Explain this verified mistake to the student.",
          question: diagnosis.question,
          previous_line: m.fromLine,
          student_line: m.toLine,
          verified_error_type: m.errorType,
          verified_details: m.info,
          correct_next_line: m.expectedLine,
          reply_shape: { what_you_did: "string", what_should_have_happened: "string", why_it_matters: "string" },
        }),
        timeoutMs,
      },
      1,
    );
    const issues = explanationSafetyIssues(out, diagnosis);
    if (issues.length) {
      return { mistake: m, status: "rejected", note: `Model explanation rejected (${issues.join("; ")}); using verified template.` };
    }
    return {
      mistake: {
        ...m,
        whatYouDid: out.what_you_did,
        whatShouldHaveHappened: out.what_should_have_happened,
        whyItMatters: out.why_it_matters,
        explanationSource: "model",
      },
      status: "model",
      note: `Explanation written by ${provider.model}, checked for answer leaks and tone.`,
    };
  } catch (err) {
    return { mistake: m, status: "error", note: `Model explanation unavailable (${(err as Error).name}); using verified template.` };
  }
}

/* ------------------------------------------------------------------ */
/* 3. Understanding judge (only for free text rules can't classify)    */
/* ------------------------------------------------------------------ */

export async function judgeUnderstanding(
  provider: AIProvider,
  input: { tutorQuestion: string; concept: string; studentReply: string },
  timeoutMs = 8_000,
): Promise<Evaluation | null> {
  try {
    const j = await generateStructured(
      provider,
      JudgementSchema,
      {
        system:
          "You assess whether a Class 10 student's short reply shows understanding of a maths concept. Judge the idea, not keywords. Do NOT judge arithmetic. Respond with JSON only.",
        prompt: JSON.stringify({
          concept: input.concept,
          tutor_question: input.tutorQuestion,
          student_reply: input.studentReply,
          reply_shape: { understanding: "demonstrates | partial | confused | incorrect | off_topic", evidence: "string" },
        }),
        timeoutMs,
      },
      0,
    );
    const kind = ({ demonstrates: "correct", partial: "partial", confused: "confused", incorrect: "incorrect", off_topic: "unclear" } as const)[
      j.understanding
    ];
    return { kind, source: "model", evidence: j.evidence };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 4. Public structured result                                         */
/* ------------------------------------------------------------------ */

export function toAnalysisResult(d: Diagnosis, meta: { subject?: string; topic?: string }, nextQuestion: string): AnalysisResult {
  const m = d.mistake;
  return {
    question: d.question,
    subject: meta.subject || "Mathematics",
    topic: meta.topic || "Linear equations",
    student_steps: d.steps.map((s) => s.text),
    detected_error_step: m && m.errorType !== "missing_step" ? m.stepIndex + 1 : null,
    error_type: m?.errorType ?? (d.verdict === "correct" ? "none" : d.verdict),
    confidence: m ? Number((m.confidence * d.localizationConfidence).toFixed(2)) : d.localizationConfidence,
    explanation: m ? `${m.headline}. ${m.whatYouDid}` : d.verdict === "correct" ? "Every step preserves the solution set." : d.issues.join(" "),
    suggested_next_question: nextQuestion,
  };
}
