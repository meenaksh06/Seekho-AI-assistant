"use client";

import katex from "katex";
import { useMemo } from "react";
import { toLatex } from "@/lib/math/format";

/** Renders a plain-text maths line (e.g. "2(x + 3) = 14") with KaTeX. */
export default function Math({ text, className = "", display = false }: { text: string; className?: string; display?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(toLatex(text), { throwOnError: false, displayMode: display, strict: "ignore" });
    } catch {
      return null;
    }
  }, [text, display]);
  if (!html) return <span className={`font-mono ${className}`}>{text}</span>;
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

const OP = /^[+\-−×÷=*/^<>≠]$/;
const MATHY = /^[0-9a-z()+\-−×÷=*/^.²³]+$/;

function isMathToken(tok: string, prev?: string, next?: string): boolean {
  if (!MATHY.test(tok)) return false;
  if (OP.test(tok)) return true;
  const letters = tok.replace(/[^a-z]/g, "");
  if (/[0-9()²³^]/.test(tok)) return letters.length <= 3;
  // a bare letter counts only when it sits next to an operator ("a + b", "x = 4")
  return tok.length === 1 && ((!!prev && OP.test(prev)) || (!!next && OP.test(next)));
}

/** Render prose with inline maths runs (e.g. "that's 2x + 6.") typeset by KaTeX. */
export function MathProse({ text, className = "" }: { text: string; className?: string }) {
  const words = text.split(/(\s+)/);
  const out: Array<{ math: boolean; text: string }> = [];
  const tokens = words.map((w) => {
    const m = w.match(/^(.*?)([,.;:!?]*)$/);
    return { core: m ? m[1] : w, trail: m ? m[2] : "" , raw: w };
  });
  let run: string[] = [];
  const flush = (trail = "") => {
    if (!run.length) return;
    const joined = run.join(" ");
    const worth = /[+\-−×÷=*/^()²]/.test(joined) && /[0-9a-z]/.test(joined) && joined.length > 2;
    out.push({ math: worth, text: joined });
    if (trail) out.push({ math: false, text: trail });
    run = [];
  };
  const cores = tokens.filter((t) => !/^\s*$/.test(t.raw)).map((t) => t.core);
  let ci = 0;
  for (const t of tokens) {
    if (/^\s*$/.test(t.raw)) {
      if (!run.length) out.push({ math: false, text: t.raw });
      continue;
    }
    const prev = cores[ci - 1];
    const next = cores[ci + 1];
    ci++;
    if (t.core && isMathToken(t.core, prev, next)) {
      run.push(t.core);
      if (t.trail) flush(t.trail);
    } else {
      if (run.length) {
        flush();
        out.push({ math: false, text: " " });
      }
      out.push({ math: false, text: t.raw });
    }
  }
  flush();
  return (
    <span className={className}>
      {out.map((p, i) => (p.math ? <Math key={i} text={p.text} className="mx-[1px] whitespace-nowrap" /> : <span key={i}>{p.text}</span>))}
    </span>
  );
}
