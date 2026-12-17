import {
  hasBrackets,
  normalForm,
  parseEquation,
  sameSolutionSet,
  solveEquation,
  solvePoly,
  tryParseEquation,
  type ParsedEquation,
} from "./equation";
import { approxEqual, coeff, degree, formatNumber, formatPoly, poly } from "./polynomial";

const squash = (s: string) => s.replace(/\s+/g, "").replace(/\*/g, "");

export interface WorkedSolution {
  /** Lines AFTER the starting equation, each verified to preserve the solution set. */
  lines: string[];
  answerText: string;
  values: number[];
  verified: boolean;
}

/**
 * Deterministic worked solution for linear (and simple quadratic) equations.
 * Every generated line is re-parsed and checked against the original solution
 * set, so the "correct path" we show students is never an LLM's opinion.
 */
export function workedSolution(start: ParsedEquation): WorkedSolution {
  const x = start.variable;
  const lines: string[] = [];
  const nf = normalForm(start);
  const d = degree(nf);
  const original = solveEquation(start);

  if (degree(start.lhs) <= 1 && degree(start.rhs) <= 1 && d <= 1) {
    let a1 = coeff(start.lhs, 1);
    let b1 = coeff(start.lhs, 0);
    let a2 = coeff(start.rhs, 1);
    let b2 = coeff(start.rhs, 0);

    const expanded = `${formatPoly(start.lhs, x)} = ${formatPoly(start.rhs, x)}`;
    if (squash(expanded) !== squash(start.cleaned)) lines.push(expanded);

    if (a1 === 0 && a2 !== 0) {
      // variable only on the right: swap sides so it reads naturally
      [a1, b1, a2, b2] = [a2, b2, a1, b1];
      lines.push(`${formatPoly(poly([b1, a1]), x)} = ${formatNumber(b2)}`);
    } else if (a2 !== 0) {
      a1 = a1 - a2;
      a2 = 0;
      if (approxEqual(a1, 0)) {
        lines.push(`${formatNumber(b1)} = ${formatNumber(b2)}`);
        return finish(start, lines, original);
      }
      lines.push(`${formatPoly(poly([b1, a1]), x)} = ${formatNumber(b2)}`);
    }

    if (approxEqual(a1, 0)) return finish(start, lines, original);

    if (!approxEqual(b1, 0)) {
      b2 = b2 - b1;
      b1 = 0;
      lines.push(`${formatPoly(poly([0, a1]), x)} = ${formatNumber(b2)}`);
    }
    if (!approxEqual(a1, 1)) {
      lines.push(`${x} = ${formatNumber(b2 / a1)}`);
    }
    return finish(start, lines, original);
  }

  if (d === 2) {
    const standard = `${formatPoly(nf, x)} = 0`;
    if (squash(standard) !== squash(start.cleaned)) lines.push(standard);
    const sol = solvePoly(nf);
    if (sol.kind === "finite") {
      lines.push(sol.values.map((v) => `${x} = ${formatNumber(v)}`).join(" or "));
    }
    return finish(start, lines, original);
  }

  return { lines: [], answerText: "Not verifiable in this prototype", values: [], verified: false };
}

function finish(start: ParsedEquation, lines: string[], original: ReturnType<typeof solveEquation>): WorkedSolution {
  // Verify every parseable line preserves the original solution set.
  let verified = true;
  for (const line of lines) {
    if (line.includes(" or ")) continue;
    const eq = tryParseEquation(line, start.variable);
    if (!eq || sameSolutionSet(solveEquation(eq), original) !== true) verified = false;
  }
  const values = original.kind === "finite" ? original.values : [];
  const answerText =
    original.kind === "finite"
      ? values.map((v) => `${start.variable} = ${formatNumber(v)}`).join(" or ")
      : original.kind === "all"
        ? "Every value works (identity)"
        : original.kind === "none"
          ? "No solution"
          : "Not verifiable";
  return { lines, answerText, values, verified };
}

export type TransitionOp = "expand" | "subtract" | "add" | "move_variable" | "divide" | "swap" | "simplify";

export interface GuidedStep {
  from: string;
  to: string;
  op: TransitionOp;
  /** The number the student might name ("subtract 6") */
  operand: number | null;
  prompt: string;
  confirm: string;
  hints: [string, string, string, string];
  isFinal: boolean;
}

const minus = (v: number) => formatNumber(v).replace(/^-/, "−");

