"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Check, CircleHelp, Eye, Lock, MinusCircle, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Diagnosis, StepStatus, TraceStep } from "@/lib/diagnosis/types";
import { ERROR_LABEL } from "@/lib/diagnosis/types";
import type { TutorSession } from "@/lib/tutor/types";
import MathText, { MathProse } from "./Math";

const squash = (s: string) => s.replace(/\s+/g, "").toLowerCase();

const STATUS_META: Record<StepStatus, { label: string; ring: string; dot: string; text: string; icon: React.ReactNode }> = {
  given: { label: "Starting point", ring: "border-ink/30 bg-paper-card", dot: "bg-paper-card border-ink/40", text: "text-ink-muted", icon: <MinusCircle className="h-3.5 w-3.5" /> },
  correct: { label: "Correct", ring: "border-valid/30", dot: "bg-valid border-valid", text: "text-valid-deep", icon: <Check className="h-3.5 w-3.5" /> },
  needs_attention: { label: "Needs attention", ring: "border-caution/40", dot: "bg-caution border-caution", text: "text-[#7a5a12]", icon: <TriangleAlert className="h-3.5 w-3.5" /> },
  incorrect: { label: "Incorrect", ring: "border-mistake/50", dot: "bg-mistake border-mistake", text: "text-mistake-deep", icon: <AlertCircle className="h-3.5 w-3.5" /> },
  carried_forward: { label: "Valid move · inherited error", ring: "border-mistake/25 border-dashed", dot: "bg-paper-card border-mistake border-dashed", text: "text-mistake-deep/80", icon: <CircleHelp className="h-3.5 w-3.5" /> },
  unverifiable: { label: "Not checked", ring: "border-ink/15", dot: "bg-ink-faint border-ink-faint", text: "text-ink-muted", icon: <CircleHelp className="h-3.5 w-3.5" /> },
};

