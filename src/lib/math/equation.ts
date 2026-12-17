import { collectVariables, containsGroup, MathParseError, parseExpression, type Node } from "./parser";
import {
  approxEqual,
  coeff,
  degree,
  evaluatePoly,
  formatNumber,
  sub,
  toPoly,
  UnsupportedMathError,
  type Poly,
} from "./polynomial";

export interface ParsedEquation {
  raw: string;
  cleaned: string;
  lhsAst: Node;
  rhsAst: Node;
  lhs: Poly;
  rhs: Poly;
  variable: string;
}

export type SolutionSet =
  | { kind: "finite"; values: number[] }
  | { kind: "all" }
  | { kind: "none" }
  | { kind: "unknown"; reason: string };

/** Remove notebook decoration: "⇒", "∴", "so", trailing full stops, ticks. */
export function cleanStepText(text: string): string {
  return text
    .replace(/^\s*(step\s*\d+\s*[:.)-]?)/i, "")
    .replace(/^\s*(=>|⇒|→|∴|therefore|so|hence|thus)\s*/i, "")
    .replace(/[✓✔]/g, "")
    .replace(/[.;,]+\s*$/g, "")
    .trim();
}

export function parseEquation(text: string, preferredVariable?: string): ParsedEquation {
  const cleaned = cleanStepText(text);
  const parts = cleaned.split("=");
  if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
    throw new MathParseError("A step should contain exactly one '=' sign");
  }
  const lhsAst = parseExpression(parts[0]);
  const rhsAst = parseExpression(parts[1]);
  const vars = collectVariables(rhsAst, collectVariables(lhsAst));
  if (vars.size > 1) throw new UnsupportedMathError("Only single-variable equations are supported");
  const variable = [...vars][0] ?? preferredVariable ?? "x";
  return {
    raw: text,
    cleaned,
    lhsAst,
    rhsAst,
    lhs: toPoly(lhsAst, variable),
    rhs: toPoly(rhsAst, variable),
    variable,
  };
}

export function tryParseEquation(text: string, preferredVariable?: string): ParsedEquation | null {
  try {
    return parseEquation(text, preferredVariable);
  } catch {
    return null;
  }
}

/** Normal form: lhs - rhs = 0. */
export function normalForm(eq: Pick<ParsedEquation, "lhs" | "rhs">): Poly {
  return sub(eq.lhs, eq.rhs);
}

export function solvePoly(p: Poly): SolutionSet {
  const d = degree(p);
  if (d === -Infinity) return { kind: "all" };
  if (d === 0) return { kind: "none" };
  if (d === 1) return { kind: "finite", values: [-coeff(p, 0) / coeff(p, 1)] };
  if (d === 2) {
    const a = coeff(p, 2);
    const b = coeff(p, 1);
    const c = coeff(p, 0);
    const disc = b * b - 4 * a * c;
    if (disc < -1e-9) return { kind: "none" };
    if (Math.abs(disc) <= 1e-9) return { kind: "finite", values: [-b / (2 * a)] };
    const r = Math.sqrt(disc);
    return { kind: "finite", values: [(-b - r) / (2 * a), (-b + r) / (2 * a)].sort((x, y) => x - y) };
  }
  return { kind: "unknown", reason: "Equations above degree 2 are not verified in this prototype" };
}

export function solveEquation(eq: Pick<ParsedEquation, "lhs" | "rhs">): SolutionSet {
  return solvePoly(normalForm(eq));
}

export function sameSolutionSet(a: SolutionSet, b: SolutionSet): boolean | null {
  if (a.kind === "unknown" || b.kind === "unknown") return null;
  if (a.kind !== b.kind) return false;
  if (a.kind === "finite" && b.kind === "finite") {
    if (a.values.length !== b.values.length) return false;
    return a.values.every((v, i) => approxEqual(v, b.values[i]));
  }
  return true;
}

/** Is every solution of `sub` also a solution of `sup`, with sub strictly smaller? */
export function isStrictSubset(subSet: SolutionSet, supSet: SolutionSet): boolean {
  if (subSet.kind !== "finite" || supSet.kind !== "finite") return false;
  if (subSet.values.length >= supSet.values.length) return false;
  return subSet.values.every((v) => supSet.values.some((w) => approxEqual(v, w)));
}

