"use client";

import { motion } from "framer-motion";
import type { VisualSpec } from "@/lib/tutor/types";
import MathText from "./Math";

/** Custom teaching visuals the coach can attach to a message. */
export default function Visual({ spec }: { spec: VisualSpec }) {
  switch (spec.kind) {
    case "bags":
      return <Bags spec={spec} />;
    case "area":
      return <Area spec={spec} />;
    case "balance":
      return <Balance spec={spec} />;
    case "square":
      return <Square spec={spec} />;
    case "steps":
      return <Steps spec={spec} />;
  }
}

function Frame({ children, caption }: { children: React.ReactNode; caption?: string }) {
  return (
    <figure className="mt-3 rounded-[6px] border border-ink/10 bg-paper px-3 py-3">
      {children}
      {caption && <figcaption className="mt-1 text-center font-hand text-[18px] text-ink-soft">{caption}</figcaption>}
    </figure>
  );
}

function Bags({ spec }: { spec: Extract<VisualSpec, { kind: "bags" }> }) {
  const extras = Math.min(Number(spec.perGroupExtra) || 3, 6);
  const groups = Math.min(spec.groups, 4);
  return (
    <Frame caption={`${groups} identical bags · each holds ${spec.perGroupVar} + ${spec.perGroupExtra}`}>
      <div className="flex justify-center gap-5">
        {Array.from({ length: groups }).map((_, g) => (
          <motion.svg key={g} viewBox="0 0 120 110" className="h-[96px] w-[104px]" initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: g * 0.15 }}>
            <path d="M30 28 Q24 20 36 16 L84 16 Q96 20 90 28 Q112 52 104 82 Q98 104 60 104 Q22 104 16 82 Q8 52 30 28 Z" fill="#F3E7D3" stroke="#20211F" strokeWidth="1.6" />
            <path d="M34 28 Q60 36 86 28" fill="none" stroke="#20211F" strokeWidth="1.4" />
            <text x="60" y="66" textAnchor="middle" fontSize="24" fontStyle="italic" fontFamily="var(--font-display)" fill="#5A3DCB">
              {spec.perGroupVar}
            </text>
            {Array.from({ length: extras }).map((__, i) => (
              <rect key={i} x={30 + (i % 3) * 22} y={76 + Math.floor(i / 3) * 12} width="14" height="9" rx="2" fill="#7B4A2A" />
            ))}
          </motion.svg>
        ))}
      </div>
    </Frame>
  );
}

function Area({ spec }: { spec: Extract<VisualSpec, { kind: "area" }> }) {
  const widths = spec.widths.slice(0, 3);
  const unit = [150, 80, 70];
  let x = 34;
  return (
    <Frame caption="Area of the whole = sum of the parts">
      <svg viewBox="0 0 300 130" className="mx-auto h-[130px] w-full max-w-[320px]">
        <text x="16" y="72" fontSize="18" fontFamily="var(--font-display)" textAnchor="middle" fill="#20211F">
          {spec.height}
        </text>
        {widths.map((w, i) => {
          const width = unit[i];
          const rx = x;
          x += width;
          const fill = i === 0 ? "#EEE9FC" : "#FCEADC";
          return (
            <g key={i}>
              <motion.rect x={rx} y={30} width={width} height={80} fill={fill} stroke="#20211F" strokeWidth="1.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.2 }} />
              <text x={rx + width / 2} y={20} fontSize="17" fontStyle={/[a-z]/.test(w) ? "italic" : "normal"} fontFamily="var(--font-display)" textAnchor="middle" fill="#20211F">
                {w}
              </text>
              <text x={rx + width / 2} y={78} fontSize="22" fontFamily="var(--font-hand)" textAnchor="middle" fill="#85837A">
                ?
              </text>
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

function Balance({ spec }: { spec: Extract<VisualSpec, { kind: "balance" }> }) {
  return (
    <Frame caption={`Do it to one pan → do it to the other (${spec.action})`}>
      <svg viewBox="0 0 300 130" className="mx-auto h-[120px] w-full max-w-[320px]">
        <path d="M150 30 L150 112 M120 116 L180 116" stroke="#20211F" strokeWidth="2" />
        <path d="M150 30 L150 22" stroke="#20211F" strokeWidth="2" />
        <path d="M50 34 L250 34" stroke="#20211F" strokeWidth="2.4" />
        <circle cx="150" cy="30" r="5" fill="#7656E8" />
        <path d="M50 34 L30 70 M50 34 L70 70 M250 34 L230 70 M250 34 L270 70" stroke="#20211F" strokeWidth="1.2" />
        <path d="M22 70 Q50 86 78 70 Z" fill="#EEE9FC" stroke="#20211F" strokeWidth="1.4" />
        <path d="M222 70 Q250 86 278 70 Z" fill="#EEE9FC" stroke="#20211F" strokeWidth="1.4" />
        <text x="50" y="100" fontSize="16" textAnchor="middle" fontFamily="var(--font-display)" fill="#20211F">{spec.left}</text>
        <text x="250" y="100" fontSize="16" textAnchor="middle" fontFamily="var(--font-display)" fill="#20211F">{spec.right}</text>
      </svg>
    </Frame>
  );
}

function Square({ spec }: { spec: Extract<VisualSpec, { kind: "square" }> }) {
  const [a, b] = spec.terms;
  return (
    <Frame caption={`(${a} + ${b})² drawn as a real square`}>
      <svg viewBox="0 0 200 200" className="mx-auto h-[170px] w-[170px]">
        <rect x="20" y="20" width="110" height="110" fill="#EEE9FC" stroke="#20211F" strokeWidth="1.5" />
        <rect x="130" y="20" width="50" height="110" fill="#FCEADC" stroke="#20211F" strokeWidth="1.5" />
        <rect x="20" y="130" width="110" height="50" fill="#FCEADC" stroke="#20211F" strokeWidth="1.5" />
        <rect x="130" y="130" width="50" height="50" fill="#E1F1E7" stroke="#20211F" strokeWidth="1.5" />
        <text x="75" y="14" fontSize="14" textAnchor="middle" fontStyle="italic" fontFamily="var(--font-display)">{a}</text>
        <text x="155" y="14" fontSize="14" textAnchor="middle" fontFamily="var(--font-display)">{b}</text>
        <text x="10" y="80" fontSize="14" textAnchor="middle" fontStyle="italic" fontFamily="var(--font-display)">{a}</text>
        <text x="10" y="160" fontSize="14" textAnchor="middle" fontFamily="var(--font-display)">{b}</text>
      </svg>
    </Frame>
  );
}

function Steps({ spec }: { spec: Extract<VisualSpec, { kind: "steps" }> }) {
  return (
    <Frame>
      <ol className="space-y-1.5">
        {spec.lines.map((l, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.18 }} className="flex items-center gap-3">
            <span className="w-5 font-mono text-[10px] text-ink-muted">{i === 0 ? "Q" : i}</span>
            <MathText text={l} />
          </motion.li>
        ))}
      </ol>
      {spec.check && (
        <p className="mt-2 border-t border-ink/10 pt-2 text-[13px] text-valid-deep">
          Check: <MathText text={spec.check} />
        </p>
      )}
    </Frame>
  );
}
