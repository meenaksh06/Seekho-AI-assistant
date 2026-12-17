"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowRight, Camera, ImagePlus, Info, Keyboard, Loader2, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { prepareImage } from "@/lib/client/image";
import { PROFILES, SAMPLES, type StudentProfile } from "@/lib/demo";
import type { HealthInfo, Phase } from "./MistakeLab";
import NotebookPage from "./NotebookPage";

interface Props {
  busy: boolean;
  phase: Phase;
  health: HealthInfo | null;
  error: string | null;
  notice: string | null;
  imageDataUrl?: string;
  prefill?: { question: string; steps: string[] } | null;
  onClearImage: () => void;
  onAnalyseImage: (dataUrl: string) => void;
  onAnalyseTyped: (question: string, steps: string[], sampleId?: string) => void;
  onLaunchScenario: (id: StudentProfile["id"]) => void;
  onDismissError: () => void;
}

export default function Workspace(props: Props) {
  const { busy, phase, error, notice, health } = props;
  const [tab, setTab] = useState<"upload" | "type">("upload");
  const inputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notice || props.prefill) {
      setTab("type");
      inputRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [notice, props.prefill]);

  const working = phase === "reading" || phase === "analysing";

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-24 sm:px-6">
      {/* ---------- Hero ---------- */}
      <section className="grid gap-10 pb-12 pt-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:pt-16">
        <div>
          <p className="kicker mb-5">Mistake Lab · an adaptive maths reasoning coach</p>
          <h1 className="font-display text-[44px] font-medium leading-[1.02] tracking-[-0.02em] sm:text-[60px] lg:text-[68px]">
            Every wrong answer
            <br />
            has a{" "}
            <span className="relative inline-block italic text-violet">
              story.
              <svg className="absolute -bottom-2 left-0 h-3 w-full" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden>
                <motion.path
                  d="M2 8 C 40 2, 80 11, 120 6 S 180 3, 198 7"
                  stroke="#7656E8"
                  strokeWidth="3"
                  fill="none"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.9, delay: 0.3 }}
                />
              </svg>
            </span>
          </h1>
          <p className="mt-6 max-w-[520px] text-[17px] leading-relaxed text-ink-soft">
            Upload your working. We&apos;ll help you discover where your thinking went off track — and teach you from exactly that point.
          </p>
          <p className="mt-4 -rotate-1 font-hand text-[24px] text-mistake-deep">We don&apos;t just check answers. We understand your thinking.</p>

          <div className="mt-9">
            <p className="kicker mb-3">Run a demo — same question, two different students</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(Object.values(PROFILES) as StudentProfile[]).map((p) => (
                <ScenarioCard key={p.id} profile={p} disabled={busy} onLaunch={() => props.onLaunchScenario(p.id)} />
              ))}
            </div>
          </div>
        </div>

        {/* Evidence board specimen */}
        <div className="relative hidden lg:block">
          <div className="absolute -top-4 right-8 z-10 rotate-3 rounded-[4px] border border-ink/10 bg-[#FFF6C9] px-3 py-2 font-hand text-[19px] leading-tight text-ink shadow-slip">
            Case file: <br />
            &ldquo;x = 5.5?&rdquo;
          </div>
          <div className="rotate-[0.6deg]">
            <NotebookPage question={SAMPLES[0].question} steps={SAMPLES[0].steps} highlightIndex={1} note="the 3 never got its × 2" />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <Fact n="1" label="Read" text="Vision model transcribes the handwriting — and asks when unsure." />
            <Fact n="2" label="Verify" text="A symbolic checker finds the first step that changes the answer." />
            <Fact n="3" label="Teach" text="The coach adapts to how the student actually responds." />
          </div>
        </div>
      </section>

      {/* ---------- Input ---------- */}
      <section ref={inputRef} className="scroll-mt-20">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="kicker">Start an investigation</p>
            <h2 className="font-display text-[28px] font-medium tracking-tight">Bring your own working</h2>
          </div>
          <div className="flex rounded-[7px] border border-ink/15 bg-paper-card p-1" role="tablist">
            <TabButton active={tab === "upload"} onClick={() => setTab("upload")} icon={<Camera className="h-4 w-4" />} label="Upload a photo" />
            <TabButton active={tab === "type"} onClick={() => setTab("type")} icon={<Keyboard className="h-4 w-4" />} label="Type your working" />
          </div>
        </div>

        <AnimatePresence>
          {error && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-4 flex items-start gap-3 rounded-[6px] border border-mistake/40 bg-mistake-soft px-4 py-3 text-sm text-mistake-deep" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={props.onDismissError} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
          {notice && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-4 flex items-start gap-3 rounded-[6px] border border-caution/40 bg-caution-soft px-4 py-3 text-sm text-[#6b4f10]" role="status">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="panel relative overflow-hidden">
          {working && <WorkingOverlay phase={phase} />}
          {tab === "upload" ? (
            <UploadPanel
              busy={busy}
              health={health}
              imageDataUrl={props.imageDataUrl}
              onClear={props.onClearImage}
              onAnalyse={props.onAnalyseImage}
            />
          ) : (
            <TypedEntry busy={busy} imageDataUrl={props.imageDataUrl} prefill={props.prefill ?? null} onClear={props.onClearImage} onAnalyse={props.onAnalyseTyped} />
          )}
        </div>
      </section>
    </div>
  );
}

function Fact({ n, label, text }: { n: string; label: string; text: string }) {
  return (
    <div className="border-t-2 border-ink pt-2">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
        {n} · {label}
      </p>
      <p className="mt-1 text-[13px] leading-snug text-ink-soft">{text}</p>
    </div>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex items-center gap-2 rounded-[5px] px-3 py-1.5 text-sm transition-colors ${active ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
      <span className="sm:hidden">{label.split(" ")[0]}</span>
    </button>
  );
}

function ScenarioCard({ profile, disabled, onLaunch }: { profile: StudentProfile; disabled: boolean; onLaunch: () => void }) {
  const accent = profile.id === "aarav" ? "bg-valid-soft text-valid-deep border-valid/30" : "bg-violet-soft text-violet-deep border-violet/30";
  return (
    <button
      onClick={onLaunch}
      disabled={disabled}
      className="group relative flex flex-col items-start rounded-[8px] border border-ink/15 bg-paper-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-ink hover:shadow-print disabled:opacity-60"
    >
      <div className="flex w-full items-center gap-3">
        <span className={`flex h-10 w-10 items-center justify-center rounded-full border font-display text-lg font-semibold ${accent}`}>{profile.initials}</span>
        <div className="flex-1">
          <p className="font-display text-[19px] font-semibold leading-tight">{profile.name}</p>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-muted">{profile.tag}</p>
        </div>
        <ArrowRight className="h-4 w-4 text-ink-muted transition-transform group-hover:translate-x-1 group-hover:text-ink" />
      </div>
      <p className="mt-3 text-[13px] leading-snug text-ink-soft">{profile.blurb}</p>
      <p className="mt-3 font-mono text-[10.5px] uppercase tracking-[0.08em] text-violet">Launch {profile.name}&apos;s session →</p>
    </button>
  );
}

function WorkingOverlay({ phase }: { phase: Phase }) {
  const lines =
    phase === "reading"
      ? ["Reading the handwriting…", "Separating the question from the working…", "Scoring confidence for each line…"]
      : ["Parsing each line into algebra…", "Comparing solution sets step by step…", "Choosing how to start the conversation…"];
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % lines.length), 1100);
    return () => clearInterval(t);
  }, [lines.length]);
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-paper-card/90 backdrop-blur-[2px]" role="status" aria-live="polite">
      <Loader2 className="h-6 w-6 animate-spin text-violet" />
      <AnimatePresence mode="wait">
        <motion.p key={i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="font-hand text-[24px] text-ink">
          {lines[i]}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

function UploadPanel({
  busy,
  health,
  imageDataUrl,
  onClear,
  onAnalyse,
}: {
  busy: boolean;
  health: HealthInfo | null;
  imageDataUrl?: string;
  onClear: () => void;
  onAnalyse: (dataUrl: string) => void;
}) {
  const [preview, setPreview] = useState<string | null>(imageDataUrl ?? null);
  const [dragging, setDragging] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setPreview(imageDataUrl ?? null), [imageDataUrl]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setErr(null);
    setPreparing(true);
    try {
      setPreview(await prepareImage(file));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setPreparing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[1.2fr_0.8fr]">
      <div>
        {!preview ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileRef.current?.click()}
            role="button"
            tabIndex={0}
            aria-label="Upload a photo of your working"
            className={`flex min-h-[260px] cursor-pointer flex-col items-center justify-center rounded-[6px] border-2 border-dashed px-6 text-center transition-colors ${
              dragging ? "border-violet bg-violet-soft" : "border-ink/20 bg-paper hover:border-ink/40"
            }`}
          >
            {preparing ? (
              <Loader2 className="h-7 w-7 animate-spin text-violet" />
            ) : (
              <>
                <ImagePlus className="h-8 w-8 text-ink-muted" />
                <p className="mt-3 font-display text-xl">Drop a photo of your working here</p>
                <p className="mt-1 text-sm text-ink-muted">or click to choose · PNG, JPG or WebP · up to 12 MB</p>
              </>
            )}
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-[6px] border border-ink/15 bg-paper">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Your uploaded working" className="max-h-[420px] w-full object-contain" />
            <button
              onClick={() => {
                setPreview(null);
                onClear();
              }}
              className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full border border-ink/20 bg-paper-card/95 px-3 py-1.5 text-xs font-medium shadow-slip hover:border-ink"
            >
              <X className="h-3.5 w-3.5" /> Remove
            </button>
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" className="hidden" onChange={(e) => void handleFile(e.target.files?.[0])} />
        {err && (
          <p className="mt-3 flex items-center gap-2 text-sm text-mistake-deep" role="alert">
            <AlertTriangle className="h-4 w-4" /> {err}
          </p>
        )}
      </div>
      <div className="flex flex-col justify-between gap-5">
        <div>
          <p className="kicker">How reading works</p>
          <ul className="mt-3 space-y-3 text-[14px] leading-snug text-ink-soft">
            <li className="flex gap-2.5">
              <span className="font-mono text-violet">01</span> The photo goes to a vision model on the server — your browser never sees an API key.
            </li>
            <li className="flex gap-2.5">
              <span className="font-mono text-violet">02</span> Every line gets a confidence score. Shaky lines are highlighted for you to confirm.
            </li>
            <li className="flex gap-2.5">
              <span className="font-mono text-violet">03</span> Only then does the maths checker run. Handwriting recognition isn&apos;t perfect, so we never guess silently.
            </li>
          </ul>
          {health?.mode === "demo" && (
            <p className="mt-4 rounded-[5px] border border-caution/40 bg-caution-soft px-3 py-2 text-[13px] text-[#6b4f10]">
              Demo mode: no vision key is configured, so photos can&apos;t be read yet. You can still type your working or run a scenario.
            </p>
          )}
        </div>
        <button className="btn-primary w-full !py-3" disabled={!preview || busy || preparing} onClick={() => preview && onAnalyse(preview)}>
          <Sparkles className="h-4 w-4" /> Analyse my thinking
        </button>
      </div>
    </div>
  );
}

function TypedEntry({
  busy,
  imageDataUrl,
  prefill,
  onClear,
  onAnalyse,
}: {
  busy: boolean;
  imageDataUrl?: string;
  prefill: { question: string; steps: string[] } | null;
  onClear: () => void;
  onAnalyse: (question: string, steps: string[], sampleId?: string) => void;
}) {
  const [question, setQuestion] = useState(prefill?.question ?? SAMPLES[0].question);
  const [stepsText, setStepsText] = useState((prefill?.steps ?? SAMPLES[0].steps).join("\n"));
  const [sampleId, setSampleId] = useState<string | undefined>(prefill ? undefined : SAMPLES[0].id);

  useEffect(() => {
    if (prefill) {
      setQuestion(prefill.question);
      setStepsText(prefill.steps.join("\n"));
      setSampleId(undefined);
    }
  }, [prefill]);

  const steps = stepsText.split("\n").map((s) => s.trim()).filter(Boolean);
  const valid = question.trim().length > 0 && steps.length > 0;
  const loadSample = (id: string) => {
    const s = SAMPLES.find((x) => x.id === id);
    if (!s) return;
    setQuestion(s.question);
    setStepsText(s.steps.join("\n"));
    setSampleId(s.id);
  };

  return (
    <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[1fr_1fr]">
      <div className="space-y-4">
        <div>
          <label className="kicker" htmlFor="sample">
            Sample problems
          </label>
          <div className="mt-2 flex flex-wrap gap-2" id="sample">
            {SAMPLES.map((s) => (
              <button
                key={s.id}
                onClick={() => loadSample(s.id)}
                className={`rounded-[5px] border px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                  sampleId === s.id ? "border-ink bg-ink text-paper" : "border-ink/15 bg-paper hover:border-ink/40"
                }`}
              >
                <span className="block font-mono text-[10px] uppercase tracking-[0.08em] opacity-70">{s.kind}</span>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="kicker" htmlFor="question">
            The question
          </label>
          <input
            id="question"
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
              setSampleId(undefined);
            }}
            placeholder="e.g. Solve 2(x + 3) = 14"
            className="mt-2 w-full rounded-[6px] border border-ink/15 bg-paper px-3 py-2.5 font-mono text-[15px] outline-none focus:border-violet focus:ring-2 focus:ring-violet/20"
          />
        </div>
        <div>
          <label className="kicker" htmlFor="steps">
            Your working — one step per line
          </label>
          <textarea
            id="steps"
            value={stepsText}
            onChange={(e) => {
              setStepsText(e.target.value);
              setSampleId(undefined);
            }}
            rows={6}
            placeholder={"2(x + 3) = 14\n2x + 3 = 14\n..."}
            className="ruled mt-2 w-full resize-y rounded-[6px] border border-ink/15 bg-[#FFFEFA] px-3 py-[7px] font-hand text-[24px] leading-[36px] text-[#2b3a67] outline-none focus:border-violet focus:ring-2 focus:ring-violet/20"
          />
          <p className="mt-1 text-xs text-ink-muted">Use ^ for powers (x^2) and / for fractions. Unicode − × ² work too.</p>
        </div>
      </div>
      <div className="flex flex-col justify-between gap-5">
        {imageDataUrl ? (
          <div>
            <p className="kicker mb-2">Your photo, for reference</p>
            <div className="relative overflow-hidden rounded-[6px] border border-ink/15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageDataUrl} alt="Your uploaded working" className="max-h-[300px] w-full object-contain" />
              <button onClick={onClear} className="absolute right-2 top-2 rounded-full border border-ink/20 bg-paper-card px-2.5 py-1 text-xs hover:border-ink">
                <X className="inline h-3 w-3" /> Remove
              </button>
            </div>
          </div>
        ) : (
          <div>
            <p className="kicker mb-2">Preview</p>
            <NotebookPage question={question || "…"} steps={steps.length ? steps : ["…"]} animate={false} />
          </div>
        )}
        <button className="btn-primary w-full !py-3" disabled={!valid || busy} onClick={() => onAnalyse(question.trim(), steps, sampleId)}>
          <Sparkles className="h-4 w-4" /> Analyse my thinking
        </button>
      </div>
    </div>
  );
}
