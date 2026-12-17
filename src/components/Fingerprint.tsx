"use client";

import { Fingerprint as FingerprintIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { loadHistory, type StoredSession } from "@/lib/client/history";
import { PRACTICE_NEXT, type HistoryItem, type StudentProfile } from "@/lib/demo";
import { CATEGORY_LABEL, ERROR_LABEL, type Diagnosis, type MisconceptionCategory } from "@/lib/diagnosis/types";
import type { TutorSession } from "@/lib/tutor/types";
import { MathProse } from "./Math";

const CATEGORIES: MisconceptionCategory[] = ["distribution", "sign", "arithmetic", "formula", "transposition", "conceptual"];

export default function Fingerprint({ diagnosis, session, profile }: { diagnosis: Diagnosis; session: TutorSession; profile: StudentProfile | null }) {
  const [stored, setStored] = useState<StoredSession[]>([]);
  useEffect(() => setStored(loadHistory().filter((s) => !s.profileId)), [session.completed]);

  const current = diagnosis.mistake?.category ?? null;
  const history: HistoryItem[] = profile
    ? profile.demoHistory
    : stored
        .filter((s) => s.category)
        .map((s) => ({
          when: new Date(s.date).toLocaleDateString(),
          category: s.category!,
          status: s.mastery === "demonstrated" ? "corrected" : "recurring",
          note: s.question,
        }));
  const attempts = profile ? profile.demoHistory.length + 1 : Math.max(1, stored.length + (session.completed ? 0 : 1));

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="kicker">Learning profile</p>
          <h2 className="flex items-center gap-2 font-display text-[24px] font-medium tracking-tight">
            <FingerprintIcon className="h-5 w-5 text-violet" /> Misconception Fingerprint
          </h2>
        </div>
        <span className={`chip ${profile ? "border-caution/40 bg-caution-soft text-[#6b4f10]" : "border-ink/15 bg-paper text-ink-soft"}`}>
          {profile ? "Demo learning profile · illustrative history" : "Stored in this browser only"}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {CATEGORIES.map((c) => {
          const past = history.filter((h) => h.category === c);
          const isCurrent = current === c;
          return (
            <div key={c} className={`rounded-[6px] border p-2.5 ${isCurrent ? "border-mistake bg-mistake-soft/50" : "border-ink/10 bg-paper"}`}>
              <p className="text-[12.5px] font-medium leading-tight">{CATEGORY_LABEL[c]}</p>
              <div className="mt-2 flex h-3 items-center gap-1">
                {past.map((p, i) => (
                  <span key={i} title={`${p.when}: ${p.status}`} className={`h-2.5 w-2.5 rounded-full border-2 ${p.status === "corrected" ? "border-valid bg-paper-card" : "border-mistake bg-mistake/30"}`} />
                ))}
                {isCurrent && <span title="This session" className="h-2.5 w-2.5 animate-pulse rounded-full bg-mistake" />}
                {past.length === 0 && !isCurrent && <span className="font-mono text-[10px] text-ink-faint">—</span>}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
        <span>● this session</span>
        <span className="text-valid-deep">○ previously corrected</span>
        <span className="text-mistake-deep">◍ recurring</span>
      </p>

      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <Block title="Current misconception">
          {diagnosis.mistake ? (
            <>
              <span className="font-medium">{ERROR_LABEL[diagnosis.mistake.errorType]}</span>
              {current && <span className="text-ink-muted"> · {CATEGORY_LABEL[current]}</span>}
            </>
          ) : diagnosis.verdict === "correct" ? (
            "None detected in this attempt."
          ) : (
            "Not diagnosed — the working couldn't be verified."
          )}
        </Block>
        <Block title="Why it happened">{diagnosis.mistake ? <MathProse text={diagnosis.mistake.whatYouDid} /> : "—"}</Block>
        <Block title="Practise next">{current ? PRACTICE_NEXT[current] : "Try a harder equation with brackets on both sides."}</Block>
      </div>

      <div className="mt-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">Previously corrected</p>
        {history.filter((h) => h.status === "corrected").length ? (
          <ul className="mt-1.5 space-y-1">
            {history
              .filter((h) => h.status === "corrected")
              .map((h, i) => (
                <li key={i} className="text-[13px] text-ink-soft">
                  <span className="font-mono text-[11px] text-ink-muted">{h.when}</span> · {CATEGORY_LABEL[h.category]} — {h.note}
                </li>
              ))}
          </ul>
        ) : (
          <p className="mt-1.5 text-[13px] text-ink-muted">Nothing yet.</p>
        )}
        {profile && history.some((h) => h.status === "recurring" && h.category === current) && (
          <p className="mt-2 text-[13px] text-mistake-deep">
            This is the second time {CATEGORY_LABEL[current!].toLowerCase()} have come up in {profile.name}&apos;s demo history, which is why the coach opened more gently.
          </p>
        )}
        {!profile && attempts <= 1 && (
          <p className="mt-2 text-[13px] text-ink-muted">
            Only one question analysed so far — that&apos;s far too little to call anything a pattern. The fingerprint fills in as more attempts are made in this browser.
          </p>
        )}
      </div>
    </section>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[6px] border border-ink/10 bg-paper p-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">{title}</p>
      <p className="mt-1 text-[13.5px] leading-snug text-ink">{children}</p>
    </div>
  );
}
