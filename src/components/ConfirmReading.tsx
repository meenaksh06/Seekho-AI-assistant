"use client";

import { AlertTriangle, Camera, Check, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { LINE_CONFIRM_THRESHOLD, type ExtractionOutcome } from "@/lib/ai/pipeline";
import MathText from "./Math";

type Outcome = Exclude<ExtractionOutcome, { status: "error" }>;

export default function ConfirmReading({
  outcome,
  imageDataUrl,
  busy,
  error,
  onConfirm,
  onRetake,
}: {
  outcome: Outcome;
  imageDataUrl?: string;
  busy: boolean;
  error: string | null;
  onConfirm: (question: string, steps: Array<{ text: string; ocrConfidence?: number }>, topic?: string) => void;
  onRetake: () => void;
}) {
  const ex = outcome.extraction;
  const [question, setQuestion] = useState(ex.question);
  const [lines, setLines] = useState(
    ex.student_steps.map((s) => ({ text: s.text, confidence: s.confidence, uncertain: s.illegible || s.confidence < LINE_CONFIRM_THRESHOLD, note: s.note ?? null, confirmed: false })),
  );
  const unreadable = outcome.status === "unreadable";
  const pending = lines.filter((l) => l.uncertain && !l.confirmed).length;

  const update = (i: number, patch: Partial<(typeof lines)[number]>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-24 pt-8 sm:px-6">
      <p className="kicker">Step 1 of 2 · Confirm the reading</p>
      <h1 className="mt-1 font-display text-[34px] font-medium tracking-tight sm:text-[40px]">Did I read your working correctly?</h1>
      <p className={`mt-3 max-w-[680px] text-[15px] ${unreadable ? "text-mistake-deep" : "text-ink-soft"}`}>{outcome.message}</p>
      {ex.issues.length > 0 && <p className="mt-2 text-sm text-ink-muted">Model notes: {ex.issues.join(" · ")}</p>}
      {error && (
        <p className="mt-3 flex items-center gap-2 text-sm text-mistake-deep" role="alert">
          <AlertTriangle className="h-4 w-4" /> {error}
        </p>
      )}

      <div className="mt-7 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="panel overflow-hidden">
          <p className="kicker border-b border-ink/10 px-4 py-2.5">Your photo</p>
          {imageDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageDataUrl} alt="Your uploaded working" className="max-h-[560px] w-full object-contain" />
          ) : (
            <p className="p-6 text-sm text-ink-muted">No preview available.</p>
          )}
        </div>

        <div className="panel p-5">
          <label className="kicker" htmlFor="q">
            Question
          </label>
          <input
            id="q"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="mt-2 w-full rounded-[6px] border border-ink/15 bg-paper px-3 py-2 font-mono text-[15px] outline-none focus:border-violet"
          />
          <div className="mt-5 flex items-center justify-between">
            <p className="kicker">Your steps, in order</p>
            <p className="font-mono text-[11px] text-ink-muted">
              overall read confidence {Math.round(ex.overall_confidence * 100)}%
            </p>
          </div>
          <ol className="mt-2 space-y-2">
            {lines.map((l, i) => {
              const needs = l.uncertain && !l.confirmed;
              return (
                <li key={i} className={`rounded-[6px] border p-2.5 ${needs ? "border-mistake/50 bg-mistake-soft/60" : "border-ink/10 bg-paper"}`}>
                  <div className="flex items-center gap-2">
                    <span className="w-5 font-mono text-[11px] text-ink-muted">{i + 1}</span>
                    <input
                      value={l.text}
                      onChange={(e) => update(i, { text: e.target.value, confirmed: true })}
                      aria-label={`Step ${i + 1}`}
                      className="min-w-0 flex-1 rounded-[4px] border border-transparent bg-transparent px-2 py-1 font-mono text-[15px] outline-none focus:border-violet focus:bg-paper-card"
                    />
                    <ConfidenceChip value={l.confidence} />
                    <button onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="p-1 text-ink-muted hover:text-mistake-deep" aria-label={`Remove step ${i + 1}`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="ml-7 mt-1 flex flex-wrap items-center gap-3">
                    <span className="text-[13px] text-ink-soft">
                      <MathText text={l.text || " "} />
                    </span>
                    {needs && (
                      <>
                        <span className="text-[12px] text-mistake-deep">{l.note || "I'm not sure about this line."}</span>
                        <button onClick={() => update(i, { confirmed: true })} className="chip border-ink/20 bg-paper-card text-ink hover:border-ink">
                          <Check className="h-3 w-3" /> Looks right
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <button onClick={() => setLines((ls) => [...ls, { text: "", confidence: 1, uncertain: false, note: null, confirmed: true }])} className="mt-2 flex items-center gap-1.5 text-sm text-violet hover:underline">
            <Plus className="h-4 w-4" /> Add a missing line
          </button>

          <div className="mt-6 flex flex-col gap-3 border-t border-ink/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button onClick={onRetake} className="btn-ghost">
              <Camera className="h-4 w-4" /> Retake / start over
            </button>
            <div className="flex flex-col items-stretch gap-1 sm:items-end">
              <button
                className="btn-primary"
                disabled={busy || pending > 0 || !question.trim() || lines.every((l) => !l.text.trim())}
                onClick={() =>
                  onConfirm(
                    question.trim(),
                    lines.filter((l) => l.text.trim()).map((l) => ({ text: l.text.trim(), ocrConfidence: l.confirmed ? 1 : l.confidence })),
                    ex.topic,
                  )
                }
              >
                <Check className="h-4 w-4" /> {unreadable ? "Use my corrections" : "Yes — analyse this"}
              </button>
              {pending > 0 && <span className="text-[12px] text-mistake-deep">Confirm or fix {pending} highlighted line{pending > 1 ? "s" : ""} first.</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ConfidenceChip({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const tone = value >= LINE_CONFIRM_THRESHOLD ? "border-valid/30 bg-valid-soft text-valid-deep" : value >= 0.5 ? "border-caution/40 bg-caution-soft text-[#6b4f10]" : "border-mistake/40 bg-mistake-soft text-mistake-deep";
  return <span className={`chip shrink-0 ${tone}`}>{pct}%</span>;
}
