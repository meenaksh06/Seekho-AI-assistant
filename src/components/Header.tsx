"use client";

import { RotateCcw } from "lucide-react";
import type { HealthInfo } from "./MistakeLab";

export default function Header({ health, inLab, onNew }: { health: HealthInfo | null; inLab: boolean; onNew: () => void }) {
  return (
    <header className="sticky top-0 z-30 border-b border-ink/10 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6">
        <button onClick={onNew} className="group flex items-center gap-2.5" aria-label="Mistake Lab home">
          <Logo />
          <span className="font-display text-[17px] font-semibold tracking-tight">
            Mistake <span className="italic text-violet">Lab</span>
          </span>
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted md:inline">· Class 10 Maths</span>
        </button>
        <div className="flex items-center gap-2">
          {health && (
            <span
              className={`chip ${health.mode === "live" ? "border-valid/30 bg-valid-soft text-valid-deep" : "border-caution/40 bg-caution-soft text-[#7a5a12]"}`}
              title={health.mode === "live" ? `Vision + language model: ${health.model}` : "No API key configured — deterministic demo mode"}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${health.mode === "live" ? "bg-valid" : "bg-caution"}`} />
              {health.mode === "live" ? <span className="max-w-[140px] truncate">Live · {health.model}</span> : "Demo mode"}
            </span>
          )}
          {inLab && (
            <button onClick={onNew} className="btn-ghost !px-3 !py-1.5 text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> <span className="hidden sm:inline">New problem</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="6" fill="#20211F" />
      <path d="M8 22 L14 10 L18 18 L24 8" stroke="#F8F6F0" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="18" cy="18" r="4.5" stroke="#E0733A" strokeWidth="2" fill="none" />
    </svg>
  );
}
