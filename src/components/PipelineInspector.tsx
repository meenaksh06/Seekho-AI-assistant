"use client";

import { ChevronDown, Cpu } from "lucide-react";
import type { AnalysisResult } from "@/lib/ai/schemas";
import type { PipelineStage } from "@/lib/pipeline-types";
import type { TutorSession } from "@/lib/tutor/types";

const STATUS_CLS: Record<PipelineStage["status"], string> = {
  ok: "bg-valid text-white",
  warn: "bg-caution text-white",
  fallback: "bg-violet text-white",
  skipped: "bg-ink/10 text-ink-muted",
  error: "bg-mistake text-white",
};

export default function PipelineInspector({ stages, session, result }: { stages: PipelineStage[]; session: TutorSession; result: AnalysisResult | null }) {
  const lastStudent = [...session.messages].reverse().find((m) => m.role === "student");
  const all: PipelineStage[] = [
    ...stages,
    {
      id: "evaluate",
      label: "Student response evaluation",
      status: lastStudent ? "ok" : "skipped",
      detail: lastStudent?.evaluation
        ? `Last reply “${lastStudent.text.slice(0, 48)}${lastStudent.text.length > 48 ? "…" : ""}” → ${lastStudent.evaluation}`
        : "Waiting for the first reply. Maths in replies is always checked symbolically; a model is consulted only for free-text explanations the rules can't classify.",
    },
    {
      id: "progress",
      label: "Progress tracking",
      status: "ok",
      detail: `State ${session.state} · ${session.counters.studentTurns} replies · ${session.counters.hints} hints · approaches: ${
        session.strategiesUsed.join(", ").replace(/_/g, " ") || "socratic"
      } · mastery: ${session.mastery.replace("_", " ")}${session.completed ? " · saved to this browser" : ""}`,
    },
  ];
  return (
    <section className="panel p-5">
      <p className="kicker">Under the hood</p>
      <h2 className="flex items-center gap-2 font-display text-[24px] font-medium tracking-tight">
        <Cpu className="h-5 w-5 text-violet" /> AI pipeline
      </h2>
      <ol className="mt-4 space-y-2.5">
        {all.map((s, i) => (
          <li key={s.id + i} className="grid grid-cols-[22px_1fr] gap-2.5">
            <span className={`mt-0.5 flex h-[22px] w-[22px] items-center justify-center rounded-full font-mono text-[10px] ${STATUS_CLS[s.status]}`}>{i + 1}</span>
            <div>
              <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium">
                {s.label}
                <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-muted">
                  {s.status}
                  {s.ms !== undefined ? ` · ${s.ms} ms` : ""}
                </span>
              </p>
              <p className="text-[12.5px] leading-snug text-ink-soft">{s.detail}</p>
            </div>
          </li>
        ))}
      </ol>
      {result && (
        <details className="group mt-4 rounded-[6px] border border-ink/10 bg-paper">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-soft">
            Structured result (JSON)
            <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
          </summary>
          <pre className="max-h-[280px] overflow-auto border-t border-ink/10 px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-soft">{JSON.stringify(result, null, 2)}</pre>
        </details>
      )}
    </section>
  );
}
