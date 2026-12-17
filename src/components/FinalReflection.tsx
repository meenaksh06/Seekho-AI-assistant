"use client";

import { motion } from "framer-motion";
import { Check, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import type { StudentProfile } from "@/lib/demo";
import type { Diagnosis } from "@/lib/diagnosis/types";
import { checkPracticeAnswer, evaluateReflection } from "@/lib/tutor/engine";
import type { TutorSession } from "@/lib/tutor/types";
import MathText, { MathProse } from "./Math";

const MASTERY_STYLE = {
  demonstrated: { label: "Understanding demonstrated", cls: "border-valid/40 bg-valid-soft text-valid-deep" },
  emerging: { label: "Understanding emerging", cls: "border-caution/40 bg-caution-soft text-[#6b4f10]" },
  not_yet: { label: "Not yet secure", cls: "border-mistake/40 bg-mistake-soft text-mistake-deep" },
} as const;

export default function FinalReflection({ session, diagnosis, profile, peeked }: { session: TutorSession; diagnosis: Diagnosis; profile: StudentProfile | null; peeked: boolean }) {
  const plan = session.plan;
  const [text, setText] = useState("");
  const [result, setResult] = useState<ReturnType<typeof evaluateReflection> | null>(null);
  const [answer, setAnswer] = useState("");
  const [practice, setPractice] = useState<boolean | null>(null);
  if (!plan) return null;
  const isCorrectWork = diagnosis.verdict === "correct";
  const prompt = isCorrectWork ? "Can you explain why your method works?" : "Can you explain what went wrong in your original attempt?";
  const pq = plan.reflection.practiceQuestion;
  const mastery = MASTERY_STYLE[session.mastery];

  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="panel overflow-hidden" id="reflection">
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <p className="kicker">Final reflection</p>
          <h2 className="mt-1 font-display text-[28px] font-medium leading-tight tracking-tight sm:text-[32px]">{prompt}</h2>
          <p className="mt-2 text-[14px] text-ink-soft">Not for marks. Putting it into your own words is what makes it stick.</p>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            disabled={!!result}
            placeholder="In my first attempt, I…"
            aria-label="Your reflection"
            className="ruled mt-4 w-full resize-none rounded-[6px] border border-ink/15 bg-[#FFFEFA] px-3 py-[5px] font-hand text-[22px] leading-[36px] text-[#2b3a67] outline-none focus:border-violet disabled:opacity-80"
          />
          {!result && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {profile && (
                <button onClick={() => setText(profile.reflection)} className="rounded-full border border-violet/40 bg-violet-soft px-3 py-1 text-left text-[12.5px] text-violet-deep hover:border-violet">
                  <span className="mr-1 font-mono text-[9.5px] uppercase tracking-[0.1em] opacity-70">{profile.name} writes</span>“{profile.reflection}”
                </button>
              )}
              <button className="btn-primary ml-auto" disabled={text.trim().length < 3} onClick={() => setResult(evaluateReflection(session, text))}>
                Submit reflection
              </button>
            </div>
          )}
          {result && (
            <p className={`mt-3 rounded-[6px] border px-3 py-2 text-[14px] ${result.quality === "strong" ? "border-valid/30 bg-valid-soft text-valid-deep" : "border-caution/40 bg-caution-soft text-[#6b4f10]"}`}>
              {result.feedback}
            </p>
          )}

          <div className="mt-6 rounded-[6px] border border-ink/10 bg-paper p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">Evidence from this session</p>
              <span className={`chip ${mastery.cls}`}>{mastery.label}</span>
            </div>
            <p className="mt-2 text-[13.5px] leading-snug text-ink-soft">{session.masteryNote}</p>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[12.5px] text-ink-soft">
              <Evidence ok={session.evidence.identifiedIndependently} label="Spotted the mistake unaided" />
              <Evidence ok={session.evidence.transferConfirmed} label="Applied the rule to a new example" />
              <Evidence ok={session.evidence.correctedStep} label="Corrected the step" />
              <Evidence ok={session.evidence.explanationQuality === "strong"} label="Explained the rule" />
              <Evidence ok={session.counters.hints === 0} label={`Hints used: ${session.counters.hints}`} />
              <Evidence ok={!session.evidence.solutionRevealed && !peeked} label={session.evidence.solutionRevealed ? "Saw the full solution" : peeked ? "Peeked at the fix" : "No peeking"} />
            </ul>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">Approaches tried: {session.strategiesUsed.length ? session.strategiesUsed.join(", ").replace(/_/g, " ") : "Socratic questioning only"}</p>
          </div>
        </div>

        <motion.div
          initial={false}
          animate={{ opacity: result ? 1 : 0.35, filter: result ? "blur(0px)" : "blur(3px)" }}
          className={`grid gap-3 sm:grid-cols-2 ${result ? "" : "pointer-events-none select-none"}`}
          aria-hidden={!result}
        >
          <Card title="Original mistake" tone="mistake">
            <MathProse text={plan.reflection.originalMistake} />
          </Card>
          <Card title="Correct concept" tone="violet">
            <MathProse text={plan.reflection.correctConcept} />
          </Card>
          <Card title="Correct solution" tone="valid">
            <ol className="space-y-1">
              {plan.fullSolution.map((l, i) => (
                <li key={i} className="flex gap-2">
                  <span className="w-4 font-mono text-[10px] text-ink-muted">{i === 0 ? "Q" : i}</span>
                  <MathText text={l} />
                </li>
              ))}
            </ol>
            {diagnosis.correctPath?.verified && (
              <p className="mt-2 flex items-center gap-1.5 text-[12px] text-valid-deep">
                <ShieldCheck className="h-3.5 w-3.5" /> Verified symbolically{plan.checkText ? <> · <MathText text={plan.checkText} /></> : ""}
              </p>
            )}
          </Card>
          <Card title="Try one on your own" tone="ink">
            <p className="text-[14px]">
              <MathProse text={pq.question} />
            </p>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setPractice(checkPracticeAnswer(pq.answers, pq.variable, answer));
              }}
            >
              <input
                value={answer}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  setPractice(null);
                }}
                placeholder={`${pq.variable} = ?`}
                aria-label="Practice answer"
                className="min-w-0 flex-1 rounded-[5px] border border-ink/15 bg-paper px-2 py-1.5 font-mono text-[14px] outline-none focus:border-violet"
              />
              <button className="btn-ink !px-3 !py-1.5 text-[13px]" disabled={!answer.trim()}>
                Check
              </button>
            </form>
            {profile && practice === null && (
              <button onClick={() => setAnswer(profile.practiceAnswer)} className="mt-1.5 text-[11.5px] text-violet hover:underline">
                Fill in {profile.name}&apos;s answer
              </button>
            )}
            {practice !== null && (
              <p className={`mt-2 flex items-center gap-1.5 text-[13px] ${practice ? "text-valid-deep" : "text-mistake-deep"}`}>
                {practice ? <Check className="h-4 w-4" /> : <X className="h-4 w-4" />}
                {practice ? "Correct — checked by substitution, not by matching text." : "Not quite. Expand carefully and check each term."}
              </p>
            )}
          </Card>
          <div className="sm:col-span-2">
            <Card title="Learning takeaway" tone="violet">
              <p className="font-display text-[18px] italic leading-snug">
                <MathProse text={plan.reflection.takeaway} />
              </p>
            </Card>
          </div>
        </motion.div>
      </div>
    </motion.section>
  );
}

function Evidence({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-full ${ok ? "bg-valid text-white" : "bg-ink/10 text-ink-muted"}`}>
        {ok ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : <span className="text-[9px]">–</span>}
      </span>
      {label}
    </li>
  );
}

function Card({ title, tone, children }: { title: string; tone: "mistake" | "valid" | "violet" | "ink"; children: React.ReactNode }) {
  const t = { mistake: "border-t-mistake", valid: "border-t-valid", violet: "border-t-violet", ink: "border-t-ink" }[tone];
  return (
    <div className={`h-full rounded-[6px] border border-ink/10 border-t-[3px] ${t} bg-paper-card p-3.5`}>
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">{title}</p>
      <div className="mt-1.5 text-[14px] leading-relaxed">{children}</div>
    </div>
  );
}
