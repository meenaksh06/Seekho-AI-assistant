import {
  isStrictSubset,
  normalForm,
  sameSolutionSet,
  solveEquation,
  solvePoly,
  solvedValue,
  type ParsedEquation,
  type SolutionSet,
} from "../math/equation";
import { formatNode } from "../math/format";
import type { Node } from "../math/parser";
import {
  add,
  approxEqual,
  coeff,
  degree,
  formatNumber,
  formatPoly,
  poly,
  polyEquals,
  scale,
  toPoly,
} from "../math/polynomial";
import { firstCorrectNextLine } from "../math/solver";
import type { ErrorType, MistakeInfo } from "./types";

export interface TransformationResult {
  /** true = preserves the solution set, false = changes it, null = cannot verify */
  valid: boolean | null;
  errorType: ErrorType;
  confidence: number;
  info: MistakeInfo;
}

type MutationKind = "partial_distribution" | "partial_division" | "square_termwise";

interface Mutation {
  node: Node;
  kind: MutationKind;
  info: MistakeInfo;
}

function children(node: Node): Node[] {
  switch (node.type) {
    case "add":
      return node.terms;
    case "mul":
      return node.factors;
    case "neg":
      return [node.arg];
    case "div":
      return [node.num, node.den];
    case "pow":
      return [node.base, node.exp];
    case "group":
      return [node.inner];
    default:
      return [];
  }
}

function withChildren(node: Node, kids: Node[]): Node {
  switch (node.type) {
    case "add":
      return { type: "add", terms: kids };
    case "mul":
      return { type: "mul", factors: kids };
    case "neg":
      return { type: "neg", arg: kids[0] };
    case "div":
      return { type: "div", num: kids[0], den: kids[1] };
    case "pow":
      return { type: "pow", base: kids[0], exp: kids[1] };
    case "group":
      return { type: "group", inner: kids[0] };
    default:
      return node;
  }
}

function multiplyTerm(multiplier: Node, term: Node): Node {
  if (term.type === "neg") return { type: "neg", arg: { type: "mul", factors: [multiplier, term.arg] } };
  return { type: "mul", factors: [multiplier, term] };
}

const safePolyText = (n: Node, v: string) => {
  try {
    return formatPoly(toPoly(n, v), v);
  } catch {
    return formatNode(n);
  }
};

/**
 * Enumerate "plausible student mistakes" applied to an expression tree.
 * If one of these mutated equations explains the student's next line, we have
 * found not just *where* the reasoning broke, but *how*.
 */
export function enumerateMutations(node: Node, variable: string): Mutation[] {
  const out: Mutation[] = [];

  if (node.type === "mul") {
    const gi = node.factors.findIndex((f) => f.type === "group" && f.inner.type === "add" && f.inner.terms.length >= 2);
    if (gi >= 0) {
      const group = node.factors[gi] as Extract<Node, { type: "group" }>;
      const terms = (group.inner as Extract<Node, { type: "add" }>).terms;
      const others = node.factors.filter((_, i) => i !== gi);
      const multiplier: Node = others.length === 1 ? others[0] : { type: "mul", factors: others };
      const keepers = terms.length > 1 ? [0, terms.length - 1] : [0];
      for (const keep of keepers) {
        const variant: Node = {
          type: "add",
          terms: terms.map((t, i) => (i === keep ? multiplyTerm(multiplier, t) : t)),
        };
        out.push({
          node: variant,
          kind: "partial_distribution",
          info: {
            multiplier: formatNode(multiplier),
            terms: terms.map((t) => formatNode(t.type === "neg" ? t.arg : t)),
            missed: terms.filter((_, i) => i !== keep).map((t) => formatNode(t.type === "neg" ? t.arg : t)),
            original: formatNode(node),
            correctExpansion: safePolyText(node, variable),
            studentExpansion: safePolyText(variant, variable),
          },
        });
      }
    }
  }

  if (node.type === "div" && node.num.type === "group" && node.num.inner.type === "add") {
    const terms = node.num.inner.terms;
    const variant: Node = {
      type: "add",
      terms: terms.map((t, i) => (i === 0 ? { type: "div", num: t, den: node.den } : t)),
    };
    out.push({
      node: variant,
      kind: "partial_division",
      info: {
        multiplier: `1/${formatNode(node.den)}`,
        terms: terms.map(formatNode),
        missed: terms.slice(1).map(formatNode),
        original: formatNode(node),
        correctExpansion: safePolyText(node, variable),
        studentExpansion: safePolyText(variant, variable),
        operation: `dividing by ${formatNode(node.den)}`,
      },
    });
  }

  if (
    node.type === "pow" &&
    node.exp.type === "num" &&
    node.exp.value === 2 &&
    node.base.type === "group" &&
    node.base.inner.type === "add" &&
    node.base.inner.terms.length === 2
  ) {
    const [a, b] = node.base.inner.terms;
    const sq = (n: Node): Node => ({ type: "pow", base: n, exp: { type: "num", value: 2 } });
    const variants: Node[] = [{ type: "add", terms: [sq(a), sq(b)] }];
    if (b.type === "neg") variants.push({ type: "add", terms: [sq(a), { type: "neg", arg: sq(b.arg) }] });
    for (const variant of variants) {
      out.push({
        node: variant,
        kind: "square_termwise",
        info: {
          original: formatNode(node),
          terms: [formatNode(a), formatNode(b.type === "neg" ? b.arg : b)],
          correctExpansion: safePolyText(node, variable),
          studentExpansion: safePolyText(variant, variable),
        },
      });
    }
  }

  const kids = children(node);
  kids.forEach((child, idx) => {
    for (const m of enumerateMutations(child, variable)) {
      const newKids = kids.slice();
      newKids[idx] = m.node;
      out.push({ ...m, node: withChildren(node, newKids) });
    }
  });

  return out;
}

