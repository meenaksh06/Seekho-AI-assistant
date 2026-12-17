import { z } from "zod";

/** What the vision model must return when reading a photo of student work. */
export const ExtractionSchema = z.object({
  readable: z.boolean(),
  question: z.string(),
  subject: z.string().default("Mathematics"),
  topic: z.string().default(""),
  student_steps: z
    .array(
      z.object({
        text: z.string(),
        confidence: z.number().min(0).max(1),
        illegible: z.boolean().default(false),
        note: z.string().nullish(),
      }),
    )
    .max(30),
  overall_confidence: z.number().min(0).max(1),
  issues: z.array(z.string()).default([]),
  /** The model's own guess — used ONLY as a cross-check against the deterministic verifier. */
  model_guess: z
    .object({
      error_step: z.number().int().nullable(),
      error_type: z.string().nullable(),
    })
    .nullish(),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

/** Model-written explanation of a mistake the VERIFIER already located. */
export const ExplanationSchema = z.object({
  what_you_did: z.string().min(8).max(420),
  what_should_have_happened: z.string().min(8).max(420),
  why_it_matters: z.string().min(8).max(420),
});
export type ModelExplanation = z.infer<typeof ExplanationSchema>;

/** Model judgement of a free-text reply that deterministic rules couldn't classify. */
export const JudgementSchema = z.object({
  understanding: z.enum(["demonstrates", "partial", "confused", "incorrect", "off_topic"]),
  evidence: z.string().max(300),
});
export type Judgement = z.infer<typeof JudgementSchema>;

/** The public structured result of an analysis (as requested in the brief). */
export const AnalysisResultSchema = z.object({
  question: z.string(),
  subject: z.string(),
  topic: z.string(),
  student_steps: z.array(z.string()),
  detected_error_step: z.number().int().nullable(),
  error_type: z.string(),
  confidence: z.number().min(0).max(1),
  explanation: z.string(),
  suggested_next_question: z.string(),
});
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

/* ---------------- API request bodies ---------------- */

export const AnalyzeRequestSchema = z.object({
  imageDataUrl: z
    .string()
    .max(14_000_000, "Image is too large")
    .regex(/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/, "Expected a PNG, JPEG or WebP data URL"),
});

export const DiagnoseRequestSchema = z.object({
  question: z.string().min(1).max(500),
  steps: z
    .array(z.object({ text: z.string().max(200), ocrConfidence: z.number().min(0).max(1).optional() }))
    .min(1)
    .max(30),
  source: z.enum(["image", "typed", "sample"]),
  topic: z.string().max(100).optional(),
});

export const TutorRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    diagnosis: z.any(),
    profileId: z.string().nullable().optional(),
    openerStyle: z.enum(["direct", "gentle"]).optional(),
  }),
  z.object({ action: z.literal("reply"), session: z.any(), message: z.string().min(1).max(600) }),
  z.object({ action: z.literal("hint"), session: z.any() }),
  z.object({
    action: z.literal("strategy"),
    session: z.any(),
    strategy: z.enum(["socratic", "analogy", "visual", "step_by_step", "simpler_example", "guided_practice"]),
  }),
  z.object({ action: z.literal("reveal"), session: z.any() }),
]);