export default function ThoughtTrace({ diagnosis, session, peeked, onPeek }: { diagnosis: Diagnosis; session: TutorSession; peeked: boolean; onPeek: () => void }) {
  const d = diagnosis;
  const firstError = d.mistake?.stepIndex ?? null;
  const [selected, setSelected] = useState<number | null>(firstError ?? (d.steps.length ? d.steps.length - 1 : null));
  useEffect(() => setSelected(firstError ?? (d.steps.length ? d.steps.length - 1 : null)), [firstError, d.steps.length]);

  const correctLines = d.correctPath?.lines ?? [];
  // Index in the verified path where the student's path should have continued.
  const k = useMemo(() => {
    if (!d.mistake?.expectedLine) return 0;
    const idx = correctLines.findIndex((l) => squash(l) === squash(d.mistake!.expectedLine!));
    return idx >= 0 ? idx : 0;
  }, [d.mistake, correctLines]);
  const missing = d.mistake?.errorType === "missing_step";
  const visibleCount = d.verdict === "correct" || session.completed ? correctLines.length : k + Math.max(0, session.unlockedLines - (missing ? 1 : 0));
  const forkRow = firstError !== null ? (missing ? firstError + 1 : firstError) : null;

  const rows = Math.max(d.steps.length, forkRow !== null ? forkRow + (correctLines.length - k) : 0);
  const rightFor = (row: number): { line: string; index: number } | null => {
    if (forkRow === null) return null;
    const j = k + (row - forkRow);
    if (row < forkRow || j < 0 || j >= correctLines.length) return null;
    return { line: correctLines[j], index: j };
  };

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/10 px-5 py-4">
        <div>
          <p className="kicker">Signature view</p>
          <h2 className="font-display text-[26px] font-medium leading-tight tracking-tight">Thought Trace</h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["correct", "needs_attention", "incorrect", "carried_forward"] as StepStatus[]).map((s) => (
            <span key={s} className={`chip border ${STATUS_META[s].ring} ${STATUS_META[s].text}`}>
              <span className={`h-2 w-2 rounded-full border ${STATUS_META[s].dot}`} />
              {s === "carried_forward" ? "Inherited" : STATUS_META[s].label}
            </span>
          ))}
        </div>
      </div>

      <div className="px-3 pb-2 pt-4 sm:px-5">
        <div className="hidden grid-cols-[1fr_0.9fr] gap-4 pb-2 pl-12 md:grid">
          <p className="kicker">Your reasoning</p>
          <p className="kicker text-valid-deep">Verified path {forkRow !== null && "· from the fork"}</p>
        </div>

        {/* Question row */}
        <div className="relative grid grid-cols-[2.5rem_1fr] gap-2 md:grid-cols-[2.5rem_1fr_0.9fr] md:gap-4">
          <div className="relative flex justify-center">
            <span className="z-10 mt-3 flex h-7 w-7 items-center justify-center rounded-[4px] bg-ink font-mono text-[11px] text-paper">Q</span>
            <span className="absolute bottom-0 top-10 w-px bg-ink/20" />
          </div>
          <div className="py-2">
            <p className="kicker">Question</p>
            <div className="math-lg mt-0.5">
              <MathText text={d.equation ?? d.question} />
            </div>
          </div>
          <div className="hidden md:block" />
        </div>

        {Array.from({ length: rows }).map((_, row) => {
          const step = d.steps[row];
          const right = rightFor(row);
          const offTrack = firstError !== null && row >= firstError && !missing;
          return (
            <div key={row} className="relative grid grid-cols-[2.5rem_1fr] gap-2 md:grid-cols-[2.5rem_1fr_0.9fr] md:gap-4">
              {/* spine */}
              <div className="relative flex justify-center">
                <span className={`absolute top-0 w-px ${offTrack ? "border-l-2 border-dashed border-mistake/40 bg-transparent" : "bg-ink/20"} ${row === rows - 1 ? "h-8" : "h-full"}`} />
                {step && (
                  <span className={`z-10 mt-5 flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 ${STATUS_META[step.status].dot}`}>
                    {step.status === "correct" && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
                    {step.status === "incorrect" && <span className="text-[10px] font-bold leading-none text-white">!</span>}
                  </span>
                )}
              </div>
              {step ? (
                <StepNode step={step} isFirstError={row === firstError} headline={row === firstError ? d.mistake?.headline : undefined} selected={selected === row} onSelect={() => setSelected(row)} />
              ) : (
                <div />
              )}
              <div className="hidden md:block">{right && <VerifiedNode line={right.line} visible={right.index < visibleCount} isFork={row === forkRow} />}</div>
            </div>
          );
        })}

        {/* Mobile: verified path as its own list */}
        {forkRow !== null && correctLines.length > 0 && (
          <div className="mt-3 border-t border-dashed border-valid/40 pt-3 md:hidden">
            <p className="kicker text-valid-deep">Verified path from the fork</p>
            <div className="mt-2 space-y-2">
              {correctLines.slice(k).map((l, j) => (
                <VerifiedNode key={j} line={l} visible={k + j < visibleCount} isFork={j === 0} />
              ))}
            </div>
          </div>
        )}
        {forkRow === null && d.verdict === "correct" && d.correctPath && (
          <p className="mb-3 ml-12 flex items-center gap-2 text-sm text-valid-deep">
            <ShieldCheck className="h-4 w-4" /> Every step preserves the solution — verified{d.correctPath.check ? `: ${d.correctPath.check}` : ""}.
          </p>
        )}
      </div>

      <AnimatePresence mode="wait">
        {selected !== null && d.steps[selected] && (
          <motion.div key={selected} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <StepInspector diagnosis={d} step={d.steps[selected]} session={session} peeked={peeked} onPeek={onPeek} />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function StepNode({ step, isFirstError, headline, selected, onSelect }: { step: TraceStep; isFirstError: boolean; headline?: string; selected: boolean; onSelect: () => void }) {
  const meta = STATUS_META[step.status];
  return (
    <button
      onClick={onSelect}
      aria-pressed={selected}
      className={`group my-1.5 w-full rounded-[6px] border px-3 py-2.5 text-left transition-all ${
        selected ? "border-ink bg-paper-card shadow-print-sm" : `border-transparent hover:border-ink/15 hover:bg-paper-card/70`
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">Step {step.index + 1}</span>
        <span className={`flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] ${meta.text}`}>
          {meta.icon}
          {meta.label}
        </span>
      </div>
      <div className="relative mt-1 flex flex-wrap items-center gap-x-5">
        <span className="math-lg relative inline-block">
          <MathText text={step.text} />
          {isFirstError && (
            <svg className="pointer-events-none absolute -inset-x-3 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+24px)] overflow-visible" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
              <motion.path
                d="M6,22 C4,8 40,3 70,5 C92,7 99,15 96,25 C93,35 60,38 34,37 C12,36 3,30 8,18"
                fill="none"
                stroke="#E0733A"
                strokeWidth="2"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.8, delay: 0.4 }}
              />
            </svg>
          )}
        </span>
        {isFirstError && headline && <span className="-rotate-1 font-hand text-[20px] leading-tight text-mistake-deep">← {headline.toLowerCase()}</span>}
      </div>
      {!isFirstError && <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{step.note}</p>}
      {isFirstError && <p className="mt-1 text-[12px] font-medium text-violet">Tap to see what happened here →</p>}
      {step.ocrConfidence !== undefined && step.ocrConfidence < 0.8 && (
        <p className="mt-1 font-mono text-[10px] uppercase text-caution">OCR confidence {Math.round(step.ocrConfidence * 100)}%</p>
      )}
    </button>
  );
}

function VerifiedNode({ line, visible, isFork }: { line: string; visible: boolean; isFork: boolean }) {
  return (
    <div className={`relative my-1.5 rounded-[6px] border px-3 py-2.5 ${visible ? "border-valid/30 bg-valid-soft/60" : "border-dashed border-ink/15 bg-paper"}`}>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-valid-deep">{isFork ? "Should have been" : "Then"}</span>
        {visible ? <ShieldCheck className="h-3.5 w-3.5 text-valid" /> : <Lock className="h-3.5 w-3.5 text-ink-faint" />}
      </div>
      <div className={`math-lg mt-1 transition-all duration-500 ${visible ? "" : "select-none blur-[7px]"}`} aria-hidden={!visible}>
        <MathText text={line} />
      </div>
      {!visible && <p className="mt-0.5 text-[11.5px] text-ink-muted">Unlocks as you solve it yourself</p>}
    </div>
  );
}

function StepInspector({ diagnosis, step, session, peeked, onPeek }: { diagnosis: Diagnosis; step: TraceStep; session: TutorSession; peeked: boolean; onPeek: () => void }) {
  const m = diagnosis.mistake;
  const isMistake = m && m.stepIndex === step.index;
  const isFinal = step.index === diagnosis.steps.length - 1;
  const showFix = session.conceptRevealed || session.completed || peeked || m?.errorType === "missing_step";

  if (isMistake && m) {
    return (
      <div className="border-t border-ink/10 bg-paper px-5 py-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-[22px] font-medium italic">What happened here?</h3>
          <span className="chip border-mistake/40 bg-mistake-soft text-mistake-deep">
            {ERROR_LABEL[m.errorType]} · {Math.round(m.confidence * 100)}% sure of cause
          </span>
        </div>
        <p className="mt-1 text-[15px] text-ink-soft">
          <MathProse text={m.headline} />.
        </p>

        <TransformCompare from={m.fromLine} wrong={m.toLine} right={m.expectedLine} showRight={showFix} isMissing={m.errorType === "missing_step"} />
        {m.errorType === "distribution_error" && m.info.terms?.length === 2 && m.info.multiplier && !m.info.operation && (
          <DistributionDiagram k={m.info.multiplier} terms={m.info.terms} missed={m.info.missed ?? []} />
        )}

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <Explain title="What you did" tone="mistake" text={m.whatYouDid} />
          <div className="relative">
            <Explain title="What should have happened" tone="valid" text={m.whatShouldHaveHappened} hidden={!showFix} />
            {!showFix && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-[6px] bg-paper-card/75 p-3 text-center">
                <p className="text-[12.5px] text-ink-soft">Try working it out with the coach first.</p>
                <button onClick={onPeek} className="chip border-ink/30 bg-paper-card text-ink hover:border-ink">
                  <Eye className="h-3 w-3" /> Show me (noted as a peek)
                </button>
              </div>
            )}
          </div>
          <Explain title="Why it matters" tone="ink" text={m.whyItMatters} />
        </div>
        <p className="mt-3 font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink-muted">
          Located by symbolic check · explanation: {m.explanationSource === "model" ? "model-written, safety-checked" : "verified template"}
        </p>
      </div>
    );
  }

  return (
    <div className="border-t border-ink/10 bg-paper px-5 py-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-[19px] font-medium">Step {step.index + 1}</h3>
        <span className={`chip border ${STATUS_META[step.status].ring} ${STATUS_META[step.status].text}`}>{STATUS_META[step.status].label}</span>
      </div>
      <p className="mt-1.5 text-[14px] text-ink-soft">{step.note}</p>
      {isFinal && diagnosis.studentAnswer?.check && (
        <p className={`mt-2 text-[14px] ${diagnosis.studentAnswer.holds ? "text-valid-deep" : "text-mistake-deep"}`}>
          Substitution check: <MathText text={diagnosis.studentAnswer.check} />
        </p>
      )}
    </div>
  );
}

function TransformCompare({ from, wrong, right, showRight, isMissing }: { from: string; wrong: string; right: string | null; showRight: boolean; isMissing: boolean }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-[6px] border border-ink/10 bg-paper-card">
      <div className="grid min-w-[420px] grid-cols-[110px_1fr_28px_1fr] items-center gap-2 border-b border-ink/10 px-4 py-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-mistake-deep">{isMissing ? "You stopped at" : "You wrote"}</span>
        <MathText text={from} />
        <span className="text-center text-ink-muted">→</span>
        <span className={isMissing ? "text-ink-muted" : "text-mistake-deep"}>{isMissing ? "…" : <MathText text={wrong} />}</span>
      </div>
      <div className="grid min-w-[420px] grid-cols-[110px_1fr_28px_1fr] items-center gap-2 px-4 py-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-valid-deep">Verified</span>
        <MathText text={from} />
        <span className="text-center text-ink-muted">→</span>
        <span className={`text-valid-deep transition-all ${showRight ? "" : "select-none blur-[6px]"}`} aria-hidden={!showRight}>
          {right ? <MathText text={right} /> : "—"}
        </span>
      </div>
    </div>
  );
}

function DistributionDiagram({ k, terms, missed }: { k: string; terms: string[]; missed: string[] }) {
  const [a, b] = terms;
  const missedB = missed.includes(b);
  return (
    <div className="mt-4 flex justify-center rounded-[6px] border border-ink/10 bg-paper-card py-3">
      <svg viewBox="0 0 300 110" className="h-[110px] w-full max-w-[340px]" role="img" aria-label={`${k} should multiply both ${a} and ${b}`}>
        <text x="40" y="92" fontSize="30" fontFamily="var(--font-display)" textAnchor="middle" fill="#20211F">
          {k}
        </text>
        <text x="72" y="92" fontSize="30" fontFamily="var(--font-display)" fill="#20211F">
          (
        </text>
        <text x="110" y="92" fontSize="30" fontStyle="italic" fontFamily="var(--font-display)" textAnchor="middle" fill="#20211F">
          {a}
        </text>
        <text x="160" y="92" fontSize="26" fontFamily="var(--font-display)" textAnchor="middle" fill="#20211F">
          +
        </text>
        <text x="210" y="92" fontSize="30" fontFamily="var(--font-display)" textAnchor="middle" fill="#20211F">
          {b}
        </text>
        <text x="236" y="92" fontSize="30" fontFamily="var(--font-display)" fill="#20211F">
          )
        </text>
        <motion.path d="M44 64 Q 76 14 108 62" fill="none" stroke="#2E8F5E" strokeWidth="2.2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6 }} markerEnd="url(#arrowG)" />
        <motion.path
          d="M44 64 Q 126 -14 206 62"
          fill="none"
          stroke={missedB ? "#E0733A" : "#2E8F5E"}
          strokeWidth="2.2"
          strokeDasharray={missedB ? "5 5" : undefined}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.8, delay: 0.4 }}
          markerEnd={missedB ? "url(#arrowO)" : "url(#arrowG)"}
        />
        <text x="76" y="30" fontSize="15" fontFamily="var(--font-hand)" fill="#216B46" textAnchor="middle">
          × {k} ✓
        </text>
        <text x="250" y="24" fontSize="17" fontFamily="var(--font-hand)" fill="#B9551F" textAnchor="middle">
          {missedB ? `× ${k} missed!` : `× ${k} ✓`}
        </text>
        <defs>
          <marker id="arrowG" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#2E8F5E" />
          </marker>
          <marker id="arrowO" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#E0733A" />
          </marker>
        </defs>
      </svg>
    </div>
  );
}

function Explain({ title, text, tone, hidden }: { title: string; text: string; tone: "mistake" | "valid" | "ink"; hidden?: boolean }) {
  const border = tone === "mistake" ? "border-t-mistake" : tone === "valid" ? "border-t-valid" : "border-t-ink";
  return (
    <div className={`h-full rounded-[6px] border border-ink/10 border-t-[3px] ${border} bg-paper-card p-3.5`}>
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">{title}</p>
      <p className={`mt-1.5 text-[14px] leading-relaxed text-ink ${hidden ? "select-none blur-[6px]" : ""}`} aria-hidden={hidden}>
        <MathProse text={text} />
      </p>
    </div>
  );
}