const KIND_TO_ERROR: Record<MutationKind, ErrorType> = {
  partial_distribution: "distribution_error",
  partial_division: "distribution_error",
  square_termwise: "formula_misapplication",
};

export function classifyTransformation(prev: ParsedEquation, curr: ParsedEquation): TransformationResult {
  const variable = prev.variable;
  const sPrev = solveEquation(prev);
  const sCurr = solveEquation(curr);
  const same = sameSolutionSet(sPrev, sCurr);
  if (same === null) return { valid: null, errorType: "none", confidence: 0, info: {} };
  if (same) return { valid: true, errorType: "none", confidence: 1, info: {} };

  const matches = (s: SolutionSet) => sameSolutionSet(s, sCurr) === true && sameSolutionSet(s, sPrev) !== true;

  // 1. Structural mistakes: partial distribution, termwise squaring, partial division.
  for (const side of ["lhs", "rhs"] as const) {
    const ast = side === "lhs" ? prev.lhsAst : prev.rhsAst;
    for (const m of enumerateMutations(ast, variable)) {
      let mutatedPoly;
      try {
        mutatedPoly = toPoly(m.node, variable);
      } catch {
        continue;
      }
      const variantEq = side === "lhs" ? { lhs: mutatedPoly, rhs: prev.rhs } : { lhs: prev.lhs, rhs: mutatedPoly };
      if (matches(solveEquation(variantEq))) {
        const direct = polyEquals(curr[side], mutatedPoly);
        return { valid: false, errorType: KIND_TO_ERROR[m.kind], confidence: direct ? 0.93 : 0.85, info: m.info };
      }
    }
  }

  // 2. Sign errors: exactly one term's sign flipped (classically: moved across "=" without changing sign).
  const P = normalForm(prev);
  for (const side of ["lhs", "rhs"] as const) {
    const sidePoly = prev[side];
    for (let d = 0; d < sidePoly.coeffs.length; d++) {
      const c = coeff(sidePoly, d);
      if (approxEqual(c, 0)) continue;
      const mono = poly(Array.from({ length: d + 1 }, (_, i) => (i === d ? c : 0)));
      const variant = add(P, scale(mono, side === "lhs" ? -2 : 2));
      if (matches(solvePoly(variant))) {
        const transposed = approxEqual(coeff(curr[side], d), 0);
        return {
          valid: false,
          errorType: "sign_error",
          confidence: 0.85,
          info: { flippedTerm: formatPoly(mono, variable), transposed },
        };
      }
    }
  }

  // 3. Wrong inverse operation: a·x = b  →  x = b − a (or b + a, a·b, a/b).
  const value = solvedValue(curr);
  if (value !== null) {
    const forms: Array<{ ax: ReturnType<typeof poly>; other: number }> = [];
    if (degree(prev.lhs) === 1 && degree(prev.rhs) <= 0) forms.push({ ax: prev.lhs, other: coeff(prev.rhs, 0) });
    if (degree(prev.rhs) === 1 && degree(prev.lhs) <= 0) forms.push({ ax: prev.rhs, other: coeff(prev.lhs, 0) });
    for (const { ax, other } of forms) {
      const a = coeff(ax, 1);
      const k = coeff(ax, 0);
      const candidates: Array<[number, string]> =
        approxEqual(k, 0) && !approxEqual(a, 1)
          ? [
              [other - a, `subtracted ${formatNumber(a)} instead of dividing by ${formatNumber(a)}`],
              [other + a, `added ${formatNumber(a)} instead of dividing by ${formatNumber(a)}`],
              [other * a, `multiplied by ${formatNumber(a)} instead of dividing`],
              [a / other, `divided ${formatNumber(a)} by ${formatNumber(other)} (upside down)`],
            ]
          : approxEqual(a, 1) && !approxEqual(k, 0)
            ? [
                [other / k, `divided by ${formatNumber(k)} instead of subtracting it`],
                [other * k, `multiplied by ${formatNumber(k)} instead of subtracting it`],
              ]
            : [];
      for (const [cand, operation] of candidates) {
        if (Number.isFinite(cand) && approxEqual(cand, value)) {
          return {
            valid: false,
            errorType: "inverse_operation_error",
            confidence: 0.82,
            info: { operation, studentValue: formatNumber(value) },
          };
        }
      }
    }
  }

  // 4. Lost solutions (e.g. x² = 9 → x = 3).
  if (isStrictSubset(sCurr, sPrev)) {
    return { valid: false, errorType: "lost_solution", confidence: 0.8, info: {} };
  }

  // 5. Arithmetic slip: right shape of step, one number off by a modest amount.
  const Pc = normalForm(curr);
  if (degree(P) === 1 && degree(Pc) === 1) {
    const lambda = coeff(Pc, 1) / coeff(P, 1);
    const expectedConst = lambda * coeff(P, 0);
    const diff = Math.abs(coeff(Pc, 0) - expectedConst);
    if (diff <= Math.max(3, 0.5 * Math.abs(expectedConst))) {
      const expected = firstCorrectNextLine(prev.cleaned);
      return {
        valid: false,
        errorType: "arithmetic_error",
        confidence: 0.7,
        info: {
          expectedValue: sPrev.kind === "finite" ? formatNumber(sPrev.values[0]) : undefined,
          studentValue: sCurr.kind === "finite" ? formatNumber(sCurr.values[0]) : undefined,
          operation: expected ?? undefined,
        },
      };
    }
  }

  return { valid: false, errorType: "unclassified", confidence: 0.35, info: {} };
}