export function describeTransition(fromLine: string, toLine: string, isFinal: boolean): GuidedStep {
  const from = parseEquation(fromLine);
  const to = tryParseEquation(toLine, from.variable);
  const x = from.variable;
  const base = { from: fromLine, to: toLine, isFinal };

  if (to && hasBrackets(from) && !hasBrackets(to)) {
    return {
      ...base,
      op: "expand",
      operand: null,
      prompt: `Let's expand the bracket in ${fromLine}. What does it become?`,
      confirm: `Yes — ${toLine}.`,
      hints: [
        "Look at the bracket: what is multiplying it from the outside?",
        "The number outside the bracket multiplies every term inside it.",
        "Multiply each term inside the bracket one at a time; the other side stays the same.",
        `${fromLine} expands to ${toLine}.`,
      ],
    };
  }

  const a1 = coeff(from.lhs, 1);
  const b1 = coeff(from.lhs, 0);
  const a2 = coeff(from.rhs, 1);
  const c = coeff(from.rhs, 0);
  const axText = formatPoly(poly([0, a1]), x);

  if (to && a1 !== 0 && a2 !== 0) {
    return {
      ...base,
      op: "move_variable",
      operand: a2,
      prompt: `There are ${x} terms on both sides of ${fromLine}. What could we subtract from both sides to collect them on one side?`,
      confirm: `Right — subtracting ${formatPoly(poly([0, a2]), x)} from both sides gives ${toLine}.`,
      hints: [
        `Where do the ${x} terms appear in ${fromLine}?`,
        `Whatever you do to one side, do to the other — that keeps the balance.`,
        `Subtract ${formatPoly(poly([0, a2]), x)} from both sides.`,
        `${fromLine} → subtract ${formatPoly(poly([0, a2]), x)} from both sides → ${toLine}.`,
      ],
    };
  }

  if (to && a1 !== 0 && a2 === 0 && !approxEqual(b1, 0)) {
    const isAdd = b1 < 0;
    const k = Math.abs(b1);
    return {
      ...base,
      op: isAdd ? "add" : "subtract",
      operand: k,
      prompt: `What can we ${isAdd ? "add to" : "subtract from"} both sides to leave ${axText} on its own?`,
      confirm: `Exactly — ${isAdd ? "adding" : "subtracting"} ${formatNumber(k)} ${isAdd ? "to" : "from"} both sides gives ${toLine}.`,
      hints: [
        `What is being ${isAdd ? "taken away from" : "added to"} ${axText} on the left side?`,
        `To undo "${isAdd ? "−" : "+"} ${formatNumber(k)}", do the opposite — to both sides, so the equation stays balanced.`,
        `${isAdd ? "Add" : "Subtract"} ${formatNumber(k)} ${isAdd ? "to" : "from"} both sides: ${minus(c)} ${isAdd ? "+" : "−"} ${formatNumber(k)} = ?`,
        `${fromLine} → ${isAdd ? "add" : "subtract"} ${formatNumber(k)} on both sides → ${toLine}.`,
      ],
    };
  }

  if (to && a1 !== 0 && a2 === 0 && approxEqual(b1, 0) && !approxEqual(a1, 1)) {
    return {
      ...base,
      op: "divide",
      operand: a1,
      prompt: isFinal ? `Last step: what is ${x}?` : `What do we divide both sides by to find ${x}?`,
      confirm: `Yes — dividing both sides by ${formatNumber(a1)} gives ${toLine}.`,
      hints: [
        `${x} is being multiplied by ${formatNumber(a1)}. How do you undo multiplication?`,
        `Divide both sides by the number in front of ${x}.`,
        `${minus(c)} ÷ ${a1 < 0 ? `(${minus(a1)})` : formatNumber(a1)} = ?`,
        `${fromLine} → divide both sides by ${formatNumber(a1)} → ${toLine}.`,
      ],
    };
  }

  return {
    ...base,
    op: to && approxEqual(a1, 0) ? "swap" : "simplify",
    operand: null,
    prompt: isFinal ? `Last step: what is ${x}?` : `What does ${fromLine} simplify to?`,
    confirm: `Yes — ${toLine}.`,
    hints: [
      "Look for terms that can be combined.",
      "Combine like terms on each side separately.",
      "Simplify one side at a time, keeping the equation balanced.",
      `${fromLine} simplifies to ${toLine}.`,
    ],
  };
}

/** Guided steps from a starting line to the final answer (one per worked line). */
export function guidedSteps(startLine: string): GuidedStep[] {
  const start = parseEquation(startLine);
  const sol = workedSolution(start);
  const chain = [startLine, ...sol.lines.filter((l) => !l.includes(" or "))];
  const steps: GuidedStep[] = [];
  for (let i = 0; i < chain.length - 1; i++) {
    steps.push(describeTransition(chain[i], chain[i + 1], i === chain.length - 2));
  }
  return steps;
}

export function firstCorrectNextLine(startLine: string): string | null {
  const sol = workedSolution(parseEquation(startLine));
  return sol.lines[0] ?? null;
}
