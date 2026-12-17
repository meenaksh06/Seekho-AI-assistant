"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Eye, Lightbulb, ListOrdered, PencilLine, SendHorizonal, Shapes, ShoppingBag, Sigma } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { StudentProfile } from "@/lib/demo";
import { availableStrategies, hintKey, promptKey } from "@/lib/tutor/engine";
import { STATE_LABEL, STRATEGY_LABEL, type Strategy, type TutorMessage, type TutorSession, type TutorState } from "@/lib/tutor/types";
import { MathProse } from "./Math";
import Visual from "./Visuals";

const STATES: TutorState[] = [
  "DIAGNOSING",
  "WAITING_FOR_STUDENT",
  "QUICK_UNDERSTANDING",
  "CONCEPTUAL_CONFUSION",
  "HINT_PROVIDED",
  "GUIDED_PRACTICE",
  "CONCEPT_MASTERED",
  "SOLUTION_REVEALED",
];

const STRATEGY_ICON: Record<Strategy, React.ReactNode> = {
  socratic: <Lightbulb className="h-3.5 w-3.5" />,
  analogy: <ShoppingBag className="h-3.5 w-3.5" />,
  visual: <Shapes className="h-3.5 w-3.5" />,
  step_by_step: <ListOrdered className="h-3.5 w-3.5" />,
  simpler_example: <Sigma className="h-3.5 w-3.5" />,
  guided_practice: <PencilLine className="h-3.5 w-3.5" />,
};

const EVAL_LABEL: Record<string, string> = {
  correct: "understood",
  partial: "partly there",
  misconception: "same misconception",
  incorrect: "not yet",
  confused: "confused → new approach",
  unclear: "unclear",
  hint_request: "asked for a hint",
  progress: "valid step",
  ahead: "jumped ahead",
  strategy_request: "asked for another way",
  reveal_request: "asked for the solution",
};

