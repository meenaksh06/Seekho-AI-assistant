"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ExtractionOutcome } from "@/lib/ai/pipeline";
import type { AnalysisResult } from "@/lib/ai/schemas";
import { api, ApiError } from "@/lib/client/api";
import { saveSession } from "@/lib/client/history";
import { PROFILES, SAMPLES, type StudentProfile } from "@/lib/demo";
import type { Diagnosis } from "@/lib/diagnosis/types";
import type { PipelineStage } from "@/lib/pipeline-types";
import type { Strategy, TutorSession } from "@/lib/tutor/types";
import ConfirmReading from "./ConfirmReading";
import Header from "./Header";
import Lab from "./Lab";
import Workspace from "./Workspace";

export type Phase = "workspace" | "reading" | "confirm" | "analysing" | "lab";

export interface SourceInfo {
  kind: "image" | "typed" | "sample";
  imageDataUrl?: string;
  sampleId?: string;
}

export interface HealthInfo {
  mode: "live" | "demo";
  provider: string | null;
  model: string | null;
}

export default function MistakeLab() {
  const [phase, setPhase] = useState<Phase>("workspace");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [extraction, setExtraction] = useState<Exclude<ExtractionOutcome, { status: "error" }> | null>(null);
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [session, setSession] = useState<TutorSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<{ question: string; steps: string[] } | null>(null);
  const savedRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string>("");

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth({ mode: "demo", provider: null, model: null }));
  }, []);

  // Progress tracking: record a finished session in this browser's history (once).
  useEffect(() => {
    if (!session?.completed || !diagnosis || savedRef.current === sessionIdRef.current) return;
    savedRef.current = sessionIdRef.current;
    saveSession({
      id: sessionIdRef.current,
      date: new Date().toISOString(),
      question: diagnosis.question,
      errorType: diagnosis.mistake?.errorType ?? "none",
      category: diagnosis.mistake?.category ?? null,
      mastery: session.mastery,
      profileId: profile?.id ?? null,
    });
  }, [session, diagnosis, profile]);

  const reset = useCallback(() => {
    setPhase("workspace");
    setProfile(null);
    setSource(null);
    setExtraction(null);
    setDiagnosis(null);
    setResult(null);
    setStages([]);
    setSession(null);
    setError(null);
    setNotice(null);
    setPrefill(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const runDiagnosis = useCallback(
    async (
      input: { question: string; steps: Array<{ text: string; ocrConfidence?: number }>; topic?: string },
      src: SourceInfo,
      who: StudentProfile | null,
      priorStages: PipelineStage[] = [],
    ) => {
      setBusy(true);
      setError(null);
      setPhase("analysing");
      try {
        const t0 = performance.now();
        const { diagnosis: d, result: r, stages: s } = await api.diagnose({ ...input, source: src.kind });
        const openerStyle = who?.openerStyle ?? "direct";
        const { session: sess } = await api.start(d, who?.id ?? null, openerStyle);
        const extractionStage: PipelineStage =
          src.kind === "image"
            ? {
                id: "extract",
                label: "Step extraction",
                status: input.steps.some((st) => (st.ocrConfidence ?? 1) < 0.8) ? "warn" : "ok",
                detail: `${input.steps.length} lines confirmed by the student before analysis.`,
              }
            : {
                id: "extract",
                label: "Step extraction",
                status: "skipped",
                detail: src.kind === "sample" ? "Sample scenario — steps are known exactly." : "Typed by the student — no OCR needed.",
              };
        const visionStage: PipelineStage[] =
          src.kind === "image" ? [] : [{ id: "vision", label: "Image understanding", status: "skipped", detail: src.kind === "sample" ? "Sample scenario — no photo to read." : "No photo — working was typed." }];
        setStages([
          ...visionStage,
          ...priorStages,
          extractionStage,
          ...s,
          {
            id: "strategy",
            label: "Teaching strategy selection",
            status: "ok",
            detail: who
              ? `${who.openerReason} Later moves depend on how ${who.name} actually responds.`
              : "New learner, no history → direct Socratic opener. Strategy then adapts to each reply.",
            ms: Math.round(performance.now() - t0),
          },
        ]);
        sessionIdRef.current = `${Date.now()}`;
        setDiagnosis(d);
        setResult(r);
        setSession(sess);
        setSource(src);
        setProfile(who);
        setPhase("lab");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (e) {
        setError(e instanceof ApiError ? e.message : "Something went wrong while analysing. Please try again.");
        setPhase(src.kind === "image" && extraction ? "confirm" : "workspace");
      } finally {
        setBusy(false);
      }
    },
    [extraction],
  );

  const launchScenario = (id: StudentProfile["id"]) => {
    const sample = SAMPLES[0];
    void runDiagnosis({ question: sample.question, steps: sample.steps.map((text) => ({ text })) }, { kind: "sample", sampleId: sample.id }, PROFILES[id]);
  };

  const analyseTyped = (question: string, steps: string[], sampleId?: string) => {
    void runDiagnosis(
      { question, steps: steps.map((text) => ({ text })) },
      sampleId ? { kind: "sample", sampleId } : { kind: "typed", imageDataUrl: source?.imageDataUrl },
      null,
    );
  };

  const analyseImage = async (dataUrl: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setSource({ kind: "image", imageDataUrl: dataUrl });
    setPhase("reading");
    try {
      const { outcome, stage } = await api.analyze(dataUrl);
      if (outcome.status === "error") throw new ApiError(outcome.message, outcome.code, 502);
      setExtraction(outcome);
      setStages([stage]);
      setPhase("confirm");
    } catch (e) {
      if (e instanceof ApiError && e.code === "vision_unavailable") {
        setNotice(e.message);
      } else {
        setError(e instanceof ApiError ? e.message : "Couldn't read the image. Please try again or type your working.");
      }
      setPhase("workspace");
    } finally {
      setBusy(false);
    }
  };

  const confirmReading = (question: string, steps: Array<{ text: string; ocrConfidence?: number }>, topic?: string) => {
    void runDiagnosis({ question, steps, topic }, { kind: "image", imageDataUrl: source?.imageDataUrl }, null, stages);
  };

  const tutorCall = async (fn: () => Promise<{ session: TutorSession }>) => {
    setBusy(true);
    setError(null);
    try {
      const { session: next } = await fn();
      setSession(next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "The coach couldn't respond. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen">
      <Header health={health} inLab={phase === "lab" || phase === "confirm"} onNew={reset} />
      <AnimatePresence mode="wait">
        {(phase === "workspace" || phase === "reading" || phase === "analysing") && (
          <motion.main key="workspace" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            <Workspace
              busy={busy}
              phase={phase}
              health={health}
              error={error}
              notice={notice}
              imageDataUrl={source?.kind === "image" || source?.kind === "typed" ? source.imageDataUrl : undefined}
              prefill={prefill}
              onClearImage={() => {
                setSource(null);
                setNotice(null);
              }}
              onAnalyseImage={analyseImage}
              onAnalyseTyped={analyseTyped}
              onLaunchScenario={launchScenario}
              onDismissError={() => setError(null)}
            />
          </motion.main>
        )}
        {phase === "confirm" && extraction && (
          <motion.main key="confirm" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            <ConfirmReading
              outcome={extraction}
              imageDataUrl={source?.imageDataUrl}
              busy={busy}
              error={error}
              onConfirm={confirmReading}
              onRetake={reset}
            />
          </motion.main>
        )}
        {phase === "lab" && diagnosis && session && (
          <motion.main key="lab" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
            <Lab
              diagnosis={diagnosis}
              result={result}
              session={session}
              stages={stages}
              profile={profile}
              source={source}
              busy={busy}
              error={error}
              health={health}
              onReply={(text) => tutorCall(() => api.reply(session, text))}
              onHint={() => tutorCall(() => api.hint(session))}
              onStrategy={(s: Strategy) => tutorCall(() => api.strategy(session, s))}
              onReveal={() => tutorCall(() => api.reveal(session))}
              onEditWorking={() => {
                setPrefill({ question: diagnosis.question, steps: diagnosis.steps.map((st) => st.text) });
                setProfile(null);
                setPhase("workspace");
                setNotice("Edit the working below and analyse again.");
              }}
              onNew={reset}
            />
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  );
}
