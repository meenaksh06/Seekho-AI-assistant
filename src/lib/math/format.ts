import type { Node } from "./parser";
import { formatNumber } from "./polynomial";

/** Format an AST back into readable plain text, preserving structure (brackets etc.). */
export function formatNode(node: Node): string {
  switch (node.type) {
    case "num":
      return formatNumber(node.value);
    case "var":
      return node.name;
    case "group":
      return `(${formatNode(node.inner)})`;
    case "neg": {
      const inner = formatNode(node.arg);
      return node.arg.type === "add" ? `-(${inner})` : `-${inner}`;
    }
    case "add":
      return node.terms
        .map((t, i) => {
          if (t.type === "neg") return i === 0 ? `-${wrapAdd(t.arg)}` : `- ${wrapAdd(t.arg)}`;
          if (t.type === "num" && t.value < 0) return i === 0 ? formatNumber(t.value) : `- ${formatNumber(-t.value)}`;
          return i === 0 ? formatNode(t) : `+ ${formatNode(t)}`;
        })
        .join(" ");
    case "mul": {
      let out = "";
      node.factors.forEach((f, i) => {
        const s = f.type === "add" ? `(${formatNode(f)})` : formatNode(f);
        if (i === 0) {
          out = s;
          return;
        }
        const prev = node.factors[i - 1];
        const implicit =
          (f.type === "var" || f.type === "group" || f.type === "pow") &&
          (prev.type === "num" || prev.type === "var" || prev.type === "group" || prev.type === "pow");
        out += implicit ? s : ` × ${s}`;
      });
      return out;
    }
    case "div":
      return `${wrapAdd(node.num)}/${wrapAdd(node.den)}`;
    case "pow":
      return `${node.base.type === "add" ? `(${formatNode(node.base)})` : formatNode(node.base)}^${formatNode(node.exp)}`;
  }
}

function wrapAdd(n: Node): string {
  return n.type === "add" ? `(${formatNode(n)})` : formatNode(n);
}

/** Convert a plain-text maths line into LaTeX for KaTeX rendering. */
export function toLatex(text: string): string {
  let s = text
    .replace(/[−–—]/g, "-")
    .replace(/\*/g, " \\times ")
    .replace(/×/g, " \\times ")
    .replace(/÷/g, " \\div ")
    .replace(/≠/g, " \\neq ")
    .replace(/²/g, "^{2}")
    .replace(/³/g, "^{3}")
    .replace(/✓/g, " \\checkmark ")
    .replace(/\^(\d+)/g, "^{$1}");
  // simple numeric fractions a/b -> \frac{a}{b}
  s = s.replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g, "\\tfrac{$1}{$2}");
  return s;
}