export default function TutorPanel({
  session,
  profile,
  busy,
  error,
  onReply,
  onHint,
  onStrategy,
  onReveal,
  onEditWorking,
}: {
  session: TutorSession;
  profile: StudentProfile | null;
  busy: boolean;
  error: string | null;
  onReply: (text: string) => void;
  onHint: () => void;
  onStrategy: (s: Strategy) => void;
  onReveal: () => void;
  onEditWorking: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [confirmReveal, setConfirmReveal] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const key = promptKey(session);
  const suggestion = profile?.script[key];
  const finished = session.completed || session.checkpoint === "done";
  const hintLevel = session.hintLevels[hintKey(session)] ?? 0;
  const strategies = availableStrategies(session);
  const cannotVerify = !session.plan;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [session.messages.length, busy]);

  useEffect(() => setConfirmReveal(false), [session.messages.length]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy || finished) return;
    onReply(t);
    setDraft("");
  };

  return (
    <section className="panel flex flex-col overflow-hidden lg:max-h-[calc(100vh-6rem)]">
      <div className="border-b border-ink/10 px-5 pb-3 pt-4">
        <div className="flex items-end justify-between">
          <div>
            <p className="kicker">Adaptive teaching engine</p>
            <h2 className="font-display text-[26px] font-medium leading-tight tracking-tight">The Coach</h2>
          </div>
          {profile && (
            <span className="chip border-ink/15 bg-paper text-ink-soft">
              with {profile.name} · {profile.tag}
            </span>
          )}
        </div>
        <StateRail session={session} />
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5" aria-live="polite">
        {session.messages.map((m) => (
          <Message key={m.id} m={m} />
        ))}
        <AnimatePresence>
          {busy && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="font-hand text-[20px] text-ink-muted">
              the coach is thinking…
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div className="border-t border-ink/10 bg-paper px-4 pb-4 pt-3 sm:px-5">
        {error && (
          <p className="mb-2 text-[13px] text-mistake-deep" role="alert">
            {error}
          </p>
        )}
        {cannotVerify ? (
          <button onClick={onEditWorking} className="btn-ink w-full">
            <PencilLine className="h-4 w-4" /> Edit working
          </button>
        ) : finished ? (
          <p className="text-center font-hand text-[21px] text-valid-deep">Lesson complete — the reflection is waiting below ↓</p>
        ) : (
          <>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {suggestion && (
                <button onClick={() => send(suggestion)} disabled={busy} className="rounded-full border border-violet/40 bg-violet-soft px-3 py-1 text-left text-[13px] text-violet-deep hover:border-violet disabled:opacity-50">
                  <span className="mr-1 font-mono text-[9.5px] uppercase tracking-[0.1em] opacity-70">{profile?.name} says</span>“{suggestion}”
                </button>
              )}
              <button onClick={() => send("I don't understand.")} disabled={busy} className="rounded-full border border-ink/15 bg-paper-card px-3 py-1 text-[13px] text-ink-soft hover:border-ink/40 disabled:opacity-50">
                “I don&apos;t understand.”
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(draft);
              }}
              className="flex items-end gap-2"
            >
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(draft);
                  }
                }}
                rows={1}
                placeholder="Write your thinking… (Enter to send)"
                aria-label="Your reply"
                className="ruled min-h-[46px] flex-1 resize-none rounded-[6px] border border-ink/15 bg-[#FFFEFA] px-3 py-[5px] font-hand text-[22px] leading-[36px] text-[#2b3a67] outline-none focus:border-violet focus:ring-2 focus:ring-violet/20"
              />
              <button type="submit" disabled={busy || !draft.trim()} className="btn-primary !h-[46px] !px-3.5" aria-label="Send reply">
                <SendHorizonal className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-3 grid gap-3 sm:grid-cols-[auto_1fr]">
              <HintLadder level={hintLevel} onHint={onHint} disabled={busy} />
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">Explain it another way</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {strategies.map((s) => {
                    const used = session.strategiesUsed.includes(s) || (s === "guided_practice" && session.evidence.transferConfirmed);
                    return (
                      <button
                        key={s}
                        onClick={() => onStrategy(s)}
                        disabled={busy}
                        className={`flex items-center gap-1.5 rounded-[5px] border px-2 py-1 text-[12px] transition-colors disabled:opacity-50 ${
                          session.activeStrategy === s ? "border-violet bg-violet text-white" : used ? "border-ink/10 bg-paper-deep text-ink-muted" : "border-ink/15 bg-paper-card hover:border-ink/50"
                        }`}
                      >
                        {STRATEGY_ICON[s]}
                        {STRATEGY_LABEL[s]}
                        {used && session.activeStrategy !== s && <span aria-label="already tried">·✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="mt-3 flex justify-end">
              <button
                onClick={() => (confirmReveal ? onReveal() : setConfirmReveal(true))}
                disabled={busy}
                className={`flex items-center gap-1.5 text-[12px] ${confirmReveal ? "font-medium text-mistake-deep" : "text-ink-muted hover:text-ink"}`}
              >
                <Eye className="h-3.5 w-3.5" />
                {confirmReveal ? "Sure? Tap again — you'll still be asked to explain it." : "Show the full solution"}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function StateRail({ session }: { session: TutorSession }) {
  return (
    <div className="mt-3 flex flex-wrap gap-1" aria-label={`Teaching state: ${STATE_LABEL[session.state]}`}>
      {STATES.map((s) => {
        const visited = session.stateHistory.includes(s);
        const current = session.state === s;
        return (
          <span
            key={s}
            title={s}
            className={`rounded-[4px] px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] transition-colors ${
              current ? "bg-violet text-white" : visited ? "bg-ink/10 text-ink" : "text-ink-faint"
            }`}
          >
            {STATE_LABEL[s]}
          </span>
        );
      })}
    </div>
  );
}

function Message({ m }: { m: TutorMessage }) {
  if (m.role === "student") {
    const [kind, rest] = (m.evaluation ?? "").split(" · ");
    const source = rest?.startsWith("model") ? "model-judged" : "rule-based";
    return (
      <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} className="ml-8 flex flex-col items-end">
        <div className="ruled max-w-full rounded-[6px] border border-ink/10 bg-[#FFFEFA] px-3 py-[2px] font-hand text-[22px] leading-[36px] text-[#2b3a67] shadow-slip">{m.text}</div>
        {kind && EVAL_LABEL[kind] && (
          <span className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-muted" title={m.evaluation}>
            read as: {EVAL_LABEL[kind]} · {source}
          </span>
        )}
      </motion.div>
    );
  }
  const tone = m.tone ?? "question";
  const border =
    tone === "hint" ? "border-l-caution" : tone === "praise" ? "border-l-valid" : tone === "reveal" ? "border-l-ink" : tone === "note" ? "border-l-ink/30" : tone === "check" ? "border-l-valid" : "border-l-violet";
  const label =
    tone === "hint"
      ? `Hint · level ${m.hintLevel ?? 1} of 4`
      : tone === "reveal"
        ? "Full solution"
        : tone === "check"
          ? "Verified"
          : m.strategy && m.strategy !== "socratic"
            ? STRATEGY_LABEL[m.strategy]
            : tone === "praise"
              ? "Coach"
              : tone === "explain"
                ? "Explanation"
                : tone === "note"
                  ? "Note"
                  : "Socratic question";
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`mr-4 rounded-r-[6px] border border-l-[3px] border-ink/10 ${border} bg-paper-card px-3.5 py-2.5`}>
      <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-muted">{label}</p>
      <p className="mt-1 text-[15px] leading-relaxed text-ink">
        <MathProse text={m.text} />
      </p>
      {m.visual && <Visual spec={m.visual} />}
    </motion.div>
  );
}

function HintLadder({ level, onHint, disabled }: { level: number; onHint: () => void; disabled: boolean }) {
  const rungs = ["Nudge", "Concept", "Next step", "Full explanation"];
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">Hint ladder</p>
      <div className="mt-1.5 flex items-center gap-2">
        <div className="flex flex-col-reverse gap-[3px]" aria-label={`Hint level ${level} of 4`}>
          {rungs.map((r, i) => (
            <span key={r} title={r} className={`h-[5px] w-10 rounded-full ${i < level ? (i === 3 ? "bg-mistake" : "bg-caution") : "bg-ink/10"}`} />
          ))}
        </div>
        <button onClick={onHint} disabled={disabled || level >= 4} className="btn-ghost !px-2.5 !py-1.5 text-[12px]">
          <Lightbulb className="h-3.5 w-3.5" /> {level === 0 ? "I need a hint" : level >= 4 ? "Fully explained" : `Next hint (${rungs[level]})`}
        </button>
      </div>
    </div>
  );
}
