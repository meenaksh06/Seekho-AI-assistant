"use client";

import { AlertTriangle, PencilLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AnalysisResult } from "@/lib/ai/schemas";
import type { StudentProfile } from "@/lib/demo";
import type { Diagnosis } from "@/lib/diagnosis/types";
import type { PipelineStage } from "@/lib/pipeline-types";
import type { Strategy, TutorSession } from "@/lib/tutor/types";
import FinalReflection from "./FinalReflection";
import Fingerprint from "./Fingerprint";
import MathText from "./Math";
import type { HealthInfo, SourceInfo } from "./MistakeLab";
import PipelineInspector from "./PipelineInspector";
import ThoughtTrace from "./ThoughtTrace";
import TutorPanel from "./TutorPanel";

const VERDICT = {
  correct: { label: "All steps verified", cls: "border-valid/40 bg-valid-soft text-valid-deep" },
  incorrect: { label: "Reasoning went off track", cls: "border-mistake/40 bg-mistake-soft text-mistake-deep" },
  incomplete: { label: "Correct so far · unfinished", cls: "border-caution/40 bg-caution-soft text-[#6b4f10]" },
  cannot_verify: { label: "Couldn't verify — not guessing", cls: "border-ink/20 bg-paper text-ink-soft" },
} as const;

export default function Lab(props: {
  diagnosis: Diagnosis;
  result: AnalysisResult | null;
  session: TutorSession;
  stages: PipelineStage[];
  profile: StudentProfile | null;
  source: SourceInfo | null;
  busy: boolean;
  error: string | null;
  health: HealthInfo | null;
  onReply: (text: string) => void;
  onHint: () => void;
  onStrategy: (s: Strategy) => void;
  onReveal: () => void;
  onEditWorking: () => void;
  onNew: () => void;
}) {
  const { diagnosis: d, session, profile, source } = props;
  const [peeked, setPeeked] = useState(false);
  const reflectionRef = useRef<HTMLDivElement>(null);
  const wasCompleted = useRef(session.completed);

  useEffect(() => {
    if (session.completed && !wasCompleted.current) {
      setTimeout(() => reflectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 600);
    }
    wasCompleted.current = session.completed;
  }, [session.completed]);

  const verdict = VERDICT[d.verdict];

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-24 pt-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="kicker">
            Case file · {profile ? `${profile.name} (${profile.tag.toLowerCase()})` : source?.kind === "image" ? "your photo" : "your working"}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[30px] font-medium tracking-tight sm:text-[36px]">
              {d.equation ? (
                <>
                  Solve <MathText text={d.equation} />
                </>
              ) : (
                d.question
              )}
            </h1>
            <span className={`chip ${verdict.cls}`}>{verdict.label}</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {source?.imageDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={source.imageDataUrl} alt="Original working" className="h-14 w-20 rounded-[4px] border border-ink/15 object-cover" />
          )}
          <button onClick={props.onEditWorking} className="btn-ghost !py-2 text-[13px]">
            <PencilLine className="h-4 w-4" /> Edit working
          </button>
        </div>
      </div>

      {d.issues.length > 0 && (
        <div className="mb-5 flex items-start gap-3 rounded-[6px] border border-caution/40 bg-caution-soft px-4 py-3 text-[14px] text-[#6b4f10]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>{d.issues.map((i) => <p key={i}>{i}</p>)}</div>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
        <ThoughtTrace diagnosis={d} session={session} peeked={peeked} onPeek={() => setPeeked(true)} />
        <div className="lg:sticky lg:top-20">
          <TutorPanel
            session={session}
            profile={profile}
            busy={props.busy}
            error={props.error}
            onReply={props.onReply}
            onHint={props.onHint}
            onStrategy={props.onStrategy}
            onReveal={props.onReveal}
            onEditWorking={props.onEditWorking}
          />
        </div>
      </div>

      <div ref={reflectionRef} className="scroll-mt-20">
        {session.completed && (
          <div className="mt-6">
            <FinalReflection session={session} diagnosis={d} profile={profile} peeked={peeked} />
          </div>
        )}
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Fingerprint diagnosis={d} session={session} profile={profile} />
        <PipelineInspector stages={props.stages} session={session} result={props.result} />
      </div>
    </div>
  );
}
