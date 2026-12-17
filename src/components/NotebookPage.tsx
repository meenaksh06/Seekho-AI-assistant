"use client";

import { motion } from "framer-motion";

/** A ruled notebook page with handwritten working — optionally circling one line. */
export default function NotebookPage({
  question,
  steps,
  highlightIndex,
  note,
  className = "",
  animate = true,
}: {
  question: string;
  steps: string[];
  highlightIndex?: number | null;
  note?: string;
  className?: string;
  animate?: boolean;
}) {
  return (
    <div className={`relative overflow-hidden rounded-[6px] border border-ink/10 bg-[#FFFEFA] shadow-slip ${className}`}>
      <div className="ruled margin-line px-4 pb-6 pl-14 pt-[11px] sm:pr-6">
        <p className="font-mono text-[10px] uppercase leading-[36px] tracking-[0.14em] text-ink-muted">Q. {question}</p>
        {steps.map((s, i) => (
          <div key={i} className="relative flex h-9 items-center">
            <span className="absolute -left-9 font-mono text-[10px] text-ink-faint">{i + 1}</span>
            <motion.span
              initial={animate ? { opacity: 0, x: -4 } : false}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: animate ? 0.15 + i * 0.12 : 0 }}
              className="relative font-hand text-[26px] leading-none text-[#2b3a67]"
            >
              {s}
              {highlightIndex === i && (
                <svg className="pointer-events-none absolute -inset-x-3 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+24px)] overflow-visible" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
                  <motion.path
                    d="M6,22 C4,8 40,3 70,5 C92,7 99,15 96,25 C93,35 60,38 34,37 C12,36 3,30 8,18"
                    fill="none"
                    stroke="#E0733A"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    initial={animate ? { pathLength: 0 } : false}
                    animate={{ pathLength: 1 }}
                    transition={{ delay: animate ? 0.9 : 0, duration: 0.7, ease: "easeInOut" }}
                  />
                </svg>
              )}
            </motion.span>
            {highlightIndex === i && note && (
              <motion.span
                initial={animate ? { opacity: 0 } : false}
                animate={{ opacity: 1 }}
                transition={{ delay: animate ? 1.5 : 0 }}
                className="ml-6 hidden -rotate-2 font-hand text-[19px] leading-tight text-mistake-deep sm:inline"
              >
                ← {note}
              </motion.span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