export function describeSolutionSet(s: SolutionSet, variable = "x"): string {
  switch (s.kind) {
    case "all":
      return "true for every value";
    case "none":
      return "no real solution";
    case "unknown":
      return "not verifiable";
    case "finite":
      return s.values.map((v) => `${variable} = ${formatNumber(v)}`).join(" or ");
  }
}

/** "x = 4" or "4 = x" → the value; otherwise null. */
export function solvedValue(eq: ParsedEquation): number | null {
  const isBareVar = (n: Node) => n.type === "var" || (n.type === "group" && n.inner.type === "var");
  const lhsConst = degree(eq.lhs) <= 0;
  const rhsConst = degree(eq.rhs) <= 0;
  if (isBareVar(eq.lhsAst) && rhsConst) return coeff(eq.rhs, 0);
  if (isBareVar(eq.rhsAst) && lhsConst) return coeff(eq.lhs, 0);
  return null;
}

export function isSolvedForm(eq: ParsedEquation): boolean {
  return solvedValue(eq) !== null;
}

export function hasBrackets(eq: ParsedEquation): boolean {
  return containsGroup(eq.lhsAst) || containsGroup(eq.rhsAst);
}

/** Substitute a value into the original equation text, for a human-readable check. */
export function substitutionCheck(eq: ParsedEquation, value: number): { text: string; holds: boolean } {
  const l = evaluatePoly(eq.lhs, value);
  const r = evaluatePoly(eq.rhs, value);
  const holds = approxEqual(l, r);
  const v = formatNumber(value);
  const sideText = (side: string) =>
    side
      .trim()
      .replace(new RegExp(`(\\d|\\))\\s*${eq.variable}`, "g"), `$1(${v})`)
      .replace(new RegExp(eq.variable, "g"), value < 0 ? `(${v})` : v);
  const [ls, rs] = eq.cleaned.split("=");
  const isNum = (t: string) => /^\s*-?[\d.]+\s*$/.test(t);
  const lExpr = isNum(ls) ? ls.trim() : sideText(ls);
  const rExpr = isNum(rs) ? rs.trim() : sideText(rs);
  let text: string;
  if (isNum(rs)) text = holds ? `${lExpr} = ${rs.trim()}` : `${lExpr} = ${formatNumber(l)} ≠ ${rs.trim()}`;
  else if (isNum(ls)) text = holds ? `${ls.trim()} = ${rExpr}` : `${ls.trim()} ≠ ${formatNumber(r)} = ${rExpr}`;
  else text = `${lExpr} = ${formatNumber(l)} and ${rExpr} = ${formatNumber(r)}${holds ? "" : " (not equal)"}`;
  return { text: text.replace(/\s+/g, " "), holds };
}

/**
 * Pull the equation out of a question like "Solve 2(x + 3) = 14." —
 * returns null if there is no single, parseable equation (ambiguous question).
 */
export function extractEquationFromQuestion(
  question: string,
): { equation: string; ambiguous: boolean; all: string[] } | null {
  const text = question.replace(/[\u2212\u2013\u2014]/g, "-");
  const eqIdx: number[] = [];
  for (let i = 0; i < text.length; i++) if (text[i] === "=") eqIdx.push(i);
  const found: string[] = [];
  eqIdx.forEach((idx, k) => {
    const leftWords = text.slice(k === 0 ? 0 : eqIdx[k - 1] + 1, idx).split(/[\s:,;]+/).filter(Boolean);
    const rightWords = text
      .slice(idx + 1, k === eqIdx.length - 1 ? text.length : eqIdx[k + 1])
      .split(/[\s:,;]+/)
      .filter(Boolean)
      .map((w) => w.replace(/[.?!]+$/, ""));
    for (let start = 0; start < leftWords.length; start++) {
      for (let end = rightWords.length; end >= 1; end--) {
        const attempt = `${leftWords.slice(start).join(" ")} = ${rightWords.slice(0, end).join(" ")}`;
        if (tryParseEquation(attempt)) {
          found.push(attempt);
          return;
        }
      }
    }
  });
  if (found.length === 0) return null;
  return { equation: found[0], ambiguous: found.length > 1, all: found };
}
