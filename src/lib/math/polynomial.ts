import { MathParseError, type Node } from "./parser";

/**
 * Single-variable polynomial. coeffs[d] is the coefficient of x^d.
 * We deliberately keep this small: Class 10 algebra is linear and quadratic.
 */
export interface Poly {
  coeffs: number[];
}

export const EPS = 1e-9;

export class UnsupportedMathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedMathError";
  }
}

export function approxEqual(a: number, b: number, tol = 1e-7): boolean {
  return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
}

function trim(c: number[]): number[] {
  const out = c.map((v) => (Math.abs(v) < EPS ? 0 : v));
  while (out.length > 1 && out[out.length - 1] === 0) out.pop();
  return out.length ? out : [0];
}

export const poly = (coeffs: number[]): Poly => ({ coeffs: trim(coeffs) });
export const constant = (v: number): Poly => poly([v]);

export function degree(p: Poly): number {
  const c = trim(p.coeffs);
  return c.length === 1 && c[0] === 0 ? -Infinity : c.length - 1;
}

export function isConstant(p: Poly): boolean {
  return trim(p.coeffs).length === 1;
}

export function coeff(p: Poly, d: number): number {
  return p.coeffs[d] ?? 0;
}

export function add(a: Poly, b: Poly): Poly {
  const n = Math.max(a.coeffs.length, b.coeffs.length);
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(coeff(a, i) + coeff(b, i));
  return poly(out);
}

export function scale(a: Poly, k: number): Poly {
  return poly(a.coeffs.map((c) => c * k));
}

export function sub(a: Poly, b: Poly): Poly {
  return add(a, scale(b, -1));
}

export function mul(a: Poly, b: Poly): Poly {
  const out = new Array(a.coeffs.length + b.coeffs.length - 1).fill(0);
  a.coeffs.forEach((ca, i) => b.coeffs.forEach((cb, j) => (out[i + j] += ca * cb)));
  return poly(out);
}

export function polyEquals(a: Poly, b: Poly): boolean {
  const n = Math.max(a.coeffs.length, b.coeffs.length);
  for (let i = 0; i < n; i++) if (!approxEqual(coeff(a, i), coeff(b, i))) return false;
  return true;
}

export function evaluatePoly(p: Poly, x: number): number {
  return p.coeffs.reduceRight((acc, c) => acc * x + c, 0);
}

export function toPoly(node: Node, variable: string): Poly {
  switch (node.type) {
    case "num":
      return constant(node.value);
    case "var":
      if (node.name !== variable) {
        throw new UnsupportedMathError(`More than one variable (${variable}, ${node.name})`);
      }
      return poly([0, 1]);
    case "group":
      return toPoly(node.inner, variable);
    case "neg":
      return scale(toPoly(node.arg, variable), -1);
    case "add":
      return node.terms.reduce((acc, t) => add(acc, toPoly(t, variable)), constant(0));
    case "mul":
      return node.factors.reduce((acc, f) => mul(acc, toPoly(f, variable)), constant(1));
    case "div": {
      const den = toPoly(node.den, variable);
      if (!isConstant(den)) throw new UnsupportedMathError("Division by an expression containing the variable");
      if (Math.abs(den.coeffs[0]) < EPS) throw new MathParseError("Division by zero");
      return scale(toPoly(node.num, variable), 1 / den.coeffs[0]);
    }
    case "pow": {
      const exp = toPoly(node.exp, variable);
      if (!isConstant(exp)) throw new UnsupportedMathError("Variable exponent");
      const e = exp.coeffs[0];
      if (!Number.isInteger(e) || e < 0 || e > 6) throw new UnsupportedMathError("Unsupported exponent");
      let result = constant(1);
      const base = toPoly(node.base, variable);
      for (let i = 0; i < e; i++) result = mul(result, base);
      return result;
    }
  }
}

/** Render numbers the way a Class 10 notebook would: 4, 5.5, 2/3. */
export function formatNumber(v: number): string {
  if (Math.abs(v) < EPS) return "0";
  const rounded = Math.round(v);
  if (approxEqual(v, rounded, 1e-9)) return String(rounded);
  for (const dp of [1, 2, 3]) {
    const r = Number(v.toFixed(dp));
    if (approxEqual(v, r, 1e-9)) return String(r);
  }
  for (let den = 2; den <= 60; den++) {
    const num = Math.round(v * den);
    if (approxEqual(v, num / den, 1e-9)) return `${num}/${den}`;
  }
  return String(Number(v.toFixed(4)));
}

/** Pretty-print a polynomial in descending powers: "2x + 6", "x^2 - 9", "-x". */
export function formatPoly(p: Poly, variable = "x"): string {
  const parts: string[] = [];
  for (let d = p.coeffs.length - 1; d >= 0; d--) {
    const c = coeff(p, d);
    if (Math.abs(c) < EPS) continue;
    const abs = Math.abs(c);
    const varPart = d === 0 ? "" : d === 1 ? variable : `${variable}^${d}`;
    let body: string;
    if (d === 0) body = formatNumber(abs);
    else if (approxEqual(abs, 1)) body = varPart;
    else body = `${formatNumber(abs)}${varPart}`;
    if (parts.length === 0) parts.push(c < 0 ? `-${body}` : body);
    else parts.push(c < 0 ? `- ${body}` : `+ ${body}`);
  }
  return parts.length ? parts.join(" ") : "0";
}
